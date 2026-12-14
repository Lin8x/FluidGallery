//! Backup destinations on other services: S3 and S3-compatible storage, WebDAV (Nextcloud,
//! ownCloud, a NAS), and everything rclone reaches (Google Drive, OneDrive, Dropbox, SFTP,
//! SMB, FTP and more). Backups are sealed before they get here, so a service only ever sees
//! encrypted pieces with meaningless names.
//!
//! S3 and WebDAV are spoken directly. For rclone, the server starts
//! `rclone serve webdav` on a private loopback port for as long as a backup task runs and
//! talks WebDAV to it, so each piece doesn't need a new rclone process.

use fg_core::backup::{not_found, Store};
use fg_core::{Error, Result};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::io::Read;
use std::sync::Arc;
use std::time::Duration;

/// Where a backup lives. Stored with the destination; `secret` never leaves the server.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Target {
    /// `folder` (or empty), `s3`, `webdav`, `rclone`, `sftp`, `smb` or `ftp`.
    pub kind: String,
    /// S3: the endpoint, like `https://s3.eu-central-1.amazonaws.com`.
    /// WebDAV: the folder's address. SFTP, SMB, FTP: the host name.
    pub url: String,
    pub region: String,
    pub bucket: String,
    /// Folder inside the bucket, remote or server.
    pub path: String,
    /// S3 access key ID, or the user name.
    pub user: String,
    /// S3 secret key, or the password.
    pub secret: String,
    /// S3: put the bucket in the path instead of the host name (MinIO and most NAS).
    pub path_style: bool,
    /// rclone: the remote's name from `rclone config`.
    pub remote: String,
    pub port: u16,
    /// FTP: use TLS.
    pub tls: bool,
}

pub const KINDS: &[&str] = &["folder", "s3", "webdav", "rclone", "sftp", "smb", "ftp"];

impl Target {
    pub fn is_folder(&self) -> bool {
        self.kind.is_empty() || self.kind == "folder"
    }

    /// A short address to show, never including a secret.
    pub fn display(&self) -> String {
        let path = self.path.trim_matches('/');
        let join = |a: String| {
            if path.is_empty() {
                a
            } else {
                format!("{}/{path}", a.trim_end_matches('/'))
            }
        };
        match self.kind.as_str() {
            "s3" => join(format!("s3://{}", self.bucket)),
            "webdav" => join(strip_userinfo(&self.url)),
            "rclone" => format!("{}:{path}", self.remote),
            "sftp" | "smb" | "ftp" => join(format!("{}://{}", self.kind, self.url)),
            _ => self.path.clone(),
        }
    }

    /// Checks and tidies what the user typed.
    pub fn check(&mut self) -> std::result::Result<(), String> {
        if !KINDS.contains(&self.kind.as_str()) {
            return Err("unknown kind of backup place".into());
        }
        for s in [
            &mut self.url,
            &mut self.region,
            &mut self.bucket,
            &mut self.user,
            &mut self.remote,
        ] {
            *s = s.trim().to_string();
        }
        // On SFTP, FTP and rclone remotes a leading / means from the top, not the home folder.
        let keep_root = matches!(self.kind.as_str(), "sftp" | "ftp" | "rclone");
        let root = keep_root && self.path.trim().starts_with('/');
        self.path = self.path.trim().trim_matches('/').to_string();
        if root {
            self.path.insert(0, '/');
        }
        if self.path.split('/').any(|c| c == ".." || c == ".") {
            return Err("the folder can't contain . or ..".into());
        }
        if self.path.chars().any(|c| c.is_control()) {
            return Err("the folder name has a character that can't be used".into());
        }
        let need = |v: &str, what: &str| {
            if v.is_empty() {
                Err(format!("enter the {what}"))
            } else {
                Ok(())
            }
        };
        match self.kind.as_str() {
            "s3" => {
                need(&self.bucket, "bucket")?;
                need(&self.user, "access key ID")?;
                need(&self.secret, "secret access key")?;
                if self.url.is_empty() {
                    let region = if self.region.is_empty() {
                        "us-east-1"
                    } else {
                        &self.region
                    };
                    self.url = format!("https://s3.{region}.amazonaws.com");
                }
                if self.region.is_empty() {
                    self.region = "us-east-1".into();
                }
                if !self
                    .bucket
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"-._".contains(&b))
                {
                    return Err("that isn't a valid bucket name".into());
                }
                http_url(&self.url)?;
            }
            "webdav" => {
                need(&self.url, "WebDAV address")?;
                self.url = self.url.replace(' ', "%20");
                http_url(&self.url)?;
                if self.url.contains('@') && self.url.split('/').nth(2).unwrap_or("").contains('@')
                {
                    return Err("put the user name and password in their own boxes".into());
                }
            }
            "rclone" => {
                need(&self.remote, "rclone remote")?;
                let r = self.remote.trim_end_matches(':').to_string();
                if r.is_empty()
                    || r.starts_with('-')
                    || !r
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b"-_. @+".contains(&b))
                {
                    return Err("that isn't a remote name from rclone config".into());
                }
                self.remote = r;
            }
            "sftp" | "smb" | "ftp" => {
                need(&self.url, "server name")?;
                need(&self.user, "user name")?;
                if self.url.contains(['/', ' ', '@']) {
                    return Err("enter only the server's name or address, like nas.local".into());
                }
                if self.kind == "smb" && self.path.is_empty() {
                    return Err("enter the share and folder, like photos/backup".into());
                }
            }
            _ => {}
        }
        Ok(())
    }

    /// Opens the store. For rclone this starts `rclone serve webdav`; it stops when the store
    /// is dropped.
    pub fn open(&self) -> Result<Box<dyn Store>> {
        if !self.is_folder() && crate::offline() {
            return Err(Error::Invalid(crate::OFFLINE_MSG.into()));
        }
        match self.kind.as_str() {
            "s3" => Ok(Box::new(S3::new(self)?)),
            "webdav" => Ok(Box::new(WebDav::new(
                &self.url,
                &self.user,
                &self.secret,
                agent(Duration::from_secs(300)),
            )?)),
            "rclone" | "sftp" | "smb" | "ftp" => Ok(Box::new(Rclone::start(self)?)),
            _ => Ok(Box::new(fg_core::backup::Folder::new(&self.path))),
        }
    }
}

