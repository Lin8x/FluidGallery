//! App lock: the whole app behind your PIN, plus the decoy PIN (opens a harmless library of
//! photos you chose) and the panic PIN (erases the library on this device).
//!
//! The server enforces it: while the app is locked every API call except unlocking answers
//! 423, and a decoy unlock only ever sees the decoy photos. A decoy unlock answers exactly
//! like a real one, so nothing on screen tells them apart.
//!
//! Settings (all set through /api/app, never the general settings API):
//! `lock_app` on/off, `lock_after` seconds away before locking again (-1 never),
//! `lock_decoy_hash`, `lock_decoy_always`, `lock_decoy_cfg`, `lock_decoy_items`,
//! `lock_panic_hash`, `lock_panic_hidden` (also delete hidden files), `lock_erase_after`.

use crate::api::{bad, ApiError, R};
use crate::auth::token;
use crate::App;
use axum::extract::{Path, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use fg_core::privacy::DecoyCfg;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

const TTL: Duration = Duration::from_secs(30 * 24 * 3600);

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Access {
    Full,
    Decoy,
    Locked,
}

/// App unlocks, in memory only: restarting the server locks the app again.
#[derive(Default)]
pub struct Tokens(Mutex<HashMap<String, (Access, Instant)>>);

impl Tokens {
    fn grant(&self, a: Access) -> String {
        let t = token();
        let mut m = self.0.lock().unwrap();
        m.retain(|_, (_, e)| *e > Instant::now());
        m.insert(t.clone(), (a, Instant::now() + TTL));
        t
    }
    fn get(&self, t: &str) -> Option<Access> {
        let m = self.0.lock().unwrap();
        m.get(t)
            .filter(|(_, e)| *e > Instant::now())
            .map(|(a, _)| *a)
    }
    pub fn revoke_all(&self) {
        self.0.lock().unwrap().clear();
    }
}

fn setting(st: &App, k: &str) -> Option<String> {
    st.lib.setting(k).ok().flatten()
}

fn flag(st: &App, k: &str) -> bool {
    setting(st, k).is_some_and(|v| v == "true")
}

pub fn app_lock_on(st: &App) -> bool {
    flag(st, "lock_app") && setting(st, "lock_hash").is_some()
}

fn cookie<'a>(h: &'a HeaderMap, name: &str) -> Option<&'a str> {
    h.get_all(header::COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(';'))
        .map(str::trim)
        .find_map(|c| c.strip_prefix(name).and_then(|r| r.strip_prefix('=')))
}

/// What this request may see.
pub fn access(st: &App, h: &HeaderMap) -> Access {
    let decoy_ready = setting(st, "lock_decoy_hash").is_some();
    if !app_lock_on(st) {
        return Access::Full;
    }
    let t = h
        .get("x-fg-app")
        .and_then(|v| v.to_str().ok())
        .or_else(|| cookie(h, "fg_a"));
    if let Some(a) = t.and_then(|t| st.app_tokens.get(t)) {
        return a;
    }
    if decoy_ready && flag(st, "lock_decoy_always") {
        Access::Decoy
    } else {
        Access::Locked
    }
}

/// Routes that work while the app is locked.
pub fn open_when_locked(p: &str) -> bool {
    matches!(
        p,
        "/api/status"
            | "/api/login"
            | "/api/logout"
            | "/api/key"
            | "/api/app/unlock"
            | "/api/app/lock"
            | "/api/lock"
            | "/api/vault/recover"
    ) || crate::links::is_device_route(p)
}

/// Read-only routes the decoy library answers. Everything else is refused or empty.
pub fn decoy_allows(method: &axum::http::Method, p: &str) -> bool {
    if p == "/api/app/unlock" || p == "/api/app/lock" || p == "/api/logout" {
        return true;
    }
    if method != axum::http::Method::GET {
        return false;
    }
    matches!(
        p,
        "/api/status"
            | "/api/items"
            | "/api/index"
            | "/api/timeline"
            | "/api/settings"
            | "/api/app"
            | "/api/lock"
            | "/api/ai"
            | "/api/update"
            | "/api/backups/services"
            | "/api/changes"
    ) || (p.starts_with("/api/items/")
        && p[11..]
            .split('/')
            .next()
            .is_some_and(|id| id.parse::<i64>().is_ok()))
}

