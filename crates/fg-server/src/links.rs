//! Linking devices and syncing them.
//!
//! One device makes a one-time code (valid 10 minutes, 5 tries). The other device types it
//! with the first device's address. Both sides derive a key from the code with Argon2id and
//! use it to swap random halves of a new link key, so the code never crosses the network
//! and the link key is never derived from the short code alone. After that, the device that
//! knows the other's address connects every few minutes: it sends its new changes and gets
//! the other's back, each request and answer sealed with the link key (XChaCha20-Poly1305).
//! The address can be plain HTTP on a home network: nothing readable crosses it.
//! This design hasn't had a third-party review yet.

use crate::api::{bad, unlocked, ApiError, R};
use crate::App;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::routing::{delete, get, post};
use axum::{Json, Router};
use fg_core::crypto::{argon2id, hex, open_blob, random, seal, unhex};
use fg_core::sync::Change;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::ops::Not;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

const PEERS: &str = "sync_peers";
const INVITE_SECS: i64 = 600;
const INVITE_TRIES: u32 = 5;
const BATCH: usize = 2000;
const ALPHABET: &[u8] = b"23456789ABCDEFGHJKMNPQRSTVWXYZ";

#[derive(Clone, Serialize, Deserialize)]
pub struct Peer {
    pub id: String,
    pub name: String,
    /// Where to reach it. Empty when it connects to us.
    #[serde(default)]
    pub url: String,
    pub key: String,
    /// Their change number we have up to.
    #[serde(default)]
    pub pull: i64,
    /// Our change number they have up to.
    #[serde(default)]
    pub push: i64,
    #[serde(default)]
    pub linked: i64,
    #[serde(default)]
    pub last_sync: i64,
    #[serde(default)]
    pub last_error: Option<String>,
    /// Send my photos and videos to this device.
    #[serde(default)]
    pub send: bool,
    /// Save this device's photos and videos here.
    #[serde(default)]
    pub save: bool,
    /// My item id up to which files were offered to them.
    #[serde(default)]
    pub sent_after: i64,
    /// Their item id up to which files were fetched.
    #[serde(default)]
    pub fetched_after: i64,
    /// Why files aren't moving, when it's the other side's setting.
    #[serde(default)]
    pub note: Option<String>,
}

impl Peer {
    fn public(&self) -> Value {
        json!({ "id": self.id, "name": self.name, "url": self.url, "linked": self.linked,
                "lastSync": self.last_sync, "lastError": self.last_error, "dials": !self.url.is_empty(),
                "send": self.send, "save": self.save, "note": self.note })
    }
    fn key(&self) -> Result<[u8; 32], String> {
        unhex(&self.key)
            .and_then(|k| k.try_into().ok())
            .ok_or_else(|| "bad link key".to_string())
    }
}

struct Invite {
    code: String,
    created: i64,
    tries: u32,
}

static INVITE: Mutex<Option<Invite>> = Mutex::new(None);
static LOCK: Mutex<()> = Mutex::new(());
static SYNCING: Mutex<()> = Mutex::new(());

