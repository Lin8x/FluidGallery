//! The vault: hidden photos and videos, encrypted at rest.
//!
//! Hiding a photo encrypts its file into `.fluidgallery-hidden/` in its library folder and then
//! removes the original, so no other app has anything to show. The encrypted file stays in the
//! library folder rather than in the app's own storage because Android deletes the latter when
//! the app is uninstalled.
//!
//! Keys:
//!
//! - The vault has one X25519 key pair. Encrypting needs only the public half, so photos can be
//!   hidden while Hidden is locked; reading needs the secret half.
//! - The secret half is stored twice in the setting `vault_key`: sealed with a key derived from
//!   the PIN or password (Argon2id, done by the server), and sealed with the recovery key, 160
//!   random bits shown once. `key-<id>.json` beside the files holds only the copy sealed with
//!   the recovery key: other apps may be able to read that folder, and a PIN could be guessed.
//! - Every file has its own random key, sealed to the vault's public key.
//!
//! File layout (`*.fgh`): `FGHV` + version, ephemeral public key (32), sealed file key (76),
//! length of the details (u32, little-endian), sealed details (JSON, [`Meta`]), then the content
//! in 256 KiB pieces, each sealed with XChaCha20-Poly1305. A piece's nonce is its number and
//! whether it's the last one, so pieces can't be swapped, dropped or cut off unnoticed, and any
//! part of a video can be read without the rest. This design hasn't had a third-party review.
//!
//! Losing a photo is worse than leaving one unencrypted, so the original is only removed after
//! the encrypted copy was written out, read back and compared, and the catalog points to it.
//! `vault_work` remembers a move that was interrupted (see [`Library::vault_finish`]).

use crate::backup::{hex, open_blob, random, seal, unhex};
use crate::thumb::{self, LARGE, SMALL};
use crate::{Error, Item, Library, Result};
use chacha20poly1305::aead::{Aead, KeyInit};
use chacha20poly1305::XChaCha20Poly1305;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use x25519_dalek::{PublicKey, StaticSecret};

/// The folder inside a library folder that holds its encrypted files. Scans skip dot folders.
pub const DIR: &str = ".fluidgallery-hidden";
const EXT: &str = "fgh";
const SETTING: &str = "vault_key";
const MAGIC: &[u8; 5] = b"FGHV\x01";
const PIECE: usize = 256 * 1024;
const TAG: usize = 16;
/// Magic, ephemeral key, sealed file key, length of the details.
const HEAD: usize = 5 + 32 + 76 + 4;
const README: &str = "These are your hidden photos and videos, encrypted by FluidGallery.\n\
Don't delete or move anything in this folder: there is no other copy.\n\
To get them back on another device or after reinstalling, add the folder this one is in to\n\
FluidGallery and enter your recovery key in Settings > Privacy.\n";

pub(crate) const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS vault_work(
  sealed TEXT PRIMARY KEY,     -- the encrypted file
  plain  TEXT NOT NULL,        -- the readable one
  hiding INTEGER NOT NULL,     -- 1: plain is being replaced by sealed; 0: the other way
  at     INTEGER NOT NULL
);
-- A scan that listed a photo just before it was hidden must not add it again.
CREATE TRIGGER IF NOT EXISTS vault_no_ghost BEFORE INSERT ON items
WHEN EXISTS (SELECT 1 FROM vault_work WHERE hiding=1 AND plain=new.path)
BEGIN SELECT RAISE(IGNORE); END;
";

/// How long a finished move is remembered for `vault_no_ghost`.
const REMEMBER: i64 = 600;

/// The vault's secret key while Hidden is unlocked. Wiped from memory when dropped.
pub struct Secret(StaticSecret);

/// A new vault that isn't saved yet: nothing depends on it until the person has the recovery key.
pub struct NewVault {
    secret: Arc<Secret>,
    pub recovery: String,
}

#[derive(Default)]
pub(crate) struct State {
    key: Mutex<Option<Arc<Secret>>>,
    /// One move in or out at a time.
    moving: Mutex<()>,
}

#[derive(Clone, Serialize, Deserialize)]
struct Keys {
    id: String,
    public: String,
    /// The secret key, sealed with the PIN's key.
    pin: String,
    /// The secret key, sealed with the recovery key.
    recovery: String,
}

/// `key-<id>.json`, beside the encrypted files.
#[derive(Serialize, Deserialize)]
struct KeyFile {
    format: String,
    version: u32,
    id: String,
    public: String,
    recovery: String,
}

/// What a hidden item was before: kept only inside the encryption.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Meta {
    /// Where the file was, and where it goes back to.
    pub path: String,
    pub kind: String,
    pub mime: String,
    pub size: i64,
    pub mtime: i64,
    pub hash: Option<String>,
    pub taken: i64,
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub duration: Option<f64>,
    pub lat: Option<f64>,
    pub lon: Option<f64>,
    pub make: Option<String>,
    pub model: Option<String>,
    pub lens: Option<String>,
    pub iso: Option<i64>,
    pub fnumber: Option<f64>,
    pub exposure: Option<String>,
    pub focal: Option<f64>,
    pub orient: Option<i64>,
    #[serde(default)]
    pub fav: bool,
}

impl Meta {
    fn of(it: &Item, mtime: i64) -> Self {
        Self {
            path: it.path.clone(),
            kind: it.kind.clone(),
            mime: it.mime.clone(),
            size: it.size,
            mtime,
            hash: it.hash.clone(),
            taken: it.taken,
            width: it.width,
            height: it.height,
            duration: it.duration,
            lat: it.lat,
            lon: it.lon,
            make: it.make.clone(),
            model: it.model.clone(),
            lens: it.lens.clone(),
            iso: it.iso,
            fnumber: it.fnumber,
            exposure: it.exposure.clone(),
            focal: it.focal,
            orient: it.orient,
            fav: it.fav,
        }
    }

    pub fn name(&self) -> String {
        Path::new(&self.path)
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default()
    }

    fn json(&self) -> Vec<u8> {
        serde_json::to_vec(self).expect("json")
    }
}

// ---------- keys ----------

fn key_id(public: &PublicKey) -> String {
    hex(&blake3::hash(public.as_bytes()).as_bytes()[..8])
}

fn recovery_kek(code: &str) -> Option<[u8; 32]> {
    let raw = decode_code(code)?;
    Some(blake3::derive_key(
        "FluidGallery 2026 vault recovery key v1",
        &raw,
    ))
}

/// Letters and digits that can't be mistaken for each other (Crockford's base 32).
const ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/// 160 bits as 8 groups of 4.
fn new_code() -> String {
    let b = random::<20>();
    let mut out = String::new();
    let (mut acc, mut bits, mut n) = (0u32, 0, 0);
    for x in b {
        acc = (acc << 8) | x as u32;
        bits += 8;
        while bits >= 5 {
            bits -= 5;
            if n > 0 && n % 4 == 0 {
                out.push('-');
            }
            out.push(ALPHABET[(acc >> bits) as usize & 31] as char);
            n += 1;
        }
    }
    out
}