/// What the decoy library shows for list routes it has nothing for.
pub fn decoy_empty(p: &str) -> Option<Value> {
    match p {
        "/api/albums" | "/api/people" | "/api/people/hidden" | "/api/places" | "/api/cameras"
        | "/api/folders" => Some(json!([])),
        "/api/backups" => Some(json!({ "dests": [], "job": null })),
        "/api/links" => Some(json!({
            "device": { "id": "", "name": "This device" }, "invite": null, "peers": []
        })),
        "/api/vault" => Some(json!({
            "on": false, "encrypted": 0, "waiting": 0, "working": false, "error": null,
            "elsewhere": false, "readOnly": false
        })),
        "/api/cleanup" => Some(json!({
            "duplicates": 0, "duplicate_bytes": 0, "screenshots": 0, "screenshot_bytes": 0,
            "large_videos": 0, "large_video_bytes": 0
        })),
        _ => None,
    }
}

pub fn router() -> Router<App> {
    Router::new()
        .route("/api/app", get(state).put(update))
        .route("/api/app/unlock", post(unlock))
        .route("/api/app/lock", post(lock))
        .route("/api/app/pin", put(set_pin))
        .route("/api/app/pin/{kind}", delete(remove_pin))
        .route("/api/app/decoy", get(decoy_preview).put(decoy_save))
        .route("/api/hidden/leaks", get(leak_check))
}

fn decoy_cfg(st: &App) -> DecoyCfg {
    setting(st, "lock_decoy_cfg")
        .and_then(|v| serde_json::from_str(&v).ok())
        .unwrap_or_default()
}

fn decoy_count(st: &App) -> usize {
    setting(st, "lock_decoy_items")
        .and_then(|v| serde_json::from_str::<Vec<i64>>(&v).ok())
        .map(|v| v.len())
        .unwrap_or(0)
}

async fn state(State(st): State<App>, h: HeaderMap) -> R<Json<Value>> {
    let a = access(&st, &h);
    let after: i64 = setting(&st, "lock_after")
        .and_then(|v| v.parse().ok())
        .unwrap_or(60);
    if a == Access::Decoy {
        // Looks like a plain app lock with nothing else set up.
        return Ok(Json(json!({
            "on": true, "after": after, "pinSet": true,
            "decoy": { "set": false, "always": false, "count": 0, "cfg": DecoyCfg::default() },
            "panic": { "set": false, "hidden": false }, "eraseAfter": 0,
        })));
    }
    Ok(Json(json!({
        "on": app_lock_on(&st),
        "after": after,
        "pinSet": setting(&st, "lock_hash").is_some(),
        "decoy": {
            "set": setting(&st, "lock_decoy_hash").is_some(),
            "always": flag(&st, "lock_decoy_always"),
            "count": decoy_count(&st),
            "cfg": decoy_cfg(&st),
        },
        "panic": { "set": setting(&st, "lock_panic_hash").is_some(), "hidden": flag(&st, "lock_panic_hidden") },
        "eraseAfter": setting(&st, "lock_erase_after").and_then(|v| v.parse::<u32>().ok()).unwrap_or(0),
    })))
}

/// Changing any of this needs the PIN: an unlocked Hidden, or a real app unlock.
fn pin_proven(st: &App, h: &HeaderMap) -> R<()> {
    let a = access(st, h);
    if a == Access::Decoy || a == Access::Locked {
        return Err(ApiError(StatusCode::FORBIDDEN, "not available".into()));
    }
    if setting(st, "lock_hash").is_none() {
        return Err(bad("set a PIN first (Settings › Privacy)"));
    }
    if crate::api::unlocked(st, h) || app_lock_on(st) {
        Ok(())
    } else {
        Err(ApiError(
            StatusCode::FORBIDDEN,
            "enter your PIN first".into(),
        ))
    }
}

#[derive(Deserialize)]
struct Update {
    on: Option<bool>,
    after: Option<i64>,
    decoy_always: Option<bool>,
    panic_hidden: Option<bool>,
    erase_after: Option<u32>,
}