fn load(st: &App) -> Vec<Peer> {
    st.lib
        .setting(PEERS)
        .ok()
        .flatten()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save(st: &App, p: &[Peer]) -> fg_core::Result<()> {
    st.lib
        .set_setting(PEERS, &serde_json::to_string(p).expect("json"))
}

fn upsert(st: &App, peer: Peer) -> fg_core::Result<()> {
    let _g = LOCK.lock().unwrap();
    let mut all = load(st);
    all.retain(|p| p.id != peer.id);
    all.push(peer);
    save(st, &all)
}

fn update(st: &App, id: &str, f: impl FnOnce(&mut Peer)) -> fg_core::Result<()> {
    let _g = LOCK.lock().unwrap();
    let mut all = load(st);
    if let Some(p) = all.iter_mut().find(|p| p.id == id) {
        f(p);
    }
    save(st, &all)
}

fn device_name(st: &App) -> String {
    st.lib
        .setting("device_name")
        .ok()
        .flatten()
        .map(|s| serde_json::from_str::<String>(&s).unwrap_or(s))
        .filter(|s| !s.trim().is_empty())
        .or_else(|| std::env::var("COMPUTERNAME").ok())
        .or_else(|| {
            std::fs::read_to_string("/etc/hostname")
                .ok()
                .map(|s| s.trim().to_string())
        })
        .filter(|s| !s.trim().is_empty())
        .map(|s| clean_name(&s))
        .unwrap_or_else(|| "FluidGallery".into())
}

fn normalize(code: &str) -> String {
    code.to_ascii_uppercase()
        .bytes()
        .filter(|b| ALPHABET.contains(b))
        .map(char::from)
        .collect()
}

fn code_key(code: &str) -> fg_core::Result<[u8; 32]> {
    argon2id(
        &normalize(code),
        b"fluidgallery-link-code-v1",
        19 * 1024,
        2,
        1,
    )
}

fn link_key(ra: &[u8], rb: &[u8], a: &str, b: &str) -> String {
    let mut m = Vec::new();
    for p in [ra, rb, a.as_bytes(), b.as_bytes()] {
        m.extend((p.len() as u32).to_be_bytes());
        m.extend(p);
    }
    hex(&blake3::derive_key(
        "FluidGallery 2026 device link key v1",
        &m,
    ))
}

fn hexid(s: &str) -> bool {
    !s.is_empty() && s.len() <= 64 && s.bytes().all(|b| b.is_ascii_hexdigit())
}

fn clean_name(s: &str) -> String {
    let s: String = s.chars().filter(|c| !c.is_control()).take(60).collect();
    if s.trim().is_empty() {
        "Device".into()
    } else {
        s.trim().into()
    }
}

fn need_unlock(st: &App, h: &HeaderMap) -> R<()> {
    if unlocked(st, h) {
        Ok(())
    } else {
        Err(ApiError(
            StatusCode::FORBIDDEN,
            "unlock hidden items first: linked devices sync them".into(),
        ))
    }
}

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, ApiError> + Send + 'static,
) -> R<T> {
    tokio::task::spawn_blocking(f)
        .await
        .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
}

pub fn router() -> Router<App> {
    Router::new()
        .route("/api/links", get(list))
        .route("/api/links/invite", post(invite).delete(cancel_invite))
        .route("/api/links/join", post(join))
        .route("/api/links/{id}", delete(unlink).patch(rename))
        .route("/api/links/{id}/sync", post(sync_now))
        // Device to device; these check their own seals instead of a session.
        .route("/api/link/pair", post(pair))
        .route("/api/link/sync", post(exchange))
        .route("/api/link/files", post(files))
}

/// Paths the sign-in check lets through.
pub fn is_device_route(p: &str) -> bool {
    p == "/api/link/pair" || p == "/api/link/sync" || p == "/api/link/files"
}

async fn list(State(st): State<App>) -> R<Json<Value>> {
    let inv = INVITE
        .lock()
        .unwrap()
        .as_ref()
        .filter(|i| fg_core::now() - i.created < INVITE_SECS)
        .map(|i| json!({ "code": pretty(&i.code), "expires": i.created + INVITE_SECS }));
    Ok(Json(json!({
        "device": { "id": st.lib.device_id()?, "name": device_name(&st) },
        "peers": load(&st).iter().map(Peer::public).collect::<Vec<_>>(),
        "invite": inv,
    })))
}

fn pretty(code: &str) -> String {
    code.as_bytes()
        .chunks(4)
        .map(|c| String::from_utf8_lossy(c).to_string())
        .collect::<Vec<_>>()
        .join("-")
}

async fn invite(State(st): State<App>, h: HeaderMap) -> R<Json<Value>> {
    need_unlock(&st, &h)?;
    let code: String = random::<12>()
        .iter()
        .map(|b| ALPHABET[*b as usize % ALPHABET.len()] as char)
        .collect();
    let created = fg_core::now();
    *INVITE.lock().unwrap() = Some(Invite {
        code: code.clone(),
        created,
        tries: 0,
    });
    Ok(Json(
        json!({ "code": pretty(&code), "expires": created + INVITE_SECS }),
    ))
}

async fn cancel_invite() -> Json<Value> {
    *INVITE.lock().unwrap() = None;
    Json(json!({ "ok": true }))
}

#[derive(Serialize, Deserialize)]
struct PairMsg {
    id: String,
    name: String,
    #[serde(rename = "box")]
    sealed: String,
}

#[derive(Serialize, Deserialize)]
struct PairInner {
    r: String,
    id: String,
    #[serde(default)]
    peer: String,
}

