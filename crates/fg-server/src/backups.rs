//! Encrypted backups to folders, drives and storage services: destinations, schedules,
//! verify and restore. The services themselves (S3, WebDAV, rclone) are in [`crate::stores`].
//!
//! Destinations live in the `backup_dests` setting. Each keeps the backup's master key so
//! scheduled backups can run without the passphrase, unless the user turned that off.
//! Those settings never leave the server through the settings API.

use crate::api::{bad, unlocked, ApiError, R};
use crate::stores::{self, Target};
use crate::App;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::routing::{get, post};
use axum::{Json, Router};
use fg_core::backup::{Include, Progress, Repo};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::sync::Mutex;

const KEY: &str = "backup_dests";

#[derive(Clone, Serialize, Deserialize)]
pub struct Dest {
    pub id: String,
    pub name: String,
    /// The folder, or for a service a short address to show (no secrets).
    pub path: String,
    /// Where the backup lives when it isn't a folder. Holds the service's password or
    /// secret key, which never leaves the server.
    #[serde(default)]
    pub target: Target,
    /// Master key in hex, or empty when the user chose not to keep it.
    #[serde(default)]
    pub key: String,
    #[serde(default)]
    pub include: Include,
    /// 0 means only when asked.
    #[serde(default)]
    pub every_hours: u32,
    /// Snapshots to keep. 0 keeps all.
    #[serde(default)]
    pub keep: u32,
    #[serde(default)]
    pub last_run: i64,
    #[serde(default)]
    pub last_ok: i64,
    #[serde(default)]
    pub last_error: Option<String>,
}

impl Dest {
    fn public(&self) -> Value {
        let t = &self.target;
        json!({
            "id": self.id, "name": self.name, "path": self.path, "include": self.include,
            "everyHours": self.every_hours, "keep": self.keep, "lastRun": self.last_run,
            "lastOk": self.last_ok, "lastError": self.last_error, "keySaved": !self.key.is_empty(),
            "kind": if self.is_folder() { "folder" } else { t.kind.as_str() },
            // Services are only reached when a task runs; their errors show as lastError.
            "reachable": !self.is_folder() || Repo::exists(&self.path),
        })
    }

    fn is_folder(&self) -> bool {
        self.target.is_folder()
    }

    /// Connects to where the backup lives (starts rclone when it's needed).
    fn store(&self) -> fg_core::Result<Box<dyn fg_core::backup::Store>> {
        if self.is_folder() {
            Ok(Box::new(fg_core::backup::Folder::new(&self.path)))
        } else {
            self.target.open()
        }
    }
}

/// The one backup job that can run at a time.
#[derive(Clone, Default, Serialize)]
pub struct Job {
    pub dest: String,
    pub kind: String,
    pub running: bool,
    pub progress: Progress,
    pub error: Option<String>,
    pub result: Value,
}

#[derive(Default)]
pub struct Jobs(Mutex<Option<Job>>);

impl Jobs {
    fn start(&self, dest: &str, kind: &str) -> Result<(), ApiError> {
        let mut j = self.0.lock().unwrap();
        if j.as_ref().map(|j| j.running).unwrap_or(false) {
            return Err(ApiError(
                StatusCode::CONFLICT,
                "a backup task is already running".into(),
            ));
        }
        *j = Some(Job {
            dest: dest.into(),
            kind: kind.into(),
            running: true,
            ..Default::default()
        });
        Ok(())
    }
    fn progress(&self, p: &Progress) {
        if let Some(j) = self.0.lock().unwrap().as_mut() {
            j.progress = p.clone();
        }
    }
    fn finish(&self, r: Result<Value, String>) {
        if let Some(j) = self.0.lock().unwrap().as_mut() {
            j.running = false;
            match r {
                Ok(v) => j.result = v,
                Err(e) => j.error = Some(e),
            }
        }
    }
    pub fn current(&self) -> Option<Job> {
        self.0.lock().unwrap().clone()
    }
}

