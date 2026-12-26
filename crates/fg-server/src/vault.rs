//! Encrypted hidden items over the API: turning it on (with the recovery key), the background
//! work that encrypts what's hidden, and serving encrypted files.

use crate::api::{bad, need_unlocked, ApiError, R};
use crate::{pin, App};
use axum::body::{Body, Bytes};
use axum::extract::State;
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use fg_core::vault::{NewVault, Reader};
use serde::Deserialize;
use serde_json::{json, Value};
use std::io::{Read, Seek, SeekFrom};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

#[derive(Default)]
pub struct Work {
    /// A key whose recovery key is on screen, until the person says it's saved.
    offered: Mutex<Option<(NewVault, [u8; 32])>>,
    running: AtomicBool,
    again: AtomicBool,
    error: Mutex<Option<String>>,
}

impl Work {
    pub fn forget(&self) {
        *self.offered.lock().unwrap() = None;
        *self.error.lock().unwrap() = None;
    }
}

pub fn router() -> Router<App> {
    Router::new()
        .route("/api/vault", get(state))
        .route("/api/vault/setup", post(setup))
        .route("/api/vault/confirm", post(confirm))
        .route("/api/vault/recover", post(recover))
}

pub(crate) async fn off_thread<T: Send + 'static>(
    st: &App,
    f: impl FnOnce(&App) -> R<T> + Send + 'static,
) -> R<T> {
    let st = st.clone();
    tokio::task::spawn_blocking(move || f(&st))
        .await
        .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
}

async fn state(State(st): State<App>) -> R<Json<Value>> {
    off_thread(&st, |st| {
        Ok(Json(json!({
            "on": st.lib.vault_on(),
            "encrypted": st.lib.vault_count()?,
            "waiting": st.lib.vault_pending()?.len(),
            "working": st.vault.running.load(Ordering::SeqCst),
            "error": *st.vault.error.lock().unwrap(),
            "elsewhere": st.lib.vault_foreign()?,
            "readOnly": st.cfg.read_only,
        })))
    })
    .await
}

fn writable(st: &App) -> R<()> {
    if st.cfg.read_only {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "this server is read-only, so hidden files stay as they are".into(),
        ));
    }
    Ok(())
}

#[derive(Deserialize)]
struct PinB {
    pin: String,
}

/// Makes the key for hidden items, or a new recovery key when there's one already, and shows the
/// recovery key. Nothing changes until `confirm`.
async fn setup(State(st): State<App>, h: HeaderMap, Json(b): Json<PinB>) -> R<Json<Value>> {
    writable(&st)?;
    need_unlocked(&st, &h)?;
    let typed = crate::api::real_pin(&st, &b.pin).await?;
    off_thread(&st, move |st| {
        if st.lib.vault_on() && !st.lib.vault_unlock(&typed.kek)? {
            return Err(bad(
                "your PIN doesn't open the key for hidden items; use your recovery key",
            ));
        }
        let v = st.lib.vault_new()?;
        let code = v.recovery.clone();
        *st.vault.offered.lock().unwrap() = Some((v, typed.kek));
        Ok(Json(json!({ "recoveryKey": code })))
    })
    .await
}