fn strip_userinfo(url: &str) -> String {
    match url.split_once("://") {
        Some((s, rest)) => {
            let (auth, path) = rest.split_once('/').unwrap_or((rest, ""));
            let host = auth.rsplit('@').next().unwrap_or(auth);
            if path.is_empty() {
                format!("{s}://{host}")
            } else {
                format!("{s}://{host}/{path}")
            }
        }
        None => url.to_string(),
    }
}

fn http_url(u: &str) -> std::result::Result<(), String> {
    let rest = u
        .strip_prefix("https://")
        .or_else(|| u.strip_prefix("http://"))
        .ok_or("the address must start with https:// (or http:// on your own network)")?;
    if rest.split('/').next().unwrap_or("").is_empty() || u.chars().any(|c| c.is_whitespace()) {
        return Err("that address isn't complete".into());
    }
    Ok(())
}

// ring keeps the binary small; the data is sealed before it's sent anyway.
#[allow(deprecated)]
fn agent(timeout: Duration) -> ureq::Agent {
    let tls = ureq::tls::TlsConfig::builder()
        .provider(ureq::tls::TlsProvider::Rustls)
        .unversioned_rustls_crypto_provider(Arc::new(rustls::crypto::ring::default_provider()))
        .build();
    ureq::Agent::config_builder()
        .tls_config(tls)
        .http_status_as_error(false)
        .allow_non_standard_methods(true)
        .timeout_global(Some(timeout))
        .timeout_connect(Some(Duration::from_secs(20)))
        .max_redirects(0)
        .build()
        .into()
}

/// Largest single file read back: a 4 MiB chunk, or a snapshot of a very large library.
const MAX_BODY: u64 = 1 << 30;

fn io_err(what: &str, e: impl std::fmt::Display) -> Error {
    Error::Invalid(format!("{what}: {e}"))
}

fn read_body(r: &mut ureq::http::Response<ureq::Body>) -> Result<Vec<u8>> {
    r.body_mut()
        .with_config()
        .limit(MAX_BODY)
        .read_to_vec()
        .map_err(|e| io_err("reading the answer failed", e))
}

/// A plain sentence for an HTTP failure, without the request's secrets.
fn status_err(service: &str, status: u16, body: &[u8]) -> Error {
    let text = String::from_utf8_lossy(&body[..body.len().min(4096)]);
    let detail = first(&text, "Message")
        .or_else(|| first(&text, "message"))
        .or_else(|| first(&text, "Code"))
        .map(|m| format!(" ({})", unescape(m).chars().take(200).collect::<String>()))
        .unwrap_or_default();
    let what = match status {
        401 => "the user name, password or key was refused".to_string(),
        403 => "access was refused: check the key or password and its permissions".to_string(),
        404 => "the bucket or folder wasn't found".to_string(),
        405 => "the address doesn't accept that request: check it points to a folder".to_string(),
        507 => "the space is full".to_string(),
        s => format!("the service answered {s}"),
    };
    Error::Invalid(format!("{service}: {what}{detail}"))
}

// ---------------------------------------------------------------------------------------
// A small XML reader: enough for S3 listings and WebDAV PROPFIND answers.

/// The contents of every element whose name (without its namespace prefix) is `local`.
fn elements<'a>(xml: &'a str, local: &str) -> Vec<&'a str> {
    let mut out = Vec::new();
    let mut i = 0;
    while let Some(off) = xml[i..].find('<') {
        let start = i + off;
        let rest = &xml[start + 1..];
        let end = rest
            .find(|c: char| c.is_whitespace() || c == '>' || c == '/')
            .unwrap_or(rest.len());
        let name = &rest[..end];
        i = start + 1;
        if name.is_empty() || name.starts_with(['/', '?', '!']) {
            continue;
        }
        if name.rsplit(':').next() != Some(local) {
            continue;
        }
        let Some(gt) = rest.find('>') else { break };
        if rest[..gt].ends_with('/') {
            out.push("");
            i = start + 1 + gt + 1;
            continue;
        }
        let body_start = start + 1 + gt + 1;
        let close = format!("</{name}>");
        match xml[body_start..].find(&close) {
            Some(c) => {
                out.push(&xml[body_start..body_start + c]);
                i = body_start + c + close.len();
            }
            None => break,
        }
    }
    out
}

