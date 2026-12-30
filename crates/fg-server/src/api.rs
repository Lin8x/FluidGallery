//! The JSON API under /api.

use crate::{auth, web, App};
use axum::body::{Body, Bytes};
use axum::extract::{Path, Query, Request, State};
use axum::http::{header, HeaderMap, HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use fg_core::{Filter, ItemPatch, View};
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::atomic::Ordering;
use tower::ServiceExt;

pub struct ApiError(pub StatusCode, pub String);

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

impl From<fg_core::Error> for ApiError {
    fn from(e: fg_core::Error) -> Self {
        match e {
            fg_core::Error::NotFound => ApiError(StatusCode::NOT_FOUND, "not found".into()),
            fg_core::Error::Invalid(m) => ApiError(StatusCode::BAD_REQUEST, m),
            fg_core::Error::Io(e) if e.kind() == std::io::ErrorKind::NotFound => {
                ApiError(StatusCode::NOT_FOUND, "file not found".into())
            }
            e => ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
        }
    }
}

pub(crate) fn bad(m: &str) -> ApiError {
    ApiError(StatusCode::BAD_REQUEST, m.into())
}

pub(crate) type R<T> = Result<T, ApiError>;

/// Runs catalog work off the async threads.
async fn blocking<T: Send + 'static>(
    st: &App,
    f: impl FnOnce(&fg_core::Library) -> fg_core::Result<T> + Send + 'static,
) -> R<T> {
    let st = st.clone();
    tokio::task::spawn_blocking(move || f(&st.lib))
        .await
        .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
        .map_err(Into::into)
}

pub fn router(st: App) -> Router {
    let api = Router::new()
        .route("/api/status", get(status))
        .route("/api/login", post(login))
        .route("/api/logout", post(logout))
        .route("/api/key", get(key_login))
        .route("/api/items", get(list).patch(patch))
        .route("/api/index", get(index))
        .route("/api/items/trash", post(trash))
        .route("/api/items/restore", post(restore))
        .route("/api/items/purge", post(purge))
        .route("/api/items/{id}", get(item))
        .route("/api/open", post(open_path))
        .route("/api/open/done", post(open_done))
        .route("/api/items/{id}/thumb", get(thumb).post(put_thumb))
        .route("/api/previews/wanted", get(previews_wanted))
        .route("/api/written", post(written))
        .route("/api/shown", get(shown))
        .route("/api/items/{id}/file", get(file))
        .route("/api/timeline", get(timeline))
        .route("/api/places", get(places))
        .route("/api/cameras", get(cameras))
        .route("/api/cleanup", get(cleanup))
        .route("/api/cleanup/{kind}", get(cleanup_list))
        .route("/api/albums", get(albums).post(create_album))
        .route("/api/albums/merge", post(merge_albums))
        .route(
            "/api/albums/{id}",
            get(album).patch(update_album).delete(delete_album),
        )
        .route(
            "/api/albums/{id}/items",
            post(album_add).delete(album_remove),
        )
        .route(
            "/api/folders",
            get(folders).post(add_folder).delete(remove_folder),
        )
        .route("/api/folders/detect", get(detect_folders))
        .route("/api/folders/browse", get(browse_folders))
        .route(
            "/api/folders/hidden",
            get(hidden_folders).post(hide_folder).delete(show_folder),
        )
        .route("/api/folders/report", get(folder_report))
        .route("/api/scan", post(scan))
        .route("/api/scan/paths", post(scan_paths))
        .route("/api/changes", get(changes))
        .route(
            "/api/settings",
            get(settings).put(put_settings).delete(reset_settings),
        )
        .route("/api/lock", get(lock_state).put(lock_set))
        .route("/api/lock/unlock", post(lock_unlock))
        .route("/api/lock/lock", post(lock_lock))
        .layer(axum::extract::DefaultBodyLimit::max(8 * 1024 * 1024));
    #[cfg(feature = "ai")]
    let api = api.merge(crate::ai::router());
    let api = api.merge(crate::vault::router());
    api.merge(crate::backups::router())
        .merge(crate::edits::router())
        .merge(crate::links::router())
        .merge(crate::shares::router())
        .merge(crate::applock::router())
        .merge(crate::updates::router())
        .layer(middleware::from_fn_with_state(st.clone(), guard))
        .with_state(st)
}

fn cookie<'a>(h: &'a HeaderMap, name: &str) -> Option<&'a str> {
    h.get_all(header::COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(';'))
        .map(str::trim)
        .find_map(|c| c.strip_prefix(name).and_then(|r| r.strip_prefix('=')))
}

fn session_ok(st: &App, h: &HeaderMap) -> bool {
    if st.cfg.password.is_none() {
        return true;
    }
    let bearer = h
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "));
    bearer
        .or_else(|| cookie(h, "fg_s"))
        .map(|t| st.sessions.valid(t))
        .unwrap_or(false)
}

pub(crate) async fn visible(st: &App, h: &HeaderMap, id: i64) -> R<fg_core::Item> {
    visible_item(st, h, id).await
}

pub(crate) fn unlocked(st: &App, h: &HeaderMap) -> bool {
    if st.lib.setting("lock_hash").ok().flatten().is_none() {
        return true; // no lock set: hidden is just out of the way, not locked
    }
    h.get("x-fg-unlock")
        .and_then(|v| v.to_str().ok())
        .or_else(|| cookie(h, "fg_u"))
        .map(|t| st.unlocks.valid(t))
        .unwrap_or(false)
}

/// Sign-in check for every API call, plus security headers on every API answer.
async fn guard(State(st): State<App>, req: Request, next: Next) -> Response {
    let p = req.uri().path();
    let open = p == "/api/login"
        || p == "/api/status"
        || p == "/api/key"
        || crate::links::is_device_route(p);
    let access = if open || session_ok(&st, req.headers()) {
        crate::applock::access(&st, req.headers())
    } else {
        crate::applock::Access::Full
    };
    let mut r =
        if access == crate::applock::Access::Locked && !crate::applock::open_when_locked(p) {
            ApiError(StatusCode::LOCKED, "app locked".into()).into_response()
        } else if access == crate::applock::Access::Decoy
            && !crate::applock::decoy_allows(req.method(), p)
        {
            match crate::applock::decoy_empty(p).filter(|_| req.method() == Method::GET) {
                Some(v) => Json(v).into_response(),
                None => ApiError(StatusCode::FORBIDDEN, "not available right now".into())
                    .into_response(),
            }
        } else if crate::offline() && crate::links::is_device_route(p) {
            ApiError(StatusCode::SERVICE_UNAVAILABLE, crate::OFFLINE_MSG.into()).into_response()
        } else if open || session_ok(&st, req.headers()) {
            next.run(req).await
        } else {
            ApiError(StatusCode::UNAUTHORIZED, "sign in first".into()).into_response()
        };
    web::security_headers(r.headers_mut());
    r.headers_mut()
        .entry(header::CACHE_CONTROL)
        .or_insert(HeaderValue::from_static("no-store"));
    r
}

fn secure_cookie(h: &HeaderMap) -> &'static str {
    let https = h.get("x-forwarded-proto").and_then(|v| v.to_str().ok()) == Some("https");
    if https {
        "; Secure"
    } else {
        ""
    }
}

// ---------- status and sign-in ----------