/// The person has saved the recovery key: from now on hidden items are encrypted, those hidden
/// before included.
async fn confirm(State(st): State<App>, h: HeaderMap) -> R<Json<Value>> {
    writable(&st)?;
    need_unlocked(&st, &h)?;
    off_thread(&st, |st| {
        let (v, kek) = st
            .vault
            .offered
            .lock()
            .unwrap()
            .take()
            .ok_or_else(|| bad("start again: the recovery key wasn't kept"))?;
        st.lib.vault_start(&v, &kek)?;
        Ok(())
    })
    .await?;
    encrypt_soon(&st);
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct RecoverB {
    key: String,
    /// The new PIN or password when it was forgotten; else the current one.
    pin: String,
    kind: Option<String>,
}

/// The recovery key: sets a new PIN when it was forgotten, or brings back hidden items that
/// another install (or this app before it was reinstalled) left in the library folders.
async fn recover(State(st): State<App>, h: HeaderMap, Json(b): Json<RecoverB>) -> R<Response> {
    let _one = st.pin_gate.lock().await;
    let key = b.key.clone();
    if off_thread(&st, move |st| Ok(st.lib.vault_unlock_recovery(&key)?)).await? {
        let kind = b.kind.as_deref().unwrap_or_else(|| pin::kind_of(&b.pin));
        let r = match pin::check_new(&b.pin, kind) {
            Ok(()) => crate::api::save_pin(&st, &b.pin, kind).await,
            Err(e) => Err(bad(&e)),
        };
        if let Err(e) = r {
            if !st.unlocks.any() {
                st.lib.vault_lock();
            }
            return Err(e);
        }
        pin::right(&st);
        return Ok(crate::api::unlocked_answer(
            &st,
            &h,
            json!({ "ok": true, "reset": true }),
        ));
    }
    // Not this library's own: only for someone who is in already.
    if crate::applock::access(&st, &h) != crate::applock::Access::Full
        || !crate::api::unlocked(&st, &h)
    {
        return Err(ApiError(
            StatusCode::UNAUTHORIZED,
            "that isn't the recovery key".into(),
        ));
    }
    let typed = crate::api::real_pin_held(&st, &b.pin).await?;
    let n = off_thread(&st, move |st| {
        Ok(st.lib.vault_recover(&b.key, &typed.kek)?)
    })
    .await?;
    let Some(n) = n else {
        return Err(ApiError(
            StatusCode::BAD_REQUEST,
            "that recovery key doesn't open any hidden items here".into(),
        ));
    };
    crate::api::changed(&st);
    encrypt_soon(&st);
    Ok(Json(json!({ "ok": true, "found": n })).into_response())
}

/// After Hidden was unlocked: adds encrypted files the catalog doesn't know and shows what a
/// linked device showed again meanwhile.
pub fn after_unlock(st: &App) {
    if st.cfg.read_only || !st.lib.vault_is_open() {
        return;
    }
    let st = st.clone();
    tokio::task::spawn_blocking(move || {
        let mut n = st.lib.vault_adopt().unwrap_or(0);
        for id in st.lib.vault_shown_elsewhere().unwrap_or_default() {
            match st.lib.vault_show(id) {
                Ok(()) => n += 1,
                Err(e) => eprintln!("fluidgallery: can't show a hidden item again: {e}"),
            }
        }
        if n > 0 {
            changed(&st);
        }
    });
}

fn changed(st: &App) {
    crate::api::changed(st);
}

/// Encrypts whatever is hidden and still readable, in the background.
pub fn encrypt_soon(st: &App) {
    if st.cfg.read_only || !st.lib.vault_on() {
        return;
    }
    st.vault.again.store(true, Ordering::SeqCst);
    if st.vault.running.swap(true, Ordering::SeqCst) {
        return;
    }
    let st = st.clone();
    tokio::task::spawn_blocking(move || {
        while st.vault.again.swap(false, Ordering::SeqCst) {
            let mut error = None;
            let mut n = 0;
            for id in st.lib.vault_pending().unwrap_or_default() {
                match st.lib.vault_hide(id) {
                    Ok(true) => n += 1,
                    Ok(false) | Err(fg_core::Error::NotFound) => {}
                    Err(e) => error = Some(e.to_string()),
                }
            }
            *st.vault.error.lock().unwrap() = error;
            if n > 0 {
                changed(&st);
            }
        }
        st.vault.running.store(false, Ordering::SeqCst);
        // Asked again between the last look and the store.
        if st.vault.again.load(Ordering::SeqCst) {
            encrypt_soon(&st);
        }
    });
}

// ---------- files ----------

/// The part of a file a `Range` header asks for: `Ok(None)` for all of it.
fn range(h: Option<&str>, len: u64) -> Result<Option<(u64, u64)>, ()> {
    let Some(r) = h.and_then(|h| h.trim().strip_prefix("bytes=")) else {
        return Ok(None);
    };
    // Several parts at once: answering with all of it is allowed.
    let Some((a, b)) = r.split_once('-').filter(|_| !r.contains(',')) else {
        return Ok(None);
    };
    let (from, to) = match (a.trim().parse::<u64>(), b.trim().parse::<u64>()) {
        (Ok(a), Ok(b)) if a <= b => (a, b.min(len.saturating_sub(1))),
        (Ok(a), Err(_)) if b.trim().is_empty() => (a, len.saturating_sub(1)),
        (Err(_), Ok(n)) if a.trim().is_empty() && n > 0 => {
            (len.saturating_sub(n), len.saturating_sub(1))
        }
        _ => return Ok(None),
    };
    if from >= len {
        return Err(());
    }
    Ok(Some((from, to)))
}

/// Answers with an encrypted file's content, decrypted as it's sent. Videos ask for parts.
pub fn serve(r: Reader, mime: &str, want: Option<&str>) -> Response {
    let len = r.len();
    let (status, from, n) = match range(want, len) {
        Ok(None) => (StatusCode::OK, 0, len),
        Ok(Some((a, b))) => (StatusCode::PARTIAL_CONTENT, a, b - a + 1),
        Err(()) => {
            return (
                StatusCode::RANGE_NOT_SATISFIABLE,
                [(header::CONTENT_RANGE, format!("bytes */{len}"))],
            )
                .into_response()
        }
    };
    let body = futures_util::stream::unfold(Some((r, from, n)), |s| async move {
        let (mut r, at, left) = s.filter(|s| s.2 > 0)?;
        let next = tokio::task::spawn_blocking(move || {
            let mut b = vec![0u8; left.min(512 * 1024) as usize];
            r.seek(SeekFrom::Start(at))?;
            r.read_exact(&mut b)?;
            std::io::Result::Ok((r, b))
        })
        .await
        .map_err(std::io::Error::other)
        .and_then(|x| x);
        Some(match next {
            Ok((r, b)) => {
                let k = b.len() as u64;
                (Ok(Bytes::from(b)), Some((r, at + k, left - k)))
            }
            Err(e) => (Err(e), None),
        })
    });
    let mut out = (status, Body::from_stream(body)).into_response();
    let h = out.headers_mut();
    let v = |s: String| HeaderValue::from_str(&s).ok();
    let mut put = |k, x: Option<HeaderValue>| x.map(|x| h.insert(k, x));
    put(header::CONTENT_TYPE, v(mime.into()));
    put(header::CONTENT_LENGTH, v(n.to_string()));
    put(header::ACCEPT_RANGES, v("bytes".into()));
    if status == StatusCode::PARTIAL_CONTENT {
        put(
            header::CONTENT_RANGE,
            v(format!("bytes {from}-{}/{len}", from + n - 1)),
        );
    }
    out
}

#[cfg(test)]
mod tests {
    use super::range;
    #[test]
    fn ranges() {
        assert_eq!(range(None, 10), Ok(None));
        assert_eq!(range(Some("bytes=0-"), 10), Ok(Some((0, 9))));
        assert_eq!(range(Some("bytes=2-4"), 10), Ok(Some((2, 4))));
        assert_eq!(range(Some("bytes=2-400"), 10), Ok(Some((2, 9))));
        assert_eq!(range(Some("bytes=-3"), 10), Ok(Some((7, 9))));
        assert_eq!(range(Some("bytes=-30"), 10), Ok(Some((0, 9))));
        assert_eq!(range(Some("bytes=10-"), 10), Err(()));
        assert_eq!(range(Some("bytes=0-1,4-5"), 10), Ok(None));
        assert_eq!(range(Some("bytes=x"), 10), Ok(None));
    }
}