fn first<'a>(xml: &'a str, local: &str) -> Option<&'a str> {
    elements(xml, local).into_iter().next()
}

fn unescape(s: &str) -> String {
    s.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&#39;", "'")
        .replace("&amp;", "&")
}

fn pct_encode(s: &str, keep_slash: bool) -> String {
    let mut o = String::with_capacity(s.len());
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) || (keep_slash && b == b'/') {
            o.push(b as char);
        } else {
            o.push_str(&format!("%{b:02X}"));
        }
    }
    o
}

fn pct_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut o = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                o.push(v);
                i += 3;
                continue;
            }
        }
        o.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&o).into_owned()
}

// ---------------------------------------------------------------------------------------
// S3 and S3-compatible storage (AWS, Backblaze B2, Cloudflare R2, Wasabi, MinIO, …).

pub struct S3 {
    agent: ureq::Agent,
    scheme: String,
    host: String,
    /// Path before the key: `/bucket` for path-style, empty otherwise. Plus the folder.
    base: String,
    region: String,
    prefix: String,
    access: String,
    secret: String,
}

fn sha256_hex(b: &[u8]) -> String {
    fg_core::backup::hex(&Sha256::digest(b))
}

fn hmac(key: &[u8], msg: &[u8]) -> [u8; 32] {
    let mut k = [0u8; 64];
    if key.len() > 64 {
        k[..32].copy_from_slice(&Sha256::digest(key));
    } else {
        k[..key.len()].copy_from_slice(key);
    }
    let mut inner = Sha256::new();
    inner.update(k.map(|b| b ^ 0x36));
    inner.update(msg);
    let mut outer = Sha256::new();
    outer.update(k.map(|b| b ^ 0x5c));
    outer.update(inner.finalize());
    outer.finalize().into()
}

/// `YYYYMMDDTHHMMSSZ` for a Unix time.
fn amz_date(t: i64) -> String {
    let days = t.div_euclid(86400);
    let secs = t.rem_euclid(86400);
    // Civil from days (Howard Hinnant's algorithm).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!(
        "{y:04}{m:02}{d:02}T{:02}{:02}{:02}Z",
        secs / 3600,
        secs / 60 % 60,
        secs % 60
    )
}

impl S3 {
    pub fn new(t: &Target) -> Result<S3> {
        let (scheme, rest) = t
            .url
            .split_once("://")
            .ok_or_else(|| Error::Invalid("bad S3 address".into()))?;
        let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
        let path = path.trim_matches('/');
        let virtual_host = !t.path_style;
        let (host, mut base) = if virtual_host {
            (format!("{}.{host}", t.bucket), String::new())
        } else {
            (host.to_string(), format!("/{}", t.bucket))
        };
        if !path.is_empty() {
            // An endpoint with a path of its own (rare): keep it before the bucket.
            base = format!("/{path}{base}");
        }
        Ok(S3 {
            agent: agent(Duration::from_secs(300)),
            scheme: scheme.to_ascii_lowercase(),
            host,
            base,
            region: t.region.clone(),
            prefix: t.path.trim_matches('/').to_string(),
            access: t.user.clone(),
            secret: t.secret.clone(),
        })
    }

    fn key(&self, key: &str) -> String {
        if self.prefix.is_empty() {
            key.to_string()
        } else {
            format!("{}/{key}", self.prefix)
        }
    }

    /// Signs and sends one request (AWS Signature Version 4).
    fn send(
        &self,
        method: &str,
        key: Option<&str>,
        query: &[(&str, String)],
        body: &[u8],
    ) -> Result<(u16, Vec<u8>)> {
        self.send_at(method, key, query, body, fg_core::now())
    }

    fn send_at(
        &self,
        method: &str,
        key: Option<&str>,
        query: &[(&str, String)],
        body: &[u8],
        now: i64,
    ) -> Result<(u16, Vec<u8>)> {
        let req = self.sign(method, key, query, body, now);
        let mut b = ureq::http::Request::builder().method(method).uri(&req.url);
        for (k, v) in &req.headers {
            b = b.header(*k, v);
        }
        let request = b
            .body(body.to_vec())
            .map_err(|e| Error::Invalid(e.to_string()))?;
        let mut last = None;
        for attempt in 0..3 {
            if attempt > 0 {
                std::thread::sleep(Duration::from_secs(2 << attempt));
            }
            match self.agent.run(request.clone()) {
                Ok(mut r) => {
                    let status = r.status().as_u16();
                    if (status >= 500 || status == 429) && attempt < 2 {
                        last = Some(status_err("S3", status, &[]));
                        continue;
                    }
                    return Ok((status, read_body(&mut r)?));
                }
                Err(e) => last = Some(io_err("can't reach the S3 service", e)),
            }
        }
        Err(last.expect("an attempt was made"))
    }

