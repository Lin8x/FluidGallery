//! fluidgallery-server as a library: the desktop app embeds the same server on a private
//! loopback port.

#[cfg(feature = "ai")]
pub mod ai;
pub mod api;
pub mod auth;
pub mod backups;
pub mod edits;
pub mod links;
pub mod release_sig;
pub mod stores;
pub mod updates;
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
}

pub struct State {
    pub lib: fg_core::Library,
    pub cfg: Config,
    pub sessions: auth::Sessions,
    pub unlocks: auth::Unlocks,
    pub throttle: auth::Throttle,
    pub scanning: AtomicBool,
    pub rescan: AtomicBool,
    pub last_scan: Mutex<Option<fg_core::ScanReport>>,
    pub salt: String,
    pub backups: backups::Jobs,
    #[cfg(feature = "ai")]
    pub ai: ai::Ai,
}

pub type App = Arc<State>;

/// Opens the library and prepares the shared state.
pub fn open(cfg: Config) -> Result<App, String> {
    let lib = fg_core::Library::open(&cfg.data)
        .map_err(|e| format!("can't open the library in {}: {e}", cfg.data.display()))?;
    for l in &cfg.libraries {
        if let Err(e) = lib.add_folder(&l.to_string_lossy()) {
            eprintln!("fluidgallery: skipping library folder {}: {e}", l.display());
        }
    }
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
        throttle: auth::Throttle::new(),
        scanning: AtomicBool::new(false),
        rescan: AtomicBool::new(false),
        last_scan: Mutex::new(None),
        salt,
        backups: backups::Jobs::default(),
        #[cfg(feature = "ai")]
        ai: ai::Ai::default(),
        cfg,
    }))
}

/// Scans on start and every `scan_minutes`; empties old items from the trash daily.
pub fn spawn_background(state: &App) {
    backups::spawn_scheduler(state);
    links::spawn_scheduler(state);
    #[cfg(feature = "ai")]
    ai::spawn(state);
    let st = state.clone();
    tokio::spawn(async move {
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
    let r = api::router(state.clone()).fallback(web::serve);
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
    axum::serve(listener, router(&state))
        .with_graceful_shutdown(shutdown)
        .await
}
