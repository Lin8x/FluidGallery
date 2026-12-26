//! On-device AI over HTTP: switching it on (which downloads the models once), the People
//! pages, and subject masks for the editor's background tool.
//!
//! Nothing leaves the server except the one-time model download, which goes to the fixed
//! addresses in `fg_core::ai::MODELS` and is checked against their SHA-256 before use.
//!
//! The models run in the separate `fluidgallery-ai` helper (the inference engine is big):
//! it is looked for in `FG_AI_HELPER`, next to this program, then on the PATH.

use crate::api::{bad, visible, ApiError, R};
use crate::App;
use axum::extract::{Path, Query, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use fg_core::ai;
use serde::Deserialize;
use serde_json::{json, Value};
use std::io::Read;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::sync::Notify;

#[derive(Default)]
pub struct Ai {
    /// "off", "downloading", "ready" or "error".
    phase: Mutex<&'static str>,
    error: Mutex<Option<String>>,
    got: AtomicU64,
    /// Set while faces are being searched; cleared to stop.
    running: AtomicBool,
    stop: AtomicBool,
    pub wake: Notify,
}

pub fn router() -> Router<App> {
    Router::new()
        .route("/api/ai", get(status).post(switch))
        .route("/api/people", get(people))
        .route("/api/people/merge", post(merge))
        .route("/api/people/hidden", get(hidden_people))
        .route(
            "/api/people/{id}",
            get(person).patch(patch_person).delete(remove_person),
        )
        .route("/api/people/{id}/not", post(not_person))
        .route("/api/faces/{id}/thumb", get(face_thumb))
        .route("/api/faces/{id}/unassign", post(unassign))
        .route("/api/items/{id}/faces", get(item_faces))
        .route("/api/items/{id}/mask", get(mask))
}

pub(crate) fn on(st: &App) -> bool {
    st.lib.setting("ai_on").ok().flatten().as_deref() == Some("true")
}

fn internal(e: impl std::fmt::Display) -> ApiError {
    ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string())
}

/// Brings AI up on start if it was switched on, and searches new photos for faces after
/// each scan (or every few minutes).
pub fn spawn(st: &App) {
    let st = st.clone();
    tokio::spawn(async move {
        if on(&st) {
            prepare(&st).await;
        }
        loop {
            if on(&st) && *st.ai.phase.lock().unwrap() == "ready" {
                find_faces(&st).await;
            }
            let _ = tokio::time::timeout(Duration::from_secs(300), st.ai.wake.notified()).await;
        }
    });
}

/// Downloads missing models and loads them.
async fn prepare(st: &App) {
    *st.ai.phase.lock().unwrap() = "downloading";
    *st.ai.error.lock().unwrap() = None;
    st.ai.got.store(0, Ordering::Relaxed);
    let st2 = st.clone();
    let res = tokio::task::spawn_blocking(move || -> Result<(), String> {
        let dir = ai::models_dir(st2.lib.data_dir());
        let missing = ai::missing(&dir);
        let have: u64 = ai::MODELS.iter().map(|m| m.size).sum::<u64>()
            - missing.iter().map(|m| m.size).sum::<u64>();
        st2.ai.got.store(have, Ordering::Relaxed);
        for m in missing {
            let bytes = download(&m, &st2.ai.got)?;
            ai::install(&dir, &m, &bytes).map_err(|e| e.to_string())?;
        }
        if helper().is_none() {
            return Err(
                "this copy of FluidGallery doesn't include its AI helper (fluidgallery-ai)".into(),
            );
        }
        Ok(())
    })
    .await
    .unwrap_or_else(|e| Err(e.to_string()));
    match res {
        Ok(()) if on(st) => *st.ai.phase.lock().unwrap() = "ready",
        Ok(()) => *st.ai.phase.lock().unwrap() = "off",
        Err(e) => {
            eprintln!("fluidgallery: AI setup failed: {e}");
            *st.ai.error.lock().unwrap() = Some(e);
            *st.ai.phase.lock().unwrap() = "error";
        }
    }
}