    fn sign(
        &self,
        method: &str,
        key: Option<&str>,
        query: &[(&str, String)],
        body: &[u8],
        now: i64,
    ) -> Signed {
        let path = match key {
            Some(k) => format!("{}/{}", self.base, pct_encode(&self.key(k), true)),
            None => {
                if self.base.is_empty() {
                    "/".into()
                } else {
                    self.base.clone()
                }
            }
        };
        let path = if path.is_empty() { "/".into() } else { path };
        let mut q: Vec<(String, String)> = query
            .iter()
            .map(|(k, v)| (pct_encode(k, false), pct_encode(v, false)))
            .collect();
        q.sort();
        let qs = q
            .iter()
            .map(|(k, v)| format!("{k}={v}"))
            .collect::<Vec<_>>()
            .join("&");
        let date = amz_date(now);
        let day = &date[..8];
        let payload = sha256_hex(body);
        let headers = [
            ("host", self.host.clone()),
            ("x-amz-content-sha256", payload.clone()),
            ("x-amz-date", date.clone()),
        ];
        let canonical_headers: String = headers.iter().map(|(k, v)| format!("{k}:{v}\n")).collect();
        let signed = "host;x-amz-content-sha256;x-amz-date";
        let canonical = format!("{method}\n{path}\n{qs}\n{canonical_headers}\n{signed}\n{payload}");
        let scope = format!("{day}/{}/s3/aws4_request", self.region);
        let to_sign = format!(
            "AWS4-HMAC-SHA256\n{date}\n{scope}\n{}",
            sha256_hex(canonical.as_bytes())
        );
        let k = hmac(format!("AWS4{}", self.secret).as_bytes(), day.as_bytes());
        let k = hmac(&k, self.region.as_bytes());
        let k = hmac(&k, b"s3");
        let k = hmac(&k, b"aws4_request");
        let sig = fg_core::backup::hex(&hmac(&k, to_sign.as_bytes()));
        let auth = format!(
            "AWS4-HMAC-SHA256 Credential={}/{scope}, SignedHeaders={signed}, Signature={sig}",
            self.access
        );
        let url = format!(
            "{}://{}{path}{}{qs}",
            self.scheme,
            self.host,
            if qs.is_empty() { "" } else { "?" }
        );
        Signed {
            url,
            headers: vec![
                ("x-amz-content-sha256", payload),
                ("x-amz-date", date),
                ("authorization", auth),
            ],
        }
    }
}

struct Signed {
    url: String,
    headers: Vec<(&'static str, String)>,
}

impl Store for S3 {
    fn get(&self, key: &str) -> Result<Vec<u8>> {
        match self.send("GET", Some(key), &[], &[])? {
            (200, b) => Ok(b),
            (404, b) if String::from_utf8_lossy(&b).contains("NoSuchBucket") => {
                Err(status_err("S3", 404, &b))
            }
            (404, _) => Err(not_found(key)),
            (s, b) => Err(status_err("S3", s, &b)),
        }
    }

    fn put(&self, key: &str, data: &[u8]) -> Result<()> {
        match self.send("PUT", Some(key), &[], data)? {
            (200..=299, _) => Ok(()),
            (s, b) => Err(status_err("S3", s, &b)),
        }
    }

    fn list(&self, dir: &str) -> Result<Vec<(String, u64)>> {
        let prefix = format!("{}/", self.key(dir));
        let mut out = Vec::new();
        let mut token: Option<String> = None;
        loop {
            let mut q = vec![("list-type", "2".to_string()), ("prefix", prefix.clone())];
            if let Some(t) = &token {
                q.push(("continuation-token", t.clone()));
            }
            let (s, b) = self.send("GET", None, &q, &[])?;
            if s != 200 {
                return Err(status_err("S3", s, &b));
            }
            let xml = String::from_utf8_lossy(&b);
            for c in elements(&xml, "Contents") {
                let Some(k) = first(c, "Key").map(unescape) else {
                    continue;
                };
                let size = first(c, "Size")
                    .and_then(|s| s.trim().parse().ok())
                    .unwrap_or(0);
                if let Some(rel) = k.strip_prefix(&prefix) {
                    out.push((rel.to_string(), size));
                }
            }
            let more = first(&xml, "IsTruncated").map(str::trim) == Some("true");
            token = first(&xml, "NextContinuationToken").map(unescape);
            if !more || token.is_none() {
                return Ok(out);
            }
        }
    }