/// Reads a typed recovery key: spaces, dashes and case don't matter, nor O for 0 or I and L for 1.
fn decode_code(s: &str) -> Option<[u8; 20]> {
    let mut out = [0u8; 20];
    let (mut acc, mut bits, mut n) = (0u32, 0, 0);
    for c in s.chars() {
        let c = match c.to_ascii_uppercase() {
            ' ' | '-' | '\n' | '\r' | '\t' => continue,
            'O' => '0',
            'I' | 'L' => '1',
            c => c,
        };
        let v = ALPHABET.iter().position(|a| *a as char == c)? as u32;
        acc = (acc << 5) | v;
        bits += 5;
        if bits >= 8 {
            bits -= 8;
            *out.get_mut(n)? = (acc >> bits) as u8;
            n += 1;
        }
    }
    (n == 20 && bits == 0).then_some(out)
}

fn open_secret(kek: &[u8; 32], sealed: &str, public: &str) -> Option<Arc<Secret>> {
    let b = open_blob(kek, b"vault-secret", &unhex(sealed)?).ok()?;
    let s = StaticSecret::from(<[u8; 32]>::try_from(b).ok()?);
    // Never use a key that doesn't belong to the public one files are encrypted to.
    (hex(PublicKey::from(&s).as_bytes()) == public).then(|| Arc::new(Secret(s)))
}

fn box_key(shared: &[u8; 32], eph: &PublicKey, to: &PublicKey) -> [u8; 32] {
    blake3::derive_key(
        "FluidGallery 2026 vault box v1",
        &[&shared[..], eph.as_bytes(), to.as_bytes()].concat(),
    )
}

/// Seals to the vault's public key: ephemeral public key, then the sealed data.
fn seal_to(to: &PublicKey, kind: &[u8], data: &[u8]) -> Vec<u8> {
    let e = StaticSecret::from(random::<32>());
    let eph = PublicKey::from(&e);
    let k = box_key(e.diffie_hellman(to).as_bytes(), &eph, to);
    [eph.as_bytes(), &seal(&k, kind, data)[..]].concat()
}

fn open_from(s: &Secret, kind: &[u8], b: &[u8]) -> Result<Vec<u8>> {
    let bad = || Error::Invalid("this hidden item is damaged".into());
    let eph = PublicKey::from(<[u8; 32]>::try_from(b.get(..32).ok_or_else(bad)?).unwrap());
    let k = box_key(
        s.0.diffie_hellman(&eph).as_bytes(),
        &eph,
        &PublicKey::from(&s.0),
    );
    open_blob(&k, kind, &b[32..]).map_err(|_| bad())
}

fn locked() -> Error {
    Error::Invalid("unlock Hidden first".into())
}

// ---------- files ----------

fn nonce(i: u64, last: bool) -> [u8; 24] {
    let mut n = [0u8; 24];
    n[..8].copy_from_slice(&i.to_le_bytes());
    n[8] = last as u8;
    n
}

fn meta_key(file_key: &[u8; 32]) -> [u8; 32] {
    blake3::derive_key("FluidGallery 2026 vault file details v1", file_key)
}

fn read_full(r: &mut dyn Read, buf: &mut [u8]) -> std::io::Result<usize> {
    let mut n = 0;
    while n < buf.len() {
        match r.read(&mut buf[n..]) {
            Ok(0) => break,
            Ok(k) => n += k,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => {}
            Err(e) => return Err(e),
        }
    }
    Ok(n)
}

/// Writes `src` encrypted to `dest`, on disk before this returns. Then reads it back and
/// compares. `dest` is removed again when anything goes wrong.
fn write_sealed(to: &PublicKey, meta: &Meta, src: &mut dyn Read, dest: &Path) -> Result<()> {
    let r = (|| {
        let fk = random::<32>();
        let c = XChaCha20Poly1305::new((&fk).into());
        let mut opts = std::fs::OpenOptions::new();
        opts.write(true).create_new(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut opts, 0o600);
        let mut out = std::io::BufWriter::new(opts.open(dest)?);
        let sealed_meta = seal(&meta_key(&fk), b"vault-meta", &meta.json());
        out.write_all(MAGIC)?;
        out.write_all(&seal_to(to, b"vault-file", &fk))?;
        out.write_all(&(sealed_meta.len() as u32).to_le_bytes())?;
        out.write_all(&sealed_meta)?;
        let mut h = blake3::Hasher::new();
        let (mut cur, mut next) = (vec![0u8; PIECE], vec![0u8; PIECE]);
        let mut n = read_full(src, &mut cur)?;
        let mut total = 0u64;
        for i in 0.. {
            let m = if n == PIECE {
                read_full(src, &mut next)?
            } else {
                0
            };
            h.update(&cur[..n]);
            total += n as u64;
            let ct = c
                .encrypt((&nonce(i, m == 0)).into(), &cur[..n])
                .map_err(|_| Error::Invalid("encryption failed".into()))?;
            out.write_all(&ct)?;
            if m == 0 {
                break;
            }
            std::mem::swap(&mut cur, &mut next);
            n = m;
        }
        if total != meta.size as u64 {
            return Err(Error::Invalid(
                "the file changed while it was being hidden".into(),
            ));
        }
        let f = out.into_inner().map_err(|e| Error::Io(e.into_error()))?;
        f.sync_all()?;
        drop(f);
        let mut back = Reader::with_key(dest, fk)?;
        let mut h2 = blake3::Hasher::new();
        std::io::copy(&mut back, &mut h2)?;
        if back.meta.path != meta.path || back.size != total || h.finalize() != h2.finalize() {
            return Err(Error::Invalid(
                "the encrypted copy didn't match, so the photo was left as it was".into(),
            ));
        }
        Ok(())
    })();
    if r.is_err() {
        let _ = std::fs::remove_file(dest);
    }
    r
}

/// Reads an encrypted file as if it were the original, from any position.
pub struct Reader {
    file: File,
    cipher: XChaCha20Poly1305,
    /// Where the content starts.
    body: u64,
    pieces: u64,
    size: u64,
    pos: u64,
    piece: Option<(u64, Vec<u8>)>,
    meta: Meta,
}

fn damaged() -> std::io::Error {
    std::io::Error::new(
        std::io::ErrorKind::InvalidData,
        "this hidden file is damaged",
    )
}

impl Reader {
    fn open(p: &Path, s: &Secret) -> Result<Self> {
        let mut head = [0u8; HEAD];
        File::open(p)?.read_exact(&mut head)?;
        if &head[..5] != MAGIC {
            return Err(damaged().into());
        }
        let fk = open_from(s, b"vault-file", &head[5..HEAD - 4])?;
        Self::with_key(p, fk.try_into().map_err(|_| damaged())?)
    }

    fn with_key(p: &Path, fk: [u8; 32]) -> Result<Self> {
        let mut file = File::open(p)?;
        let len = file.metadata()?.len();
        let mut head = [0u8; HEAD];
        file.read_exact(&mut head)?;
        let n = u32::from_le_bytes(head[HEAD - 4..].try_into().expect("4 bytes")) as usize;
        if &head[..5] != MAGIC || n > 1024 * 1024 {
            return Err(damaged().into());
        }
        let mut m = vec![0u8; n];
        file.read_exact(&mut m)?;
        let meta: Meta = serde_json::from_slice(
            &open_blob(&meta_key(&fk), b"vault-meta", &m).map_err(|_| damaged())?,
        )
        .map_err(|_| damaged())?;
        let body = (HEAD + n) as u64;
        let sealed = len - body;
        let pieces = sealed.div_ceil((PIECE + TAG) as u64);
        let size = sealed
            .checked_sub(pieces * TAG as u64)
            .ok_or_else(damaged)?;
        if pieces == 0 || size != meta.size as u64 {
            return Err(damaged().into());
        }
        Ok(Self {
            file,
            cipher: XChaCha20Poly1305::new((&fk).into()),
            body,
            pieces,
            size,
            pos: 0,
            piece: None,
            meta,
        })
    }