async fn update(State(st): State<App>, h: HeaderMap, Json(b): Json<Update>) -> R<Response> {
    pin_proven(&st, &h)?;
    let was_on = app_lock_on(&st);
    let l = &st.lib;
    if let Some(v) = b.on {
        l.set_setting("lock_app", if v { "true" } else { "false" })?;
    }
    if let Some(v) = b.after {
        l.set_setting("lock_after", &v.clamp(-1, 86400).to_string())?;
    }
    if let Some(v) = b.decoy_always {
        if v && setting(&st, "lock_decoy_hash").is_none() {
            return Err(bad("set a decoy PIN first"));
        }
        l.set_setting("lock_decoy_always", if v { "true" } else { "false" })?;
    }
    if let Some(v) = b.panic_hidden {
        l.set_setting("lock_panic_hidden", if v { "true" } else { "false" })?;
    }
    if let Some(v) = b.erase_after {
        let v = if v == 0 { 0 } else { v.clamp(5, 50) };
        l.set_setting("lock_erase_after", &v.to_string())?;
    }
    // Turning the lock on from an unlocked app keeps this device in.
    if !was_on && app_lock_on(&st) {
        return Ok(with_token(&st, &h, Access::Full, json!({ "ok": true })));
    }
    Ok(Json(json!({ "ok": true })).into_response())
}

fn with_token(st: &App, h: &HeaderMap, a: Access, body: Value) -> Response {
    let t = st.app_tokens.grant(a);
    let mut r = Json(body).into_response();
    let https = h.get("x-forwarded-proto").and_then(|v| v.to_str().ok()) == Some("https");
    let c = format!(
        "fg_a={t}; Path=/; HttpOnly; SameSite=Strict{}",
        if https { "; Secure" } else { "" }
    );
    if let Ok(v) = HeaderValue::from_str(&c) {
        r.headers_mut().insert(header::SET_COOKIE, v);
    }
    r
}

fn policy(st: &App) -> crate::auth::Policy {
    setting(st, "lock_policy")
        .and_then(|v| serde_json::from_str(&v).ok())
        .unwrap_or_default()
}

/// Erases the library (the panic PIN, or too many wrong tries when that's turned on).
pub fn wipe(st: &App) {
    let hidden = flag(st, "lock_panic_hidden");
    st.app_tokens.revoke_all();
    st.lock_hidden();
    if let Err(e) = st.lib.panic_wipe(hidden) {
        eprintln!("fluidgallery: erase failed: {e}");
    }
    *st.last_scan.lock().unwrap() = None;
    crate::load_offline(&st.lib);
}

#[derive(Deserialize)]
struct Pin {
    pin: String,
}

/// What a PIN typed at a lock screen means.
pub enum Typed {
    Real,
    Decoy,
    Panic,
    Wrong,
}

/// Stores a PIN that was set before 0.10 the new way, now that it was typed.
pub fn upgrade(st: &App, key: &str, t: &crate::pin::Typed) {
    if setting(st, key).is_some_and(|v| v != t.stored()) {
        let _ = st.lib.save_durably(&[(key, t.stored())]);
    }
}

pub fn check_pin(st: &App, pin: &crate::pin::Typed) -> Typed {
    let is = |k: &str| setting(st, k).is_some_and(|v| pin.is(&v));
    if is("lock_hash") {
        Typed::Real
    } else if is("lock_panic_hash") {
        Typed::Panic
    } else if is("lock_decoy_hash") {
        Typed::Decoy
    } else {
        Typed::Wrong
    }
}

