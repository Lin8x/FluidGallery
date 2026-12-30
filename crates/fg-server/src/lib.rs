//! fluidgallery-server as a library: the desktop app embeds the same server on a private
//! loopback port.

#[cfg(feature = "ai")]
pub mod ai;
pub mod api;
pub mod applock;
pub mod auth;
pub mod backups;
pub mod edits;
pub mod folders;
pub mod links;
pub mod pin;
pub mod release_sig;
pub mod shares;
pub mod stores;
pub mod updates;
pub mod vault;
pub mod watch;
pub mod web;

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};

pub struct Config {
    pub data: PathBuf,
    pub libraries: Vec<PathBuf>,
    pub bind: SocketAddr,
    pub password: Option<String>,
    pub scan_minutes: u64,
    pub read_only: bool,
    /// Only answer requests whose Host header is exactly this (blocks DNS rebinding when
    /// serving the desktop app on loopback).
    pub allowed_host: Option<String>,
    /// Allow signing in by opening /api/key?k=<password> (the desktop app's per-launch key).
    pub key_login: bool,
    /// The platform's usual photo and video folders. A library that has no folders gets the
    /// ones that exist, once: if someone removes them later they stay removed.
    pub default_folders: Vec<PathBuf>,
    /// Where "Auto-detect" looks for photo folders.
    pub find_folders: folders::Finder,
}

/// The usual Pictures and Videos folders in the user's home, for the Linux and Windows
/// server: XDG user folders on Linux (`~/.config/user-dirs.dirs`), the profile's Pictures,
/// Videos and OneDrive Pictures on Windows. Only folders that exist are returned.
pub fn home_media_folders() -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
        let dirs = std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".config"))
            .join("user-dirs.dirs");
        let conf = std::fs::read_to_string(dirs).unwrap_or_default();
        for (key, fallback) in [
            ("XDG_PICTURES_DIR", "Pictures"),
            ("XDG_VIDEOS_DIR", "Videos"),
        ] {
            let v = conf
                .lines()
                .find_map(|l| l.trim().strip_prefix(key)?.trim_start().strip_prefix('='))
                .map(|v| {
                    v.trim()
                        .trim_matches('"')
                        .replace("$HOME", &home.to_string_lossy())
                });
            match v {
                // "$HOME" alone means the folder is turned off.
                Some(v) if std::path::Path::new(&v) != home => out.push(PathBuf::from(v)),
                Some(_) => {}
                None => out.push(home.join(fallback)),
            }
        }
    }
    if let Some(profile) = std::env::var_os("USERPROFILE").map(PathBuf::from) {
        out.push(profile.join("Pictures"));
        out.push(profile.join("Videos"));
        if let Some(od) = std::env::var_os("OneDrive").map(PathBuf::from) {
            out.push(od.join("Pictures"));
        }
    }
    out.dedup();
    out.into_iter().filter(|d| d.is_dir()).collect()
}

pub struct State {
    pub lib: fg_core::Library,
    pub cfg: Config,
    pub sessions: auth::Sessions,
    pub unlocks: auth::Unlocks,
    pub app_tokens: applock::Tokens,
    pub throttle: auth::Throttle,
    /// One PIN is checked at a time, so many at once can't slip past the wait after wrong ones.
    pub pin_gate: tokio::sync::Mutex<()>,
    pub vault: vault::Work,
    pub scanning: AtomicBool,
    pub rescan: AtomicBool,
    pub last_scan: Mutex<Option<fg_core::ScanReport>>,
    /// Previews the screen is waiting for right now; background work pauses while there are any.
    pub thumbs_wanted: std::sync::atomic::AtomicUsize,
    /// How many of those are made at the same time.
    pub thumb_slots: tokio::sync::Semaphore,
    /// Goes up whenever photos are added, changed or go missing, so open pages can update
    /// (`/api/changes`).
    pub changes: tokio::sync::watch::Sender<u64>,
    /// Set when the server stops, so waiting `/api/changes` requests end at once.
    pub closing: tokio::sync::watch::Sender<bool>,
    pub salt: String,
    pub backups: backups::Jobs,
    #[cfg(feature = "ai")]
    pub ai: ai::Ai,
}

impl State {
    /// Locks Hidden everywhere.
    pub fn lock_hidden(&self) {
        self.unlocks.revoke_all();
        self.vault.forget();
        self.lib.vault_lock();
    }
    fn close_vault(&self) {
        // Somebody is just coming in: the key is open a moment before their token exists.
        let Ok(_none) = self.pin_gate.try_lock() else {
            return;
        };
        if self.lib.vault_is_open() && !self.unlocks.any() {
            self.vault.forget();
            self.lib.vault_lock();
        }
    }
}

pub type App = Arc<State>;

/// Offline mode: the kill switch for every connection FluidGallery makes by itself (backups to
/// remote places, device sync, update checks, model downloads). Serving this device's own
/// app and pages is not affected.
static OFFLINE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

pub fn offline() -> bool {
    OFFLINE.load(std::sync::atomic::Ordering::Relaxed)
}

pub fn set_offline(on: bool) {
    OFFLINE.store(on, std::sync::atomic::Ordering::Relaxed);
}

pub const OFFLINE_MSG: &str =
    "Offline mode is on, so FluidGallery doesn't use the network. Turn it off in Settings › Privacy.";

/// Call before any outgoing connection.
pub fn net_check() -> Result<(), String> {
    if offline() {
        Err(OFFLINE_MSG.into())
    } else {
        Ok(())
    }
}

/// Reads the offline setting from the library ("true" as stored by the settings API).
pub fn load_offline(lib: &fg_core::Library) {
    let on = lib
        .setting("offline")
        .ok()
        .flatten()
        .is_some_and(|v| v == "true");
    set_offline(on);
}

