//! Encrypted, deduplicated backups to a folder (an external drive, a NAS share, a synced folder)
//! or to any [`Store`]: S3, WebDAV and the services rclone reaches live in the server.
//!
//! Layout of a backup:
//!
//! ```text
//! fluidgallery-backup.json   format, key-derivation settings and the sealed master key
//! data/ab/abcdef…            chunks: sealed, zstd-compressed pieces of files (4 MiB at most)
//! snapshots/<time>-<rand>    sealed JSON: which files, their chunks, albums, favorites, hidden
//! ```
//!
//! Every blob starts with a 4-byte header (`F G <format> <algorithm>`) followed by a 24-byte
//! random nonce and the XChaCha20-Poly1305 ciphertext; the header and the blob's kind are bound
//! in as associated data. The master key is random and sealed with a key derived from the
//! passphrase with Argon2id. Chunk names are keyed BLAKE3 hashes of the plaintext, so the
//! backup folder reveals neither file names nor contents, and identical data is stored once.
//! This design hasn't had a third-party review yet.

use crate::db::now;
use crate::{Error, Filter, Library, Result, View};
use chacha20poly1305::aead::{Aead, KeyInit, Payload};
use chacha20poly1305::XChaCha20Poly1305;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

mod store;
pub use store::{is_not_found, not_found, Folder, Store};

const CONFIG: &str = "fluidgallery-backup.json";
const FORMAT: u8 = 1;
const ALG_XCHACHA: u8 = 1;
const CHUNK: usize = 4 * 1024 * 1024;

pub fn random<const N: usize>() -> [u8; N] {
    let mut b = [0u8; N];
    getrandom::fill(&mut b).expect("system random source");
    b
}

pub fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

pub fn unhex(s: &str) -> Option<Vec<u8>> {
    if !s.len().is_multiple_of(2) {
        return None;
    }
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(s.get(i..i + 2)?, 16).ok())
        .collect()
}

#[derive(Serialize, Deserialize)]
struct Kdf {
    alg: String,
    m_kib: u32,
    t: u32,
    p: u32,
    salt: String,
}

#[derive(Serialize, Deserialize)]
struct Config {
    format: String,
    version: u32,
    id: String,
    created: i64,
    kdf: Kdf,
    /// The master key, sealed with the passphrase key.
    master: String,
    /// A keyed hash that shows whether a saved master key belongs to this backup.
    check: String,
}

fn key_check(master: &[u8; 32]) -> String {
    let k = blake3::derive_key("FluidGallery 2026 backup key check v1", master);
    blake3::keyed_hash(&k, b"fluidgallery-backup")
        .to_hex()
        .to_string()
}

/// An open backup.
pub struct Repo {
    store: Box<dyn Store>,
    /// Names of the chunks already stored, read once when first needed.
    chunks: Mutex<Option<HashSet<String>>>,
    pub id: String,
    master: [u8; 32],
    enc: [u8; 32],
    ids: [u8; 32],
}

pub fn seal(key: &[u8; 32], kind: &[u8], plain: &[u8]) -> Vec<u8> {
    let header = [b'F', b'G', FORMAT, ALG_XCHACHA];
    let nonce = random::<24>();
    let aad = [&header[..], kind].concat();
    let c = XChaCha20Poly1305::new(key.into());
    let ct = c
        .encrypt(
            (&nonce).into(),
            Payload {
                msg: plain,
                aad: &aad,
            },
        )
        .expect("encryption");
    [&header[..], &nonce[..], &ct].concat()
}

pub fn open_blob(key: &[u8; 32], kind: &[u8], blob: &[u8]) -> Result<Vec<u8>> {
    if blob.len() < 28 + 16 || &blob[..2] != b"FG" {
        return Err(Error::Invalid("not a FluidGallery backup file".into()));
    }
    if blob[2] != FORMAT || blob[3] != ALG_XCHACHA {
        return Err(Error::Invalid(
            "made by a newer version of FluidGallery".into(),
        ));
    }
    let aad = [&blob[..4], kind].concat();
    let nonce: [u8; 24] = blob[4..28].try_into().expect("24 bytes");
    let c = XChaCha20Poly1305::new(key.into());
    c.decrypt(
        (&nonce).into(),
        Payload {
            msg: &blob[28..],
            aad: &aad,
        },
    )
    .map_err(|_| Error::Invalid("damaged, or the wrong key".into()))
}