async fn unlock(State(st): State<App>, h: HeaderMap, Json(b): Json<Pin>) -> R<Response> {
    if setting(&st, "lock_hash").is_none() {
        return Err(bad("no PIN is set"));
    }
    let _one = st.pin_gate.lock().await;
    let wait = st.throttle.wait_left("lock");
    if wait > 0 {
        return Err(ApiError(
            StatusCode::TOO_MANY_REQUESTS,
            format!("wait {wait} seconds"),
        ));
    }
    let ok = json!({ "ok": true });
    let typed = crate::api::stretch(&st, &b.pin).await?;
    match check_pin(&st, &typed) {
        Typed::Real => {
            crate::pin::right(&st);
            upgrade(&st, "lock_hash", &typed);
            Ok(with_token(&st, &h, Access::Full, ok))
        }
        Typed::Decoy => {
            crate::pin::right(&st);
            upgrade(&st, "lock_decoy_hash", &typed);
            let c = decoy_cfg(&st);
            if c.shuffle {
                let st2 = st.clone();
                let _ = tokio::task::spawn_blocking(move || {
                    let ids = st2.lib.roll_decoy(&c)?;
                    st2.lib.set_setting(
                        "lock_decoy_items",
                        &serde_json::to_string(&ids).expect("json"),
                    )
                })
                .await;
            }
            Ok(with_token(&st, &h, Access::Decoy, ok))
        }
        Typed::Panic => {
            let st2 = st.clone();
            let _ = tokio::task::spawn_blocking(move || wipe(&st2)).await;
            crate::pin::right(&st);
            Ok(with_token(&st, &h, Access::Full, ok))
        }
        Typed::Wrong => {
            let (n, w) = crate::pin::wrong(&st, &policy(&st));
            let erase: u32 = setting(&st, "lock_erase_after")
                .and_then(|v| v.parse().ok())
                .unwrap_or(0);
            if erase > 0 && n >= erase {
                let st2 = st.clone();
                let _ = tokio::task::spawn_blocking(move || wipe(&st2)).await;
                crate::pin::right(&st);
            }
            let left = if erase > 0 && n < erase && erase - n <= 3 {
                Some(erase - n)
            } else {
                None
            };
            Ok((
                StatusCode::UNAUTHORIZED,
                Json(json!({ "error": "wrong PIN", "tries": n, "wait": w, "eraseIn": left })),
            )
                .into_response())
        }
    }
}

async fn lock(State(st): State<App>) -> Response {
    st.app_tokens.revoke_all();
    st.lock_hidden();
    let mut r = Json(json!({ "ok": true })).into_response();
    r.headers_mut().insert(
        header::SET_COOKIE,
        HeaderValue::from_static("fg_a=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0"),
    );
    r
}

#[derive(Deserialize)]
struct SetPin {
    /// "decoy" or "panic".
    kind: String,
    pin: String,
}

async fn set_pin(State(st): State<App>, h: HeaderMap, Json(b): Json<SetPin>) -> R<Json<Value>> {
    pin_proven(&st, &h)?;
    let key = match b.kind.as_str() {
        "decoy" => "lock_decoy_hash",
        "panic" => "lock_panic_hash",
        _ => return Err(bad("kind is decoy or panic")),
    };
    crate::pin::check_new(&b.pin, crate::pin::kind_of(&b.pin)).map_err(|e| bad(&e))?;
    let typed = crate::api::stretch(&st, &b.pin).await?;
    for other in ["lock_hash", "lock_decoy_hash", "lock_panic_hash"] {
        if other != key && setting(&st, other).is_some_and(|v| typed.is(&v)) {
            return Err(bad("use a PIN that's different from your other PINs"));
        }
    }
    st.lib.set_setting(key, &typed.stored())?;
    if key == "lock_decoy_hash" && decoy_count(&st) == 0 {
        let c = decoy_cfg(&st);
        let ids = st.lib.roll_decoy(&c)?;
        st.lib.set_setting(
            "lock_decoy_items",
            &serde_json::to_string(&ids).expect("json"),
        )?;
    }
    Ok(Json(json!({ "ok": true })))
}

async fn remove_pin(
    State(st): State<App>,
    h: HeaderMap,
    Path(kind): Path<String>,
) -> R<Json<Value>> {
    pin_proven(&st, &h)?;
    match kind.as_str() {
        "decoy" => {
            st.lib.remove_setting("lock_decoy_hash")?;
            st.lib.remove_setting("lock_decoy_always")?;
        }
        "panic" => st.lib.remove_setting("lock_panic_hash")?,
        _ => return Err(bad("kind is decoy or panic")),
    }
    Ok(Json(json!({ "ok": true })))
}

/// A fresh pick for the decoy builder's preview, from the settings in the query.
async fn decoy_preview(
    State(st): State<App>,
    h: HeaderMap,
    axum::extract::Query(q): axum::extract::Query<HashMap<String, String>>,
) -> R<Json<Value>> {
    pin_proven(&st, &h)?;
    let c: DecoyCfg = q
        .get("cfg")
        .and_then(|v| serde_json::from_str(v).ok())
        .unwrap_or_else(|| decoy_cfg(&st));
    let st2 = st.clone();
    let (ids, matching) = tokio::task::spawn_blocking(move || {
        let ids = st2.lib.roll_decoy(&c)?;
        let n = st2.lib.decoy_pool(&c, None)?.len();
        Ok::<_, fg_core::Error>((ids, n))
    })
    .await
    .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))??;
    Ok(Json(
        json!({ "ids": ids, "matching": matching, "saved": decoy_count(&st) }),
    ))
}

