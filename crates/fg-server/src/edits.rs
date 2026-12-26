//! Saving and reverting edits made in the web editor.
//!
//! The browser renders the edited image and sends it with the recipe that made it:
//! `[4-byte big-endian recipe length][recipe JSON][image bytes]`.

use crate::api::{bad, visible, ApiError, R};
use crate::App;
use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, Path, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::{json, Value};

pub fn router() -> Router<App> {
    Router::new()
        .route("/api/items/{id}/edit", post(save))
        .route("/api/items/{id}/revert", post(revert))
        .route("/api/items/{id}/cut", post(cut))
        .route("/api/items/{id}/marks", get(marks))
        .route("/api/items/{id}/marks/preview", post(marks_preview))
        .route("/api/edits/upload", post(upload))
        .layer(DefaultBodyLimit::max(512 * 1024 * 1024))
}

#[derive(Deserialize)]
struct SaveQ {
    /// "save" replaces the file (the original is kept); "copy" adds a new file.
    mode: String,
    /// image/jpeg, image/png or image/webp.
    #[serde(rename = "type")]
    mime: String,
    /// Camera, date and location details (JPEG): 0 none, 1 all, 2 all but location.
    #[serde(default)]
    details: u8,
    /// File name for a copy, without extension.
    name: Option<String>,
}

/// The folder for new files made from an item, when that isn't the item's own.
fn copy_dir(st: &App, id: i64) -> Option<std::path::PathBuf> {
    if st.cfg.read_only {
        return Some(st.lib.data_dir().join("edited"));
    }
    if !cfg!(target_os = "android") {
        return None;
    }
    let it = st.lib.item(id).ok()?;
    let storage = crate::folders::android_storage();
    crate::folders::shared_copy_dir(std::path::Path::new(&it.path), &storage)
        .filter(|d| std::fs::create_dir_all(d).is_ok())
}

async fn save(
    State(st): State<App>,
    h: HeaderMap,
    Path(id): Path<i64>,
    Query(q): Query<SaveQ>,
    body: Bytes,
) -> R<Json<Value>> {
    visible(&st, &h, id).await?;
    let n = body
        .get(..4)
        .map(|b| u32::from_be_bytes(b.try_into().unwrap()) as usize)
        .ok_or_else(|| bad("empty"))?;
    if n > 16 * 1024 * 1024 || body.len() < 4 + n {
        return Err(bad("bad request"));
    }
    let recipe: Value = serde_json::from_slice(&body[4..4 + n]).map_err(|_| bad("bad recipe"))?;
    let mut data = body.slice(4 + n..);
    // TIFF and AVIF arrive as an exact PNG and are made here.
    if q.mime == "image/tiff" || q.mime == "image/avif" {
        let (png, mime) = (data.clone(), q.mime.clone());
        let out = tokio::task::spawn_blocking(move || fg_core::edit::convert_png(&png, &mime))
            .await
            .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))??;
        data = Bytes::from(out);
    }
    let copy = match q.mode.as_str() {
        "copy" => true,
        "save" if st.cfg.read_only => {
            return Err(ApiError(
                StatusCode::FORBIDDEN,
                "this server is read-only: save a copy instead".into(),
            ))
        }
        "save" => false,
        _ => return Err(bad("mode is save or copy")),
    };
    let st2 = st.clone();
    let nid = tokio::task::spawn_blocking(move || {
        let d = fg_core::edit::Details::from_query(q.details);
        if copy {
            let dir = copy_dir(&st2, id);
            st2.lib
                .save_copy_with(id, &data, &q.mime, d, dir.as_deref(), q.name.as_deref())
        } else {
            st2.lib.save_edit_with(id, &data, &q.mime, &recipe, d)
        }
    })
    .await
    .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))??;
    Ok(Json(json!({ "id": nid })))
}

async fn revert(State(st): State<App>, h: HeaderMap, Path(id): Path<i64>) -> R<Json<Value>> {
    visible(&st, &h, id).await?;
    if st.cfg.read_only {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "this server is read-only".into(),
        ));
    }
    let st2 = st.clone();
    let nid = tokio::task::spawn_blocking(move || st2.lib.revert_edit(id))
        .await
        .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))??;
    Ok(Json(json!({ "id": nid })))
}

#[derive(Deserialize)]
struct CutBody {
    parts: Vec<fg_core::video::Part>,
    #[serde(default)]
    split: bool,
    #[serde(default)]
    exact: bool,
    /// Speed, crop, color, text, music and export format.
    #[serde(default)]
    look: fg_core::video::Look,
}

#[derive(Deserialize)]
struct UploadQ {
    /// "overlay" (the text layer, PNG) or "music".
    kind: String,
}

/// Keeps a text layer or music track for the next video save and answers its token.
async fn upload(State(st): State<App>, Query(q): Query<UploadQ>, body: Bytes) -> R<Json<Value>> {
    if body.is_empty() || body.len() > 200 * 1024 * 1024 {
        return Err(bad("that file is empty or too large"));
    }
    let st2 = st.clone();
    let token = tokio::task::spawn_blocking(move || st2.lib.stage_upload(&q.kind, &body))
        .await
        .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))??;
    Ok(Json(json!({ "token": token })))
}

/// Keeps parts of a video as a new video (or one per part).
async fn cut(
    State(st): State<App>,
    h: HeaderMap,
    Path(id): Path<i64>,
    Json(b): Json<CutBody>,
) -> R<Json<Value>> {
    visible(&st, &h, id).await?;
    let st2 = st.clone();
    let ids = tokio::task::spawn_blocking(move || {
        let dir = copy_dir(&st2, id);
        st2.lib
            .edit_video(id, &b.parts, b.split, b.exact, dir.as_deref(), &b.look)
    })
    .await
    .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))??;
    Ok(Json(json!({ "ids": ids })))
}

/// Watermarks and logos in a video that never move, as boxes (fractions of the frame).
async fn marks(State(st): State<App>, h: HeaderMap, Path(id): Path<i64>) -> R<Json<Value>> {
    visible(&st, &h, id).await?;
    let st2 = st.clone();
    let f = tokio::task::spawn_blocking(move || st2.lib.find_marks(id))
        .await
        .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))??;
    Ok(Json(json!({ "boxes": f.boxes, "still": f.still })))
}

#[derive(Deserialize)]
struct PreviewBody {
    marks: Vec<fg_core::unmark::Mark>,
    /// Seconds into the original.
    t: f64,
}

/// One frame with the marks removed, as a JPEG.
async fn marks_preview(
    State(st): State<App>,
    h: HeaderMap,
    Path(id): Path<i64>,
    Json(b): Json<PreviewBody>,
) -> R<Response> {
    visible(&st, &h, id).await?;
    let st2 = st.clone();
    let jpg = tokio::task::spawn_blocking(move || st2.lib.preview_marks(id, &b.marks, b.t))
        .await
        .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))??;
    Ok((
        [
            ("content-type", "image/jpeg"),
            ("cache-control", "no-store"),
        ],
        jpg,
    )
        .into_response())
}