#[allow(deprecated)]
fn download(m: &ai::ModelFile, got: &AtomicU64) -> Result<Vec<u8>, String> {
    crate::net_check()?;
    let tls = ureq::tls::TlsConfig::builder()
        .provider(ureq::tls::TlsProvider::Rustls)
        .unversioned_rustls_crypto_provider(Arc::new(rustls::crypto::ring::default_provider()))
        .build();
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .tls_config(tls)
        .timeout_connect(Some(Duration::from_secs(30)))
        .timeout_recv_body(Some(Duration::from_secs(600)))
        .max_redirects(5)
        .https_only(true)
        .user_agent("FluidGallery")
        .build()
        .into();
    let mut r = agent
        .get(m.url)
        .call()
        .map_err(|e| format!("can't download {}: {e}", m.name))?;
    let mut out = Vec::with_capacity(m.size as usize);
    let mut rd = r.body_mut().with_config().limit(m.size + 1).reader();
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        let n = rd
            .read(&mut buf)
            .map_err(|e| format!("download of {} stopped: {e}", m.name))?;
        if n == 0 {
            break;
        }
        out.extend_from_slice(&buf[..n]);
        got.fetch_add(n as u64, Ordering::Relaxed);
    }
    Ok(out)
}

/// The helper program that runs the models, if this install has it.
pub(crate) fn helper() -> Option<PathBuf> {
    let name = format!("fluidgallery-ai{}", std::env::consts::EXE_SUFFIX);
    if let Some(p) = std::env::var_os("FG_AI_HELPER") {
        return Some(PathBuf::from(p)).filter(|p| p.is_file());
    }
    let beside = std::env::current_exe()
        .ok()
        .and_then(|e| e.parent().map(|d| d.join(&name)));
    if let Some(p) = beside.filter(|p| p.is_file()) {
        return Some(p);
    }
    std::env::var_os("PATH").and_then(|path| {
        std::env::split_paths(&path)
            .map(|d| d.join(&name))
            .find(|p| p.is_file())
    })
}

/// Runs the helper over new photos until it's done or AI is switched off.
async fn find_faces(st: &App) {
    let Some(h) = helper() else {
        return;
    };
    let pending = {
        let st = st.clone();
        tokio::task::spawn_blocking(move || st.lib.faces_pending().unwrap_or(0))
            .await
            .unwrap_or(0)
    };
    if pending == 0 || st.ai.running.swap(true, Ordering::SeqCst) {
        return;
    }
    st.ai.stop.store(false, Ordering::SeqCst);
    let child = tokio::process::Command::new(h)
        .arg("faces")
        .arg("--data")
        .arg(st.lib.data_dir())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .kill_on_drop(true)
        .spawn();
    match child {
        Ok(mut child) => {
            use tokio::io::AsyncBufReadExt;
            let mut lines = tokio::io::BufReader::new(child.stdout.take().unwrap()).lines();
            loop {
                tokio::select! {
                    l = lines.next_line() => if !matches!(l, Ok(Some(_))) { break },
                    _ = tokio::time::sleep(Duration::from_millis(500)) => {}
                }
                if st.ai.stop.load(Ordering::SeqCst) {
                    let _ = child.kill().await;
                    break;
                }
            }
            let _ = child.wait().await;
        }
        Err(e) => eprintln!("fluidgallery: can't start the AI helper: {e}"),
    }
    st.ai.running.store(false, Ordering::SeqCst);
}

// ---------- switching on and off ----------

async fn status(State(st): State<App>) -> R<Json<Value>> {
    let pending = {
        let st = st.clone();
        tokio::task::spawn_blocking(move || st.lib.faces_pending())
            .await
            .map_err(internal)??
    };
    let phase = match *st.ai.phase.lock().unwrap() {
        "" => "off",
        p => p,
    };
    let downloaded = if phase == "downloading" {
        st.ai.got.load(Ordering::Relaxed)
    } else {
        let gone: u64 = ai::missing(&ai::models_dir(st.lib.data_dir()))
            .iter()
            .map(|m| m.size)
            .sum();
        ai::download_size() - gone
    };
    Ok(Json(json!({
        "on": on(&st),
        "phase": phase,
        "error": *st.ai.error.lock().unwrap(),
        "downloaded": downloaded,
        "size": ai::download_size(),
        "searching": st.ai.running.load(Ordering::Relaxed),
        "pending": pending,
        "models": ai::MODELS,
        "helper": helper().is_some(),
    })))
}

#[derive(Deserialize)]
struct Switch {
    on: bool,
    /// When switching off: also delete the downloaded models.
    #[serde(default)]
    remove: bool,
}