/// The other device's half of pairing (we made the code).
async fn pair(State(st): State<App>, Json(m): Json<PairMsg>) -> R<Json<Value>> {
    let code = {
        let mut g = INVITE.lock().unwrap();
        match g.as_mut() {
            Some(i) if fg_core::now() - i.created < INVITE_SECS && i.tries < INVITE_TRIES => {
                i.tries += 1;
                i.code.clone()
            }
            _ => {
                *g = None;
                return Err(ApiError(
                    StatusCode::NOT_FOUND,
                    "no code is waiting on this device: make a new one".into(),
                ));
            }
        }
    };
    if !hexid(&m.id) {
        return Err(bad("bad device id"));
    }
    let st2 = st.clone();
    blocking(move || {
        let k = code_key(&code)?;
        let fail = || ApiError(StatusCode::FORBIDDEN, "the code doesn't match".into());
        let plain = open_blob(&k, b"link-pair-b", &unhex(&m.sealed).ok_or_else(fail)?)
            .map_err(|_| fail())?;
        let inner: PairInner = serde_json::from_slice(&plain).map_err(|_| fail())?;
        let rb = unhex(&inner.r).filter(|r| r.len() == 32).ok_or_else(fail)?;
        let me = st2.lib.device_id()?;
        if inner.id != m.id || m.id == me {
            return Err(fail());
        }
        *INVITE.lock().unwrap() = None;
        let ra = random::<32>();
        upsert(
            &st2,
            Peer {
                id: m.id.clone(),
                name: clean_name(&m.name),
                url: String::new(),
                key: link_key(&ra, &rb, &me, &m.id),
                pull: 0,
                push: 0,
                linked: fg_core::now(),
                last_sync: 0,
                last_error: None,
                send: false,
                save: false,
                sent_after: 0,
                fetched_after: 0,
                note: None,
            },
        )?;
        let reply = PairInner {
            r: hex(&ra),
            id: me.clone(),
            peer: m.id,
        };
        let sealed = hex(&seal(
            &k,
            b"link-pair-a",
            &serde_json::to_vec(&reply).expect("json"),
        ));
        Ok(Json(json!(PairMsg {
            id: me,
            name: device_name(&st2),
            sealed
        })))
    })
    .await
}

// ring's provider is fine here: everything sent between devices is already sealed with the
// link key, so TLS only hides which addresses talk; aws-lc-rs would add megabytes.
#[allow(deprecated)]
fn agent() -> ureq::Agent {
    let tls = ureq::tls::TlsConfig::builder()
        .provider(ureq::tls::TlsProvider::Rustls)
        .unversioned_rustls_crypto_provider(Arc::new(rustls::crypto::ring::default_provider()))
        .build();
    ureq::Agent::config_builder()
        .tls_config(tls)
        .http_status_as_error(false)
        .timeout_global(Some(Duration::from_secs(60)))
        .max_redirects(0)
        .build()
        .into()
}

fn post_json(url: &str, body: &Value) -> Result<Value, String> {
    crate::net_check()?;
    let mut r = agent()
        .post(url)
        .header("content-type", "application/json")
        .send(body.to_string())
        .map_err(|e| format!("can't reach the other device: {e}"))?;
    let status = r.status();
    let text = r
        .body_mut()
        .with_config()
        .limit(64 * 1024 * 1024)
        .read_to_string()
        .map_err(|e| format!("bad answer: {e}"))?;
    let v: Value = serde_json::from_str(&text)
        .map_err(|_| format!("that address didn't answer like FluidGallery (HTTP {status})"))?;
    if !status.is_success() {
        return Err(v["error"]
            .as_str()
            .unwrap_or("the other device said no")
            .to_string());
    }
    Ok(v)
}

fn base_url(u: &str) -> Result<String, ApiError> {
    let u = u.trim().trim_end_matches('/');
    let u = if u.contains("://") {
        u.to_string()
    } else {
        format!("http://{u}")
    };
    if !(u.starts_with("http://") || u.starts_with("https://"))
        || u.len() > 300
        || u.contains(char::is_whitespace)
    {
        return Err(bad(
            "type the other device's address, like http://192.168.1.20:8787",
        ));
    }
    Ok(u)
}

#[derive(Deserialize)]
struct JoinBody {
    url: String,
    code: String,
}