async fn status(State(st): State<App>, h: HeaderMap) -> R<Json<Value>> {
    let signed_in = session_ok(&st, &h);
    let mut v = json!({
        "app": "FluidGallery",
        "version": env!("CARGO_PKG_VERSION"),
        "auth": st.cfg.password.is_some(),
        "signedIn": signed_in,
    });
    let access = crate::applock::access(&st, &h);
    v["appLock"] = json!(crate::applock::app_lock_on(&st));
    v["appLocked"] = json!(signed_in && access == crate::applock::Access::Locked);
    if signed_in && access == crate::applock::Access::Locked {
        return Ok(Json(v));
    }
    let decoy = access == crate::applock::Access::Decoy;
    if signed_in {
        let stats = if decoy {
            blocking(&st, |l| l.decoy_stats()).await?
        } else {
            blocking(&st, |l| l.stats()).await?
        };
        let folders = if decoy {
            Vec::new()
        } else {
            blocking(&st, |l| l.folders()).await?
        };
        v["stats"] = json!(stats);
        v["folders"] = json!(folders);
        v["scanning"] = json!(st.scanning.load(Ordering::Relaxed));
        v["lastScan"] = json!(*st.last_scan.lock().unwrap());
        v["ffmpeg"] = json!(fg_core::thumb::ffmpeg_available());
        v["readOnly"] = json!(st.cfg.read_only);
        v["ai"] = json!(false);
        #[cfg(feature = "ai")]
        {
            v["ai"] = json!(crate::ai::helper().is_some());
            v["aiOn"] = json!(crate::ai::on(&st));
        }
        v["encrypted"] = json!(st.lib.vault_on());
        v["lockSet"] = json!(st.lib.setting("lock_hash")?.is_some());
        v["unlocked"] = json!(!decoy && unlocked(&st, &h));
    }
    Ok(Json(v))
}

#[derive(Deserialize)]
struct Login {
    password: String,
}

async fn login(State(st): State<App>, h: HeaderMap, Json(b): Json<Login>) -> R<Response> {
    let Some(pw) = &st.cfg.password else {
        return Ok(Json(json!({ "ok": true })).into_response());
    };
    let wait = st.throttle.wait_left("login");
    if wait > 0 {
        return Err(ApiError(
            StatusCode::TOO_MANY_REQUESTS,
            format!("wait {wait} seconds"),
        ));
    }
    if !auth::eq(
        &auth::hash_secret(&st.salt, &b.password),
        &auth::hash_secret(&st.salt, pw),
    ) {
        let (n, w) = st.throttle.fail(
            "login",
            &auth::Policy {
                free: 5,
                base: 5,
                mult: 2,
                max: 900,
            },
        );
        return Err(ApiError(
            StatusCode::UNAUTHORIZED,
            if w > 0 {
                format!("wrong password ({n} tries), wait {w} seconds")
            } else {
                "wrong password".into()
            },
        ));
    }
    st.throttle.ok("login");
    let t = st.sessions.create();
    let mut r = Json(json!({ "ok": true, "token": t })).into_response();
    let c = format!(
        "fg_s={t}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000{}",
        secure_cookie(&h)
    );
    r.headers_mut().insert(
        header::SET_COOKIE,
        HeaderValue::from_str(&c).map_err(|_| bad("cookie"))?,
    );
    Ok(r)
}

#[derive(Deserialize)]
struct KeyQ {
    k: String,
}

/// The desktop app opens /api/key?k=<per-launch key> once; this signs the window in and
/// sends it to the app. Off unless the embedding app turns it on.
async fn key_login(State(st): State<App>, Query(q): Query<KeyQ>) -> R<Response> {
    let ok = st.cfg.key_login
        && st
            .cfg
            .password
            .as_deref()
            .map(|p| {
                auth::eq(
                    &auth::hash_secret(&st.salt, &q.k),
                    &auth::hash_secret(&st.salt, p),
                )
            })
            .unwrap_or(false);
    if !ok {
        return Err(ApiError(StatusCode::UNAUTHORIZED, "invalid key".into()));
    }
    let t = st.sessions.create();
    let mut r = (StatusCode::SEE_OTHER, [(header::LOCATION, "/")]).into_response();
    let c = format!("fg_s={t}; Path=/; HttpOnly; SameSite=Strict");
    r.headers_mut().insert(
        header::SET_COOKIE,
        HeaderValue::from_str(&c).map_err(|_| bad("cookie"))?,
    );
    Ok(r)
}

async fn logout(State(st): State<App>, h: HeaderMap) -> Response {
    if let Some(t) = cookie(&h, "fg_s") {
        st.sessions.remove(t);
    }
    let mut r = Json(json!({ "ok": true })).into_response();
    r.headers_mut().insert(
        header::SET_COOKIE,
        HeaderValue::from_static("fg_s=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0"),
    );
    r
}

// ---------- items ----------

#[derive(Deserialize, Default)]
struct ListQ {
    view: Option<View>,
    album: Option<i64>,
    person: Option<i64>,
    q: Option<String>,
    from: Option<i64>,
    to: Option<i64>,
    camera: Option<String>,
    bbox: Option<String>,
    limit: Option<i64>,
    offset: Option<i64>,
    sort: Option<String>,
    folder: Option<String>,
    scale: Option<String>,
    cell: Option<f64>,
    /// Item ids, separated by commas.
    ids: Option<String>,
}

impl ListQ {
    fn filter(&self) -> R<Filter> {
        let bbox = match &self.bbox {
            Some(b) => {
                let v: Vec<f64> = b.split(',').filter_map(|x| x.trim().parse().ok()).collect();
                if v.len() != 4 {
                    return Err(bad("bbox is south,west,north,east"));
                }
                Some([v[0], v[1], v[2], v[3]])
            }
            None => None,
        };
        let ids = match &self.ids {
            Some(s) => {
                let v: Vec<i64> = s.split(',').filter_map(|x| x.trim().parse().ok()).collect();
                if v.len() > 1000 {
                    return Err(bad("at most 1000 ids at a time"));
                }
                Some(v)
            }
            None => None,
        };
        Ok(Filter {
            view: self.view.unwrap_or_default(),
            album: self.album,
            person: self.person,
            q: self.q.clone(),
            from: self.from,
            to: self.to,
            camera: self.camera.clone(),
            bbox,
            limit: self.limit.map(|n| n.min(5000)),
            offset: self.offset,
            sort: self.sort.clone(),
            folder: self.folder.clone(),
            ids,
            hidden_folders: false,
            decoy: false,
        })
    }
}

pub(crate) fn need_unlocked(st: &App, h: &HeaderMap) -> R<()> {
    need_unlock(st, h, View::Hidden)
}

fn need_unlock(st: &App, h: &HeaderMap, view: View) -> R<()> {
    if view == View::Hidden && !unlocked(st, h) {
        return Err(ApiError(StatusCode::FORBIDDEN, "locked".into()));
    }
    Ok(())
}

async fn list(State(st): State<App>, h: HeaderMap, Query(q): Query<ListQ>) -> R<Json<Value>> {
    let mut f = q.filter()?;
    f.decoy = crate::applock::access(&st, &h) == crate::applock::Access::Decoy;
    need_unlock(&st, &h, f.view)?;
    let f2 = f.clone();
    let total = blocking(&st, move |l| l.count(&f2)).await?;
    let items = blocking(&st, move |l| {
        let mut v = l.list(&f)?;
        if f.view == View::Hidden {
            v.iter_mut().for_each(|it| l.vault_reveal(it));
        }
        Ok(v)
    })
    .await?;
    Ok(Json(json!({ "total": total, "items": items })))
}