pub fn load(st: &App) -> Vec<Dest> {
    st.lib
        .setting(KEY)
        .ok()
        .flatten()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save(st: &App, d: &[Dest]) -> fg_core::Result<()> {
    st.lib
        .set_setting(KEY, &serde_json::to_string(d).expect("json"))
}

fn update(st: &App, id: &str, f: impl FnOnce(&mut Dest)) -> fg_core::Result<()> {
    let _g = DESTS.lock().unwrap();
    let mut all = load(st);
    if let Some(d) = all.iter_mut().find(|d| d.id == id) {
        f(d);
    }
    save(st, &all)
}

/// Serialises read-modify-write of the destination list.
static DESTS: Mutex<()> = Mutex::new(());

fn find(st: &App, id: &str) -> R<Dest> {
    load(st)
        .into_iter()
        .find(|d| d.id == id)
        .ok_or_else(|| ApiError(StatusCode::NOT_FOUND, "no such backup".into()))
}

fn open(d: &Dest, pass: Option<&str>) -> fg_core::Result<Repo> {
    match pass.filter(|p| !p.is_empty()) {
        Some(p) => Repo::open_in(d.store()?, p),
        None if !d.key.is_empty() => Repo::open_with_key_in(d.store()?, &d.key),
        None => Err(fg_core::Error::Invalid(
            "enter the backup passphrase".into(),
        )),
    }
}

fn need_unlock(st: &App, h: &HeaderMap) -> R<()> {
    if unlocked(st, h) {
        Ok(())
    } else {
        Err(ApiError(
            StatusCode::FORBIDDEN,
            "unlock hidden items first: backups include them".into(),
        ))
    }
}

pub fn router() -> Router<App> {
    Router::new()
        .route("/api/backups", get(list).post(add))
        .route("/api/backups/services", get(services))
        .route(
            "/api/backups/{id}",
            axum::routing::patch(edit).delete(remove),
        )
        .route("/api/backups/{id}/run", post(run))
        .route("/api/backups/{id}/verify", post(verify))
        .route("/api/backups/{id}/restore", post(restore))
        .route("/api/backups/{id}/snapshots", get(snapshots))
        .route(
            "/api/backups/{id}/snapshots/{snap}",
            axum::routing::delete(forget),
        )
}

async fn list(State(st): State<App>) -> Json<Value> {
    let d: Vec<Value> = load(&st).iter().map(Dest::public).collect();
    Json(json!({ "dests": d, "job": st.backups.current() }))
}

/// What the server can reach: rclone and the remotes set up in it.
async fn services() -> R<Json<Value>> {
    let (bin, remotes) = tokio::task::spawn_blocking(|| {
        let bin = stores::rclone_bin();
        let remotes = if bin.is_some() {
            stores::rclone_remotes()
        } else {
            vec![]
        };
        (bin.is_some(), remotes)
    })
    .await
    .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    let remotes: Vec<Value> = remotes
        .into_iter()
        .map(|(name, kind)| json!({ "name": name, "type": kind }))
        .collect();
    Ok(Json(json!({ "rclone": bin, "remotes": remotes })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AddBody {
    name: Option<String>,
    #[serde(default)]
    path: String,
    /// A storage service instead of a folder.
    #[serde(default)]
    target: Option<Target>,
    passphrase: String,
    #[serde(default)]
    include: Option<Include>,
    #[serde(default)]
    every_hours: u32,
    #[serde(default)]
    keep: u32,
    #[serde(default = "yes")]
    remember: bool,
}

fn yes() -> bool {
    true
}

fn kind_name(t: &Target) -> String {
    match t.kind.as_str() {
        "s3" => format!("S3 {}", t.bucket),
        "webdav" => "WebDAV".into(),
        "rclone" => t.remote.clone(),
        "sftp" => format!("SFTP {}", t.url),
        "smb" => format!("SMB {}", t.url),
        "ftp" => format!("FTP {}", t.url),
        _ => "Backup".into(),
    }
}

/// Starts a new backup in a folder or on a service, or connects to one that's already there.
async fn add(State(st): State<App>, h: HeaderMap, Json(b): Json<AddBody>) -> R<Json<Value>> {
    need_unlock(&st, &h)?;
    let mut target = b.target.unwrap_or_default();
    let path = if target.is_folder() {
        let path = b.path.trim().to_string();
        if path.is_empty() || !std::path::Path::new(&path).is_absolute() {
            return Err(bad("choose a full folder path"));
        }
        let data = std::fs::canonicalize(st.lib.data_dir()).ok();
        if let (Some(d), Ok(p)) = (&data, std::fs::canonicalize(&path)) {
            if p.starts_with(d) {
                return Err(bad("pick a folder outside FluidGallery's own data folder"));
            }
        }
        target = Target::default();
        path
    } else {
        target.check().map_err(|e| bad(&e))?;
        target.display()
    };
    if load(&st).iter().any(|d| d.path == path) {
        return Err(bad("that place is already a backup destination"));
    }
    let probe = Dest {
        id: crate::auth::token()[..12].to_string(),
        name: b.name.filter(|n| !n.trim().is_empty()).unwrap_or_else(|| {
            if target.is_folder() {
                std::path::Path::new(&path)
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| "Backup".into())
            } else {
                kind_name(&target)
            }
        }),
        path,
        target,
        key: String::new(),
        include: Include::default(),
        every_hours: 0,
        keep: 0,
        last_run: 0,
        last_ok: 0,
        last_error: None,
    };
    let pass = b.passphrase.clone();
    let p2 = probe.clone();
    let (repo, existed) = tokio::task::spawn_blocking(move || {
        let store = p2.store()?;
        if Repo::exists_in(store.as_ref())? {
            Repo::open_in(store, &pass).map(|r| (r, true))
        } else {
            Repo::init_in(store, &pass).map(|r| (r, false))
        }
    })
    .await
    .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))??;
    let d = Dest {
        key: if b.remember {
            repo.key_hex()
        } else {
            String::new()
        },
        include: b.include.unwrap_or_default(),
        every_hours: if b.remember { b.every_hours } else { 0 },
        keep: b.keep,
        ..probe
    };
    drop(repo);
    {
        let _g = DESTS.lock().unwrap();
        let mut all = load(&st);
        all.push(d.clone());
        save(&st, &all)?;
    }
    Ok(Json(json!({ "dest": d.public(), "existing": existed })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct EditBody {
    name: Option<String>,
    include: Option<Include>,
    every_hours: Option<u32>,
    keep: Option<u32>,
    /// false forgets the saved key.
    remember: Option<bool>,
    passphrase: Option<String>,
    /// A new password or secret key for the service (when it was changed there).
    secret: Option<String>,
}

async fn edit(
    State(st): State<App>,
    h: HeaderMap,
    Path(id): Path<String>,
    Json(b): Json<EditBody>,
) -> R<Json<Value>> {
    need_unlock(&st, &h)?;
    let d = find(&st, &id)?;
    let key = match (b.remember, b.passphrase.as_deref()) {
        (Some(true), Some(p)) if d.key.is_empty() => {
            let d2 = d.clone();
            let p = p.to_string();
            Some(
                tokio::task::spawn_blocking(move || {
                    Repo::open_in(d2.store()?, &p).map(|r| r.key_hex())
                })
                .await
                .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))??,
            )
        }
        (Some(false), _) => Some(String::new()),
        _ => None,
    };
    update(&st, &id, |d| {
        if let Some(n) = b.name.filter(|n| !n.trim().is_empty()) {
            d.name = n;
        }
        if let Some(i) = b.include {
            d.include = i;
        }
        if let Some(k) = key {
            d.key = k;
        }
        if let Some(e) = b.every_hours {
            d.every_hours = e;
        }
        if d.key.is_empty() {
            d.every_hours = 0;
        }
        if let Some(k) = b.keep {
            d.keep = k;
        }
        if let Some(s) = b.secret.filter(|_| !d.target.is_folder()) {
            d.target.secret = s;
            d.last_error = None;
        }
    })?;
    Ok(Json(find(&st, &id)?.public()))
}

/// Stops using a destination. The backup folder itself is left alone.
async fn remove(State(st): State<App>, Path(id): Path<String>) -> R<Json<Value>> {
    let _g = DESTS.lock().unwrap();
    let mut all = load(&st);
    all.retain(|d| d.id != id);
    save(&st, &all)?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize, Default)]
struct PassBody {
    passphrase: Option<String>,
}

async fn run(
    State(st): State<App>,
    Path(id): Path<String>,
    body: Option<Json<PassBody>>,
) -> R<Json<Value>> {
    let d = find(&st, &id)?;
    let pass = body.and_then(|b| b.0.passphrase);
    if d.key.is_empty() && pass.as_deref().unwrap_or("").is_empty() {
        return Err(bad("enter the backup passphrase"));
    }
    st.backups.start(&id, "backup")?;
    let st2 = st.clone();
    tokio::task::spawn_blocking(move || run_now(&st2, &d, pass.as_deref()));
    Ok(Json(json!({ "started": true })))
}

/// Runs one backup and then trims old snapshots. Records the outcome on the destination.
pub fn run_now(st: &App, d: &Dest, pass: Option<&str>) {
    let r = (|| -> fg_core::Result<Value> {
        let repo = open(d, pass)?;
        let jobs = &st.backups;
        let snap = repo.backup(&st.lib, &d.include, &|p| jobs.progress(p))?;
        let mut freed = 0;
        if d.keep > 0 {
            for old in repo.snapshot_ids()?.into_iter().skip(d.keep as usize) {
                freed += repo.forget(&old)?;
            }
        }
        Ok(json!({ "snapshot": snap.id, "items": snap.items.len(), "freed": freed }))
    })();
    let now = fg_core::now();
    let _ = update(st, &d.id, |x| {
        x.last_run = now;
        match &r {
            Ok(_) => {
                x.last_ok = now;
                x.last_error = None;
            }
            Err(e) => x.last_error = Some(e.to_string()),
        }
    });
    st.backups.finish(r.map_err(|e| e.to_string()));
}

async fn verify(
    State(st): State<App>,
    Path(id): Path<String>,
    body: Option<Json<PassBody>>,
) -> R<Json<Value>> {
    let d = find(&st, &id)?;
    let pass = body.and_then(|b| b.0.passphrase);
    st.backups.start(&id, "verify")?;
    let st2 = st.clone();
    tokio::task::spawn_blocking(move || {
        let r = open(&d, pass.as_deref()).and_then(|r| r.verify());
        st2.backups
            .finish(r.map(|v| json!(v)).map_err(|e| e.to_string()));
    });
    Ok(Json(json!({ "started": true })))
}

async fn snapshots(State(st): State<App>, Path(id): Path<String>) -> R<Json<Value>> {
    let d = find(&st, &id)?;
    let v = tokio::task::spawn_blocking(move || open(&d, None).and_then(|r| r.snapshots()))
        .await
        .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))??;
    Ok(Json(json!(v)))
}