#[derive(Deserialize)]
struct DecoySave {
    cfg: DecoyCfg,
    /// The exact photos from the preview; rolled from cfg when missing.
    ids: Option<Vec<i64>>,
}

async fn decoy_save(
    State(st): State<App>,
    h: HeaderMap,
    Json(b): Json<DecoySave>,
) -> R<Json<Value>> {
    pin_proven(&st, &h)?;
    let st2 = st.clone();
    let n = tokio::task::spawn_blocking(move || {
        let ids = match b.ids {
            Some(v) => {
                // Never let a hidden or deleted photo in, whatever the client sends.
                let mut out = Vec::new();
                for id in v.into_iter().take(5000) {
                    if let Ok(it) = st2.lib.item(id) {
                        if !it.hidden && it.deleted.is_none() {
                            out.push(id);
                        }
                    }
                }
                out
            }
            None => st2.lib.roll_decoy(&b.cfg)?,
        };
        st2.lib.set_setting(
            "lock_decoy_cfg",
            &serde_json::to_string(&b.cfg).expect("json"),
        )?;
        st2.lib.set_setting(
            "lock_decoy_items",
            &serde_json::to_string(&ids).expect("json"),
        )?;
        Ok::<_, fg_core::Error>(ids.len())
    })
    .await
    .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))??;
    Ok(Json(json!({ "ok": true, "count": n })))
}

/// Hidden leak check: where else could a hidden photo be seen? Honest answers only: one that
/// isn't encrypted (yet) is still a file in your folders, so other apps can open it.
async fn leak_check(State(st): State<App>, h: HeaderMap) -> R<Json<Value>> {
    if !crate::api::unlocked(&st, &h) {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "unlock Hidden first".into(),
        ));
    }
    let st2 = st.clone();
    let v = tokio::task::spawn_blocking(move || {
        let f = fg_core::Filter {
            view: fg_core::View::Hidden,
            limit: Some(5000),
            ..Default::default()
        };
        let items = st2.lib.list(&f)?;
        let mut on_disk = 0;
        let mut in_gallery = 0;
        for it in &items {
            let p = std::path::Path::new(&it.path);
            if !it.encrypted && p.exists() {
                on_disk += 1;
                // Android's own gallery and photo pickers skip folders with a .nomedia file.
                let nomedia = p
                    .ancestors()
                    .skip(1)
                    .take(6)
                    .any(|d| d.join(".nomedia").exists());
                if !nomedia {
                    in_gallery += 1;
                }
            }
        }
        let shares_ok = true; // share pages never include hidden items (see shares.rs)
        let android = cfg!(target_os = "android");
        Ok::<_, fg_core::Error>(json!({
            "hidden": items.len(),
            "checks": [
                {
                    "name": "Search, Memories, People, Places and Clean up",
                    "ok": true,
                    "detail": "Hidden items never show there."
                },
                {
                    "name": "Share links and Send to apps",
                    "ok": shares_ok,
                    "detail": "Share links never show hidden items, even inside a shared album."
                },
                {
                    "name": "Previews",
                    "ok": true,
                    "detail": if android { "Kept in FluidGallery's private storage, which other apps can't read, and encrypted with the photo." } else { "Kept in FluidGallery's data folder, not in the system thumbnail cache, and encrypted with the photo." }
                },
                {
                    "name": if android { "The system gallery and photo pickers" } else { "Other apps and file managers" },
                    "ok": if android { in_gallery == 0 } else { on_disk == 0 },
                    "count": if android { in_gallery } else { on_disk },
                    "detail": if android {
                        if in_gallery == 0 { "None of your hidden items show there.".to_string() } else { format!("{in_gallery} hidden items are still files in folders that the system gallery and other apps can see. Turn on encryption in Settings › Privacy to lock them away.") }
                    } else if on_disk == 0 { "None of your hidden items are files other apps can open.".to_string() } else { format!("{on_disk} hidden items are still files in your folders, so other apps and file managers can open them. Turn on encryption in Settings › Privacy to lock them away.") }
                },
                {
                    "name": "Backups",
                    "ok": true,
                    "detail": "FluidGallery backups are encrypted before they leave this device, hidden items included."
                }
            ]
        }))
    })
    .await
    .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))??;
    Ok(Json(v))
}