/// Every item of a view in order, in the short form the grid lays itself out from (see
/// `Library::index`). The page gets the rest for the photos it needs with `/api/items?ids=`.
async fn index(State(st): State<App>, h: HeaderMap, Query(q): Query<ListQ>) -> R<Json<Value>> {
    let mut f = q.filter()?;
    f.decoy = crate::applock::access(&st, &h) == crate::applock::Access::Decoy;
    need_unlock(&st, &h, f.view)?;
    let rows = blocking(&st, move |l| l.index(&f)).await?;
    Ok(Json(json!({ "rows": rows })))
}

async fn timeline(State(st): State<App>, h: HeaderMap, Query(q): Query<ListQ>) -> R<Json<Value>> {
    let mut f = q.filter()?;
    f.decoy = crate::applock::access(&st, &h) == crate::applock::Access::Decoy;
    need_unlock(&st, &h, f.view)?;
    let scale = q.scale.clone().unwrap_or_else(|| "month".into());
    Ok(Json(json!(
        blocking(&st, move |l| l.timeline(&f, &scale, 0)).await?
    )))
}

async fn places(State(st): State<App>, Query(q): Query<ListQ>) -> R<Json<Value>> {
    let cell = q.cell.unwrap_or(0.05);
    Ok(Json(json!(blocking(&st, move |l| l.places(cell)).await?)))
}

async fn cameras(State(st): State<App>) -> R<Json<Value>> {
    let v = blocking(&st, |l| l.cameras()).await?;
    Ok(Json(json!(v
        .into_iter()
        .map(|(name, count)| json!({ "name": name, "count": count }))
        .collect::<Vec<_>>())))
}

/// Loads an item and refuses hidden ones unless unlocked.
async fn visible_item(st: &App, h: &HeaderMap, id: i64) -> R<fg_core::Item> {
    let it = blocking(st, move |l| l.item(id)).await?;
    if crate::applock::access(st, h) == crate::applock::Access::Decoy
        && !blocking(st, move |l| l.in_decoy(id)).await?
    {
        return Err(ApiError(StatusCode::NOT_FOUND, "not found".into()));
    }
    if it.hidden && !unlocked(st, h) {
        return Err(ApiError(StatusCode::FORBIDDEN, "locked".into()));
    }
    Ok(it)
}

async fn item(State(st): State<App>, h: HeaderMap, Path(id): Path<i64>) -> R<Json<Value>> {
    let mut it = visible_item(&st, &h, id).await?;
    let p = it.path.clone();
    let tags = if it.missing {
        vec![]
    } else if it.encrypted {
        let r = it.clone();
        it = blocking(&st, move |l| {
            l.vault_reveal(&mut it);
            Ok(it)
        })
        .await?;
        blocking(&st, move |l| {
            Ok(l.vault_reader(&r)
                .map(fg_core::meta::all_tags_in)
                .unwrap_or_default())
        })
        .await?
    } else {
        tokio::task::spawn_blocking(move || fg_core::meta::all_tags(std::path::Path::new(&p)))
            .await
            .unwrap_or_default()
    };
    let albums = blocking(&st, move |l| l.albums_of(id)).await?;
    let edit = blocking(&st, move |l| l.edit_info(id)).await?;
    Ok(Json(
        json!({ "item": it, "tags": tags, "albums": albums, "edit": edit }),
    ))
}

#[derive(Deserialize)]
struct OpenB {
    path: String,
    /// Shared with FluidGallery to add it, and not just opened.
    #[serde(default)]
    add: bool,
}

/// The desktop and Android apps only: opens a photo or video another app handed over ("Open
/// with", "Edit with", Share). Finds the file's item, adding the file to the catalog first
/// when it isn't in it yet (out of sight, see `fg_core::opened`), so the viewer and the editors can work on it like any other.
/// A server reached over the network never reads a path it's given.
async fn open_path(State(st): State<App>, h: HeaderMap, Json(b): Json<OpenB>) -> R<Json<Value>> {
    if !st.cfg.key_login {
        return Err(ApiError(StatusCode::NOT_FOUND, "not found".into()));
    }
    if st.cfg.read_only {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "this server is read-only".into(),
        ));
    }
    let path = std::path::PathBuf::from(&b.path);
    if !path.is_absolute() {
        return Err(bad("path must be absolute"));
    }
    let id = blocking(&st, move |l| {
        if b.add {
            l.index_path(&path)
        } else {
            l.open_file(&path)
        }
    })
    .await?;
    let it = visible_item(&st, &h, id).await?;
    Ok(Json(json!({ "item": it })))
}

#[derive(Deserialize)]
struct OpenDoneB {
    ids: Vec<i64>,
    /// Those whose edit was written back to the other app.
    #[serde(default)]
    saved_back: Vec<i64>,
}

/// The files from `open_path` were closed: they leave the catalog again, unless something was
/// done to them that's worth keeping.
async fn open_done(State(st): State<App>, Json(b): Json<OpenDoneB>) -> R<Json<Value>> {
    if !st.cfg.key_login {
        return Err(ApiError(StatusCode::NOT_FOUND, "not found".into()));
    }
    let n = blocking(&st, move |l| l.close_opened(Some(&b.ids), &b.saved_back)).await?;
    Ok(Json(json!({ "removed": n })))
}

#[derive(Deserialize)]
struct ThumbQ {
    s: Option<u32>,
}

async fn thumb(
    State(st): State<App>,
    h: HeaderMap,
    Path(id): Path<i64>,
    Query(q): Query<ThumbQ>,
) -> R<Response> {
    let it = visible_item(&st, &h, id).await?;
    let size = q.s.unwrap_or(fg_core::thumb::SMALL);
    // A preview that has to be made waits for a free core. One the page stopped waiting for
    // (it scrolled past) never starts, so the photos on screen now come first, and the
    // background work steps aside meanwhile.
    let hidden = it.hidden;
    let cached = fg_core::thumb::path(&st.lib, id, fg_core::thumb::size_for(size));
    let _turn = if tokio::fs::try_exists(&cached).await.unwrap_or(false) {
        None
    } else {
        let busy = Busy::new(&st);
        Some((busy, st.thumb_slots.acquire().await.ok()))
    };
    let st2 = st.clone();
    let res = tokio::task::spawn_blocking(move || fg_core::thumb::bytes(&st2.lib, &it, size))
        .await
        .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    match res {
        Ok(data) => Ok((
            [
                (header::CONTENT_TYPE, "image/jpeg"),
                (
                    header::CACHE_CONTROL,
                    keep(hidden, "private, max-age=86400"),
                ),
            ],
            data,
        )
            .into_response()),
        // The browser can make this one (a video frame or a format only it can decode).
        Err(fg_core::Error::Invalid(m)) if m == "needs-client" => {
            Err(ApiError(StatusCode::NOT_FOUND, "needs-client".into()))
        }
        Err(e) => Err(ApiError(StatusCode::NOT_FOUND, format!("no preview: {e}"))),
    }
}