    /// Size of the original.
    #[allow(clippy::len_without_is_empty)]
    pub fn len(&self) -> u64 {
        self.size
    }

    pub fn all(mut self) -> Result<Vec<u8>> {
        let mut v = Vec::with_capacity(self.size as usize);
        self.read_to_end(&mut v)?;
        Ok(v)
    }
}

impl Read for Reader {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        if self.pos >= self.size || buf.is_empty() {
            return Ok(0);
        }
        let i = self.pos / PIECE as u64;
        if self.piece.as_ref().map(|p| p.0) != Some(i) {
            self.file
                .seek(SeekFrom::Start(self.body + i * (PIECE + TAG) as u64))?;
            let mut ct = vec![0u8; PIECE + TAG];
            let n = read_full(&mut self.file, &mut ct)?;
            let pt = self
                .cipher
                .decrypt((&nonce(i, i + 1 == self.pieces)).into(), &ct[..n])
                .map_err(|_| damaged())?;
            self.piece = Some((i, pt));
        }
        let p = &self.piece.as_ref().expect("just read").1;
        let from = (self.pos % PIECE as u64) as usize;
        let n = buf.len().min(p.len().saturating_sub(from));
        buf[..n].copy_from_slice(&p[from..from + n]);
        self.pos += n as u64;
        Ok(n)
    }
}

impl Seek for Reader {
    fn seek(&mut self, to: SeekFrom) -> std::io::Result<u64> {
        let p = match to {
            SeekFrom::Start(p) => Some(p),
            SeekFrom::End(d) => self.size.checked_add_signed(d),
            SeekFrom::Current(d) => self.pos.checked_add_signed(d),
        };
        self.pos = p.ok_or_else(|| std::io::Error::from(std::io::ErrorKind::InvalidInput))?;
        Ok(self.pos)
    }
}

/// A readable copy of a hidden file for tools that need a path (FFmpeg). It's in the app's own
/// data folder and is deleted when dropped.
pub struct PlainCopy {
    dir: PathBuf,
    pub path: PathBuf,
}

impl Drop for PlainCopy {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn secs(m: &std::fs::Metadata) -> i64 {
    m.modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_secs() as i64)
}

fn sync_dir(p: Option<&Path>) {
    #[cfg(unix)]
    if let Some(d) = p.and_then(|p| File::open(p).ok()) {
        let _ = d.sync_all();
    }
    #[cfg(not(unix))]
    let _ = p;
}

fn private_dir(d: &Path) -> Result<()> {
    std::fs::create_dir_all(d)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        // Storage without permissions (Android's shared storage, some NAS shares) refuses.
        let _ = std::fs::set_permissions(d, std::fs::Permissions::from_mode(0o700));
    }
    Ok(())
}

/// `name.jpg`, or `name (2).jpg` when that's taken.
fn free_path(p: &Path) -> PathBuf {
    let stem = p
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    let ext = p
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();
    let mut out = p.to_path_buf();
    let mut n = 2;
    while std::fs::symlink_metadata(&out).is_ok() {
        out = p.with_file_name(format!("{stem} ({n}){ext}"));
        n += 1;
    }
    out
}

fn thumb_path(lib: &Library, id: i64, size: u32) -> PathBuf {
    thumb::path(lib, id, size).with_extension("fgt")
}

pub(crate) fn remove_thumbs(lib: &Library, id: i64) {
    for s in [SMALL, LARGE] {
        let _ = std::fs::remove_file(thumb_path(lib, id, s));
    }
}

impl Library {
    // ---------- the key ----------

    fn vault_keys(&self) -> Result<Option<Keys>> {
        Ok(self
            .setting(SETTING)?
            .and_then(|s| serde_json::from_str(&s).ok()))
    }

    /// Whether hidden items are encrypted on this library.
    pub fn vault_on(&self) -> bool {
        matches!(self.vault_keys(), Ok(Some(_)))
    }

    fn vault_public(&self) -> Result<Option<(PublicKey, Keys)>> {
        let Some(k) = self.vault_keys()? else {
            return Ok(None);
        };
        let p = unhex(&k.public)
            .and_then(|b| <[u8; 32]>::try_from(b).ok())
            .map(PublicKey::from)
            .filter(|p| key_id(p) == k.id)
            .ok_or_else(|| Error::Invalid("the key for hidden items is damaged".into()))?;
        Ok(Some((p, k)))
    }

    /// Makes a key and its recovery key. Nothing is saved until [`Library::vault_start`].
    /// On a library that has a vault (which must be open) this is a new recovery key for it.
    pub fn vault_new(&self) -> Result<NewVault> {
        let secret = if self.vault_on() {
            self.vault_secret()?
        } else {
            Arc::new(Secret(StaticSecret::from(random::<32>())))
        };
        Ok(NewVault {
            secret,
            recovery: new_code(),
        })
    }

    /// Saves the key, sealed with the PIN's key and the recovery key, and opens the vault.
    pub fn vault_start(&self, v: &NewVault, pin_kek: &[u8; 32]) -> Result<()> {
        let public = PublicKey::from(&v.secret.0);
        if let Some((p, _)) = self.vault_public()? {
            if p != public {
                return Err(Error::Invalid("hidden items already have a key".into()));
            }
        }
        let rk = recovery_kek(&v.recovery).expect("made here");
        let b = v.secret.0.to_bytes();
        let k = Keys {
            id: key_id(&public),
            public: hex(public.as_bytes()),
            pin: hex(&seal(pin_kek, b"vault-secret", &b)),
            recovery: hex(&seal(&rk, b"vault-secret", &b)),
        };
        // Both ways in have to work before anything is encrypted.
        if open_secret(pin_kek, &k.pin, &k.public).is_none()
            || open_secret(&rk, &k.recovery, &k.public).is_none()
        {
            return Err(Error::Invalid("the new key didn't work".into()));
        }
        self.save_durably(&[(SETTING, serde_json::to_string(&k).expect("json"))])?;
        *self.vault.key.lock().unwrap_or_else(|e| e.into_inner()) = Some(v.secret.clone());
        // The key files already beside encrypted files.
        for d in self.vault_dirs()? {
            self.write_key_file(&d, &k)?;
        }
        Ok(())
    }

    /// Opens the vault with the PIN's key. False when there's none, or the key doesn't fit.
    pub fn vault_unlock(&self, pin_kek: &[u8; 32]) -> Result<bool> {
        let s = self
            .vault_keys()?
            .and_then(|k| open_secret(pin_kek, &k.pin, &k.public));
        let ok = s.is_some();
        if ok {
            *self.vault.key.lock().unwrap_or_else(|e| e.into_inner()) = s;
        }
        Ok(ok)
    }

    pub fn vault_lock(&self) {
        *self.vault.key.lock().unwrap_or_else(|e| e.into_inner()) = None;
    }

    pub fn vault_is_open(&self) -> bool {
        self.vault_secret().is_ok()
    }

    fn vault_secret(&self) -> Result<Arc<Secret>> {
        self.vault
            .key
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
            .ok_or_else(locked)
    }