/// Links to a device that showed a code.
async fn join(State(st): State<App>, h: HeaderMap, Json(b): Json<JoinBody>) -> R<Json<Value>> {
    need_unlock(&st, &h)?;
    let url = base_url(&b.url)?;
    if normalize(&b.code).len() != 12 {
        return Err(bad("the code has 12 letters and numbers"));
    }
    let st2 = st.clone();
    let peer = blocking(move || {
        let k = code_key(&b.code)?;
        let me = st2.lib.device_id()?;
        let rb = random::<32>();
        let inner = PairInner {
            r: hex(&rb),
            id: me.clone(),
            peer: String::new(),
        };
        let msg = PairMsg {
            id: me.clone(),
            name: device_name(&st2),
            sealed: hex(&seal(
                &k,
                b"link-pair-b",
                &serde_json::to_vec(&inner).expect("json"),
            )),
        };
        let v = post_json(&format!("{url}/api/link/pair"), &json!(msg)).map_err(|e| bad(&e))?;
        let reply: PairMsg = serde_json::from_value(v).map_err(|_| bad("unexpected answer"))?;
        let plain = unhex(&reply.sealed)
            .and_then(|s| open_blob(&k, b"link-pair-a", &s).ok())
            .ok_or_else(|| bad("the other device answered with a different code"))?;
        let ri: PairInner = serde_json::from_slice(&plain).map_err(|_| bad("unexpected answer"))?;
        let ra = unhex(&ri.r)
            .filter(|r| r.len() == 32)
            .ok_or_else(|| bad("unexpected answer"))?;
        if ri.id != reply.id || ri.peer != me || !hexid(&reply.id) {
            return Err(bad("unexpected answer"));
        }
        let p = Peer {
            id: reply.id.clone(),
            name: clean_name(&reply.name),
            url,
            key: link_key(&ra, &rb, &reply.id, &me),
            pull: 0,
            push: 0,
            linked: fg_core::now(),
            last_sync: 0,
            last_error: None,
            send: false,
            save: false,
            sent_after: 0,
            fetched_after: 0,
            note: None,
        };
        upsert(&st2, p.clone())?;
        Ok(p)
    })
    .await?;
    let st3 = st.clone();
    let id = peer.id.clone();
    tokio::task::spawn_blocking(move || {
        let _ = sync_peer(&st3, &id);
    });
    Ok(Json(peer.public()))
}