/// Hidden items never go into the browser's cache, which is on disk and not encrypted.
fn keep(hidden: bool, otherwise: &'static str) -> &'static str {
    if hidden {
        "no-store"
    } else {
        otherwise
    }
}

/// Counts the previews the screen is waiting for, for as long as it's kept.
struct Busy(App);

impl Busy {
    fn new(st: &App) -> Self {
        st.thumbs_wanted.fetch_add(1, Ordering::SeqCst);
        Self(st.clone())
    }
}

impl Drop for Busy {
    fn drop(&mut self) {
        self.0.thumbs_wanted.fetch_sub(1, Ordering::SeqCst);
    }
}

#[derive(Deserialize)]
struct WantedQ {
    limit: Option<i64>,
}

/// Items whose grid preview only the app can make (videos without FFmpeg, HEIC and other
/// formats the decoder here doesn't read), newest first. The Android app makes them with
/// Android's own decoders in the background and sends them back with POST …/thumb.
async fn previews_wanted(State(st): State<App>, Query(q): Query<WantedQ>) -> R<Json<Value>> {
    let limit = q.limit.unwrap_or(50).clamp(1, 500) as usize;
    let out = blocking(&st, move |l| {
        let ids = l.without_thumbs(limit, &mut Default::default(), &fg_core::thumb::client_only)?;
        Ok(ids
            .into_iter()
            .filter_map(|id| l.item(id).ok())
            .map(|it| json!({ "id": it.id, "path": it.path, "kind": it.kind }))
            .collect::<Vec<_>>())
    })
    .await?;
    Ok(Json(json!(out)))
}

/// The Android app: files written or deleted since it last asked, and every file that isn't
/// hidden. It tells Android about them, so other apps can see them (GalleryActivity.kt). Only
/// for the app's own window: nobody else has a use for this device's paths.
async fn written(State(st): State<App>) -> R<Json<Value>> {
    own_window(&st)?;
    Ok(Json(json!(blocking(&st, |l| l.take_written()).await?)))
}

async fn shown(State(st): State<App>) -> R<Json<Value>> {
    own_window(&st)?;
    Ok(Json(json!(blocking(&st, |l| l.shown_paths()).await?)))
}

fn own_window(st: &App) -> R<()> {
    if st.cfg.key_login {
        Ok(())
    } else {
        Err(ApiError(StatusCode::NOT_FOUND, "not found".into()))
    }
}

async fn put_thumb(
    State(st): State<App>,
    h: HeaderMap,
    Path(id): Path<i64>,
    body: Bytes,
) -> R<Json<Value>> {
    let ct = h
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    if !ct.starts_with("image/") {
        return Err(bad("send an image"));
    }
    visible_item(&st, &h, id).await?;
    if body.len() > 5 * 1024 * 1024 {
        return Err(bad("too large"));
    }
    blocking(&st, move |l| fg_core::thumb::put(l, id, &body)).await?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct FileQ {
    download: Option<u8>,
    strip: Option<u8>,
    original: Option<u8>,
}

pub(crate) fn disposition(name: &str) -> String {
    let ascii: String = name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || ".-_ ".contains(c) {
                c
            } else {
                '_'
            }
        })
        .collect();
    let enc: String = name
        .bytes()
        .map(|b| {
            if b.is_ascii_alphanumeric() || b".-_".contains(&b) {
                (b as char).to_string()
            } else {
                format!("%{b:02X}")
            }
        })
        .collect();
    format!("attachment; filename=\"{ascii}\"; filename*=UTF-8''{enc}")
}

async fn file(
    State(st): State<App>,
    h: HeaderMap,
    Path(id): Path<i64>,
    Query(q): Query<FileQ>,
    req: Request,
) -> R<Response> {
    let mut it = visible_item(&st, &h, id).await?;
    if it.missing {
        return Err(ApiError(
            StatusCode::GONE,
            "the original isn't on this device any more".into(),
        ));
    }
    let sealed = it.encrypted.then(|| it.clone());
    if sealed.is_some() {
        // Its real name, for downloads.
        it = blocking(&st, move |l| {
            l.vault_reveal(&mut it);
            Ok(it)
        })
        .await?;
    }
    if q.strip == Some(1) {
        let mime = it.mime.clone();
        // FFmpeg reads a file: a readable copy of an encrypted video, removed when it's done.
        let plain = match &sealed {
            Some(s) if it.kind == "video" => {
                let s = s.clone();
                Some(blocking(&st, move |l| l.vault_plain(&s, false)).await?)
            }
            _ => None,
        };
        let path = plain
            .as_ref()
            .map_or_else(|| it.path.clone(), |p| p.path.to_string_lossy().to_string());
        let data = match sealed.filter(|_| plain.is_none()) {
            Some(s) => blocking(&st, move |l| l.vault_reader(&s)?.all()).await?,
            None => tokio::fs::read(&path)
                .await
                .map_err(|e| ApiError(StatusCode::NOT_FOUND, e.to_string()))?,
        };
        let out = if it.kind == "video" {
            strip_video(&st, &path, data, mime).await?
        } else {
            tokio::task::spawn_blocking(move || {
                fg_core::meta::strip(&data, &mime, fg_core::meta::StripOptions::SAFE)
            })
            .await
            .ok()
            .flatten()
            .ok_or_else(|| {
                bad("this format can't be shared without its details yet; convert it to JPEG first")
            })?
        };
        let mut r = (StatusCode::OK, out).into_response();
        r.headers_mut().insert(
            header::CONTENT_TYPE,
            HeaderValue::from_str(&it.mime)
                .unwrap_or(HeaderValue::from_static("application/octet-stream")),
        );
        r.headers_mut().insert(
            header::CONTENT_DISPOSITION,
            HeaderValue::from_str(&disposition(&it.name)).map_err(|_| bad("name"))?,
        );
        return Ok(r);
    }
    if let Some(s) = sealed {
        let original = q.original == Some(1);
        let r = blocking(&st, move |l| {
            if original {
                l.vault_original(id)
            } else {
                l.vault_reader(&s).map(Some)
            }
        })
        .await?
        .ok_or_else(|| ApiError(StatusCode::NOT_FOUND, "not edited".into()))?;
        let want = h.get(header::RANGE).and_then(|v| v.to_str().ok());
        let mut r = crate::vault::serve(r, &it.mime, want);
        if q.download == Some(1) {
            r.headers_mut().insert(
                header::CONTENT_DISPOSITION,
                HeaderValue::from_str(&disposition(&it.name)).map_err(|_| bad("name"))?,
            );
        }
        r.headers_mut()
            .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
        return Ok(r);
    }
    let path = if q.original == Some(1) {
        blocking(&st, move |l| l.original_path(id))
            .await?
            .ok_or_else(|| ApiError(StatusCode::NOT_FOUND, "not edited".into()))?
            .to_string_lossy()
            .to_string()
    } else {
        it.path.clone()
    };
    let mut r = tower_http::services::ServeFile::new_with_mime(
        &path,
        &it.mime
            .parse()
            .unwrap_or(mime_guess::mime::APPLICATION_OCTET_STREAM),
    )
    .oneshot(req)
    .await
    .unwrap_or_else(|never| match never {})
    .map(Body::new);
    if q.download == Some(1) {
        r.headers_mut().insert(
            header::CONTENT_DISPOSITION,
            HeaderValue::from_str(&disposition(&it.name)).map_err(|_| bad("name"))?,
        );
    }
    r.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static(keep(it.hidden, "private, max-age=3600")),
    );
    Ok(r)
}