    /// Changes the PIN: `settings` (its hash and so on) and the vault's key sealed with the new
    /// PIN's key are saved together or not at all, so the two always match.
    pub fn vault_change_pin(&self, pin_kek: &[u8; 32], settings: &[(&str, String)]) -> Result<()> {
        let mut all = settings.to_vec();
        if let Some(mut k) = self.vault_keys()? {
            let s = self.vault_secret()?;
            if hex(PublicKey::from(&s.0).as_bytes()) != k.public {
                return Err(locked());
            }
            k.pin = hex(&seal(pin_kek, b"vault-secret", &s.0.to_bytes()));
            if open_secret(pin_kek, &k.pin, &k.public).is_none() {
                return Err(Error::Invalid("the new key didn't work".into()));
            }
            all.push((SETTING, serde_json::to_string(&k).expect("json")));
        }
        self.save_durably(&all)
    }

    /// Opens this library's vault with the recovery key, when the PIN is forgotten.
    pub fn vault_unlock_recovery(&self, code: &str) -> Result<bool> {
        let Some(kek) = recovery_kek(code) else {
            return Ok(false);
        };
        let s = self
            .vault_keys()?
            .and_then(|k| open_secret(&kek, &k.recovery, &k.public));
        let ok = s.is_some();
        if ok {
            *self.vault.key.lock().unwrap_or_else(|e| e.into_inner()) = s;
        }
        Ok(ok)
    }

    /// Whether the library folders hold hidden items of another install (or of this one before
    /// it was erased): their recovery key brings them back.
    pub fn vault_foreign(&self) -> Result<bool> {
        let own = self.vault_keys()?.map(|k| k.id).unwrap_or_default();
        Ok(self.key_files()?.iter().any(|(_, k)| k.id != own))
    }

    /// Brings back hidden items another install left in the library folders. Without a vault here
    /// theirs becomes this library's; else their files are changed over to this one's key.
    /// Returns how many came back, or None when the recovery key opens none of them.
    pub fn vault_recover(&self, code: &str, pin_kek: &[u8; 32]) -> Result<Option<usize>> {
        let Some(kek) = recovery_kek(code) else {
            return Ok(None);
        };
        let own = self.vault_keys()?.map(|k| k.id);
        let mut found = None;
        for (_, k) in self.key_files()? {
            if Some(&k.id) != own.as_ref() {
                if let Some(s) = open_secret(&kek, &k.recovery, &k.public) {
                    found = Some((s, k));
                    break;
                }
            }
        }
        let Some((s, k)) = found else { return Ok(None) };
        if own.is_none() {
            let keys = Keys {
                pin: hex(&seal(pin_kek, b"vault-secret", &s.0.to_bytes())),
                id: k.id,
                public: k.public,
                recovery: k.recovery,
            };
            self.save_durably(&[(SETTING, serde_json::to_string(&keys).expect("json"))])?;
            *self.vault.key.lock().unwrap_or_else(|e| e.into_inner()) = Some(s);
            return self.vault_adopt().map(Some);
        }
        self.vault_secret()?;
        let (public, _) = self.vault_public()?.ok_or_else(locked)?;
        for f in self.loose_files()? {
            let Ok(r) = Reader::open(&f, &s) else {
                continue;
            };
            let meta = r.meta.clone();
            let to = f.with_file_name(format!("{}.{EXT}", hex(&random::<12>())));
            write_sealed(&public, &meta, &mut { r }, &to)?;
            std::fs::remove_file(&f)?;
        }
        for (p, other) in self.key_files()? {
            // Files that couldn't be read keep their key.
            let left = std::fs::read_dir(p.parent().unwrap_or(&p))?
                .flatten()
                .any(|e| {
                    e.path().extension().is_some_and(|x| x == EXT) && {
                        Reader::open(&e.path(), &s).is_ok()
                    }
                });
            if other.id == k.id && !left {
                let _ = std::fs::remove_file(p);
            }
        }
        self.vault_adopt().map(Some)
    }

    /// Settings that have to survive a power cut together.
    pub fn save_durably(&self, all: &[(&str, String)]) -> Result<()> {
        self.durable(|tx| {
            for (k, v) in all {
                tx.execute(
                    "INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                    params![k, v],
                )?;
            }
            Ok(())
        })
    }

    /// Runs a transaction that is on disk when this returns (the catalog normally leaves the
    /// last moments to the system, which is no good right before deleting a file).
    fn durable<T>(&self, f: impl FnOnce(&rusqlite::Transaction) -> Result<T>) -> Result<T> {
        let mut db = self.db();
        db.execute_batch("PRAGMA synchronous=FULL")?;
        let r = (|| {
            let tx = db.transaction()?;
            let v = f(&tx)?;
            tx.commit()?;
            Ok(v)
        })();
        let _ = db.execute_batch("PRAGMA synchronous=NORMAL");
        r
    }

    // ---------- where things are ----------

    /// The vault folder for a file: in the outermost library folder it's in, so it stays with
    /// that folder and the catalog when a folder inside it stops being one of the library's.
    fn vault_dir(&self, file: &Path) -> Result<PathBuf> {
        let root = self
            .folders()?
            .into_iter()
            .map(PathBuf::from)
            .filter(|f| file.starts_with(f))
            .min_by_key(|f| f.as_os_str().len())
            .or_else(|| file.parent().map(Path::to_path_buf))
            .ok_or_else(|| Error::Invalid("no folder".into()))?;
        Ok(root.join(DIR))
    }

    fn prepare_dir(&self, d: &Path) -> Result<()> {
        private_dir(d)?;
        for (n, text) in [(".nomedia", ""), ("README.txt", README)] {
            let p = d.join(n);
            if !p.exists() {
                let _ = std::fs::write(p, text);
            }
        }
        let k = self.vault_keys()?.ok_or_else(locked)?;
        self.write_key_file(d, &k)
    }

    fn write_key_file(&self, d: &Path, k: &Keys) -> Result<()> {
        let p = d.join(format!("key-{}.json", k.id));
        let f = KeyFile {
            format: "fluidgallery-hidden".into(),
            version: 1,
            id: k.id.clone(),
            public: k.public.clone(),
            recovery: k.recovery.clone(),
        };
        let json = serde_json::to_vec_pretty(&f).expect("json");
        if std::fs::read(&p).is_ok_and(|b| b == json) {
            return Ok(());
        }
        let tmp = d.join(format!(".key-{}.tmp", hex(&random::<4>())));
        let mut out = File::create(&tmp)?;
        out.write_all(&json)?;
        out.sync_all()?;
        drop(out);
        std::fs::rename(&tmp, &p)?;
        sync_dir(Some(d));
        Ok(())
    }

    fn vault_dirs(&self) -> Result<Vec<PathBuf>> {
        let mut v: Vec<PathBuf> = self
            .folders()?
            .into_iter()
            .map(|f| Path::new(&f).join(DIR))
            .collect();
        {
            let db = self.db();
            let mut st = db.prepare("SELECT path FROM items WHERE vault IS NOT NULL")?;
            let rows = st.query_map([], |r| r.get::<_, String>(0))?;
            for p in rows {
                if let Some(d) = Path::new(&p?).parent() {
                    v.push(d.to_path_buf());
                }
            }
        }
        v.sort();
        v.dedup();
        v.retain(|d| d.is_dir());
        Ok(v)
    }

    fn key_files(&self) -> Result<Vec<(PathBuf, KeyFile)>> {
        let mut out = Vec::new();
        for d in self.vault_dirs()? {
            for e in std::fs::read_dir(d)?.flatten() {
                let n = e.file_name().to_string_lossy().to_string();
                if n.starts_with("key-") && n.ends_with(".json") {
                    if let Some(k) = std::fs::read(e.path())
                        .ok()
                        .and_then(|b| serde_json::from_slice(&b).ok())
                    {
                        out.push((e.path(), k));
                    }
                }
            }
        }
        Ok(out)
    }