    fn delete(&self, key: &str) -> Result<()> {
        match self.send("DELETE", Some(key), &[], &[])? {
            (200..=299 | 404, _) => Ok(()),
            (s, b) => Err(status_err("S3", s, &b)),
        }
    }
}

// ---------------------------------------------------------------------------------------
// WebDAV (Nextcloud, ownCloud, Synology, QNAP, Apache, nginx, rclone serve).

pub struct WebDav {
    agent: ureq::Agent,
    /// Ends with `/`.
    base: String,
    /// The base address's path, decoded, ending with `/`, to read PROPFIND answers.
    base_path: String,
    auth: Option<String>,
    service: &'static str,
}

fn basic(user: &str, pass: &str) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let s = format!("{user}:{pass}");
    let b = s.as_bytes();
    let mut o = String::new();
    for c in b.chunks(3) {
        let n = (c[0] as u32) << 16
            | (*c.get(1).unwrap_or(&0) as u32) << 8
            | *c.get(2).unwrap_or(&0) as u32;
        for i in 0..4 {
            if i <= c.len() {
                o.push(T[(n >> (18 - 6 * i) & 63) as usize] as char);
            } else {
                o.push('=');
            }
        }
    }
    format!("Basic {o}")
}

impl WebDav {
    pub fn new(url: &str, user: &str, pass: &str, agent: ureq::Agent) -> Result<WebDav> {
        let base = format!("{}/", url.trim_end_matches('/'));
        let rest = base
            .split_once("://")
            .map(|(_, r)| r)
            .ok_or_else(|| Error::Invalid("bad WebDAV address".into()))?;
        let path = rest.find('/').map(|i| &rest[i..]).unwrap_or("/");
        Ok(WebDav {
            agent,
            base_path: pct_decode(path),
            base,
            auth: (!user.is_empty() || !pass.is_empty()).then(|| basic(user, pass)),
            service: "WebDAV",
        })
    }

    fn url(&self, key: &str) -> String {
        format!("{}{}", self.base, pct_encode(key, true))
    }

    fn send(
        &self,
        method: &str,
        url: &str,
        headers: &[(&str, &str)],
        body: &[u8],
    ) -> Result<(u16, Vec<u8>)> {
        let mut b = ureq::http::Request::builder().method(method).uri(url);
        if let Some(a) = &self.auth {
            b = b.header("authorization", a);
        }
        for (k, v) in headers {
            b = b.header(*k, *v);
        }
        let req = b
            .body(body.to_vec())
            .map_err(|e| Error::Invalid(e.to_string()))?;
        let mut last = None;
        for attempt in 0..3 {
            if attempt > 0 {
                std::thread::sleep(Duration::from_secs(2 << attempt));
            }
            match self.agent.run(req.clone()) {
                Ok(mut r) => {
                    let s = r.status().as_u16();
                    if (s >= 500 && s != 507 || s == 429) && attempt < 2 {
                        last = Some(status_err(self.service, s, &[]));
                        continue;
                    }
                    return Ok((s, read_body(&mut r)?));
                }
                Err(e) => {
                    last = Some(io_err(
                        &format!("can't reach the {} server", self.service),
                        e,
                    ))
                }
            }
        }
        Err(last.expect("an attempt was made"))
    }

    fn mkcol(&self, rel: &str) -> Result<()> {
        let url = if rel.is_empty() {
            self.base.clone()
        } else {
            format!("{}/", self.url(rel))
        };
        match self.send("MKCOL", &url, &[], &[])? {
            // 405: already there.
            (200..=299 | 405, _) => Ok(()),
            (s, b) => Err(status_err(self.service, s, &b)),
        }
    }

    /// The files and folders directly inside `rel` (a folder path, may be empty).
    fn propfind(&self, rel: &str) -> Result<Option<Vec<(String, bool, u64)>>> {
        let url = if rel.is_empty() {
            self.base.clone()
        } else {
            format!("{}/", self.url(rel))
        };
        let body = br#"<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/></d:prop></d:propfind>"#;
        let (s, b) = self.send(
            "PROPFIND",
            &url,
            &[("depth", "1"), ("content-type", "application/xml")],
            body,
        )?;
        if s == 404 {
            return Ok(None);
        }
        if s != 207 {
            return Err(status_err(self.service, s, &b));
        }
        let want = if rel.is_empty() {
            self.base_path.clone()
        } else {
            format!("{}{rel}/", self.base_path)
        };
        let xml = String::from_utf8_lossy(&b);
        let mut out = Vec::new();
        for r in elements(&xml, "response") {
            let Some(href) = first(r, "href") else {
                continue;
            };
            let mut href = unescape(href.trim());
            if let Some((_, rest)) = href.split_once("://") {
                href = rest
                    .find('/')
                    .map(|i| rest[i..].to_string())
                    .unwrap_or("/".into());
            }
            let href = pct_decode(&href);
            let is_dir = !elements(r, "collection").is_empty();
            let Some(name) = href.strip_prefix(&want) else {
                continue;
            };
            let name = name.trim_end_matches('/');
            if name.is_empty() || name.contains('/') {
                continue;
            }
            let size = first(r, "getcontentlength")
                .and_then(|s| s.trim().parse().ok())
                .unwrap_or(0);
            out.push((name.to_string(), is_dir, size));
        }
        Ok(Some(out))
    }
}