fn passphrase_key(pass: &str, k: &Kdf) -> Result<[u8; 32]> {
    let salt = unhex(&k.salt).ok_or_else(|| Error::Invalid("bad salt".into()))?;
    argon2id(pass, &salt, k.m_kib, k.t, k.p)
}

/// Argon2id with a 32-byte output.
pub fn argon2id(pass: &str, salt: &[u8], m_kib: u32, t: u32, p: u32) -> Result<[u8; 32]> {
    let params =
        argon2::Params::new(m_kib, t, p, Some(32)).map_err(|e| Error::Invalid(e.to_string()))?;
    let a = argon2::Argon2::new(argon2::Algorithm::Argon2id, argon2::Version::V0x13, params);
    let mut out = [0u8; 32];
    a.hash_password_into(pass.as_bytes(), salt, &mut out)
        .map_err(|e| Error::Invalid(e.to_string()))?;
    Ok(out)
}

fn write_atomic(p: &Path, data: &[u8]) -> Result<()> {
    if let Some(d) = p.parent() {
        std::fs::create_dir_all(d)?;
    }
    let tmp = p.with_extension(format!("tmp{}", hex(&random::<4>())));
    std::fs::write(&tmp, data)?;
    std::fs::rename(&tmp, p)?;
    Ok(())
}

/// Settings that belong to this install: its PINs and the key for hidden items. Restoring them
/// somewhere else would lock people out of what's hidden there.
fn own_secret(key: &str) -> bool {
    key == "salt" || key.starts_with("vault_") || (key.starts_with("lock_") && key != "lock_policy")
}

fn file_name(p: &str) -> String {
    Path::new(p)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default()
}

/// Which library folder a path is in, and its path inside it.
fn inside(folders: &[String], path: &str) -> Option<(usize, String)> {
    folders.iter().enumerate().find_map(|(i, f)| {
        let rel = path
            .strip_prefix(f.trim_end_matches(std::path::MAIN_SEPARATOR))?
            .strip_prefix(std::path::MAIN_SEPARATOR)?;
        Some((i, rel.replace('\\', "/")))
    })
}

/// One file in a snapshot.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SnapItem {
    /// Index into [`Snapshot::folders`].
    pub folder: usize,
    /// Path inside that folder, with `/` separators.
    pub rel: String,
    pub size: u64,
    pub mtime: i64,
    pub taken: i64,
    pub kind: String,
    pub fav: bool,
    pub hidden: bool,
    pub chunks: Vec<String>,
    /// The name of the encrypted file it was read from, for hidden items: how a later backup
    /// recognizes it while Hidden is locked.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vault: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SnapAlbum {
    pub name: String,
    /// Indexes into [`Snapshot::items`].
    pub items: Vec<usize>,
}

/// What a backup includes.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Include {
    pub photos: bool,
    pub videos: bool,
    pub hidden: bool,
    /// Albums, favorites and the hidden flag.
    pub organization: bool,
    pub settings: bool,
}