    /// Encrypted files in the library folders that the catalog doesn't have.
    fn loose_files(&self) -> Result<Vec<PathBuf>> {
        let mut out = Vec::new();
        for d in self.vault_dirs()? {
            for e in std::fs::read_dir(d)?.flatten() {
                let p = e.path();
                if p.extension().is_none_or(|x| x != EXT) {
                    continue;
                }
                let known: bool = self.db().query_row(
                    "SELECT EXISTS(SELECT 1 FROM items WHERE path=?1) OR EXISTS(SELECT 1 FROM vault_work WHERE sealed=?1)",
                    [p.to_string_lossy()],
                    |r| r.get(0),
                )?;
                if !known {
                    out.push(p);
                }
            }
        }
        Ok(out)
    }

    // ---------- in ----------

    /// Hidden items whose files aren't encrypted yet.
    pub fn vault_pending(&self) -> Result<Vec<i64>> {
        let db = self.db();
        let mut st =
            db.prepare("SELECT id FROM items WHERE hidden=1 AND vault IS NULL AND missing=0")?;
        let v = st
            .query_map([], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }

    /// Encrypts a hidden item's file and removes the readable one. False when there's nothing
    /// to do. When it fails, the photo is where it was.
    pub fn vault_hide(&self, id: i64) -> Result<bool> {
        let Some((public, _)) = self.vault_public()? else {
            return Ok(false);
        };
        let _one = self.vault.moving.lock().unwrap_or_else(|e| e.into_inner());
        self.hash_item(id)?;
        let it = self.item(id)?;
        if !it.hidden || it.encrypted || it.missing {
            return Ok(false);
        }
        let src = PathBuf::from(&it.path);
        let md = std::fs::symlink_metadata(&src)?;
        if !md.is_file() {
            return Err(Error::Invalid("not a file".into()));
        }
        if md.len() as i64 != it.size {
            return Err(Error::Invalid(
                "the file changed; it will be tried again".into(),
            ));
        }
        let mtime = secs(&md);
        let dir = self.vault_dir(&src)?;
        self.prepare_dir(&dir).map_err(|e| no_access(&src, e))?;
        // Previews while the photo can still be read; the app itself can make missing ones.
        for s in [LARGE, SMALL] {
            let _ = thumb::get(self, &it, s);
            if let Ok(jpg) = std::fs::read(thumb::path(self, id, s)) {
                self.put_sealed_thumb(&public, id, s, &jpg)?;
            }
        }
        let meta = Meta::of(&it, mtime);
        let dest = dir.join(format!("{}.{EXT}", hex(&random::<12>())));
        write_sealed(&public, &meta, &mut File::open(&src)?, &dest)
            .map_err(|e| no_access(&src, e))?;
        let same = std::fs::symlink_metadata(&src)
            .is_ok_and(|m| m.len() == md.len() && m.modified().ok() == md.modified().ok());
        if !same {
            let _ = std::fs::remove_file(&dest);
            return Err(Error::Invalid(
                "the file changed; it will be tried again".into(),
            ));
        }
        // The untouched original of an edited photo is as private as the photo.
        let kept = self.edit_info(id)?.map(|e| e.original);
        let kept = match kept {
            Some(o) if o.exists() && o.extension().is_none_or(|x| x != EXT) => {
                let m = std::fs::metadata(&o)?;
                let meta = Meta {
                    size: m.len() as i64,
                    mtime: secs(&m),
                    hash: None,
                    ..meta.clone()
                };
                let to = PathBuf::from(format!("{}.{EXT}", o.to_string_lossy()));
                let _ = std::fs::remove_file(&to);
                let r = write_sealed(&public, &meta, &mut File::open(&o)?, &to);
                if let Err(e) = r {
                    let _ = std::fs::remove_file(&dest);
                    return Err(e);
                }
                Some((o, to))
            }
            _ => None,
        };
        sync_dir(Some(&dir));
        let (from, to) = (it.path.as_str(), dest.to_string_lossy().to_string());
        let n = self.durable(|tx| {
            let n = tx.execute(
                "UPDATE items SET path=?1,name='',vault=?2,lat=NULL,lon=NULL,make=NULL,model=NULL,lens=NULL,iso=NULL,fnumber=NULL,exposure=NULL,focal=NULL
                 WHERE id=?3 AND path=?4 AND hidden=1 AND vault IS NULL AND size=?5",
                params![to, seal_to(&public, b"vault-item", &meta.json()), id, from, it.size],
            )?;
            if n > 0 {
                tx.execute(
                    "INSERT OR REPLACE INTO vault_work(sealed,plain,hiding,at) VALUES(?,?,1,?)",
                    params![to, from, crate::now()],
                )?;
                if let Some((_, k)) = &kept {
                    tx.execute(
                        "UPDATE edits SET original=? WHERE item=?",
                        params![k.to_string_lossy(), id],
                    )?;
                }
            }
            Ok(n)
        });
        if !matches!(n, Ok(1)) {
            let _ = std::fs::remove_file(&dest);
            if let Some((_, k)) = &kept {
                let _ = std::fs::remove_file(k);
            }
            // Shown again, or changed, in the meantime.
            return n.map(|_| false);
        }
        if let Err(e) = std::fs::remove_file(&src) {
            if e.kind() != std::io::ErrorKind::NotFound {
                // Not allowed to: a readable copy would stay behind, so undo.
                self.durable(|tx| {
                    tx.execute("DELETE FROM vault_work WHERE sealed=?", [&to])?;
                    set_plain(tx, id, from, &meta)?;
                    if let Some((o, _)) = &kept {
                        tx.execute(
                            "UPDATE edits SET original=? WHERE item=?",
                            params![o.to_string_lossy(), id],
                        )?;
                    }
                    Ok(())
                })?;
                let _ = std::fs::remove_file(&dest);
                if let Some((_, k)) = &kept {
                    let _ = std::fs::remove_file(k);
                }
                return Err(no_access(&src, e.into()));
            }
        }
        sync_dir(src.parent());
        if let Some((o, _)) = &kept {
            let _ = std::fs::remove_file(o);
        }
        thumb::remove_plain(self, id);
        self.wrote(&src);
        Ok(true)
    }

    fn put_sealed_thumb(&self, to: &PublicKey, id: i64, size: u32, jpg: &[u8]) -> Result<()> {
        let p = thumb_path(self, id, size);
        if let Some(d) = p.parent() {
            std::fs::create_dir_all(d)?;
        }
        let tmp = p.with_extension(format!("{}.tmp", hex(&random::<4>())));
        std::fs::write(&tmp, seal_to(to, b"vault-thumb", jpg))?;
        std::fs::rename(&tmp, &p)?;
        Ok(())
    }

    /// Stores previews (small and large, as JPEG) of an encrypted item.
    pub(crate) fn vault_put_thumbs(&self, id: i64, img: &image::DynamicImage) -> Result<()> {
        let (public, _) = self.vault_public()?.ok_or_else(locked)?;
        for s in [SMALL, LARGE] {
            self.put_sealed_thumb(&public, id, s, &thumb::jpeg(img, s)?)?;
        }
        Ok(())
    }

    /// The preview of an encrypted item.
    pub(crate) fn vault_thumb(&self, it: &Item, size: u32) -> Result<Vec<u8>> {
        let s = self.vault_secret()?;
        let other = if size == SMALL { LARGE } else { SMALL };
        let read = |size| {
            std::fs::read(thumb_path(self, it.id, size))
                .ok()
                .and_then(|b| open_from(&s, b"vault-thumb", &b).ok())
        };
        if let Some(b) = read(size) {
            return Ok(b);
        }
        if !it.missing {
            let img = if it.kind == "video" {
                if !thumb::ffmpeg_available() {
                    return Err(Error::Invalid("needs-client".into()));
                }
                thumb::video_frame(&self.vault_plain(it, false)?.path)
            } else {
                thumb::decode_bytes(&self.vault_reader(it)?.all()?)
            };
            match img {
                Ok(img) => {
                    self.vault_put_thumbs(it.id, &img)?;
                    if let Some(b) = read(size) {
                        return Ok(b);
                    }
                }
                Err(_) if read(other).is_none() => {
                    return Err(Error::Invalid("needs-client".into()))
                }
                Err(_) => {}
            }
        }
        read(other).ok_or(Error::NotFound)
    }

    /// Adds a file made from a hidden item (a copy, a cut of a video) as a hidden item of its
    /// own: straight into the vault, next to the one it came from.
    pub(crate) fn vault_add(
        &self,
        from: &Item,
        meta: &Meta,
        src: &mut dyn Read,
        preview: Option<&image::DynamicImage>,
    ) -> Result<i64> {
        let (public, _) = self.vault_public()?.ok_or_else(locked)?;
        let dir = Path::new(&from.path)
            .parent()
            .ok_or_else(|| Error::Invalid("no folder".into()))?;
        self.prepare_dir(dir)?;
        let dest = dir.join(format!("{}.{EXT}", hex(&random::<12>())));
        write_sealed(&public, meta, src, &dest)?;
        sync_dir(Some(dir));
        let id = self.vault_insert(&public, meta, &dest)?;
        if let Some(img) = preview {
            let _ = self.vault_put_thumbs(id, img);
        }
        Ok(id)
    }

    fn vault_insert(&self, public: &PublicKey, m: &Meta, file: &Path) -> Result<i64> {
        let id = self.durable(|tx| {
            tx.execute(
                "INSERT INTO items(path,name,kind,mime,size,mtime,hash,width,height,taken,duration,orient,fav,hidden,added,vault)
                 VALUES(?,'',?,?,?,?,?,?,?,?,?,?,?,1,?,?)",
                params![
                    file.to_string_lossy(), m.kind, m.mime, m.size, m.mtime, m.hash, m.width,
                    m.height, m.taken, m.duration, m.orient, m.fav, crate::now(),
                    seal_to(public, b"vault-item", &m.json())
                ],
            )?;
            Ok(tx.last_insert_rowid())
        })?;
        self.log_item_state(id)?;
        Ok(id)
    }

    /// Replaces the content of an encrypted item (a saved or reverted edit). `edit` is what the
    /// edits table should hold afterwards: the kept original and the recipe.
    pub(crate) fn vault_replace(
        &self,
        it: &Item,
        meta: &Meta,
        data: &[u8],
        edit: Option<(&Path, &str)>,
    ) -> Result<()> {
        let (public, _) = self.vault_public()?.ok_or_else(locked)?;
        let _one = self.vault.moving.lock().unwrap_or_else(|e| e.into_inner());
        let old = PathBuf::from(&it.path);
        let dest = old.with_file_name(format!("{}.{EXT}", hex(&random::<12>())));
        write_sealed(&public, meta, &mut &data[..], &dest)?;
        sync_dir(dest.parent());
        let r = self.durable(|tx| {
            let n = tx.execute(
                "UPDATE items SET path=?,vault=?,size=?,mtime=?,hash=?,width=?,height=?,orient=? WHERE id=? AND path=?",
                params![
                    dest.to_string_lossy(), seal_to(&public, b"vault-item", &meta.json()),
                    meta.size, meta.mtime, meta.hash, meta.width, meta.height, meta.orient, it.id, it.path
                ],
            )?;
            if n == 0 {
                return Err(Error::NotFound);
            }
            match edit {
                Some((o, recipe)) => tx.execute(
                    "INSERT INTO edits(item,original,recipe,saved) VALUES(?1,?2,?3,?4)
                     ON CONFLICT(item) DO UPDATE SET original=?2, recipe=?3, saved=?4",
                    params![it.id, o.to_string_lossy(), recipe, crate::now()],
                )?,
                None => tx.execute("DELETE FROM edits WHERE item=?", [it.id])?,
            };
            Ok(())
        });
        if r.is_err() {
            let _ = std::fs::remove_file(&dest);
            return r;
        }
        let _ = std::fs::remove_file(&old);
        remove_thumbs(self, it.id);
        if let Ok(img) = thumb::decode_bytes(data) {
            let _ = self.vault_put_thumbs(it.id, &img);
        }
        self.log_item_state(it.id)
    }

    // ---------- reading ----------

    /// What an encrypted item was before it was hidden. Needs the vault open.
    pub fn vault_meta(&self, it: &Item) -> Result<Meta> {
        let s = self.vault_secret()?;
        let b = it.sealed.as_deref().ok_or(Error::NotFound)?;
        serde_json::from_slice(&open_from(&s, b"vault-item", b)?).map_err(|_| damaged().into())
    }

    /// Fills in the name, place, camera and folder of an encrypted item, for showing it. Leaves
    /// other items, and encrypted ones while the vault is locked, as they are.
    pub fn vault_reveal(&self, it: &mut Item) {
        if !it.encrypted {
            return;
        }
        let Ok(m) = self.vault_meta(it) else { return };
        it.name = m.name();
        it.path = m.path;
        it.lat = m.lat;
        it.lon = m.lon;
        it.make = m.make;
        it.model = m.model;
        it.lens = m.lens;
        it.iso = m.iso;
        it.fnumber = m.fnumber;
        it.exposure = m.exposure;
        it.focal = m.focal;
    }

    /// The content of an encrypted item.
    pub fn vault_reader(&self, it: &Item) -> Result<Reader> {
        Reader::open(Path::new(&it.path), &*self.vault_secret()?)
    }

    /// The untouched original of an edited encrypted item.
    pub fn vault_original(&self, id: i64) -> Result<Option<Reader>> {
        match self.original_path(id)? {
            Some(p) => Ok(Some(Reader::open(&p, &*self.vault_secret()?)?)),
            None => Ok(None),
        }
    }

    /// A readable copy for tools that need a file, with the item's real name.
    pub fn vault_plain(&self, it: &Item, original: bool) -> Result<PlainCopy> {
        let mut r = match original.then(|| self.vault_original(it.id)).transpose()? {
            Some(Some(r)) => r,
            _ => self.vault_reader(it)?,
        };
        let dir = self
            .data_dir()
            .join("tmp")
            .join(format!("plain-{}", hex(&random::<8>())));
        private_dir(&dir)?;
        let c = PlainCopy {
            path: dir.join(self.vault_meta(it)?.name()),
            dir,
        };
        std::io::copy(&mut r, &mut File::create(&c.path)?)?;
        Ok(c)
    }

    // ---------- out ----------

    /// Puts an encrypted item's file back where it was and shows the item again. The encrypted
    /// file is only removed once the readable one is written out in full.
    pub fn vault_show(&self, id: i64) -> Result<()> {
        let _one = self.vault.moving.lock().unwrap_or_else(|e| e.into_inner());
        let it = self.item(id)?;
        if !it.encrypted {
            return Ok(());
        }
        let meta = self.vault_meta(&it)?;
        let sealed = PathBuf::from(&it.path);
        let to = PathBuf::from(&meta.path);
        let mut r = match self.vault_reader(&it) {
            Err(Error::Io(e)) if e.kind() == std::io::ErrorKind::NotFound => {
                // The file is gone; what's known about it isn't hidden any more.
                return self.durable(|tx| {
                    set_plain(tx, id, &free_path(&to).to_string_lossy(), &meta)?;
                    tx.execute("UPDATE items SET hidden=0,missing=1 WHERE id=?", [id])?;
                    Ok(())
                });
            }
            r => r?,
        };
        let parent = to
            .parent()
            .ok_or_else(|| Error::Invalid("no folder".into()))?;
        std::fs::create_dir_all(parent).map_err(|e| no_access(&to, e.into()))?;
        let tmp = parent.join(format!(".fg-{}.tmp", hex(&random::<8>())));
        let written = (|| -> Result<i64> {
            let mut out = File::create(&tmp)?;
            let n = std::io::copy(&mut r, &mut out)?;
            if n != r.len() {
                return Err(damaged().into());
            }
            let _ = out.set_modified(
                std::time::UNIX_EPOCH + std::time::Duration::from_secs(meta.mtime.max(0) as u64),
            );
            out.sync_all()?;
            Ok(secs(&out.metadata()?))
        })();
        let mtime = match written {
            Ok(m) => m,
            Err(e) => {
                let _ = std::fs::remove_file(&tmp);
                return Err(no_access(&to, e));
            }
        };
        let kept = match self.vault_original(id) {
            Ok(Some(mut o)) => {
                let sealed = self.edit_info(id)?.ok_or(Error::NotFound)?.original;
                let plain = sealed.with_extension("");
                let mut f = File::create(&plain)?;
                std::io::copy(&mut o, &mut f)?;
                f.sync_all()?;
                Some((plain, sealed))
            }
            Ok(None) => None,
            Err(e) => {
                let _ = std::fs::remove_file(&tmp);
                return Err(e);
            }
        };
        let dest = free_path(&to);
        let path = dest.to_string_lossy().to_string();
        let r = std::fs::rename(&tmp, &dest)
            .map_err(Error::from)
            .and_then(|_| {
                sync_dir(Some(parent));
                self.durable(|tx| {
                    tx.execute(
                        "DELETE FROM vault_work WHERE plain=?1 OR sealed=?2",
                        params![path, it.path],
                    )?;
                    tx.execute(
                        "INSERT INTO vault_work(sealed,plain,hiding,at) VALUES(?,?,0,?)",
                        params![it.path, path, crate::now()],
                    )?;
                    // A folder watcher may have been quicker to add the file.
                    tx.execute(
                        "DELETE FROM items WHERE path=? AND id<>?",
                        params![path, id],
                    )?;
                    let m = Meta {
                        mtime,
                        ..meta.clone()
                    };
                    set_plain(tx, id, &path, &m)?;
                    tx.execute("UPDATE items SET hidden=0,missing=0 WHERE id=?", [id])?;
                    if let Some((p, _)) = &kept {
                        tx.execute(
                            "UPDATE edits SET original=? WHERE item=?",
                            params![p.to_string_lossy(), id],
                        )?;
                    }
                    Ok(())
                })
            });
        if let Err(e) = r {
            let _ = std::fs::remove_file(&tmp);
            // The encrypted file is still there and the item still points to it.
            let _ = std::fs::remove_file(&dest);
            if let Some((p, _)) = &kept {
                let _ = std::fs::remove_file(p);
            }
            return Err(no_access(&to, e));
        }
        let s = self.vault_secret()?;
        for size in [SMALL, LARGE] {
            let from = thumb_path(self, id, size);
            if let Some(jpg) = std::fs::read(&from)
                .ok()
                .and_then(|b| open_from(&s, b"vault-thumb", &b).ok())
            {
                let _ = std::fs::write(thumb::path(self, id, size), jpg);
            }
            let _ = std::fs::remove_file(from);
        }
        if let Some((_, k)) = &kept {
            let _ = std::fs::remove_file(k);
        }
        if std::fs::remove_file(&sealed).is_ok() {
            self.db()
                .execute("DELETE FROM vault_work WHERE sealed=?", [&it.path])?;
        }
        self.wrote(&dest);
        Ok(())
    }

    // ---------- keeping order ----------

    /// Finishes moves that were interrupted, at the start of the app or server: a readable file
    /// whose encrypted copy is already in the catalog goes, and the other way around. Also
    /// clears readable leftovers in the app's own folder. Not for a second process.
    pub fn vault_finish(&self) -> Result<()> {
        let _one = self.vault.moving.lock().unwrap_or_else(|e| e.into_inner());
        if let Ok(rd) = std::fs::read_dir(self.data_dir().join("tmp")) {
            for e in rd.flatten() {
                if e.file_name().to_string_lossy().starts_with("plain-") {
                    let _ = std::fs::remove_dir_all(e.path());
                }
            }
        }
        let work: Vec<(String, String, bool, i64)> = {
            let db = self.db();
            let mut st = db.prepare("SELECT sealed,plain,hiding,at FROM vault_work")?;
            let v = st
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
                .collect::<rusqlite::Result<_>>()?;
            v
        };
        for (sealed, plain, hiding, at) in work {
            let mut done = true;
            if hiding {
                let row: Option<(i64, i64, i64)> = self
                    .db()
                    .query_row(
                        "SELECT id,size,mtime FROM items WHERE path=? AND vault IS NOT NULL",
                        [&sealed],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                    )
                    .optional()?;
                if let Some((_, size, mtime)) = row {
                    // Only the very file that was encrypted, never a new one of the same name.
                    let same = std::fs::symlink_metadata(&plain)
                        .is_ok_and(|m| m.is_file() && (m.len() as i64, secs(&m)) == (size, mtime));
                    if same && Path::new(&sealed).is_file() {
                        done = std::fs::remove_file(&plain).is_ok();
                        self.wrote(Path::new(&plain));
                    }
                }
                done = done && at < crate::now() - REMEMBER;
            } else {
                let shown: bool = self.db().query_row(
                    "SELECT EXISTS(SELECT 1 FROM items WHERE path=? AND vault IS NULL)",
                    [&plain],
                    |r| r.get(0),
                )?;
                if shown && Path::new(&plain).is_file() {
                    let _ = std::fs::remove_file(&sealed);
                    done = !Path::new(&sealed).exists();
                }
            }
            if done {
                self.db()
                    .execute("DELETE FROM vault_work WHERE sealed=?", [&sealed])?;
            }
        }
        // Readable previews and edit originals a crash left behind.
        let ids: Vec<(i64, Option<String>)> = {
            let db = self.db();
            let mut st = db.prepare(
                "SELECT i.id,e.original FROM items i LEFT JOIN edits e ON e.item=i.id WHERE i.vault IS NOT NULL",
            )?;
            let v = st
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<rusqlite::Result<_>>()?;
            v
        };
        for (id, original) in ids {
            thumb::remove_plain(self, id);
            if let Some(o) = original.map(PathBuf::from) {
                if o.extension().is_some_and(|x| x == EXT) && o.exists() {
                    let _ = std::fs::remove_file(o.with_extension(""));
                }
            }
        }
        Ok(())
    }

    /// Forgets finished moves once no running scan can still know the old path.
    pub fn vault_forget_moves(&self) -> Result<()> {
        self.db().execute(
            "DELETE FROM vault_work WHERE hiding=1 AND at<? AND sealed IN (SELECT path FROM items WHERE vault IS NOT NULL) AND plain<>''",
            [crate::now() - REMEMBER],
        )?;
        Ok(())
    }

    /// Adds encrypted files in the library folders that the catalog doesn't know, such as after
    /// a reinstall, a restored backup or a renamed folder. Needs the vault open.
    pub fn vault_adopt(&self) -> Result<usize> {
        let s = self.vault_secret()?;
        let (public, _) = self.vault_public()?.ok_or_else(locked)?;
        let _one = self.vault.moving.lock().unwrap_or_else(|e| e.into_inner());
        let mut n = 0;
        for f in self.loose_files()? {
            // Another vault's, or a write that was cut off.
            let Ok(r) = Reader::open(&f, &s) else {
                continue;
            };
            let gone: Option<i64> = {
                let db = self.db();
                let mut st =
                    db.prepare("SELECT id,path FROM items WHERE hash=? AND vault IS NOT NULL")?;
                let rows = st.query_map([&r.meta.hash], |r| {
                    Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))
                })?;
                let mut hit = None;
                for r in rows {
                    let (id, p) = r?;
                    if !Path::new(&p).exists() {
                        hit = Some(id);
                        break;
                    }
                }
                hit
            };
            match gone {
                Some(id) => {
                    self.db().execute(
                        "UPDATE items SET path=?,missing=0 WHERE id=?",
                        params![f.to_string_lossy(), id],
                    )?;
                }
                None => {
                    self.vault_insert(&public, &r.meta, &f)?;
                }
            }
            n += 1;
        }
        Ok(n)
    }

    /// Items a linked device showed again while the vault was locked here.
    pub fn vault_shown_elsewhere(&self) -> Result<Vec<i64>> {
        let db = self.db();
        let mut st = db.prepare(&format!(
            "SELECT id FROM items WHERE vault IS NOT NULL AND hash IS NOT NULL AND {}='0'",
            crate::sync::latest("item", "items.hash", "hidden")
        ))?;
        let v = st
            .query_map([], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }

    /// Encrypted items, for the leak check and Settings.
    pub fn vault_count(&self) -> Result<i64> {
        Ok(self.db().query_row(
            "SELECT COUNT(*) FROM items WHERE vault IS NOT NULL",
            [],
            |r| r.get(0),
        )?)
    }

    /// The key file that belongs with an encrypted file, for backups.
    pub(crate) fn vault_key_file(&self, sealed: &Path) -> Result<Option<PathBuf>> {
        Ok(self
            .vault_keys()?
            .map(|k| sealed.with_file_name(format!("key-{}.json", k.id)))
            .filter(|p| p.exists()))
    }
}