impl Store for WebDav {
    fn get(&self, key: &str) -> Result<Vec<u8>> {
        match self.send("GET", &self.url(key), &[], &[])? {
            (200, b) => Ok(b),
            (404, _) => Err(not_found(key)),
            (s, b) => Err(status_err(self.service, s, &b)),
        }
    }

    fn put(&self, key: &str, data: &[u8]) -> Result<()> {
        let url = self.url(key);
        let (s, b) = self.send("PUT", &url, &[], data)?;
        match s {
            200..=299 => Ok(()),
            // The folder isn't there yet: make it and try again.
            404 | 409 => {
                let parts: Vec<&str> = key.split('/').collect();
                for i in 1..parts.len() {
                    self.mkcol(&parts[..i].join("/"))?;
                }
                match self.send("PUT", &url, &[], data)? {
                    (200..=299, _) => Ok(()),
                    (s, b) => Err(status_err(self.service, s, &b)),
                }
            }
            s => Err(status_err(self.service, s, &b)),
        }
    }

    fn list(&self, dir: &str) -> Result<Vec<(String, u64)>> {
        let mut out = Vec::new();
        let mut todo = vec![String::new()];
        while let Some(sub) = todo.pop() {
            let rel = if sub.is_empty() {
                dir.to_string()
            } else {
                format!("{dir}/{sub}")
            };
            let Some(entries) = self.propfind(&rel)? else {
                continue;
            };
            for (name, is_dir, size) in entries {
                let r = if sub.is_empty() {
                    name
                } else {
                    format!("{sub}/{name}")
                };
                if is_dir {
                    todo.push(r);
                } else if !r.contains(".tmp") && !r.ends_with(".part") {
                    out.push((r, size));
                }
            }
        }
        Ok(out)
    }

    fn delete(&self, key: &str) -> Result<()> {
        match self.send("DELETE", &self.url(key), &[], &[])? {
            (200..=299 | 404, _) => Ok(()),
            (s, b) => Err(status_err(self.service, s, &b)),
        }
    }

    fn prepare(&self) -> Result<()> {
        // The base folder: when its parent is missing, say so plainly.
        match self.send("MKCOL", &self.base, &[], &[])? {
            (200..=299 | 405, _) => {}
            (409, _) => {
                return Err(Error::Invalid(
                    "the folder above the backup folder doesn't exist on the server".into(),
                ))
            }
            (s, b) => return Err(status_err(self.service, s, &b)),
        }
        self.mkcol("data")?;
        self.mkcol("snapshots")
    }
}

// ---------------------------------------------------------------------------------------
// rclone: Google Drive, OneDrive, Dropbox, Box, pCloud, iCloud Drive, Proton Drive, SFTP,
// SMB, FTP and every other backend it has.

/// The rclone program: `FG_RCLONE`, else one next to this program, else `rclone` on the PATH.
pub fn rclone_bin() -> Option<std::path::PathBuf> {
    if let Some(p) = std::env::var_os("FG_RCLONE").filter(|p| !p.is_empty()) {
        return Some(p.into());
    }
    let exe = if cfg!(windows) {
        "rclone.exe"
    } else {
        "rclone"
    };
    if let Some(dir) = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()))
    {
        let p = dir.join(exe);
        if p.is_file() {
            return Some(p);
        }
    }
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path)
        .map(|d| d.join(exe))
        .find(|p| p.is_file())
}

fn rclone_cmd(bin: &std::path::Path) -> std::process::Command {
    let mut c = std::process::Command::new(bin);
    c.stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        // Never stop to ask for a config password or anything else.
        .env("RCLONE_ASK_PASSWORD", "false");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    c
}

/// The remotes set up with `rclone config`, as (name, type).
pub fn rclone_remotes() -> Vec<(String, String)> {
    let Some(bin) = rclone_bin() else {
        return vec![];
    };
    let Ok(out) = rclone_cmd(&bin)
        .args(["listremotes", "--long"])
        .stdout(std::process::Stdio::piped())
        .output()
    else {
        return vec![];
    };
    String::from_utf8_lossy(&out.stdout)
        .lines()
        .filter_map(|l| {
            let (name, kind) = l.split_once(':')?;
            Some((name.trim().to_string(), kind.trim().to_string()))
        })
        .filter(|(n, _)| !n.is_empty())
        .collect()
}

/// A password in rclone's obscured form (`rclone obscure`), which its config needs.
fn obscure(bin: &std::path::Path, secret: &str) -> Result<String> {
    use std::io::Write;
    let mut child = rclone_cmd(bin)
        .args(["obscure", "-"])
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .spawn()
        .map_err(|e| io_err("can't start rclone", e))?;
    child
        .stdin
        .take()
        .expect("piped")
        .write_all(secret.as_bytes())
        .map_err(|e| io_err("rclone", e))?;
    let out = child.wait_with_output().map_err(|e| io_err("rclone", e))?;
    let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if !out.status.success() || s.is_empty() {
        return Err(Error::Invalid("rclone couldn't read the password".into()));
    }
    Ok(s)
}