async fn switch(State(st): State<App>, Json(b): Json<Switch>) -> R<Json<Value>> {
    if b.on {
        st.lib.set_setting("ai_on", "true")?;
        let phase = *st.ai.phase.lock().unwrap();
        if phase != "downloading" && phase != "ready" {
            // Show "downloading" at once, so the page doesn't flash "off".
            *st.ai.phase.lock().unwrap() = "downloading";
            let st2 = st.clone();
            tokio::spawn(async move {
                prepare(&st2).await;
                st2.ai.wake.notify_one();
            });
        } else if phase == "ready" {
            st.ai.wake.notify_one();
        }
    } else {
        st.lib.set_setting("ai_on", "false")?;
        st.ai.stop.store(true, Ordering::SeqCst);
        *st.ai.phase.lock().unwrap() = "off";
        let st2 = st.clone();
        tokio::task::spawn_blocking(move || {
            // Wait for a running face search to notice the stop before clearing.
            for _ in 0..600 {
                if !st2.ai.running.load(Ordering::SeqCst) {
                    break;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            st2.lib.clear_faces()?;
            if b.remove {
                ai::remove_models(&ai::models_dir(st2.lib.data_dir()))?;
            }
            fg_core::Result::Ok(())
        })
        .await
        .map_err(internal)??;
    }
    status(State(st)).await
}

fn need_on(st: &App) -> R<()> {
    if on(st) {
        Ok(())
    } else {
        Err(ApiError(
            StatusCode::CONFLICT,
            "turn on AI features in Settings first".into(),
        ))
    }
}

// ---------- people ----------

async fn people(State(st): State<App>) -> R<Json<Value>> {
    need_on(&st)?;
    let st2 = st.clone();
    let v = tokio::task::spawn_blocking(move || st2.lib.people())
        .await
        .map_err(internal)??;
    Ok(Json(json!(v)))
}

async fn hidden_people(State(st): State<App>) -> R<Json<Value>> {
    need_on(&st)?;
    let st2 = st.clone();
    let v = tokio::task::spawn_blocking(move || st2.lib.hidden_people())
        .await
        .map_err(internal)??;
    Ok(Json(json!(v)))
}

async fn remove_person(State(st): State<App>, Path(id): Path<i64>) -> R<Json<Value>> {
    need_on(&st)?;
    let st2 = st.clone();
    tokio::task::spawn_blocking(move || st2.lib.remove_person(id))
        .await
        .map_err(internal)??;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct NotPerson {
    items: Vec<i64>,
}

async fn not_person(
    State(st): State<App>,
    Path(id): Path<i64>,
    Json(b): Json<NotPerson>,
) -> R<Json<Value>> {
    need_on(&st)?;
    let st2 = st.clone();
    let n = tokio::task::spawn_blocking(move || st2.lib.remove_from_person(id, &b.items))
        .await
        .map_err(internal)??;
    Ok(Json(json!({ "removed": n })))
}

async fn person(State(st): State<App>, Path(id): Path<i64>) -> R<Json<Value>> {
    need_on(&st)?;
    let st2 = st.clone();
    let v = tokio::task::spawn_blocking(move || st2.lib.person(id))
        .await
        .map_err(internal)??;
    Ok(Json(json!(v)))
}

#[derive(Deserialize)]
struct PersonPatch {
    /// A name, or "" / null to clear it.
    #[serde(default, deserialize_with = "some")]
    name: Option<Option<String>>,
    cover: Option<i64>,
    hidden: Option<bool>,
}

fn some<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<Option<String>>, D::Error> {
    Option::<String>::deserialize(d).map(Some)
}

async fn patch_person(
    State(st): State<App>,
    Path(id): Path<i64>,
    Json(b): Json<PersonPatch>,
) -> R<Json<Value>> {
    need_on(&st)?;
    if let Some(Some(n)) = &b.name {
        if n.chars().count() > 80 {
            return Err(bad("that name is too long"));
        }
    }
    let st2 = st.clone();
    let v = tokio::task::spawn_blocking(move || {
        if let Some(n) = &b.name {
            st2.lib.rename_person(id, n.as_deref())?;
        }
        if let Some(c) = b.cover {
            st2.lib.set_person_cover(id, c)?;
        }
        if let Some(hd) = b.hidden {
            st2.lib.hide_person(id, hd)?;
        }
        st2.lib.person(id)
    })
    .await
    .map_err(internal)??;
    Ok(Json(json!(v)))
}

#[derive(Deserialize)]
struct Merge {
    into: i64,
    from: Vec<i64>,
}

async fn merge(State(st): State<App>, Json(b): Json<Merge>) -> R<Json<Value>> {
    need_on(&st)?;
    let st2 = st.clone();
    tokio::task::spawn_blocking(move || st2.lib.merge_people(b.into, &b.from))
        .await
        .map_err(internal)??;
    Ok(Json(json!({ "ok": true })))
}

async fn unassign(State(st): State<App>, h: HeaderMap, Path(id): Path<i64>) -> R<Json<Value>> {
    need_on(&st)?;
    let st2 = st.clone();
    let f = tokio::task::spawn_blocking(move || st2.lib.face(id))
        .await
        .map_err(internal)??;
    visible(&st, &h, f.item).await?;
    let st2 = st.clone();
    tokio::task::spawn_blocking(move || st2.lib.unassign_face(id))
        .await
        .map_err(internal)??;
    Ok(Json(json!({ "ok": true })))
}

async fn item_faces(State(st): State<App>, h: HeaderMap, Path(id): Path<i64>) -> R<Json<Value>> {
    if !on(&st) {
        return Ok(Json(json!([])));
    }
    visible(&st, &h, id).await?;
    let st2 = st.clone();
    let faces = tokio::task::spawn_blocking(move || {
        let fs = st2.lib.faces_of(id)?;
        let mut people = st2.lib.people()?;
        people.extend(st2.lib.hidden_people()?);
        Ok::<_, fg_core::Error>(
            fs.into_iter()
                .map(|f| {
                    let p = f.person.and_then(|p| people.iter().find(|x| x.id == p));
                    json!({
                        "id": f.id, "x": f.x, "y": f.y, "w": f.w, "h": f.h,
                        "person": p.map(|p| p.id),
                        "name": p.and_then(|p| p.name.clone()),
                    })
                })
                .collect::<Vec<_>>(),
        )
    })
    .await
    .map_err(internal)??;
    Ok(Json(json!(faces)))
}

#[derive(Deserialize)]
struct SizeQ {
    s: Option<u32>,
}

async fn face_thumb(
    State(st): State<App>,
    h: HeaderMap,
    Path(id): Path<i64>,
    Query(q): Query<SizeQ>,
) -> R<Response> {
    need_on(&st)?;
    let st2 = st.clone();
    let f = tokio::task::spawn_blocking(move || st2.lib.face(id))
        .await
        .map_err(internal)??;
    let hidden = visible(&st, &h, f.item).await?.hidden;
    let size = q.s.unwrap_or(160).clamp(32, 512);
    let st2 = st.clone();
    let jpg = tokio::task::spawn_blocking(move || st2.lib.face_thumb(id, size))
        .await
        .map_err(internal)??;
    Ok((
        [
            (header::CONTENT_TYPE, "image/jpeg"),
            (
                header::CACHE_CONTROL,
                if hidden {
                    "no-store"
                } else {
                    "private, max-age=3600"
                },
            ),
        ],
        jpg,
    )
        .into_response())
}

// ---------- background removal ----------

async fn mask(State(st): State<App>, h: HeaderMap, Path(id): Path<i64>) -> R<Response> {
    need_on(&st)?;
    let it = visible(&st, &h, id).await?;
    if *st.ai.phase.lock().unwrap() != "ready" {
        return Err(ApiError(
            StatusCode::SERVICE_UNAVAILABLE,
            "AI models are still downloading".into(),
        ));
    }
    let h = helper().ok_or_else(|| internal("the AI helper isn't installed"))?;
    // The helper has no key for encrypted items: it gets a readable copy until it's done.
    let plain = if it.encrypted {
        let st = st.clone();
        let c = tokio::task::spawn_blocking(move || st.lib.vault_plain(&it, true));
        Some(c.await.map_err(internal)??)
    } else {
        None
    };
    let mut run = tokio::process::Command::new(h);
    if let Some(p) = &plain {
        run.arg("mask").arg("--file").arg(&p.path);
    } else {
        run.arg("mask");
    }
    let run = run
        .arg("--data")
        .arg(st.lib.data_dir())
        .arg("--id")
        .arg(id.to_string())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .output();
    let out = tokio::time::timeout(Duration::from_secs(180), run)
        .await
        .map_err(|_| internal("finding the subject took too long"))?
        .map_err(internal)?;
    if !out.status.success() {
        let msg = String::from_utf8_lossy(&out.stderr);
        let msg = msg.trim().trim_start_matches("fluidgallery-ai: ");
        return Err(internal(if msg.is_empty() {
            "couldn't find the subject"
        } else {
            msg
        }));
    }
    let png = out.stdout;
    Ok((
        [
            (header::CONTENT_TYPE, "image/png"),
            (
                header::CACHE_CONTROL,
                if plain.is_some() {
                    "no-store"
                } else {
                    "private, max-age=600"
                },
            ),
        ],
        png,
    )
        .into_response())
}