/// Gives an item its readable file and details back.
fn set_plain(tx: &rusqlite::Transaction, id: i64, path: &str, m: &Meta) -> Result<()> {
    let name = Path::new(path)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();
    tx.execute(
        "UPDATE items SET path=?,name=?,vault=NULL,mtime=?,lat=?,lon=?,make=?,model=?,lens=?,iso=?,fnumber=?,exposure=?,focal=? WHERE id=?",
        params![path, name, m.mtime, m.lat, m.lon, m.make, m.model, m.lens, m.iso, m.fnumber, m.exposure, m.focal, id],
    )?;
    Ok(())
}

/// Says what to do about a folder the app may read but not change.
fn no_access(p: &Path, e: Error) -> Error {
    let dir = p
        .parent()
        .map(|d| d.to_string_lossy().to_string())
        .unwrap_or_default();
    match &e {
        Error::Io(io)
            if matches!(
                io.kind(),
                std::io::ErrorKind::PermissionDenied | std::io::ErrorKind::ReadOnlyFilesystem
            ) =>
        {
            Error::Invalid(if cfg!(target_os = "android") {
                format!("FluidGallery may not change files in {dir}. Allow \"All files access\" for it in Android's settings.")
            } else {
                format!("FluidGallery isn't allowed to change files in {dir}.")
            })
        }
        Error::Io(io) if io.kind() == std::io::ErrorKind::StorageFull => {
            Error::Invalid("there isn't enough free space".into())
        }
        _ => e,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recovery_keys_read_back_however_they_are_typed() {
        for _ in 0..50 {
            let c = new_code();
            assert_eq!(c.len(), 39);
            let raw = decode_code(&c).unwrap();
            let messy = c.to_lowercase().replace('-', " ").replace('0', "o");
            assert_eq!(decode_code(&messy), Some(raw));
            assert!(decode_code(&c[..38]).is_none());
            assert!(decode_code(&format!("{c}7")).is_none());
        }
        assert!(decode_code("").is_none());
    }

    #[test]
    fn files_read_back_and_tampering_shows() {
        let t = tempfile::tempdir().unwrap();
        let s = Secret(StaticSecret::from(random::<32>()));
        let to = PublicKey::from(&s.0);
        for size in [0, 1, PIECE - 1, PIECE, PIECE + 1, 3 * PIECE, 3 * PIECE + 77] {
            let data: Vec<u8> = (0..size).map(|i| (i * 31 % 251) as u8).collect();
            let meta = Meta {
                path: "/a/b.jpg".into(),
                size: size as i64,
                ..Default::default()
            };
            let p = t.path().join(format!("{size}.fgh"));
            write_sealed(&to, &meta, &mut &data[..], &p).unwrap();
            assert!(Reader::open(&p, &s).unwrap().all().unwrap() == data);
            // From anywhere.
            let mut r = Reader::open(&p, &s).unwrap();
            for at in [0, size / 2, size.saturating_sub(3), PIECE.min(size)] {
                r.seek(SeekFrom::Start(at as u64)).unwrap();
                let mut v = Vec::new();
                r.read_to_end(&mut v).unwrap();
                assert!(v == data[at..], "{size} from {at}");
            }
            // Another key, a changed byte, a dropped last piece, two pieces swapped.
            assert!(Reader::open(&p, &Secret(StaticSecret::from(random::<32>()))).is_err());
            let good = std::fs::read(&p).unwrap();
            let try_bad = |b: Vec<u8>| {
                let q = t.path().join("bad.fgh");
                std::fs::write(&q, b).unwrap();
                assert!(
                    Reader::open(&q, &s).and_then(|r| r.all()).is_err(),
                    "{size}"
                );
            };
            for at in [7, 60, HEAD + 40, good.len() - 1] {
                if size == 0 && at > HEAD + 40 {
                    continue; // nothing to read, so nothing to check
                }
                let mut b = good.clone();
                b[at] ^= 1;
                try_bad(b);
            }
            if size > 2 * PIECE {
                let body = good.len() - size - size.div_ceil(PIECE) * TAG;
                let one = PIECE + TAG;
                try_bad(good[..body + 2 * one].to_vec());
                let mut b = good.clone();
                b[body..body + one].copy_from_slice(&good[body + one..body + 2 * one]);
                try_bad(b);
            }
        }
        // A file that turns out longer or shorter than expected isn't accepted.
        let meta = Meta {
            size: 10,
            ..Default::default()
        };
        let p = t.path().join("short.fgh");
        assert!(write_sealed(&to, &meta, &mut &b"nine byte"[..], &p).is_err());
        assert!(!p.exists());
    }
}