async fn unlink(State(st): State<App>, Path(id): Path<String>) -> R<Json<Value>> {
    let _g = LOCK.lock().unwrap();
    let mut all = load(&st);
    all.retain(|p| p.id != id);
    save(&st, &all)?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct EditBody {
    name: Option<String>,
    send: Option<bool>,
    save: Option<bool>,
}

async fn rename(
    State(st): State<App>,
    h: HeaderMap,
    Path(id): Path<String>,
    Json(b): Json<EditBody>,
) -> R<Json<Value>> {
    if b.send.is_some() || b.save.is_some() {
        need_unlock(&st, &h)?;
    }
    if b.save == Some(true)
        && st.cfg.read_only
        && incoming_dir(&st).starts_with(st.lib.data_dir()).not()
    {
        return Err(bad("this server is read-only"));
    }
    update(&st, &id, |p| {
        if let Some(n) = b.name {
            p.name = clean_name(&n);
        }
        if let Some(v) = b.send {
            p.send = v;
        }
        if let Some(v) = b.save {
            p.save = v;
        }
        p.note = None;
    })?;
    Ok(Json(json!({ "ok": true })))
}

async fn sync_now(State(st): State<App>, Path(id): Path<String>) -> R<Json<Value>> {
    let st2 = st.clone();
    let r = blocking(move || sync_peer(&st2, &id).map_err(|e| bad(&e))).await?;
    Ok(Json(r))
}

#[derive(Serialize, Deserialize)]
struct SyncReq {
    t: i64,
    n: String,
    /// Send us your changes after this.
    pull: i64,
    changes: Vec<Change>,
}

#[derive(Serialize, Deserialize)]
struct SyncRes {
    n: String,
    changes: Vec<Change>,
    next: i64,
    more: bool,
    name: String,
}

/// Connects to a peer we know the address of and swaps changes until both are up to date.
pub fn sync_peer(st: &App, id: &str) -> Result<Value, String> {
    let Ok(_one) = SYNCING.try_lock() else {
        return Err("already syncing".into());
    };
    let r = (|| -> Result<Value, String> {
        let peer = load(st)
            .into_iter()
            .find(|p| p.id == id)
            .ok_or("not linked")?;
        if peer.url.is_empty() {
            return Err("this device connects to us; it syncs when it next does".into());
        }
        let key = peer.key()?;
        let me = st.lib.device_id().map_err(|e| e.to_string())?;
        let (mut pull, mut push) = (peer.pull, peer.push);
        let (mut sent, mut got) = (0usize, 0usize);
        for _ in 0..1000 {
            let (mine, upto) = st
                .lib
                .changes_since(push, BATCH)
                .map_err(|e| e.to_string())?;
            let n = hex(&random::<16>());
            let req = SyncReq {
                t: fg_core::now(),
                n: n.clone(),
                pull,
                changes: mine,
            };
            let body = json!({ "id": me, "box": hex(&seal(&key, b"link-sync-req", &serde_json::to_vec(&req).expect("json"))) });
            let v = post_json(&format!("{}/api/link/sync", peer.url), &body)?;
            let sealed = v["box"]
                .as_str()
                .and_then(unhex)
                .ok_or("unexpected answer")?;
            let plain = open_blob(&key, b"link-sync-res", &sealed)
                .map_err(|_| "the other device answered with a different key: link again")?;
            let res: SyncRes = serde_json::from_slice(&plain).map_err(|_| "unexpected answer")?;
            if res.n != n {
                return Err("unexpected answer".into());
            }
            sent += req.changes.len();
            push = upto;
            got += st
                .lib
                .apply_changes(&res.changes)
                .map_err(|e| e.to_string())?;
            pull = res.next;
            let name = clean_name(&res.name);
            update(st, id, |p| {
                p.pull = pull;
                p.push = push;
                p.name = name;
            })
            .map_err(|e| e.to_string())?;
            let more_mine = st.lib.change_seq().map_err(|e| e.to_string())? > push;
            if !res.more && !more_mine {
                break;
            }
        }
        // Photos that were hidden on the other device.
        crate::vault::encrypt_soon(st);
        let files = move_files(st, id, &key, &me)?;
        Ok(json!({ "sent": sent, "received": got, "filesSent": files.0, "filesSaved": files.1 }))
    })();
    let now = fg_core::now();
    let _ = update(st, id, |p| match &r {
        Ok(_) => {
            p.last_sync = now;
            p.last_error = None;
        }
        Err(e) => p.last_error = Some(e.clone()),
    });
    r
}

/// A linked device connecting to us.
async fn exchange(State(st): State<App>, Json(b): Json<Value>) -> R<Json<Value>> {
    let st2 = st.clone();
    blocking(move || {
        let id = b["id"].as_str().unwrap_or_default().to_string();
        let deny = || ApiError(StatusCode::FORBIDDEN, "not linked".into());
        let peer = load(&st2).into_iter().find(|p| p.id == id).ok_or_else(deny)?;
        let key = peer.key().map_err(|_| deny())?;
        let sealed = b["box"].as_str().and_then(unhex).ok_or_else(deny)?;
        let plain = open_blob(&key, b"link-sync-req", &sealed).map_err(|_| deny())?;
        let req: SyncReq = serde_json::from_slice(&plain).map_err(|_| bad("bad request"))?;
        if (req.t - fg_core::now()).abs() > INVITE_SECS {
            return Err(bad("the clocks on the two devices are too far apart"));
        }
        st2.lib.apply_changes(&req.changes)?;
        crate::vault::encrypt_soon(&st2);
        let (changes, next) = st2.lib.changes_since(req.pull, BATCH)?;
        let more = changes.len() == BATCH;
        let now = fg_core::now();
        update(&st2, &id, |p| {
            p.last_sync = now;
            p.last_error = None;
        })?;
        let res = SyncRes { n: req.n, changes, next, more, name: device_name(&st2) };
        Ok(Json(json!({ "box": hex(&seal(&key, b"link-sync-res", &serde_json::to_vec(&res).expect("json"))) })))
    })
    .await
}

/// Syncs every linked device we can reach every few minutes, and tidies the change log daily.
pub fn spawn_scheduler(st: &App) {
    let st = st.clone();
    tokio::spawn(async move {
        let mut ticks = 0u32;
        loop {
            tokio::time::sleep(Duration::from_secs(120)).await;
            ticks += 1;
            let s2 = st.clone();
            let _ = tokio::task::spawn_blocking(move || {
                for p in load(&s2).into_iter().filter(|p| !p.url.is_empty()) {
                    let _ = sync_peer(&s2, &p.id);
                }
                if ticks.is_multiple_of(720) {
                    let _ = s2.lib.compact_changes();
                }
            })
            .await;
        }
    });
}

// ---------- copying photos and videos between linked devices ----------
//
// A file moves from X to Y when X has "send to Y" on and Y has "save X's here" on. The
// device that dials does the moving in both directions, in 1 MiB sealed pieces. Hidden
// items, the trash and missing originals are never offered.

const PIECE: usize = 1024 * 1024;

/// Seals a JSON header plus raw bytes.
fn frame(key: &[u8; 32], kind: &[u8], head: &Value, data: &[u8]) -> Vec<u8> {
    let h = head.to_string().into_bytes();
    let mut m = Vec::with_capacity(4 + h.len() + data.len());
    m.extend((h.len() as u32).to_be_bytes());
    m.extend(&h);
    m.extend(data);
    seal(key, kind, &m)
}

fn unframe(key: &[u8; 32], kind: &[u8], blob: &[u8]) -> Option<(Value, Vec<u8>)> {
    let m = open_blob(key, kind, blob).ok()?;
    let n = u32::from_be_bytes(m.get(..4)?.try_into().ok()?) as usize;
    let head = serde_json::from_slice(m.get(4..4 + n)?).ok()?;
    Some((head, m[4 + n..].to_vec()))
}

/// Where files from other devices go: a folder in the library.
fn incoming_dir(st: &App) -> PathBuf {
    st.lib
        .setting("incoming_folder")
        .ok()
        .flatten()
        .map(|s| serde_json::from_str::<String>(&s).unwrap_or(s))
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| st.lib.data_dir().join("from-devices"))
}