/// Removes a video's details with FFmpeg when it's installed, else (as on Android) with the
/// built-in cleaner for MP4, MOV and 3GP.
pub(crate) async fn strip_video(st: &App, path: &str, data: Vec<u8>, mime: String) -> R<Vec<u8>> {
    if !fg_core::thumb::ffmpeg_available() {
        return tokio::task::spawn_blocking(move || {
            fg_core::meta::strip(&data, &mime, fg_core::meta::StripOptions::SAFE)
        })
        .await
        .ok()
        .flatten()
        .ok_or_else(|| {
            bad("this kind of video can't be shared without its details on this device; MP4 and MOV videos can")
        });
    }
    drop(data);
    let ext = std::path::Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("mp4")
        .to_string();
    let tmp = st.cfg.data.join(format!("strip-{}.{ext}", auth::token()));
    let status = tokio::process::Command::new(fg_core::thumb::ffmpeg_bin())
        .args([
            "-v",
            "error",
            "-nostdin",
            "-y",
            "-i",
            path,
            "-map",
            "0",
            "-map_metadata",
            "-1",
            "-map_chapters",
            "-1",
            "-c",
            "copy",
        ])
        .arg(&tmp)
        .status()
        .await
        .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    let out = tokio::fs::read(&tmp).await;
    let _ = tokio::fs::remove_file(&tmp).await;
    if !status.success() {
        return Err(ApiError(
            StatusCode::INTERNAL_SERVER_ERROR,
            "FFmpeg couldn't remove the details from this video".into(),
        ));
    }
    out.map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))
}

#[derive(Deserialize)]
struct Ids {
    ids: Vec<i64>,
}

#[derive(Deserialize)]
struct PatchBody {
    ids: Vec<i64>,
    #[serde(flatten)]
    patch: ItemPatch,
}

async fn check_ids_unlocked(st: &App, h: &HeaderMap, ids: &[i64]) -> R<()> {
    if unlocked(st, h) {
        return Ok(());
    }
    let ids = ids.to_vec();
    let any_hidden = blocking(st, move |l| {
        Ok(ids
            .iter()
            .any(|id| l.item(*id).map(|i| i.hidden).unwrap_or(false)))
    })
    .await?;
    if any_hidden {
        Err(ApiError(StatusCode::FORBIDDEN, "locked".into()))
    } else {
        Ok(())
    }
}

async fn patch(State(st): State<App>, h: HeaderMap, Json(b): Json<PatchBody>) -> R<Response> {
    check_ids_unlocked(&st, &h, &b.ids).await?;
    // Unhiding needs the lock open too.
    if b.patch.hidden == Some(false) && !unlocked(&st, &h) {
        return Err(ApiError(StatusCode::FORBIDDEN, "locked".into()));
    }
    let hide = b.patch.hidden == Some(true);
    let n = blocking(&st, move |l| l.patch(&b.ids, &b.patch)).await?;
    let mut r = Json(json!({ "changed": n })).into_response();
    if hide && st.lib.vault_on() {
        crate::vault::encrypt_soon(&st);
        // Their previews from before are in the browser's cache, which isn't encrypted.
        r.headers_mut()
            .insert("clear-site-data", HeaderValue::from_static("\"cache\""));
    }
    Ok(r)
}

async fn trash(State(st): State<App>, h: HeaderMap, Json(b): Json<Ids>) -> R<Json<Value>> {
    check_ids_unlocked(&st, &h, &b.ids).await?;
    Ok(Json(
        json!({ "changed": blocking(&st, move |l| l.trash(&b.ids)).await? }),
    ))
}

async fn restore(State(st): State<App>, h: HeaderMap, Json(b): Json<Ids>) -> R<Json<Value>> {
    check_ids_unlocked(&st, &h, &b.ids).await?;
    Ok(Json(
        json!({ "changed": blocking(&st, move |l| l.restore(&b.ids)).await? }),
    ))
}

async fn purge(State(st): State<App>, h: HeaderMap, Json(b): Json<Ids>) -> R<Json<Value>> {
    if st.cfg.read_only {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "this server is read-only".into(),
        ));
    }
    check_ids_unlocked(&st, &h, &b.ids).await?;
    Ok(Json(
        json!({ "deleted": blocking(&st, move |l| l.purge(&b.ids)).await? }),
    ))
}

// ---------- clean up ----------

async fn cleanup(State(st): State<App>) -> R<Json<Value>> {
    Ok(Json(json!(blocking(&st, |l| l.cleanup_summary()).await?)))
}

async fn cleanup_list(State(st): State<App>, Path(kind): Path<String>) -> R<Json<Value>> {
    Ok(Json(match kind.as_str() {
        "duplicates" => json!(blocking(&st, |l| l.duplicates()).await?),
        "screenshots" => json!(blocking(&st, |l| l.screenshots()).await?),
        "large-videos" => json!(blocking(&st, |l| l.large_videos()).await?),
        _ => return Err(ApiError(StatusCode::NOT_FOUND, "unknown list".into())),
    }))
}

// ---------- albums ----------

#[derive(Deserialize)]
struct AlbumBody {
    name: Option<String>,
    cover: Option<Option<i64>>,
    ids: Option<Vec<i64>>,
}

async fn albums(State(st): State<App>) -> R<Json<Value>> {
    Ok(Json(json!(blocking(&st, |l| l.albums()).await?)))
}

async fn album(State(st): State<App>, Path(id): Path<i64>) -> R<Json<Value>> {
    Ok(Json(json!(blocking(&st, move |l| l.album(id)).await?)))
}

async fn create_album(State(st): State<App>, Json(b): Json<AlbumBody>) -> R<Json<Value>> {
    let name = b.name.ok_or_else(|| bad("name is required"))?;
    let ids = b.ids.unwrap_or_default();
    let id = blocking(&st, move |l| {
        let id = l.create_album(&name)?;
        l.add_to_album(id, &ids)?;
        Ok(id)
    })
    .await?;
    Ok(Json(json!({ "id": id })))
}

async fn update_album(
    State(st): State<App>,
    Path(id): Path<i64>,
    Json(b): Json<AlbumBody>,
) -> R<Json<Value>> {
    blocking(&st, move |l| {
        if let Some(n) = &b.name {
            l.rename_album(id, n)?;
        }
        if let Some(c) = b.cover {
            l.set_album_cover(id, c)?;
        }
        Ok(())
    })
    .await?;
    Ok(Json(json!({ "ok": true })))
}

async fn delete_album(State(st): State<App>, Path(id): Path<i64>) -> R<Json<Value>> {
    blocking(&st, move |l| l.delete_album(id)).await?;
    Ok(Json(json!({ "ok": true })))
}

async fn album_add(
    State(st): State<App>,
    Path(id): Path<i64>,
    Json(b): Json<Ids>,
) -> R<Json<Value>> {
    Ok(Json(
        json!({ "added": blocking(&st, move |l| l.add_to_album(id, &b.ids)).await? }),
    ))
}

async fn album_remove(
    State(st): State<App>,
    Path(id): Path<i64>,
    Json(b): Json<Ids>,
) -> R<Json<Value>> {
    Ok(Json(
        json!({ "removed": blocking(&st, move |l| l.remove_from_album(id, &b.ids)).await? }),
    ))
}

#[derive(Deserialize)]
struct Merge {
    into: i64,
    from: Vec<i64>,
}

async fn merge_albums(State(st): State<App>, Json(b): Json<Merge>) -> R<Json<Value>> {
    blocking(&st, move |l| l.merge_albums(b.into, &b.from)).await?;
    Ok(Json(json!({ "ok": true })))
}

