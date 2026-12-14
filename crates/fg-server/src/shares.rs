//! Share an album with people who don't have FluidGallery: a link to a plain web page served by
//! this server. The page needs no sign-in, so a link only shows the one album it was made for,
//! never hidden or deleted items, and stops working when it expires or sharing is turned off.
//!
//! Links are only useful where other people can reach this server (a home server or a server
//! behind a domain). The desktop and phone apps listen on this device only.

use crate::api::{bad, ApiError, R};
use crate::auth::{eq, hash_secret, token};
use crate::App;
use axum::extract::{Path, Query, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::Mutex;

const KEY: &str = "shares";
static LOCK: Mutex<()> = Mutex::new(());

#[derive(Clone, Serialize, Deserialize)]
pub struct Share {
    pub token: String,
    pub album: i64,
    /// "view" or "download".
    pub perm: String,
    /// Unix seconds; None never expires.
    pub expires: Option<i64>,
    /// Keyed hash of the password, if one is needed.
    pub pass: Option<String>,
    /// Remove location, camera and dates from downloads.
    pub strip: bool,
    pub created: i64,
}

impl Share {
    fn public(&self) -> Value {
        json!({
            "token": self.token,
            "album": self.album,
            "perm": self.perm,
            "expires": self.expires,
            "password": self.pass.is_some(),
            "strip": self.strip,
            "created": self.created,
        })
    }
    fn live(&self) -> bool {
        self.expires.is_none_or(|e| e > now())
    }
    /// What a visitor's cookie holds once they've typed the password.
    fn access(&self) -> Option<String> {
        self.pass
            .as_ref()
            .map(|p| hash_secret(&self.token, &format!("access:{p}")))
    }
}

fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn load(st: &App) -> Vec<Share> {
    st.lib
        .setting(KEY)
        .ok()
        .flatten()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save(st: &App, v: &[Share]) -> fg_core::Result<()> {
    st.lib
        .set_setting(KEY, &serde_json::to_string(v).expect("json"))
}

fn internal<E: std::fmt::Display>(e: E) -> ApiError {
    ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string())
}

/// The signed-in owner's side, under /api.
pub fn router() -> Router<App> {
    Router::new().route(
        "/api/albums/{id}/share",
        get(get_share).put(put_share).delete(stop_share),
    )
}

/// The public pages. Merged outside the sign-in guard.
pub fn public(st: App) -> Router {
    Router::new()
        .route("/s/{token}", get(page).post(page_pass))
        .route("/s/{token}/t/{id}", get(pub_thumb))
        .route("/s/{token}/f/{id}", get(pub_file))
        .with_state(st)
}

async fn get_share(State(st): State<App>, Path(id): Path<i64>) -> R<Json<Value>> {
    let s = load(&st).into_iter().find(|s| s.album == id && s.live());
    Ok(Json(s.map(|s| s.public()).unwrap_or(Value::Null)))
}

#[derive(Deserialize)]
struct ShareBody {
    perm: Option<String>,
    /// Days until the link stops working; 0 or missing means never.
    days: Option<i64>,
    /// Some("") removes the password; None keeps the current one.
    password: Option<String>,
    strip: Option<bool>,
}

async fn put_share(
    State(st): State<App>,
    Path(id): Path<i64>,
    Json(b): Json<ShareBody>,
) -> R<Json<Value>> {
    let st2 = st.clone();
    tokio::task::spawn_blocking(move || st2.lib.album(id))
        .await
        .map_err(internal)??;
    let perm = b.perm.unwrap_or_else(|| "view".into());
    if perm != "view" && perm != "download" {
        return Err(bad("perm is view or download"));
    }
    let _g = LOCK.lock().unwrap();
    let mut all = load(&st);
    all.retain(|s| s.live());
    let i = match all.iter().position(|s| s.album == id) {
        Some(i) => i,
        None => {
            all.push(Share {
                token: token()[..24].to_string(),
                album: id,
                perm: perm.clone(),
                expires: None,
                pass: None,
                strip: true,
                created: now(),
            });
            all.len() - 1
        }
    };
    let s = &mut all[i];
    s.perm = perm;
    if let Some(d) = b.days {
        s.expires = (d > 0).then(|| now() + d.min(3650) * 86400);
    }
    if let Some(p) = b.password {
        s.pass = (!p.is_empty()).then(|| hash_secret(&s.token, &p));
    }
    if let Some(x) = b.strip {
        s.strip = x;
    }
    let out = s.public();
    save(&st, &all)?;
    Ok(Json(out))
}

async fn stop_share(State(st): State<App>, Path(id): Path<i64>) -> R<Json<Value>> {
    let _g = LOCK.lock().unwrap();
    let mut all = load(&st);
    all.retain(|s| s.album != id && s.live());
    save(&st, &all)?;
    Ok(Json(json!({ "ok": true })))
}

// ---------- public pages ----------

fn find(st: &App, t: &str) -> Option<Share> {
    // Offline mode pauses every link; they work again when it's turned off.
    if crate::offline() {
        return None;
    }
    load(st).into_iter().find(|s| eq(&s.token, t) && s.live())
}

fn cookie_name(s: &Share) -> String {
    format!("fgsh_{}", &s.token[..8])
}

fn allowed(s: &Share, h: &HeaderMap) -> bool {
    let Some(want) = s.access() else {
        return true;
    };
    let name = cookie_name(s);
    h.get_all(header::COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(';'))
        .map(str::trim)
        .filter_map(|c| {
            c.strip_prefix(name.as_str())
                .and_then(|r| r.strip_prefix('='))
        })
        .any(|v| eq(v, &want))
}

fn esc(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

const STYLE: &str = "body{margin:0;font:15px/1.45 system-ui,sans-serif;background:#111;color:#eee}\
header{padding:22px 20px 8px}h1{margin:0;font-size:22px}small{color:#aaa}\
.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:4px;padding:12px}\
.g a{display:block;aspect-ratio:1;background:#222;overflow:hidden;border-radius:6px}\
.g img{width:100%;height:100%;object-fit:cover;display:block}\
form{max-width:320px;margin:18vh auto;padding:20px;display:grid;gap:10px}\
input,button{font:inherit;padding:10px 12px;border-radius:10px;border:1px solid #444;background:#1c1c1c;color:#eee}\
button{background:#3b82f6;border:0;color:#fff}.bad{color:#f87171}footer{padding:16px 20px;color:#888;font-size:13px}";

fn html(status: StatusCode, title: &str, body: &str) -> Response {
    let doc = format!(
        "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"robots\" content=\"noindex\"><title>{}</title><style>{STYLE}</style></head><body>{body}</body></html>",
        esc(title)
    );
    let mut r = (status, doc).into_response();
    let h = r.headers_mut();
    h.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("text/html; charset=utf-8"),
    );
    crate::web::security_headers(h);
    // The page has no script; its one style block is inline.
    h.insert(
        "content-security-policy",
        HeaderValue::from_static("default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"),
    );
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    r
}

fn gone() -> Response {
    html(
        StatusCode::NOT_FOUND,
        "Link not available",
        "<form><h1>This link doesn’t work any more</h1><small>It may have expired, or the person who shared it turned it off.</small></form>",
    )
}

fn pass_form(bad: bool) -> Response {
    html(
        StatusCode::OK,
        "Password needed",
        &format!(
            "<form method=\"post\"><h1>Password needed</h1><small>Type the password you were given with this link.</small><input type=\"password\" name=\"password\" autofocus autocomplete=\"off\" aria-label=\"Password\">{}<button>Open</button></form>",
            if bad { "<span class=\"bad\">That password isn’t right.</span>" } else { "" }
        ),
    )
}

async fn shared_items(st: &App, s: &Share) -> R<(String, Vec<fg_core::Item>)> {
    let st2 = st.clone();
    let album = s.album;
    tokio::task::spawn_blocking(move || {
        let a = st2.lib.album(album)?;
        let mut out = Vec::new();
        let mut off = 0;
        loop {
            let f = fg_core::Filter {
                album: Some(album),
                limit: Some(5000),
                offset: Some(off),
                ..Default::default()
            };
            let page = st2.lib.list(&f)?;
            let n = page.len() as i64;
            out.extend(
                page.into_iter()
                    .filter(|i| !i.hidden && i.deleted.is_none()),
            );
            if n < 5000 {
                break;
            }
            off += n;
        }
        Ok::<_, fg_core::Error>((a.name, out))
    })
    .await
    .map_err(internal)?
    .map_err(Into::into)
}

async fn page(State(st): State<App>, h: HeaderMap, Path(t): Path<String>) -> Response {
    let Some(s) = find(&st, &t) else {
        return gone();
    };
    if !allowed(&s, &h) {
        return pass_form(false);
    }
    let Ok((name, items)) = shared_items(&st, &s).await else {
        return gone();
    };
    let tok = esc(&s.token);
    let mut grid = String::new();
    for it in &items {
        let target = if s.perm == "download" {
            format!("/s/{tok}/f/{}", it.id)
        } else {
            format!("/s/{tok}/t/{}?s=1600", it.id)
        };
        grid.push_str(&format!(
            "<a href=\"{target}\" title=\"{}\"><img src=\"/s/{tok}/t/{}\" alt=\"\" loading=\"lazy\"></a>",
            esc(&it.name),
            it.id
        ));
    }
    let n = items.len();
    let what = if n == 1 { "item" } else { "items" };
    let exp = s
        .expires
        .map(|e| {
            let days = ((e - now()) / 86400).max(0);
            format!(
                " · link works for {days} more day{}",
                if days == 1 { "" } else { "s" }
            )
        })
        .unwrap_or_default();
    let dl = if s.perm == "download" {
        " · tap a photo to download it"
    } else {
        ""
    };
    html(
        StatusCode::OK,
        &name,
        &format!(
            "<header><h1>{}</h1><small>{n} {what}{dl}{exp}</small></header><div class=\"g\">{grid}</div><footer>Shared with FluidGallery</footer>",
            esc(&name)
        ),
    )
}

fn form_value(body: &str, key: &str) -> Option<String> {
    body.split('&').find_map(|kv| {
        let (k, v) = kv.split_once('=')?;
        (k == key).then(|| decode(v))
    })
}

fn decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'+' => out.push(b' '),
            b'%' if i + 2 < b.len() => {
                match u8::from_str_radix(std::str::from_utf8(&b[i + 1..i + 3]).unwrap_or(""), 16) {
                    Ok(x) => {
                        out.push(x);
                        i += 2;
                    }
                    Err(_) => out.push(b'%'),
                }
            }
            c => out.push(c),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

async fn page_pass(
    State(st): State<App>,
    h: HeaderMap,
    Path(t): Path<String>,
    body: String,
) -> Response {
    let Some(s) = find(&st, &t) else {
        return gone();
    };
    let Some(stored) = s.pass.clone() else {
        return page(State(st), h, Path(t)).await;
    };
    // Same growing wait after wrong tries as the hidden-items lock.
    let wait = st.throttle.wait_left("share");
    if wait > 0 {
        return html(
            StatusCode::TOO_MANY_REQUESTS,
            "Wait a moment",
            &format!(
                "<form><h1>Too many tries</h1><small>Try again in {wait} seconds.</small></form>"
            ),
        );
    }
    let typed = form_value(&body, "password").unwrap_or_default();
    if !eq(&hash_secret(&s.token, &typed), &stored) {
        st.throttle.fail("share", &crate::auth::Policy::default());
        return pass_form(true);
    }
    st.throttle.ok("share");
    let mut r = (StatusCode::SEE_OTHER, "").into_response();
    let h = r.headers_mut();
    h.insert(
        header::LOCATION,
        HeaderValue::from_str(&format!("/s/{}", s.token)).expect("token is ascii"),
    );
    let c = format!(
        "{}={}; Path=/s/{}; HttpOnly; SameSite=Lax; Max-Age=86400",
        cookie_name(&s),
        s.access().unwrap_or_default(),
        s.token
    );
    h.insert(
        header::SET_COOKIE,
        HeaderValue::from_str(&c).expect("cookie is ascii"),
    );
    r
}

/// The item, if this link shows it.
async fn shared_item(
    st: &App,
    h: &HeaderMap,
    t: &str,
    id: i64,
) -> Result<(Share, fg_core::Item), StatusCode> {
    let s = find(st, t).ok_or(StatusCode::NOT_FOUND)?;
    if !allowed(&s, h) {
        return Err(StatusCode::FORBIDDEN);
    }
    let st2 = st.clone();
    let album = s.album;
    let r = tokio::task::spawn_blocking(move || {
        let it = st2.lib.item(id)?;
        let inside = st2.lib.albums_of(id)?.contains(&album);
        Ok::<_, fg_core::Error>((it, inside))
    })
    .await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    match r {
        Ok((it, true)) if !it.hidden && it.deleted.is_none() => Ok((s, it)),
        _ => Err(StatusCode::NOT_FOUND),
    }
}

#[derive(Deserialize)]
struct ThumbQ {
    s: Option<u32>,
}

async fn pub_thumb(
    State(st): State<App>,
    h: HeaderMap,
    Path((t, id)): Path<(String, i64)>,
    Query(q): Query<ThumbQ>,
) -> Response {
    let (_, it) = match shared_item(&st, &h, &t, id).await {
        Ok(x) => x,
        Err(c) => return c.into_response(),
    };
    let size =
        q.s.map(|s| {
            if s > 600 {
                fg_core::thumb::LARGE
            } else {
                fg_core::thumb::SMALL
            }
        })
        .unwrap_or(fg_core::thumb::SMALL);
    let st2 = st.clone();
    let p = tokio::task::spawn_blocking(move || fg_core::thumb::get(&st2.lib, &it, size)).await;
    let Ok(Ok(p)) = p else {
        return StatusCode::NOT_FOUND.into_response();
    };
    match tokio::fs::read(&p).await {
        // Previews never carry the photo's details, so they're safe to show as they are.
        Ok(d) => (
            [
                (header::CONTENT_TYPE, "image/jpeg"),
                (header::CACHE_CONTROL, "private, max-age=3600"),
            ],
            d,
        )
            .into_response(),
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

async fn pub_file(
    State(st): State<App>,
    h: HeaderMap,
    Path((t, id)): Path<(String, i64)>,
) -> Response {
    let (s, it) = match shared_item(&st, &h, &t, id).await {
        Ok(x) => x,
        Err(c) => return c.into_response(),
    };
    if s.perm != "download" || it.missing {
        return StatusCode::FORBIDDEN.into_response();
    }
    let Ok(data) = tokio::fs::read(&it.path).await else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let data = if s.strip {
        let out = if it.kind == "video" {
            crate::api::strip_video(&st, &it.path, data, it.mime.clone())
                .await
                .ok()
        } else {
            let mime = it.mime.clone();
            tokio::task::spawn_blocking(move || {
                fg_core::meta::strip(&data, &mime, fg_core::meta::StripOptions::SAFE)
            })
            .await
            .ok()
            .flatten()
        };
        match out {
            Some(d) => d,
            // Never hand out a file that still has its location in it.
            None => return StatusCode::FORBIDDEN.into_response(),
        }
    } else {
        data
    };
    let mut r = (StatusCode::OK, data).into_response();
    let hd = r.headers_mut();
    hd.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_str(&it.mime)
            .unwrap_or(HeaderValue::from_static("application/octet-stream")),
    );
    if let Ok(v) = HeaderValue::from_str(&crate::api::disposition(&it.name)) {
        hd.insert(header::CONTENT_DISPOSITION, v);
    }
    hd.insert(
        "x-content-type-options",
        HeaderValue::from_static("nosniff"),
    );
    r
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_password_form() {
        assert_eq!(
            form_value("password=a%20b+c%26", "password").as_deref(),
            Some("a b c&")
        );
        assert_eq!(
            form_value("x=1&password=%E2%9C%93", "password").as_deref(),
            Some("✓")
        );
        assert_eq!(form_value("x=1", "password"), None);
        assert_eq!(decode("100%"), "100%");
        assert_eq!(decode("%zz"), "%zz");
    }

    #[test]
    fn escapes_names() {
        assert_eq!(esc("<a href=\"x\">&"), "&lt;a href=&quot;x&quot;&gt;&amp;");
    }
}