fn safe_part(s: &str) -> String {
    let s: String = s
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || " ._-()".contains(c) {
                c
            } else {
                '_'
            }
        })
        .take(80)
        .collect();
    let s = s.trim().trim_start_matches('.').to_string();
    if s.is_empty() {
        "file".into()
    } else {
        s
    }
}

/// Writes one piece; on the last one checks the content and puts the file in place.
/// Returns Ok(true) when the file is complete.
fn store_piece(
    st: &App,
    from: &str,
    hash: &str,
    name: &str,
    offset: u64,
    total: u64,
    data: &[u8],
) -> Result<bool, String> {
    use std::io::Write;
    if !hexid(hash) || total > 64 * 1024 * 1024 * 1024 {
        return Err("bad file".into());
    }
    let dir = incoming_dir(st).join(safe_part(from));
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    // A dot file, so scans skip it; the real extension, so the hash treats videos the same way.
    let ext = safe_part(name)
        .rsplit_once('.')
        .map(|(_, e)| e.to_string())
        .unwrap_or_default();
    let part = dir.join(format!(".{hash}-partial.{ext}"));
    let have = std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
    if offset != have {
        if offset == 0 {
            let _ = std::fs::remove_file(&part);
        } else {
            return Err(format!("resume at {have}"));
        }
    }
    let mut f = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&part)
        .map_err(|e| e.to_string())?;
    f.write_all(data).map_err(|e| e.to_string())?;
    let len = offset + data.len() as u64;
    if len < total {
        return Ok(false);
    }
    drop(f);
    if len != total || fg_core::content_hash(&part).ok().as_deref() != Some(hash) {
        let _ = std::fs::remove_file(&part);
        return Err("the copy didn't match; it will be sent again".into());
    }
    place(st, &dir, &part, name).map(|_| true)
}