// ---------- folders and scanning ----------

#[derive(Deserialize)]
struct FolderBody {
    path: String,
}

async fn folders(State(st): State<App>) -> R<Json<Value>> {
    Ok(Json(json!(blocking(&st, |l| l.folders()).await?)))
}

#[derive(Deserialize)]
struct BrowseQ {
    path: Option<String>,
}

/// The folders right inside a folder (or the library's folders), for Folders.
async fn browse_folders(
    State(st): State<App>,
    h: HeaderMap,
    Query(q): Query<BrowseQ>,
) -> R<Json<Value>> {
    let decoy = crate::applock::access(&st, &h) == crate::applock::Access::Decoy;
    let path = q.path.filter(|p| !p.trim().is_empty());
    Ok(Json(json!(
        blocking(&st, move |l| l.browse_folders(path.as_deref(), decoy)).await?
    )))
}

async fn hidden_folders(State(st): State<App>) -> R<Json<Value>> {
    Ok(Json(json!(blocking(&st, |l| l.hidden_folders()).await?)))
}

/// Keeps a folder and every folder inside it out of the gallery.
async fn hide_folder(State(st): State<App>, Json(b): Json<FolderBody>) -> R<Json<Value>> {
    blocking(&st, move |l| l.hide_folder(&b.path)).await?;
    Ok(Json(json!({ "ok": true })))
}

async fn show_folder(State(st): State<App>, Json(b): Json<FolderBody>) -> R<Json<Value>> {
    blocking(&st, move |l| l.show_folder(&b.path)).await?;
    Ok(Json(json!({ "ok": true })))
}

async fn add_folder(State(st): State<App>, Json(b): Json<FolderBody>) -> R<Json<Value>> {
    blocking(&st, move |l| l.add_folder(&b.path)).await?;
    start_scan(&st);
    Ok(Json(json!({ "ok": true })))
}

/// The usual photo folders on this device, for the folder checklist. Each says whether it's
/// in the library, or inside a library folder (and so already included).
async fn detect_folders(State(st): State<App>) -> R<Json<Value>> {
    let finder = st.cfg.find_folders;
    let have = blocking(&st, |l| l.folders()).await?;
    let found = tokio::task::spawn_blocking(move || crate::folders::find(finder))
        .await
        .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    let sep = std::path::MAIN_SEPARATOR;
    let out: Vec<Value> = found
        .into_iter()
        .map(|f| {
            let canon = std::fs::canonicalize(&f.path)
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|_| f.path.clone());
            let added = have.iter().any(|h| *h == canon || *h == f.path);
            let within = have.iter().find(|h| {
                let h = h.trim_end_matches(sep);
                [&canon, &f.path].iter().any(|p| {
                    p.strip_prefix(h)
                        .is_some_and(|r| r.starts_with(sep) && r.len() > 1)
                })
            });
            json!({
                "path": canon,
                "name": f.name,
                "place": f.place,
                "count": f.count,
                "more": f.more,
                "added": added,
                "within": within,
            })
        })
        .collect();
    Ok(Json(
        json!({ "available": finder != crate::folders::Finder::None, "folders": out }),
    ))
}

/// What the app can read where photos usually are and in each library folder, with the last
/// scan's result: the "Copy a report" button in the folder checklist, for when photos don't
/// show up. Paths and counts only, never file contents.
async fn folder_report(State(st): State<App>) -> R<Json<Value>> {
    let finder = st.cfg.find_folders;
    let have = blocking(&st, |l| l.folders()).await?;
    let stats = blocking(&st, |l| l.stats()).await?;
    let mut last = json!(*st.last_scan.lock().unwrap());
    if let Some(errs) = last.get_mut("errors").and_then(|e| e.as_array_mut()) {
        let n = errs.len();
        errs.truncate(20);
        if n > 20 {
            errs.push(json!(format!("…and {} more", n - 20)));
        }
    }
    let (storage, library, found) = tokio::task::spawn_blocking(move || {
        let storage = crate::folders::storage_report(finder);
        let library: Vec<Value> = have
            .iter()
            .map(|f| crate::folders::check(std::path::Path::new(f)))
            .collect();
        let found: Vec<Value> = crate::folders::find(finder)
            .into_iter()
            .map(|f| json!({ "place": f.place, "count": f.count }))
            .collect();
        (storage, library, found)
    })
    .await
    .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    Ok(Json(json!({
        "version": env!("CARGO_PKG_VERSION"),
        "os": std::env::consts::OS,
        "storageEnv": std::env::var("FG_STORAGE").ok(),
        "storage": storage,
        "library": library,
        "detected": found,
        "items": stats.items,
        "missing": stats.missing,
        "scanning": st.scanning.load(Ordering::Relaxed),
        "lastScan": last,
    })))
}

async fn remove_folder(State(st): State<App>, Json(b): Json<FolderBody>) -> R<Json<Value>> {
    blocking(&st, move |l| l.remove_folder(&b.path)).await?;
    Ok(Json(json!({ "ok": true })))
}

async fn scan(State(st): State<App>) -> Json<Value> {
    let started = start_scan(&st);
    Json(json!({ "started": started }))
}

/// Starts a scan in the background unless one is running. Grid previews are made alongside,
/// newest first and on several cores, so photos show up with their previews while the scan
/// is still going (and survive the originals being removed later).
pub fn start_scan(st: &App) -> bool {
    if st.scanning.swap(true, Ordering::SeqCst) {
        // Run once more when this one ends, so files added meanwhile are picked up.
        st.rescan.store(true, Ordering::SeqCst);
        return false;
    }
    let st = st.clone();
    tokio::task::spawn_blocking(move || {
        let done = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let previews = {
            let (st, done) = (st.clone(), done.clone());
            std::thread::spawn(move || make_previews(&st, &done))
        };
        loop {
            st.rescan.store(false, Ordering::SeqCst);
            let st2 = st.clone();
            let rep = st
                .lib
                .scan_all(&move |r| *st2.last_scan.lock().unwrap() = Some(r.clone()));
            match rep {
                Ok(r) => {
                    if r.added + r.updated + r.moved + r.missing > 0 {
                        changed(&st);
                    }
                    *st.last_scan.lock().unwrap() = Some(r)
                }
                Err(e) => eprintln!("scan failed: {e}"),
            }
            #[cfg(feature = "ai")]
            st.ai.wake.notify_one();
            if !st.rescan.load(Ordering::SeqCst) {
                break;
            }
        }
        done.store(true, Ordering::SeqCst);
        let _ = previews.join();
        st.scanning.store(false, Ordering::SeqCst);
        // Files that a linked device or a restored backup says are hidden.
        let _ = st.lib.vault_forget_moves();
        crate::vault::encrypt_soon(&st);
        // A request may have slipped in between the last check and the store.
        if st.rescan.swap(false, Ordering::SeqCst) {
            start_scan(&st);
        }
    });
    true
}

#[derive(Deserialize)]
struct PathsBody {
    paths: Vec<String>,
    /// Something may have been deleted: check every item's file is still there.
    #[serde(default)]
    removed: bool,
}