/// A WebDAV store served by a private `rclone serve webdav`, stopped when dropped.
pub struct Rclone {
    dav: WebDav,
    child: std::process::Child,
}

impl Rclone {
    pub fn start(t: &Target) -> Result<Rclone> {
        let bin = rclone_bin().ok_or_else(|| {
            Error::Invalid(
                "rclone isn't installed on the computer running FluidGallery (see rclone.org/install)"
                    .into(),
            )
        })?;
        let mut cmd = rclone_cmd(&bin);
        let path = t.path.trim_end_matches('/');
        let remote = if t.kind == "rclone" {
            format!("{}:{path}", t.remote)
        } else {
            // An inline remote from the fields the user typed, passed through the
            // environment so the password isn't on the command line.
            let pre = "RCLONE_CONFIG_FGBACKUP_";
            cmd.env(format!("{pre}TYPE"), &t.kind)
                .env(format!("{pre}HOST"), &t.url)
                .env(format!("{pre}USER"), &t.user);
            if t.port != 0 {
                cmd.env(format!("{pre}PORT"), t.port.to_string());
            }
            if !t.secret.is_empty() {
                cmd.env(format!("{pre}PASS"), obscure(&bin, &t.secret)?);
            }
            if t.kind == "ftp" && t.tls {
                cmd.env(format!("{pre}EXPLICIT_TLS"), "true");
            }
            if t.kind == "sftp" {
                // Don't try an ssh-agent or keys of the server's own user.
                cmd.env(format!("{pre}ASK_PASSWORD"), "false");
            }
            format!("fgbackup:{path}")
        };
        let port = std::net::TcpListener::bind("127.0.0.1:0")
            .and_then(|l| l.local_addr())
            .map_err(|e| io_err("no free local port", e))?
            .port();
        let pass = fg_core::backup::hex(&fg_core::backup::random::<16>());
        let child = cmd
            .args(["serve", "webdav", &remote])
            .args(["--addr", &format!("127.0.0.1:{port}")])
            .args(["--vfs-cache-mode", "off", "--dir-cache-time", "5s"])
            .args(["--retries", "3", "--low-level-retries", "10"])
            .env("RCLONE_USER", "fluidgallery")
            .env("RCLONE_PASS", &pass)
            .stderr(std::process::Stdio::piped())
            .spawn()
            .map_err(|e| io_err("can't start rclone", e))?;
        let dav = WebDav {
            service: "rclone",
            ..WebDav::new(
                &format!("http://127.0.0.1:{port}"),
                "fluidgallery",
                &pass,
                agent(Duration::from_secs(600)),
            )?
        };
        let mut me = Rclone { dav, child };
        me.wait_ready(port)?;
        Ok(me)
    }

    fn wait_ready(&mut self, port: u16) -> Result<()> {
        let until = std::time::Instant::now() + Duration::from_secs(45);
        loop {
            if let Ok(Some(_)) = self.child.try_wait() {
                let mut err = String::new();
                if let Some(mut e) = self.child.stderr.take() {
                    let _ = e.read_to_string(&mut err);
                }
                return Err(Error::Invalid(rclone_failure(&err)));
            }
            if std::net::TcpStream::connect_timeout(
                &std::net::SocketAddr::from(([127, 0, 0, 1], port)),
                Duration::from_millis(300),
            )
            .is_ok()
            {
                // Stop collecting rclone's messages so its pipe never fills up.
                drop(self.child.stderr.take());
                return Ok(());
            }
            if std::time::Instant::now() > until {
                return Err(Error::Invalid("rclone didn't start in time".into()));
            }
            std::thread::sleep(Duration::from_millis(150));
        }
    }
}

/// A plain sentence from rclone's error output, without anything that could be a secret.
fn rclone_failure(err: &str) -> String {
    let e = err.to_lowercase();
    let why =
        if e.contains("didn't find section in config file") || e.contains("not found in config") {
            "that remote isn't in rclone's config: set it up with `rclone config` first"
        } else if e.contains("unable to authenticate")
            || e.contains("permission denied")
            || e.contains("logon failure")
            || e.contains("530")
            || e.contains("auth")
        {
            "the server refused the user name or password"
        } else if e.contains("no such host")
            || e.contains("connection refused")
            || e.contains("i/o timeout")
            || e.contains("dial tcp")
        {
            "can't reach the server: check its name and port"
        } else if e.contains("token") || e.contains("oauth") {
            "the sign-in for that remote has expired: run `rclone config reconnect` for it"
        } else if e.contains("directory not found") || e.contains("not found") {
            "that folder doesn't exist on the remote"
        } else {
            "rclone couldn't open that place"
        };
    why.to_string()
}