async fn forget(
    State(st): State<App>,
    h: HeaderMap,
    Path((id, snap)): Path<(String, String)>,
) -> R<Json<Value>> {
    need_unlock(&st, &h)?;
    let d = find(&st, &id)?;
    if !snap.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-') {
        return Err(bad("bad snapshot"));
    }
    let freed = tokio::task::spawn_blocking(move || open(&d, None).and_then(|r| r.forget(&snap)))
        .await
        .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))??;
    Ok(Json(json!({ "freed": freed })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RestoreBody {
    snapshot: String,
    /// Folder to restore into. Each original library folder becomes a subfolder.
    target: String,
    #[serde(default)]
    settings: bool,
    passphrase: Option<String>,
    /// Add the restored folders to the library and bring back albums and favorites.
    #[serde(default = "yes")]
    add_to_library: bool,
}

async fn restore(
    State(st): State<App>,
    h: HeaderMap,
    Path(id): Path<String>,
    Json(b): Json<RestoreBody>,
) -> R<Json<Value>> {
    if st.cfg.read_only {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "the server is read-only".into(),
        ));
    }
    need_unlock(&st, &h)?;
    let d = find(&st, &id)?;
    let target = std::path::PathBuf::from(b.target.trim());
    if !target.is_absolute() {
        return Err(bad("choose a full folder path to restore into"));
    }
    st.backups.start(&id, "restore")?;
    let st2 = st.clone();
    tokio::task::spawn_blocking(move || {
        let r = (|| -> fg_core::Result<Value> {
            let repo = open(&d, b.passphrase.as_deref())?;
            let snap = repo.load(&b.snapshot)?;
            let jobs = &st2.backups;
            let got = repo.restore(&snap, &target, None, &|p| jobs.progress(p))?;
            let mut applied = 0;
            if b.add_to_library {
                let mut roots = HashSet::new();
                for (_, p) in &got {
                    if let Ok(rel) = p.strip_prefix(&target) {
                        if let Some(first) = rel.components().next() {
                            roots.insert(target.join(first));
                        }
                    }
                }
                for r in &roots {
                    st2.lib.add_folder(&r.to_string_lossy())?;
                    st2.lib.scan_folder(r, &|_| {})?;
                }
                applied = st2.lib.apply_snapshot(&snap, &got, b.settings)?;
                for (_, p) in &got {
                    st2.lib.wrote(p);
                }
            }
            Ok(json!({ "restored": got.len(), "organized": applied }))
        })();
        st2.backups.finish(r.map_err(|e| e.to_string()));
        if b.add_to_library {
            crate::api::start_scan(&st2);
        }
    });
    Ok(Json(json!({ "started": true })))
}

/// Checks the schedules every few minutes.
pub fn spawn_scheduler(st: &App) {
    let st = st.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(300)).await;
            let now = fg_core::now();
            let due = load(&st).into_iter().find(|d| {
                d.every_hours > 0
                    && !d.key.is_empty()
                    && now - d.last_run >= d.every_hours as i64 * 3600
                    && (!d.is_folder() || Repo::exists(&d.path))
            });
            if let Some(d) = due {
                if st.backups.start(&d.id, "backup").is_ok() {
                    let s2 = st.clone();
                    let _ = tokio::task::spawn_blocking(move || run_now(&s2, &d, None)).await;
                }
            }
        }
    });
}