impl Default for Include {
    fn default() -> Self {
        Self {
            photos: true,
            videos: true,
            hidden: true,
            organization: true,
            settings: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Snapshot {
    pub id: String,
    pub time: i64,
    pub app_version: String,
    pub folders: Vec<String>,
    pub items: Vec<SnapItem>,
    pub albums: Vec<SnapAlbum>,
    pub settings: Option<serde_json::Map<String, serde_json::Value>>,
    pub include: Include,
}

#[derive(Debug, Clone, Serialize)]
pub struct SnapSummary {
    pub id: String,
    pub time: i64,
    pub items: usize,
    pub bytes: u64,
    pub albums: usize,
}

#[derive(Debug, Default, Clone, Serialize)]
pub struct Progress {
    pub files_done: u64,
    pub files_total: u64,
    pub bytes_done: u64,
    pub bytes_total: u64,
    pub new_bytes: u64,
    pub errors: Vec<String>,
}

#[derive(Debug, Default, Clone, Serialize)]
pub struct VerifyReport {
    pub chunks: u64,
    pub damaged: Vec<String>,
    pub missing: Vec<String>,
}

impl Repo {
    /// Makes a new backup in an empty (or new) folder.
    pub fn init(dir: impl AsRef<Path>, passphrase: &str) -> Result<Repo> {
        Self::init_in(Box::new(Folder::new(dir)), passphrase)
    }

    /// Makes a new backup in an empty place in any store.
    pub fn init_in(store: Box<dyn Store>, passphrase: &str) -> Result<Repo> {
        Self::init_in_with(store, passphrase, 64 * 1024, 3)
    }

    /// Like [`Repo::init`] with explicit Argon2id cost (tests use a small one).
    pub fn init_with(dir: impl AsRef<Path>, passphrase: &str, m_kib: u32, t: u32) -> Result<Repo> {
        Self::init_in_with(Box::new(Folder::new(dir)), passphrase, m_kib, t)
    }

    pub fn init_in_with(
        store: Box<dyn Store>,
        passphrase: &str,
        m_kib: u32,
        t: u32,
    ) -> Result<Repo> {
        if passphrase.chars().count() < 8 {
            return Err(Error::Invalid(
                "use a passphrase of at least 8 characters".into(),
            ));
        }
        if Self::exists_in(store.as_ref())? {
            return Err(Error::Invalid(
                "there's already a backup in this folder".into(),
            ));
        }
        store.prepare()?;
        let kdf = Kdf {
            alg: "argon2id".into(),
            m_kib,
            t,
            p: 1,
            salt: hex(&random::<16>()),
        };
        let master = random::<32>();
        let pk = passphrase_key(passphrase, &kdf)?;
        let cfg = Config {
            format: "fluidgallery-backup".into(),
            version: 1,
            id: hex(&random::<16>()),
            created: now(),
            master: hex(&seal(&pk, b"master", &master)),
            check: key_check(&master),
            kdf,
        };
        store.put(
            CONFIG,
            serde_json::to_string_pretty(&cfg).expect("json").as_bytes(),
        )?;
        // Read it back, so a place that accepts writes but loses them is caught now.
        Self::read_config(store.as_ref())?;
        Ok(Self::with_master(store, cfg.id, master))
    }

    fn read_config(store: &dyn Store) -> Result<Config> {
        let s = store.get(CONFIG).map_err(|e| {
            if is_not_found(&e) {
                Error::Invalid("no FluidGallery backup in this folder".into())
            } else {
                e
            }
        })?;
        let c: Config = serde_json::from_slice(&s)
            .map_err(|e| Error::Invalid(format!("backup settings unreadable: {e}")))?;
        if c.format != "fluidgallery-backup" || c.version != 1 {
            return Err(Error::Invalid(
                "made by a different version of FluidGallery".into(),
            ));
        }
        Ok(c)
    }

    pub fn exists(dir: impl AsRef<Path>) -> bool {
        dir.as_ref().join(CONFIG).exists()
    }

    /// Whether the store already holds a backup. Errors when the store can't be reached.
    pub fn exists_in(store: &dyn Store) -> Result<bool> {
        match store.get(CONFIG) {
            Ok(_) => Ok(true),
            Err(e) if is_not_found(&e) => Ok(false),
            Err(e) => Err(e),
        }
    }

    /// Opens a backup with its passphrase.
    pub fn open(dir: impl AsRef<Path>, passphrase: &str) -> Result<Repo> {
        Self::open_in(Box::new(Folder::new(dir)), passphrase)
    }

    pub fn open_in(store: Box<dyn Store>, passphrase: &str) -> Result<Repo> {
        let c = Self::read_config(store.as_ref())?;
        let pk = passphrase_key(passphrase, &c.kdf)?;
        let sealed = unhex(&c.master).ok_or_else(|| Error::Invalid("bad master key".into()))?;
        let m = open_blob(&pk, b"master", &sealed)
            .map_err(|_| Error::Invalid("wrong passphrase".into()))?;
        let master: [u8; 32] = m
            .try_into()
            .map_err(|_| Error::Invalid("bad master key".into()))?;
        Ok(Self::with_master(store, c.id, master))
    }

    /// Opens a backup with a saved master key (for scheduled backups).
    pub fn open_with_key(dir: impl AsRef<Path>, key_hex: &str) -> Result<Repo> {
        Self::open_with_key_in(Box::new(Folder::new(dir)), key_hex)
    }

    pub fn open_with_key_in(store: Box<dyn Store>, key_hex: &str) -> Result<Repo> {
        let c = Self::read_config(store.as_ref())?;
        let master: [u8; 32] = unhex(key_hex)
            .and_then(|v| v.try_into().ok())
            .ok_or_else(|| Error::Invalid("bad key".into()))?;
        let ok = key_check(&master)
            .bytes()
            .zip(c.check.bytes())
            .fold(c.check.len() ^ 64, |a, (x, y)| a | (x ^ y) as usize)
            == 0;
        if !ok {
            return Err(Error::Invalid(
                "the saved key doesn't match this backup".into(),
            ));
        }
        Ok(Self::with_master(store, c.id, master))
    }

    fn with_master(store: Box<dyn Store>, id: String, master: [u8; 32]) -> Repo {
        let enc = blake3::derive_key("FluidGallery 2026 backup encryption v1", &master);
        let ids = blake3::derive_key("FluidGallery 2026 backup chunk ids v1", &master);
        Repo {
            store,
            chunks: Mutex::new(None),
            id,
            master,
            enc,
            ids,
        }
    }

    /// The master key, to save for scheduled backups. Treat it like the passphrase.
    pub fn key_hex(&self) -> String {
        hex(&self.master)
    }

    pub fn store(&self) -> &dyn Store {
        self.store.as_ref()
    }

    fn chunk_key(id: &str) -> String {
        format!("data/{}/{id}", &id[..2])
    }

    /// Whether a chunk is stored. The list of chunks is read once and then kept up to date.
    pub fn has_chunk(&self, id: &str) -> Result<bool> {
        let mut g = self.chunks.lock().unwrap();
        if g.is_none() {
            *g = Some(self.chunk_names()?.into_keys().collect());
        }
        Ok(g.as_ref().is_some_and(|s| s.contains(id)))
    }

    /// Every stored chunk with its size.
    fn chunk_names(&self) -> Result<HashMap<String, u64>> {
        Ok(self
            .store
            .list("data")?
            .into_iter()
            .filter_map(|(k, n)| Some((k.rsplit('/').next()?.to_string(), n)))
            .filter(|(k, _)| k.len() == 64 && k.bytes().all(|b| b.is_ascii_hexdigit()))
            .collect())
    }

    /// Stores a piece of data once; returns its name and how many new bytes were written.
    pub fn put_chunk(&self, data: &[u8]) -> Result<(String, u64)> {
        let id = blake3::keyed_hash(&self.ids, data).to_hex().to_string();
        if self.has_chunk(&id)? {
            return Ok((id, 0));
        }
        let z = zstd::bulk::compress(data, 3)?;
        let blob = seal(&self.enc, b"chunk", &z);
        self.store.put(&Self::chunk_key(&id), &blob)?;
        if let Some(s) = self.chunks.lock().unwrap().as_mut() {
            s.insert(id.clone());
        }
        Ok((id, blob.len() as u64))
    }

    pub fn get_chunk(&self, id: &str) -> Result<Vec<u8>> {
        if id.len() < 2 || !id.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(Error::Invalid("bad chunk name".into()));
        }
        let blob = self.store.get(&Self::chunk_key(id))?;
        let z = open_blob(&self.enc, b"chunk", &blob)?;
        let data = zstd::stream::decode_all(&z[..])?;
        if blake3::keyed_hash(&self.ids, &data).to_hex().as_str() != id {
            return Err(Error::Invalid(format!(
                "chunk {} doesn't match its name",
                &id[..12]
            )));
        }
        Ok(data)
    }

    pub fn snapshot_ids(&self) -> Result<Vec<String>> {
        let mut v: Vec<String> = self
            .store
            .list("snapshots")?
            .into_iter()
            .map(|(k, _)| k)
            .filter(|n| !n.contains(['.', '/']) && !n.is_empty())
            .collect();
        v.sort();
        v.reverse();
        Ok(v)
    }

    pub fn load(&self, id: &str) -> Result<Snapshot> {
        if id.contains(['/', '\\', '.']) {
            return Err(Error::Invalid("bad snapshot name".into()));
        }
        let blob = self.store.get(&format!("snapshots/{id}"))?;
        let z = open_blob(&self.enc, b"snapshot", &blob)?;
        let json = zstd::stream::decode_all(&z[..])?;
        serde_json::from_slice(&json)
            .map_err(|e| Error::Invalid(format!("snapshot unreadable: {e}")))
    }

    pub fn snapshots(&self) -> Result<Vec<SnapSummary>> {
        let mut out = Vec::new();
        for id in self.snapshot_ids()? {
            let s = self.load(&id)?;
            out.push(SnapSummary {
                bytes: s.items.iter().map(|i| i.size).sum(),
                items: s.items.len(),
                albums: s.albums.len(),
                time: s.time,
                id,
            });
        }
        Ok(out)
    }

    fn save(&self, s: &Snapshot) -> Result<()> {
        let json = serde_json::to_vec(s).expect("json");
        let z = zstd::bulk::compress(&json, 9)?;
        self.store.put(
            &format!("snapshots/{}", s.id),
            &seal(&self.enc, b"snapshot", &z),
        )
    }

    /// Backs up the library. Files whose size and time match the last backup to this folder
    /// aren't read again.
    pub fn backup(
        &self,
        lib: &Library,
        inc: &Include,
        progress: &dyn Fn(&Progress),
    ) -> Result<Snapshot> {
        let folders = lib.folders()?;
        let mut items = lib.list(&Filter {
            limit: Some(1_000_000),
            hidden_folders: true,
            ..Default::default()
        })?;
        if inc.hidden {
            items.extend(lib.list(&Filter {
                view: View::Hidden,
                limit: Some(1_000_000),
                ..Default::default()
            })?);
        }
        items.retain(|i| {
            !i.missing
                && if i.kind == "video" {
                    inc.videos
                } else {
                    inc.photos
                }
        });
        let prev: HashMap<String, SnapItem> = match self.snapshot_ids()?.first() {
            Some(id) => self
                .load(id)?
                .items
                .into_iter()
                .map(|i| (format!("{}\u{0}{}", i.folder, i.rel), i))
                .collect(),
            None => HashMap::new(),
        };
        let mut p = Progress {
            files_total: items.len() as u64,
            bytes_total: items.iter().map(|i| i.size as u64).sum(),
            ..Default::default()
        };
        let locked_before: HashMap<String, SnapItem> = prev
            .values()
            .filter_map(|i| Some((i.vault.clone()?, i.clone())))
            .collect();
        let mut key_files: HashSet<PathBuf> = HashSet::new();
        let mut out: Vec<SnapItem> = Vec::with_capacity(items.len());
        let mut index_of: HashMap<i64, usize> = HashMap::new();
        for it in &items {
            if it.encrypted {
                let was = locked_before.get(&file_name(&it.path));
                match self.store_hidden(lib, &folders, it, was, &mut p) {
                    Ok(v) => {
                        // As it is, encrypted: it takes its key file to open it again.
                        if v.rel.starts_with(crate::vault::DIR) {
                            key_files.extend(lib.vault_key_file(Path::new(&it.path))?);
                        }
                        index_of.insert(it.id, out.len());
                        p.files_done += 1;
                        p.bytes_done += v.size;
                        out.push(SnapItem {
                            fav: inc.organization && it.fav,
                            taken: it.taken,
                            ..v
                        });
                    }
                    Err(e) => p.errors.push(format!("a hidden item: {e}")),
                }
                progress(&p);
                continue;
            }
            let Some((fi, root)) = folders.iter().enumerate().find(|(_, f)| {
                it.path.starts_with(&format!(
                    "{}{}",
                    f.trim_end_matches(std::path::MAIN_SEPARATOR),
                    std::path::MAIN_SEPARATOR
                ))
            }) else {
                continue;
            };
            let rel = it.path[root.trim_end_matches(std::path::MAIN_SEPARATOR).len() + 1..]
                .replace('\\', "/");
            let md = match std::fs::metadata(&it.path) {
                Ok(m) => m,
                Err(e) => {
                    p.errors.push(format!("{}: {e}", it.path));
                    continue;
                }
            };
            let mtime = md
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64)
                .unwrap_or(0);
            let key = format!("{fi}\u{0}{rel}");
            let chunks = match prev.get(&key) {
                Some(old)
                    if old.size == md.len()
                        && old.mtime == mtime
                        && old
                            .chunks
                            .iter()
                            .all(|c| self.has_chunk(c).unwrap_or(false)) =>
                {
                    old.chunks.clone()
                }
                _ => match self.store_file(Path::new(&it.path), &mut p) {
                    Ok(c) => c,
                    Err(e) => {
                        p.errors.push(format!("{}: {e}", it.path));
                        continue;
                    }
                },
            };
            index_of.insert(it.id, out.len());
            out.push(SnapItem {
                folder: fi,
                rel,
                size: md.len(),
                mtime,
                taken: it.taken,
                kind: it.kind.clone(),
                fav: inc.organization && it.fav,
                hidden: it.hidden,
                chunks,
                vault: None,
            });
            p.files_done += 1;
            p.bytes_done += md.len();
            progress(&p);
        }
        for k in key_files {
            let Some((folder, rel)) = inside(&folders, &k.to_string_lossy()) else {
                continue;
            };
            let chunks = self.store_file(&k, &mut p)?;
            out.push(SnapItem {
                folder,
                rel,
                size: std::fs::metadata(&k)?.len(),
                mtime: 0,
                taken: 0,
                kind: "key".into(),
                fav: false,
                hidden: true,
                chunks,
                vault: None,
            });
        }
        let mut albums = Vec::new();
        if inc.organization {
            for a in lib.albums()? {
                let ids = lib.album_item_ids(a.id)?;
                albums.push(SnapAlbum {
                    name: a.name,
                    items: ids
                        .iter()
                        .filter_map(|i| index_of.get(i).copied())
                        .collect(),
                });
            }
        }
        let settings = if inc.settings {
            // Raw stored text, so values come back exactly as they were.
            let db = lib.db();
            let mut st = db.prepare(
                "SELECT key,value FROM settings WHERE key NOT LIKE 'backup\\_%' ESCAPE '\\'",
            )?;
            let rows =
                st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
            let mut s = serde_json::Map::new();
            for r in rows {
                let (k, v) = r?;
                if !own_secret(&k) {
                    s.insert(k, serde_json::Value::String(v));
                }
            }
            Some(s)
        } else {
            None
        };
        let snap = Snapshot {
            id: format!("{}-{}", now(), hex(&random::<3>())),
            time: now(),
            app_version: env!("CARGO_PKG_VERSION").into(),
            folders,
            items: out,
            albums,
            settings,
            include: inc.clone(),
        };
        self.save(&snap)?;
        progress(&p);
        Ok(snap)
    }

    /// Backs up an encrypted hidden item: its real content when Hidden is unlocked, so the
    /// backup's passphrase is all it takes to restore it. When it's locked, what the last backup
    /// has of it, or else the encrypted file, so that nothing is ever left out.
    fn store_hidden(
        &self,
        lib: &Library,
        folders: &[String],
        it: &crate::Item,
        was: Option<&SnapItem>,
        p: &mut Progress,
    ) -> Result<SnapItem> {
        if let Some(w) = was {
            if folders.get(w.folder).is_some()
                && w.chunks.iter().all(|c| self.has_chunk(c).unwrap_or(false))
            {
                return Ok(w.clone());
            }
        }
        let outside = || Error::Invalid("not in a library folder".into());
        let item = |folder, rel, size, mtime, chunks, vault| SnapItem {
            folder,
            rel,
            size,
            mtime,
            taken: it.taken,
            kind: it.kind.clone(),
            fav: it.fav,
            hidden: true,
            chunks,
            vault,
        };
        if lib.vault_is_open() {
            let m = lib.vault_meta(it)?;
            let mut r = lib.vault_reader(it)?;
            let size = r.len();
            // Its folder may not be one of the library's any more; the vault's still is.
            let (folder, rel) = inside(folders, &m.path)
                .or_else(|| Some((inside(folders, &it.path)?.0, m.name())))
                .ok_or_else(outside)?;
            let chunks = self.store_from(&mut r, p)?;
            let vault = Some(file_name(&it.path));
            return Ok(item(folder, rel, size, m.mtime, chunks, vault));
        }
        let (folder, rel) = inside(folders, &it.path).ok_or_else(outside)?;
        let path = Path::new(&it.path);
        let md = std::fs::metadata(path)?;
        let mtime = md
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map_or(0, |d| d.as_secs() as i64);
        let chunks = self.store_file(path, p)?;
        Ok(item(folder, rel, md.len(), mtime, chunks, None))
    }

    fn store_file(&self, path: &Path, p: &mut Progress) -> Result<Vec<String>> {
        self.store_from(&mut std::fs::File::open(path)?, p)
    }

    fn store_from(&self, f: &mut dyn Read, p: &mut Progress) -> Result<Vec<String>> {
        let mut buf = vec![0u8; CHUNK];
        let mut ids = Vec::new();
        loop {
            let mut n = 0;
            while n < CHUNK {
                let r = f.read(&mut buf[n..])?;
                if r == 0 {
                    break;
                }
                n += r;
            }
            if n == 0 {
                break;
            }
            let (id, new) = self.put_chunk(&buf[..n])?;
            p.new_bytes += new;
            ids.push(id);
            if n < CHUNK {
                break;
            }
        }
        Ok(ids)
    }

    /// Writes a snapshot's files under `target`, one subfolder per original library folder.
    /// Existing files are never overwritten. Returns the restored paths with their items.
    pub fn restore(
        &self,
        snap: &Snapshot,
        target: &Path,
        only: Option<&HashSet<usize>>,
        progress: &dyn Fn(&Progress),
    ) -> Result<Vec<(usize, PathBuf)>> {
        let names: Vec<String> = snap
            .folders
            .iter()
            .enumerate()
            .map(|(i, f)| {
                let n = Path::new(f)
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| format!("folder-{i}"));
                if snap
                    .folders
                    .iter()
                    .filter(|g| Path::new(g).file_name() == Path::new(f).file_name())
                    .count()
                    > 1
                {
                    format!("{n}-{i}")
                } else {
                    n
                }
            })
            .collect();
        let mut p = Progress::default();
        let wanted: Vec<(usize, &SnapItem)> = snap
            .items
            .iter()
            .enumerate()
            .filter(|(i, _)| only.map(|o| o.contains(i)).unwrap_or(true))
            .collect();
        p.files_total = wanted.len() as u64;
        p.bytes_total = wanted.iter().map(|(_, i)| i.size).sum();
        let mut done = Vec::new();
        for (idx, it) in wanted {
            // Never write outside the target folder.
            if it.rel.split('/').any(|c| c == ".." || c.is_empty())
                || it.rel.starts_with('/')
                || it.rel.contains(':')
            {
                p.errors.push(format!("{}: unsafe path skipped", it.rel));
                continue;
            }
            let dest = target
                .join(&names[it.folder])
                .join(it.rel.replace('/', std::path::MAIN_SEPARATOR_STR));
            if dest.exists() {
                p.errors
                    .push(format!("{}: already there, kept as it was", dest.display()));
                done.push((idx, dest));
                continue;
            }
            let mut data = Vec::with_capacity(it.size as usize);
            let mut bad = None;
            for c in &it.chunks {
                match self.get_chunk(c) {
                    Ok(d) => data.extend_from_slice(&d),
                    Err(e) => {
                        bad = Some(e);
                        break;
                    }
                }
            }
            if let Some(e) = bad {
                p.errors.push(format!("{}: {e}", it.rel));
                continue;
            }
            if data.len() as u64 != it.size {
                p.errors.push(format!("{}: size doesn't match", it.rel));
                continue;
            }
            write_atomic(&dest, &data)?;
            if let Ok(f) = std::fs::File::options().write(true).open(&dest) {
                let _ = f.set_modified(
                    std::time::UNIX_EPOCH + std::time::Duration::from_secs(it.mtime.max(0) as u64),
                );
            }
            p.files_done += 1;
            p.bytes_done += it.size;
            progress(&p);
            done.push((idx, dest));
        }
        progress(&p);
        if !p.errors.is_empty() && done.is_empty() && !snap.items.is_empty() {
            return Err(Error::Invalid(format!(
                "nothing could be restored: {}",
                p.errors[0]
            )));
        }
        Ok(done)
    }