impl Drop for Rclone {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Store for Rclone {
    fn get(&self, key: &str) -> Result<Vec<u8>> {
        self.dav.get(key)
    }
    fn put(&self, key: &str, data: &[u8]) -> Result<()> {
        self.dav.put(key, data)
    }
    fn list(&self, dir: &str) -> Result<Vec<(String, u64)>> {
        self.dav.list(dir)
    }
    fn delete(&self, key: &str) -> Result<()> {
        self.dav.delete(key)
    }
    fn prepare(&self) -> Result<()> {
        self.dav.mkcol("data")?;
        self.dav.mkcol("snapshots")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates() {
        assert_eq!(amz_date(0), "19700101T000000Z");
        assert_eq!(amz_date(1_369_353_600), "20130524T000000Z");
        assert_eq!(amz_date(1_765_620_000), "20251213T100000Z");
    }

    #[test]
    fn hmac_matches_rfc4231() {
        let k = [0x0bu8; 20];
        assert_eq!(
            fg_core::backup::hex(&hmac(&k, b"Hi There")),
            "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7"
        );
    }

    /// The GET example from AWS's Signature Version 4 documentation for S3.
    #[test]
    fn s3_signature_matches_aws_example() {
        let t = Target {
            kind: "s3".into(),
            url: "https://s3.amazonaws.com".into(),
            region: "us-east-1".into(),
            bucket: "examplebucket".into(),
            user: "AKIAIOSFODNN7EXAMPLE".into(),
            secret: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY".into(),
            ..Default::default()
        };
        let s3 = S3::new(&t).unwrap();
        // The documented example also signs a Range header; this checks the list request
        // from the same page, which signs exactly the headers used here.
        let q = [("max-keys", "2".to_string()), ("prefix", "J".to_string())];
        let signed = s3.sign("GET", None, &q, b"", 1_369_353_600);
        assert_eq!(
            signed.url,
            "https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J"
        );
        let auth = &signed.headers[2].1;
        assert!(auth.starts_with("AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature="));
        assert_eq!(
            auth.rsplit('=').next().unwrap(),
            "34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7"
        );
    }

    #[test]
    fn path_style_and_prefix() {
        let t = Target {
            kind: "s3".into(),
            url: "http://nas.local:9000".into(),
            region: "us-east-1".into(),
            bucket: "photos".into(),
            path: "fg backup".into(),
            user: "a".into(),
            secret: "b".into(),
            path_style: true,
            ..Default::default()
        };
        let s = S3::new(&t)
            .unwrap()
            .sign("GET", Some("data/ab/abc"), &[], b"", 0);
        assert_eq!(
            s.url,
            "http://nas.local:9000/photos/fg%20backup/data/ab/abc"
        );
    }

    #[test]
    fn reads_propfind_answers() {
        let dav = WebDav::new(
            "https://cloud.example/remote.php/dav/files/me/My%20Backups",
            "me",
            "pw",
            agent(Duration::from_secs(1)),
        )
        .unwrap();
        // Simulate the answer for the "data" folder.
        let xml = r#"<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">
 <d:response><d:href>/remote.php/dav/files/me/My%20Backups/data/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
 <d:response><d:href>/remote.php/dav/files/me/My%20Backups/data/ab/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
 <D:response xmlns:D="DAV:"><D:href>https://cloud.example/remote.php/dav/files/me/My%20Backups/data/x.bin</D:href><D:propstat><D:prop><D:resourcetype/><D:getcontentlength>42</D:getcontentlength></D:prop></D:propstat></D:response>
</d:multistatus>"#;
        assert_eq!(elements(xml, "response").len(), 3);
        assert_eq!(dav.base_path, "/remote.php/dav/files/me/My Backups/");
        assert_eq!(
            first(elements(xml, "response")[2], "getcontentlength"),
            Some("42")
        );
        assert_eq!(
            elements(elements(xml, "response")[1], "collection"),
            vec![""]
        );
    }

    #[test]
    fn basic_auth() {
        assert_eq!(
            basic("Aladdin", "open sesame"),
            "Basic QWxhZGRpbjpvcGVuIHNlc2FtZQ=="
        );
        assert_eq!(basic("a", "b"), "Basic YTpi");
    }

    #[test]
    fn targets_are_checked_and_shown_without_secrets() {
        let mut t = Target {
            kind: "webdav".into(),
            url: "https://cloud.example/remote.php/dav/files/me/Backups/".into(),
            user: "me".into(),
            secret: "hunter22".into(),
            ..Default::default()
        };
        t.check().unwrap();
        assert!(!t.display().contains("hunter22"));
        let mut s3 = Target {
            kind: "s3".into(),
            bucket: "b".into(),
            user: "k".into(),
            secret: "s".into(),
            region: "eu-west-1".into(),
            path: "/x/".into(),
            ..Default::default()
        };
        s3.check().unwrap();
        assert_eq!(s3.url, "https://s3.eu-west-1.amazonaws.com");
        assert_eq!(s3.display(), "s3://b/x");
        let mut bad = Target {
            kind: "rclone".into(),
            remote: "--config".into(),
            ..Default::default()
        };
        assert!(bad.check().is_err());
        let mut up = Target {
            kind: "sftp".into(),
            url: "nas".into(),
            user: "u".into(),
            path: "a/../b".into(),
            ..Default::default()
        };
        assert!(up.check().is_err());
    }
}