/// Brings just these paths up to date: what Android's media index says changed (see
/// GalleryActivity.kt). Only paths inside library folders are looked at.
async fn scan_paths(State(st): State<App>, Json(b): Json<PathsBody>) -> R<Json<Value>> {
    if b.paths.len() > 10_000 {
        return Err(ApiError(StatusCode::BAD_REQUEST, "too many paths".into()));
    }
    let paths: Vec<std::path::PathBuf> = b.paths.iter().map(std::path::PathBuf::from).collect();
    let st2 = st.clone();
    let rep = tokio::task::spawn_blocking(move || apply_changes(&st2, &paths, b.removed))
        .await
        .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    Ok(Json(json!(rep)))
}

#[derive(Deserialize)]
struct ChangesQ {
    since: Option<u64>,
}

/// Answers with the library's change number: at once when it differs from `since`, otherwise
/// when it next changes, or after 25 seconds. Open pages ask in a loop and update when it
/// moves, so new photos appear without a reload.
async fn changes(State(st): State<App>, Query(q): Query<ChangesQ>) -> Json<Value> {
    let mut rx = st.changes.subscribe();
    let now = *rx.borrow_and_update();
    let mut closing = st.closing.subscribe();
    if q.since == Some(now) && !*closing.borrow_and_update() {
        tokio::select! {
            _ = rx.changed() => {}
            _ = closing.changed() => {}
            _ = tokio::time::sleep(std::time::Duration::from_secs(25)) => {}
        }
    }
    let gen = *rx.borrow();
    Json(json!({ "gen": gen }))
}

/// Tells open pages the library changed.
pub fn changed(st: &App) {
    st.changes.send_modify(|g| *g += 1);
}

/// Brings these files and folders up to date (see `Library::index_paths`), tells open pages
/// at once, then makes the grid previews of the first new ones (a page asks for the ones it
/// shows itself, so they don't wait behind the rest). With `removed`, also marks missing any
/// item whose file is gone. Runs on a blocking thread.
pub fn apply_changes(st: &App, paths: &[std::path::PathBuf], removed: bool) -> fg_core::ScanReport {
    let (mut rep, ids) = match st.lib.index_paths(paths) {
        Ok(r) => r,
        Err(e) => (
            fg_core::ScanReport {
                errors: vec![e.to_string()],
                ..Default::default()
            },
            Vec::new(),
        ),
    };
    if removed {
        match st.lib.check_missing() {
            Ok(n) => rep.missing += n,
            Err(e) => rep.errors.push(e.to_string()),
        }
    }
    if rep.added + rep.updated + rep.moved + rep.missing > 0 {
        changed(st);
        #[cfg(feature = "ai")]
        st.ai.wake.notify_one();
    }
    let items: Vec<fg_core::Item> = ids
        .iter()
        .take(24)
        .filter_map(|id| st.lib.item(*id).ok())
        .filter(|it| !fg_core::thumb::needs_client(it))
        .collect();
    let next = std::sync::atomic::AtomicUsize::new(0);
    std::thread::scope(|s| {
        for _ in 0..items.len().min(4) {
            s.spawn(|| loop {
                let i = next.fetch_add(1, Ordering::SeqCst);
                let Some(it) = items.get(i) else { break };
                let _ = fg_core::thumb::get(&st.lib, it, fg_core::thumb::SMALL);
            });
        }
    });
    rep
}

/// Makes the missing grid previews (and large ones when "Keep larger saved previews" is on)
/// while a scan runs and after it, until none are left that can be made here. The rest (videos
/// without FFmpeg, formats only a browser decodes) are made by the app when they're shown.
fn make_previews(st: &App, scan_done: &std::sync::atomic::AtomicBool) {
    use std::sync::atomic::AtomicUsize;
    let large = st.lib.setting("preview_size").ok().flatten().as_deref() == Some("\"large\"");
    let workers = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(2)
        .clamp(1, 4);
    // Items that have their preview, or whose file can't be read.
    let mut done: std::collections::HashSet<i64> = std::collections::HashSet::new();
    let here = |path: &str, kind: &str| !fg_core::thumb::client_only(path, kind);
    loop {
        let finished = scan_done.load(Ordering::SeqCst);
        let batch = st
            .lib
            .without_thumbs(240, &mut done, &here)
            .unwrap_or_default();
        if batch.is_empty() {
            if finished {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(300));
            continue;
        }
        let next = AtomicUsize::new(0);
        std::thread::scope(|s| {
            for _ in 0..workers {
                s.spawn(|| loop {
                    // Photos on screen first.
                    while st.thumbs_wanted.load(Ordering::SeqCst) > 0 {
                        std::thread::sleep(std::time::Duration::from_millis(15));
                    }
                    let i = next.fetch_add(1, Ordering::SeqCst);
                    let Some(it) = batch.get(i).map(|id| st.lib.item(*id)) else {
                        break;
                    };
                    let Ok(it) = it else { continue };
                    if fg_core::thumb::get(&st.lib, &it, fg_core::thumb::SMALL).is_ok() && large {
                        let _ = fg_core::thumb::get(&st.lib, &it, fg_core::thumb::LARGE);
                    }
                });
            }
        });
        done.extend(batch);
    }
}

// ---------- settings ----------

const RESERVED: &[&str] = &["salt", "lock_hash", "vault_key"];

async fn settings(State(st): State<App>) -> R<Json<Value>> {
    let mut m = blocking(&st, |l| l.settings()).await?;
    for k in RESERVED {
        m.remove(*k);
    }
    m.retain(|k, _| {
        !k.starts_with("backup_")
            && !k.starts_with("sync_")
            && !k.starts_with("ai_")
            && k != "device_id"
            && k != "shares"
            && !k.starts_with("vault_")
            && (!k.starts_with("lock_") || k == "lock_policy")
    });
    Ok(Json(Value::Object(m)))
}

async fn put_settings(
    State(st): State<App>,
    h: HeaderMap,
    Json(b): Json<serde_json::Map<String, Value>>,
) -> R<Json<Value>> {
    for (k, _) in &b {
        if RESERVED.contains(&k.as_str())
            || k.starts_with("backup_")
            || k.starts_with("sync_")
            || k.starts_with("ai_")
            || k == "device_id"
            || k == "shares"
            || k.starts_with("vault_")
            || (k.starts_with("lock_") && k != "lock_policy")
            || k.len() > 40
            || !k
                .bytes()
                .all(|c| c.is_ascii_lowercase() || c == b'_' || c.is_ascii_digit())
        {
            return Err(bad(&format!("can't set '{k}'")));
        }
        if k.starts_with("lock_") && !unlocked(&st, &h) {
            return Err(ApiError(
                StatusCode::FORBIDDEN,
                "unlock first to change lock settings".into(),
            ));
        }
    }
    blocking(&st, move |l| {
        for (k, v) in &b {
            let s = match v {
                Value::String(s) if k == "trash_days" => s.clone(),
                Value::Number(n) if k == "trash_days" => n.to_string(),
                v => v.to_string(),
            };
            l.set_setting(k, &s)?;
        }
        crate::load_offline(l);
        Ok(())
    })
    .await?;
    Ok(Json(json!({ "ok": true })))
}