    /// Reads every chunk the snapshots use and checks it decrypts and matches its name.
    pub fn verify(&self) -> Result<VerifyReport> {
        let mut r = VerifyReport::default();
        let mut seen = HashSet::new();
        for id in self.snapshot_ids()? {
            for it in self.load(&id)?.items {
                for c in it.chunks {
                    if !seen.insert(c.clone()) {
                        continue;
                    }
                    r.chunks += 1;
                    match self.get_chunk(&c) {
                        Ok(_) => {}
                        Err(e) if is_not_found(&e) => r.missing.push(c),
                        Err(_) => r.damaged.push(c),
                    }
                }
            }
        }
        Ok(r)
    }

    /// Deletes a snapshot and the chunks no other snapshot uses. Returns the bytes freed.
    pub fn forget(&self, id: &str) -> Result<u64> {
        self.load(id)?;
        // Read what the other snapshots need first: if one can't be read, nothing is removed.
        let mut keep = HashSet::new();
        for s in self.snapshot_ids()? {
            if s != id {
                keep.extend(self.load(&s)?.items.into_iter().flat_map(|it| it.chunks));
            }
        }
        self.store.delete(&format!("snapshots/{id}"))?;
        let mut freed = 0;
        for (name, size) in self.chunk_names()? {
            if !keep.contains(&name) {
                self.store.delete(&Self::chunk_key(&name))?;
                freed += size;
            }
        }
        *self.chunks.lock().unwrap() = None;
        Ok(freed)
    }
}