fn place(st: &App, dir: &std::path::Path, tmp: &std::path::Path, name: &str) -> Result<(), String> {
    let name = safe_part(name);
    let (stem, ext) = match name.rsplit_once('.') {
        Some((a, b)) => (a.to_string(), format!(".{b}")),
        None => (name.clone(), String::new()),
    };
    let mut dest = dir.join(&name);
    let mut i = 2;
    while dest.exists() {
        dest = dir.join(format!("{stem} ({i}){ext}"));
        i += 1;
    }
    std::fs::rename(tmp, &dest).map_err(|e| e.to_string())?;
    st.lib.wrote(&dest);
    let root = incoming_dir(st);
    let listed = st
        .lib
        .folders()
        .map(|f| {
            f.iter()
                .any(|x| std::path::Path::new(x) == root || root.starts_with(x))
        })
        .unwrap_or(false);
    if !listed {
        st.lib
            .add_folder(&root.to_string_lossy())
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// A linked device asking about, fetching or sending files.
async fn files(State(st): State<App>, body: axum::body::Bytes) -> R<axum::response::Response> {
    let st2 = st.clone();
    blocking(move || {
        let deny = || ApiError(StatusCode::FORBIDDEN, "not linked".into());
        let nl = body.iter().position(|b| *b == b'\n').ok_or_else(deny)?;
        let id = std::str::from_utf8(&body[..nl])
            .map_err(|_| deny())?
            .to_string();
        let peer = load(&st2)
            .into_iter()
            .find(|p| p.id == id)
            .ok_or_else(deny)?;
        let key = peer.key().map_err(|_| deny())?;
        let (h, data) = unframe(&key, b"link-files-req", &body[nl + 1..]).ok_or_else(deny)?;
        if (h["t"].as_i64().unwrap_or(0) - fg_core::now()).abs() > INVITE_SECS {
            return Err(bad("the clocks on the two devices are too far apart"));
        }
        let n = h["n"].clone();
        let (head, out): (Value, Vec<u8>) = match h["op"].as_str().unwrap_or("") {
            "list" => {
                if !peer.send {
                    (json!({ "n": n, "allowed": false }), vec![])
                } else {
                    let f = st2
                        .lib
                        .shareable_after(h["after"].as_i64().unwrap_or(0), 500)?;
                    (json!({ "n": n, "allowed": true, "files": f }), vec![])
                }
            }
            "get" => {
                use std::io::{Read, Seek, SeekFrom};
                if !peer.send {
                    return Err(ApiError(StatusCode::FORBIDDEN, "not shared".into()));
                }
                let hash = h["hash"].as_str().unwrap_or("");
                let path = st2
                    .lib
                    .shareable_path(hash)?
                    .ok_or_else(|| ApiError(StatusCode::NOT_FOUND, "gone".into()))?;
                let mut f = std::fs::File::open(&path)
                    .map_err(|_| ApiError(StatusCode::NOT_FOUND, "gone".into()))?;
                let total = f.metadata().map(|m| m.len()).unwrap_or(0);
                let off = h["offset"].as_u64().unwrap_or(0).min(total);
                f.seek(SeekFrom::Start(off))
                    .map_err(|e| bad(&e.to_string()))?;
                let mut buf = Vec::with_capacity(PIECE);
                f.take(PIECE as u64)
                    .read_to_end(&mut buf)
                    .map_err(|e| bad(&e.to_string()))?;
                (json!({ "n": n, "total": total }), buf)
            }
            "have" => {
                let hashes: Vec<String> =
                    serde_json::from_value(h["hashes"].clone()).unwrap_or_default();
                let have: Vec<bool> = hashes
                    .iter()
                    .take(500)
                    .map(|x| st2.lib.has_hash(x).unwrap_or(true))
                    .collect();
                (
                    json!({ "n": n, "accepting": peer.save, "have": have }),
                    vec![],
                )
            }
            "put" => {
                if !peer.save {
                    return Err(ApiError(StatusCode::FORBIDDEN, "not accepting".into()));
                }
                let done = store_piece(
                    &st2,
                    &peer.name,
                    h["hash"].as_str().unwrap_or(""),
                    h["name"].as_str().unwrap_or("file"),
                    h["offset"].as_u64().unwrap_or(0),
                    h["total"].as_u64().unwrap_or(0),
                    &data,
                )
                .map_err(|e| bad(&e))?;
                (json!({ "n": n, "done": done }), vec![])
            }
            "done" => (json!({ "n": n }), vec![]),
            _ => return Err(bad("unknown request")),
        };
        if h["op"] == "done" {
            let s3 = st2.clone();
            tokio::runtime::Handle::current().spawn(async move {
                crate::api::start_scan(&s3);
            });
        }
        let blob = frame(&key, b"link-files-res", &head, &out);
        Ok(axum::response::IntoResponse::into_response((
            [(axum::http::header::CONTENT_TYPE, "application/octet-stream")],
            blob,
        )))
    })
    .await
}

fn call(
    url: &str,
    me: &str,
    key: &[u8; 32],
    mut head: Value,
    data: &[u8],
) -> Result<(Value, Vec<u8>), String> {
    let n = hex(&random::<16>());
    head["n"] = json!(n);
    head["t"] = json!(fg_core::now());
    let mut body = format!("{me}\n").into_bytes();
    body.extend(frame(key, b"link-files-req", &head, data));
    crate::net_check()?;
    let mut r = agent()
        .post(&format!("{url}/api/link/files"))
        .header("content-type", "application/octet-stream")
        .send(&body[..])
        .map_err(|e| format!("can't reach the other device: {e}"))?;
    let status = r.status();
    let bytes = r
        .body_mut()
        .with_config()
        .limit(4 * PIECE as u64)
        .read_to_vec()
        .map_err(|e| format!("bad answer: {e}"))?;
    if !status.is_success() {
        let v: Value = serde_json::from_slice(&bytes).unwrap_or_default();
        return Err(v["error"]
            .as_str()
            .unwrap_or("the other device said no")
            .to_string());
    }
    let (h, d) = unframe(key, b"link-files-res", &bytes).ok_or("unexpected answer")?;
    if h["n"] != json!(n) {
        return Err("unexpected answer".into());
    }
    Ok((h, d))
}

/// Sends and fetches files as both sides' settings allow. Returns (sent, saved).
fn move_files(st: &App, id: &str, key: &[u8; 32], me: &str) -> Result<(usize, usize), String> {
    let peer = load(st)
        .into_iter()
        .find(|p| p.id == id)
        .ok_or("not linked")?;
    let url = peer.url.clone();
    let (mut sent, mut saved) = (0, 0);
    let mut notes = Vec::new();
    if peer.send {
        let mut after = peer.sent_after;
        'send: loop {
            let batch = st
                .lib
                .shareable_after(after, 200)
                .map_err(|e| e.to_string())?;
            if batch.is_empty() {
                break;
            }
            let hashes: Vec<&str> = batch.iter().map(|f| f.hash.as_str()).collect();
            let (h, _) = call(
                &url,
                me,
                key,
                json!({ "op": "have", "hashes": hashes }),
                &[],
            )?;
            if h["accepting"] != json!(true) {
                notes.push(format!(
                    "{} isn't saving your photos yet: turn that on there",
                    peer.name
                ));
                break;
            }
            let have: Vec<bool> = serde_json::from_value(h["have"].clone()).unwrap_or_default();
            for (i, f) in batch.iter().enumerate() {
                if !have.get(i).copied().unwrap_or(true) {
                    use std::io::{Read, Seek, SeekFrom};
                    let Ok(mut file) = std::fs::File::open(&f.path) else {
                        continue;
                    };
                    let total = file.metadata().map(|m| m.len()).unwrap_or(0);
                    let mut off = 0u64;
                    let mut buf = Vec::with_capacity(PIECE);
                    loop {
                        buf.clear();
                        file.seek(SeekFrom::Start(off)).map_err(|e| e.to_string())?;
                        (&mut file)
                            .take(PIECE as u64)
                            .read_to_end(&mut buf)
                            .map_err(|e| e.to_string())?;
                        let head = json!({ "op": "put", "hash": f.hash, "name": f.name, "offset": off, "total": total });
                        match call(&url, me, key, head, &buf) {
                            Ok(_) => {}
                            Err(e) if e.starts_with("resume at ") => {
                                off = e[10..].parse().unwrap_or(0);
                                continue;
                            }
                            Err(e) => {
                                notes.push(e);
                                break 'send;
                            }
                        }
                        off += buf.len() as u64;
                        if off >= total || buf.is_empty() {
                            break;
                        }
                    }
                    sent += 1;
                }
                after = f.id;
                update(st, id, |p| p.sent_after = after).map_err(|e| e.to_string())?;
            }
        }
        if sent > 0 {
            let _ = call(&url, me, key, json!({ "op": "done" }), &[]);
        }
    }
    if peer.save {
        let mut after = peer.fetched_after;
        let mut got = std::collections::HashSet::new();
        'fetch: loop {
            let (h, _) = call(&url, me, key, json!({ "op": "list", "after": after }), &[])?;
            if h["allowed"] != json!(true) {
                notes.push(format!(
                    "{} isn't sending its photos yet: turn that on there",
                    peer.name
                ));
                break;
            }
            let list: Vec<fg_core::sync::SharedFile> =
                serde_json::from_value(h["files"].clone()).unwrap_or_default();
            if list.is_empty() {
                break;
            }
            for f in list {
                if !got.contains(&f.hash) && !st.lib.has_hash(&f.hash).map_err(|e| e.to_string())? {
                    got.insert(f.hash.clone());
                    let mut off = 0u64;
                    loop {
                        let (h, d) = match call(
                            &url,
                            me,
                            key,
                            json!({ "op": "get", "hash": f.hash, "offset": off }),
                            &[],
                        ) {
                            Ok(x) => x,
                            Err(e) if e == "gone" => break,
                            Err(e) => {
                                notes.push(e);
                                break 'fetch;
                            }
                        };
                        let total = h["total"].as_u64().unwrap_or(0);
                        let done = store_piece(st, &peer.name, &f.hash, &f.name, off, total, &d)?;
                        off += d.len() as u64;
                        if done {
                            saved += 1;
                            break;
                        }
                        if d.is_empty() {
                            break;
                        }
                    }
                }
                after = f.id;
                update(st, id, |p| p.fetched_after = after).map_err(|e| e.to_string())?;
            }
        }
        if saved > 0 {
            let s2 = st.clone();
            if let Ok(h) = tokio::runtime::Handle::try_current() {
                h.spawn(async move {
                    crate::api::start_scan(&s2);
                });
            }
        }
    }
    let note = if notes.is_empty() {
        None
    } else {
        Some(notes.join(". "))
    };
    update(st, id, |p| p.note = note).map_err(|e| e.to_string())?;
    Ok((sent, saved))
}