/// Settings › Reset: every preference back to its default. Locks, backups, linked devices,
/// share links, models and the library itself are left alone.
async fn reset_settings(State(st): State<App>) -> R<Json<Value>> {
    blocking(&st, |l| {
        let keys: Vec<String> = l.settings()?.keys().cloned().collect();
        for k in keys {
            let keep = RESERVED.contains(&k.as_str())
                || k.starts_with("lock_")
                || k.starts_with("vault_")
                || k.starts_with("backup_")
                || k.starts_with("sync_")
                || k.starts_with("ai_")
                || matches!(
                    k.as_str(),
                    "device_id" | "default_folders" | "shares" | "onboarded"
                );
            if !keep {
                l.remove_setting(&k)?;
            }
        }
        crate::load_offline(l);
        Ok(())
    })
    .await?;
    Ok(Json(json!({ "ok": true })))
}

// ---------- lock for hidden items ----------

fn policy(st: &App) -> auth::Policy {
    st.lib
        .setting("lock_policy")
        .ok()
        .flatten()
        .and_then(|v| serde_json::from_str(&v).ok())
        .unwrap_or_default()
}

async fn lock_state(State(st): State<App>, h: HeaderMap) -> R<Json<Value>> {
    Ok(Json(json!({
        "kind": lock_kind(&st),
        "recovery": st.lib.vault_on(),
        "set": st.lib.setting("lock_hash")?.is_some(),
        "unlocked": unlocked(&st, &h),
        "wait": st.throttle.wait_left("lock"),
        "policy": policy(&st),
    })))
}

#[derive(Deserialize)]
struct PinBody {
    pin: String,
    /// Required to change an existing PIN.
    current: Option<String>,
    /// "pin" or "password", for a new one.
    kind: Option<String>,
}

/// What the lock screen asks for: a number pad or a text field.
fn lock_kind(st: &App) -> String {
    st.lib
        .setting("lock_kind")
        .ok()
        .flatten()
        .unwrap_or_else(|| "pin".into())
}

pub(crate) async fn stretch(st: &App, typed: &str) -> R<crate::pin::Typed> {
    let typed = typed.to_string();
    crate::vault::off_thread(st, move |st| Ok(crate::pin::stretch(st, &typed)?)).await
}

fn wait_over(st: &App) -> R<()> {
    match st.throttle.wait_left("lock") {
        0 => Ok(()),
        w => Err(ApiError(
            StatusCode::TOO_MANY_REQUESTS,
            format!("wait {w} seconds"),
        )),
    }
}

/// Checks the real PIN, counting a wrong one.
pub(crate) async fn real_pin(st: &App, typed: &str) -> R<crate::pin::Typed> {
    let _one = st.pin_gate.lock().await;
    real_pin_held(st, typed).await
}

/// [`real_pin`] for callers that hold `pin_gate`.
pub(crate) async fn real_pin_held(st: &App, typed: &str) -> R<crate::pin::Typed> {
    wait_over(st)?;
    let t = stretch(st, typed).await?;
    let Some(old) = st.lib.setting("lock_hash")? else {
        return Err(bad("no PIN is set"));
    };
    if !t.is(&old) {
        let (_, w) = crate::pin::wrong(st, &policy(st));
        return Err(ApiError(
            StatusCode::UNAUTHORIZED,
            if w > 0 {
                format!("wrong PIN, wait {w} seconds")
            } else {
                "wrong PIN".into()
            },
        ));
    }
    crate::pin::right(st);
    Ok(t)
}

/// Saves a new PIN or password, and the vault's key sealed with it, in one go. The vault must be
/// open when there is one.
pub(crate) async fn save_pin(st: &App, new: &str, kind: &str) -> R<()> {
    let t = stretch(st, new).await?;
    for other in ["lock_decoy_hash", "lock_panic_hash"] {
        if st.lib.setting(other)?.is_some_and(|v| t.is(&v)) {
            return Err(bad(
                "use a PIN that's different from your decoy and panic PINs",
            ));
        }
    }
    let kind = if kind == "pin" { "pin" } else { "password" };
    crate::vault::off_thread(st, move |st| {
        Ok(st.lib.vault_change_pin(
            &t.kek,
            &[("lock_hash", t.stored()), ("lock_kind", kind.into())],
        )?)
    })
    .await?;
    st.unlocks.revoke_all();
    Ok(())
}

/// Lets this client into Hidden.
pub(crate) fn unlocked_answer(st: &App, h: &HeaderMap, mut body: Value) -> Response {
    let t = st.unlocks.grant();
    body["token"] = json!(t);
    body["ttl"] = json!(auth::UNLOCK_TTL.as_secs());
    crate::vault::after_unlock(st);
    let mut r = Json(body).into_response();
    let c = format!(
        "fg_u={t}; Path=/api; HttpOnly; SameSite=Strict{}",
        secure_cookie(h)
    );
    if let Ok(v) = HeaderValue::from_str(&c) {
        r.headers_mut().insert(header::SET_COOKIE, v);
    }
    r
}

async fn lock_set(State(st): State<App>, h: HeaderMap, Json(b): Json<PinBody>) -> R<Response> {
    let kind = b
        .kind
        .as_deref()
        .unwrap_or_else(|| crate::pin::kind_of(&b.pin));
    crate::pin::check_new(&b.pin, kind).map_err(|e| bad(&e))?;
    let _one = st.pin_gate.lock().await;
    if st.lib.setting("lock_hash")?.is_some() {
        let t = real_pin_held(&st, b.current.as_deref().unwrap_or("")).await?;
        if st.lib.vault_on() && !st.lib.vault_unlock(&t.kek)? {
            return Err(bad(
                "your PIN doesn't open the key for hidden items; use your recovery key",
            ));
        }
    }
    save_pin(&st, &b.pin, kind).await?;
    // Whoever just typed it is in.
    Ok(unlocked_answer(&st, &h, json!({ "ok": true })))
}

async fn lock_unlock(State(st): State<App>, h: HeaderMap, Json(b): Json<PinBody>) -> R<Response> {
    if st.lib.setting("lock_hash")?.is_none() {
        return Err(bad("no PIN is set"));
    }
    let _one = st.pin_gate.lock().await;
    wait_over(&st)?;
    let t = stretch(&st, &b.pin).await?;
    match crate::applock::check_pin(&st, &t) {
        crate::applock::Typed::Real => {
            crate::pin::right(&st);
            crate::applock::upgrade(&st, "lock_hash", &t);
            let lib = crate::vault::off_thread(&st, move |st| Ok(st.lib.vault_unlock(&t.kek)?));
            let open = lib.await?;
            if !open && st.lib.vault_on() {
                eprintln!("fluidgallery: the PIN doesn't open the key for hidden items");
            }
            Ok(unlocked_answer(&st, &h, json!({ "ok": true })))
        }
        crate::applock::Typed::Panic => {
            // The panic PIN works at every PIN prompt. Afterwards it looks like a wrong PIN.
            let st2 = st.clone();
            let _ = tokio::task::spawn_blocking(move || crate::applock::wipe(&st2)).await;
            Ok((
                StatusCode::UNAUTHORIZED,
                Json(json!({ "error": "wrong PIN" })),
            )
                .into_response())
        }
        _ => {
            let (n, w) = crate::pin::wrong(&st, &policy(&st));
            Ok((
                StatusCode::UNAUTHORIZED,
                Json(json!({ "error": "wrong PIN", "tries": n, "wait": w })),
            )
                .into_response())
        }
    }
}

async fn lock_lock(State(st): State<App>) -> Response {
    st.lock_hidden();
    let mut r = Json(json!({ "ok": true })).into_response();
    r.headers_mut().insert(
        header::SET_COOKIE,
        HeaderValue::from_static("fg_u=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0"),
    );
    r
}