impl Library {
    pub fn album_item_ids(&self, album: i64) -> Result<Vec<i64>> {
        let db = self.db();
        let mut st = db.prepare("SELECT item FROM album_items WHERE album=? ORDER BY added")?;
        let v = st
            .query_map([album], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }

    /// After restoring files and scanning their folder, brings back favorites, hidden flags,
    /// albums and (optionally) settings from the snapshot.
    pub fn apply_snapshot(
        &self,
        snap: &Snapshot,
        restored: &[(usize, PathBuf)],
        settings: bool,
    ) -> Result<usize> {
        let mut id_of: HashMap<usize, i64> = HashMap::new();
        for (idx, path) in restored {
            let p = std::fs::canonicalize(path).unwrap_or_else(|_| path.clone());
            let id: Option<i64> = self
                .db()
                .query_row(
                    "SELECT id FROM items WHERE path=?",
                    [p.to_string_lossy()],
                    |r| r.get(0),
                )
                .ok();
            if let Some(id) = id {
                id_of.insert(*idx, id);
                let it = &snap.items[*idx];
                self.patch(
                    &[id],
                    &crate::ItemPatch {
                        fav: Some(it.fav),
                        hidden: Some(it.hidden),
                        taken: None,
                    },
                )?;
            }
        }
        for a in &snap.albums {
            let ids: Vec<i64> = a
                .items
                .iter()
                .filter_map(|i| id_of.get(i).copied())
                .collect();
            if ids.is_empty() {
                continue;
            }
            let existing = self
                .albums()?
                .into_iter()
                .find(|x| x.name == a.name)
                .map(|x| x.id);
            let id = match existing {
                Some(id) => id,
                None => self.create_album(&a.name)?,
            };
            self.add_to_album(id, &ids)?;
        }
        if settings {
            if let Some(s) = &snap.settings {
                for (k, v) in s.iter().filter(|(k, _)| !own_secret(k)) {
                    let val = match v {
                        serde_json::Value::String(s) => s.clone(),
                        v => v.to_string(),
                    };
                    self.set_setting(k, &val)?;
                }
            }
        }
        Ok(id_of.len())
    }
}