/// Opens the library and prepares the shared state.
pub fn open(cfg: Config) -> Result<App, String> {
    let lib = fg_core::Library::open(&cfg.data)
        .map_err(|e| format!("can't open the library in {}: {e}", cfg.data.display()))?;
    load_offline(&lib);
    for l in &cfg.libraries {
        if let Err(e) = lib.add_folder(&l.to_string_lossy()) {
            eprintln!("fluidgallery: skipping library folder {}: {e}", l.display());
        }
    }
    if !cfg.default_folders.is_empty()
        && lib.setting("default_folders").ok().flatten().is_none()
        && lib.folders().map(|f| f.is_empty()).unwrap_or(false)
    {
        let mut added = false;
        for d in cfg.default_folders.iter().filter(|d| d.is_dir()) {
            added |= lib.add_folder(&d.to_string_lossy()).is_ok();
        }
        // Remember it only once something was added, so a folder that can't be read yet (on
        // Android, before photo access is given) is tried again next time.
        if added {
            let _ = lib.set_setting("default_folders", "1");
        }
    }
    if !cfg.read_only {
        // Before anything is scanned: a move into or out of the vault may have been cut off.
        if let Err(e) = lib.vault_finish() {
            eprintln!("fluidgallery: can't finish hiding an item: {e}");
        }
        // The app was closed while it showed another app's file.
        if let Err(e) = lib.close_opened(None, &[]) {
            eprintln!("fluidgallery: can't put away an opened file: {e}");
        }
    }
    let throttle = auth::Throttle::new();
    pin::restore(&lib, &throttle);
    let salt = match lib.setting("salt") {
        Ok(Some(s)) => s,
        _ => {
            let s = auth::token();
            let _ = lib.set_setting("salt", &s);
            s
        }
    };
    Ok(Arc::new(State {
        lib,
        sessions: auth::Sessions::new(),
        unlocks: auth::Unlocks::new(),
        app_tokens: applock::Tokens::default(),
        throttle,
        pin_gate: Default::default(),
        vault: Default::default(),
        scanning: AtomicBool::new(false),
        rescan: AtomicBool::new(false),
        last_scan: Mutex::new(None),
        thumbs_wanted: Default::default(),
        thumb_slots: tokio::sync::Semaphore::new(
            std::thread::available_parallelism()
                .map_or(2, |n| n.get())
                .clamp(2, 6),
        ),
        // Starts from the clock, so a page that saw an earlier run of the server updates too.
        changes: tokio::sync::watch::Sender::new(fg_core::now() as u64),
        closing: tokio::sync::watch::Sender::new(false),
        salt,
        backups: backups::Jobs::default(),
        #[cfg(feature = "ai")]
        ai: ai::Ai::default(),
        cfg,
    }))
}

/// Scans on start and every `scan_minutes`, watches the library folders for changes; empties old items from the trash daily.
pub fn spawn_background(state: &App) {
    backups::spawn_scheduler(state);
    links::spawn_scheduler(state);
    #[cfg(feature = "ai")]
    ai::spawn(state);
    watch::spawn(state);
    vault::encrypt_soon(state);
    let st = state.clone();
    tokio::spawn(async move {
        // The key for hidden items leaves memory once nobody has Hidden open.
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(20)).await;
            st.close_vault();
        }
    });
    let st = state.clone();
    tokio::spawn(async move {
        // In the desktop and Android apps, let the window load first: the first check reads
        // every folder, and the page shouldn't wait behind it.
        if st.cfg.key_login {
            tokio::time::sleep(std::time::Duration::from_secs(3)).await;
        }
        loop {
            api::start_scan(&st);
            let mins = st.cfg.scan_minutes;
            if mins == 0 {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_secs(mins * 60)).await;
        }
    });
    let st = state.clone();
    tokio::spawn(async move {
        loop {
            if !st.cfg.read_only {
                let days = st
                    .lib
                    .setting("trash_days")
                    .ok()
                    .flatten()
                    .and_then(|v| v.parse().ok())
                    .unwrap_or(30);
                let s2 = st.clone();
                let _ = tokio::task::spawn_blocking(move || s2.lib.purge_expired(days)).await;
            }
            tokio::time::sleep(std::time::Duration::from_secs(24 * 3600)).await;
        }
    });
}

/// The whole HTTP app: API plus the embedded web app.
pub fn router(state: &App) -> axum::Router {
    let r = api::router(state.clone())
        .merge(shares::public(state.clone()))
        .fallback(web::serve);
    match state.cfg.allowed_host.clone() {
        Some(h) => r.layer(axum::middleware::from_fn(
            move |req: axum::extract::Request, next: axum::middleware::Next| {
                let ok = req
                    .headers()
                    .get(axum::http::header::HOST)
                    .and_then(|v| v.to_str().ok())
                    == Some(h.as_str());
                async move {
                    if ok {
                        next.run(req).await
                    } else {
                        axum::response::IntoResponse::into_response((
                            axum::http::StatusCode::MISDIRECTED_REQUEST,
                            "wrong host",
                        ))
                    }
                }
            },
        )),
        None => r,
    }
}

/// Serves until `shutdown` resolves.
pub async fn serve(
    state: App,
    listener: tokio::net::TcpListener,
    shutdown: impl std::future::Future<Output = ()> + Send + 'static,
) -> std::io::Result<()> {
    let st = state.clone();
    let shutdown = async move {
        shutdown.await;
        st.closing.send_replace(true);
    };
    axum::serve(listener, router(&state))
        .with_graceful_shutdown(shutdown)
        .await
}
