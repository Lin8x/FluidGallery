//! Settings → Updates: checking GitHub for a newer FluidGallery and installing it from the app.
//!
//! Works out how this copy was installed and updates it that way, like FluidMessages does:
//! - the AppImage, the .deb (your system asks for your password), the Windows installer, the
//!   Android app and the Linux server download update with one click,
//! - Docker gets the one command that updates it, the Windows server download gets its zip,
//! - anything else gets the release page.
//!
//! Every download is checked before anything changes: its SHA-256 must be listed in the
//! release's `SHA256SUMS`, and that list must be signed with FluidGallery's release key, which
//! is built into the app ([`crate::release_sig`]). On Android, Android itself also checks that
//! the update is signed with the same key as the installed app.
//!
//! Nothing is sent to GitHub but a plain request for the newest release, and only when you
//! check (the app checks once a day while open, unless you turn that off in Settings).

use crate::api::{bad, ApiError, R};
use crate::App;
use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::routing::get;
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

pub const REPOSITORY: &str = "Lin8x/FluidGallery";
const LATEST: &str = "https://api.github.com/repos/Lin8x/FluidGallery/releases/latest";
const RELEASES: &str = "https://github.com/Lin8x/FluidGallery/releases";
/// The biggest download there is (the AppImage) is under 100 MB.
const BIGGEST: u64 = 400 * 1024 * 1024;

pub fn router() -> Router<App> {
    // Remember where the program is now: once an update replaces it, the running copy's
    // path points at the old file.
    exe();
    Router::new()
        .route("/api/update", get(info).post(start))
        .route("/api/update/progress", get(progress))
}

// ---------- how this copy was installed ----------

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Kind {
    /// The Android app (FluidGallery_x_android.apk).
    Android,
    /// The Linux desktop app as an AppImage.
    AppImage,
    /// The Linux desktop app from the .deb.
    Deb,
    /// The Windows desktop app from its installer.
    Windows,
    /// The server in Docker.
    Docker,
    /// The server from the Linux .tar.gz, in a folder it may write to.
    ServerLinux,
    /// The server from the Windows .zip.
    ServerWindows,
    /// Built from source, or anything else.
    Other,
}

/// How a kind of install gets its update.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Method {
    /// The app downloads, checks and installs the update itself (Update now).
    Button,
    /// The app shows the one command that updates it.
    Command,
    /// The app links to the download.
    Download,
    /// The app links to the release page.
    Page,
}

impl Kind {
    pub fn label(self) -> &'static str {
        match self {
            Kind::Android => "the Android app",
            Kind::AppImage => "the AppImage",
            Kind::Deb => "the .deb package",
            Kind::Windows => "the Windows installer",
            Kind::Docker => "Docker",
            Kind::ServerLinux => "the Linux server download",
            Kind::ServerWindows => "the Windows server download",
            Kind::Other => "a build of its own",
        }
    }

    /// The release file this kind installs from.
    pub fn asset(self, version: &str) -> Option<String> {
        let arch = match std::env::consts::ARCH {
            "aarch64" => "arm64",
            _ => "x86_64",
        };
        Some(match self {
            Kind::Android => format!("FluidGallery_{version}_android.apk"),
            Kind::AppImage => format!("FluidGallery_{version}_amd64.AppImage"),
            Kind::Deb => format!("FluidGallery_{version}_amd64.deb"),
            Kind::Windows => format!("FluidGallery_{version}_x64-setup.exe"),
            Kind::ServerLinux => format!("fluidgallery-server-{version}-linux-{arch}.tar.gz"),
            Kind::ServerWindows => format!("fluidgallery-server-{version}-windows-x86_64.zip"),
            Kind::Docker | Kind::Other => return None,
        })
    }

    pub fn method(self) -> Method {
        match self {
            Kind::Android | Kind::AppImage | Kind::Windows | Kind::ServerLinux => Method::Button,
            Kind::Deb if which("pkexec").is_some() => Method::Button,
            Kind::Deb | Kind::Docker => Method::Command,
            Kind::ServerWindows => Method::Download,
            Kind::Other => Method::Page,
        }
    }

    /// The command that updates this copy, for kinds the app can't update by itself.
    pub fn command(self, version: &str) -> Option<String> {
        match self {
            Kind::Docker => Some("docker compose pull && docker compose up -d".into()),
            Kind::Deb => {
                let asset = self.asset(version)?;
                Some(format!(
                    "curl -fLO {RELEASES}/latest/download/{asset} && sudo apt install ./{asset}"
                ))
            }
            _ => None,
        }
    }
}

/// How this copy was installed (worked out once: it can't change while running).
pub fn kind(desktop: bool) -> Kind {
    static KIND: OnceLock<Kind> = OnceLock::new();
    *KIND.get_or_init(|| detect(desktop))
}

#[allow(unreachable_code)]
fn detect(desktop: bool) -> Kind {
    if cfg!(target_os = "android") {
        return Kind::Android;
    }
    if cfg!(debug_assertions) {
        return Kind::Other;
    }
    if desktop {
        if cfg!(windows) {
            return Kind::Windows;
        }
        if cfg!(target_os = "linux") {
            if std::env::var_os("APPIMAGE").is_some() {
                return Kind::AppImage;
            }
            let exe = exe();
            let owned = std::process::Command::new("dpkg-query")
                .arg("-S")
                .arg(&exe)
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .status()
                .map(|s| s.success())
                .unwrap_or(false);
            if owned {
                return Kind::Deb;
            }
        }
        return Kind::Other;
    }
    if Path::new("/.dockerenv").exists() {
        return Kind::Docker;
    }
    if cfg!(windows) {
        return Kind::ServerWindows;
    }
    if cfg!(target_os = "linux")
        && matches!(std::env::consts::ARCH, "x86_64" | "aarch64")
        && exe().file_name().map(|n| n == "fluidgallery-server") == Some(true)
        && exe().parent().map(writable).unwrap_or(false)
    {
        return Kind::ServerLinux;
    }
    Kind::Other
}

/// The program as it was started (looked up once, before any update can move it).
fn exe() -> PathBuf {
    static EXE: OnceLock<PathBuf> = OnceLock::new();
    EXE.get_or_init(|| {
        let p = std::env::current_exe().unwrap_or_default();
        // On Linux a program whose file was replaced reads as "path (deleted)".
        match p.to_str().and_then(|s| s.strip_suffix(" (deleted)")) {
            Some(s) => PathBuf::from(s),
            None => p,
        }
    })
    .clone()
}

fn writable(dir: &Path) -> bool {
    let probe = dir.join(format!(".fluidgallery-write-test-{}", std::process::id()));
    let ok = std::fs::File::create(&probe).is_ok();
    let _ = std::fs::remove_file(&probe);
    ok
}

fn which(name: &str) -> Option<PathBuf> {
    std::env::var_os("PATH").and_then(|paths| {
        std::env::split_paths(&paths)
            .map(|d| d.join(name))
            .find(|p| p.is_file())
    })
}

// ---------- versions and releases ----------

/// "v1.2.3" or "1.2.3" as numbers.
pub fn parse_version(v: &str) -> Option<(u32, u32, u32)> {
    let v = v.trim().trim_start_matches(['v', 'V']);
    let mut it = v.split('.');
    let n = |s: Option<&str>| s.and_then(|s| s.parse::<u32>().ok());
    let r = (n(it.next())?, n(it.next())?, n(it.next())?);
    it.next().is_none().then_some(r)
}

/// Whether `latest` is a newer version than `current`.
pub fn newer(latest: &str, current: &str) -> bool {
    match (parse_version(latest), parse_version(current)) {
        (Some(l), Some(c)) => l > c,
        _ => false,
    }
}

#[derive(Debug, Clone)]
pub struct Release {
    pub version: String,
    pub tag: String,
    pub page: String,
    pub notes: String,
    /// name → download URL, only files of this repository's releases.
    pub assets: Vec<(String, String)>,
}

impl Release {
    fn asset(&self, name: &str) -> Option<&str> {
        self.assets
            .iter()
            .find(|(n, _)| n == name)
            .map(|(_, u)| u.as_str())
    }
}

/// Reads GitHub's answer for the newest release.
pub fn parse_release(v: &Value) -> Result<Release, String> {
    if v["draft"].as_bool() == Some(true) || v["prerelease"].as_bool() == Some(true) {
        return Err("no stable release is available".into());
    }
    let tag = v["tag_name"].as_str().unwrap_or("").to_string();
    let (a, b, c) = parse_version(&tag).ok_or("the newest release has no version number")?;
    let prefix = format!("https://github.com/{REPOSITORY}/releases/download/{tag}/");
    let assets = v["assets"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|x| {
                    let name = x["name"].as_str()?;
                    let url = x["browser_download_url"].as_str()?;
                    (url == format!("{prefix}{name}")).then(|| (name.to_string(), url.to_string()))
                })
                .collect()
        })
        .unwrap_or_default();
    // The release notes are the changelog; the table of downloads after it isn't needed here.
    let body = v["body"].as_str().unwrap_or("");
    let notes = body
        .split("### Which file to download")
        .next()
        .unwrap_or("")
        .trim()
        .chars()
        .take(4000)
        .collect();
    Ok(Release {
        version: format!("{a}.{b}.{c}"),
        page: format!("{RELEASES}/tag/{tag}"),
        tag,
        notes,
        assets,
    })
}

#[allow(deprecated)]
fn agent(redirects: u32) -> ureq::Agent {
    let tls = ureq::tls::TlsConfig::builder()
        .provider(ureq::tls::TlsProvider::Rustls)
        .unversioned_rustls_crypto_provider(Arc::new(rustls::crypto::ring::default_provider()))
        .build();
    ureq::Agent::config_builder()
        .tls_config(tls)
        .https_only(true)
        .user_agent("FluidGallery")
        .timeout_connect(Some(Duration::from_secs(20)))
        .timeout_recv_body(Some(Duration::from_secs(900)))
        .max_redirects(redirects)
        .build()
        .into()
}

fn get_small(url: &str, limit: u64) -> Result<Vec<u8>, String> {
    crate::net_check()?;
    let mut r = agent(5)
        .get(url)
        .header(
            "accept",
            "application/vnd.github+json, application/octet-stream",
        )
        .call()
        .map_err(|e| match e {
            ureq::Error::StatusCode(404) => "GitHub has no public release yet".to_string(),
            ureq::Error::StatusCode(403) | ureq::Error::StatusCode(429) => {
                "GitHub is limiting update checks right now. Try again in an hour".to_string()
            }
            e => format!("can't reach GitHub: {e}"),
        })?;
    r.body_mut()
        .with_config()
        .limit(limit)
        .read_to_vec()
        .map_err(|e| format!("can't read GitHub's answer: {e}"))
}

pub fn latest() -> Result<Release, String> {
    let body = get_small(LATEST, 2_000_000)?;
    let v: Value =
        serde_json::from_slice(&body).map_err(|e| format!("odd answer from GitHub: {e}"))?;
    parse_release(&v)
}

/// The release's SHA-256 list, once its signature by the release key checks out.
fn signed_sums(rel: &Release) -> Result<Vec<(String, String)>, String> {
    let sums = rel
        .asset("SHA256SUMS")
        .ok_or("this release has no checksum list, so nothing was changed")?;
    let sig = rel
        .asset("SHA256SUMS.asc")
        .ok_or("this release's checksum list isn't signed, so nothing was changed")?;
    let sums = get_small(sums, 200_000)?;
    let sig = get_small(sig, 20_000)?;
    crate::release_sig::verify_release(&sums, &String::from_utf8_lossy(&sig))
        .map_err(|e| format!("{e}, so nothing was changed"))?;
    Ok(parse_sums(&String::from_utf8_lossy(&sums)))
}

/// `sha256sum` output as (file name, lowercase hash).
pub fn parse_sums(text: &str) -> Vec<(String, String)> {
    text.lines()
        .filter_map(|l| {
            let (hash, name) = l.trim().split_once(char::is_whitespace)?;
            let name = name.trim_start().trim_start_matches('*');
            (hash.len() == 64 && hash.bytes().all(|c| c.is_ascii_hexdigit()))
                .then(|| (name.to_string(), hash.to_ascii_lowercase()))
        })
        .collect()
}

/// Downloads `url` into `to`, reporting progress, and checks it against `sha256`.
fn download(url: &str, to: &Path, sha256: &str, size_hint: Option<u64>) -> Result<(), String> {
    crate::net_check()?;
    let mut r = agent(5)
        .get(url)
        .call()
        .map_err(|e| format!("can't download the update: {e}"))?;
    let total = r
        .headers()
        .get("content-length")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse().ok())
        .or(size_hint);
    set(|j| {
        j.total = total;
        j.done = 0;
    });
    let mut rd = r.body_mut().with_config().limit(BIGGEST).reader();
    let mut f = std::fs::File::create(to).map_err(|e| format!("can't save the update: {e}"))?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 256 * 1024];
    let mut done = 0u64;
    loop {
        let n = rd
            .read(&mut buf)
            .map_err(|e| format!("the download stopped: {e}"))?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
        f.write_all(&buf[..n])
            .map_err(|e| format!("can't save the update: {e}"))?;
        done += n as u64;
        set(|j| j.done = done);
    }
    f.sync_all()
        .map_err(|e| format!("can't save the update: {e}"))?;
    let got: String = h.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if got != sha256 {
        let _ = std::fs::remove_file(to);
        return Err("the download doesn't match the release's signed checksum, so nothing was changed. Try again later".into());
    }
    Ok(())
}

// ---------- the update job ----------

#[derive(Debug, Clone, Default, Serialize)]
pub struct Job {
    /// idle, downloading, installing, ready (Android: hand the file to Android), restarting, error
    pub phase: &'static str,
    pub version: String,
    pub done: u64,
    pub total: Option<u64>,
    pub error: Option<String>,
    /// Android: the checked APK, for the installer.
    pub file: Option<String>,
}

fn job() -> &'static Mutex<Job> {
    static JOB: OnceLock<Mutex<Job>> = OnceLock::new();
    JOB.get_or_init(|| {
        Mutex::new(Job {
            phase: "idle",
            ..Default::default()
        })
    })
}

fn set(f: impl FnOnce(&mut Job)) {
    f(&mut job().lock().unwrap());
}

/// Where downloads wait to be installed. Emptied of old files on every update.
fn folder(st: &App) -> PathBuf {
    st.cfg.data.join("updates")
}

fn run(st: App, k: Kind, version: String) {
    let res = (|| -> Result<(), String> {
        let rel = latest()?;
        if rel.version != version {
            return Err(format!(
                "the newest release is now {}. Check for updates again",
                rel.version
            ));
        }
        if !newer(&rel.version, env!("CARGO_PKG_VERSION")) {
            return Err("you already have this version".into());
        }
        let asset = k
            .asset(&rel.version)
            .ok_or("this copy can't update itself")?;
        let url = rel
            .asset(&asset)
            .ok_or_else(|| format!("this release has no {asset}"))?
            .to_string();
        let sums = signed_sums(&rel)?;
        let sha = sums
            .iter()
            .find(|(n, _)| *n == asset)
            .map(|(_, h)| h.clone())
            .ok_or_else(|| {
                format!("{asset} isn't in the signed checksum list, so nothing was changed")
            })?;
        let dir = folder(&st);
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).map_err(|e| format!("can't prepare the download: {e}"))?;
        let file = dir.join(&asset);
        download(&url, &file, &sha, None)?;
        set(|j| j.phase = "installing");
        install(k, &file)
    })();
    if let Err(e) = res {
        eprintln!("fluidgallery: update failed: {e}");
        set(|j| {
            j.phase = "error";
            j.error = Some(e);
        });
    }
}

/// Installs the checked download. Ends in "ready" (Android) or "restarting".
fn install(k: Kind, file: &Path) -> Result<(), String> {
    match k {
        Kind::Android => {
            set(|j| {
                j.phase = "ready";
                j.file = Some(file.to_string_lossy().into_owned());
            });
            Ok(())
        }
        Kind::AppImage => {
            let target = PathBuf::from(std::env::var_os("APPIMAGE").ok_or("no AppImage")?);
            let tmp = target.with_file_name(format!(
                ".{}.updating",
                target.file_name().unwrap_or_default().to_string_lossy()
            ));
            std::fs::copy(file, &tmp).map_err(|e| {
                format!(
                    "can't write next to {}: {e}. Nothing was changed",
                    target.display()
                )
            })?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o755));
            }
            std::fs::rename(&tmp, &target).map_err(|e| {
                let _ = std::fs::remove_file(&tmp);
                format!("can't replace the AppImage: {e}. Nothing was changed")
            })?;
            let _ = std::fs::remove_file(file);
            restart(std::process::Command::new(&target))
        }
        Kind::Deb => {
            // apt reads the package as its own user: it must be able to open it.
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(file, std::fs::Permissions::from_mode(0o644));
                let tmp = std::env::temp_dir()
                    .join(format!("fluidgallery-update-{}", std::process::id()));
                let _ = std::fs::create_dir_all(&tmp);
                let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o755));
                let pkg = tmp.join(file.file_name().unwrap_or_default());
                std::fs::copy(file, &pkg).map_err(|e| format!("can't prepare the package: {e}"))?;
                let _ = std::fs::set_permissions(&pkg, std::fs::Permissions::from_mode(0o644));
                let out = std::process::Command::new("pkexec")
                    .args(["apt-get", "install", "-y", "--allow-downgrades"])
                    .arg(&pkg)
                    .output();
                let _ = std::fs::remove_dir_all(&tmp);
                let out = out.map_err(|e| format!("can't ask for your password: {e}"))?;
                match out.status.code() {
                    Some(0) => {}
                    Some(126) | Some(127) => return Err(
                        "updating needs your password, and it wasn't entered. Nothing was changed"
                            .into(),
                    ),
                    _ => {
                        let msg = String::from_utf8_lossy(&out.stderr);
                        let last = msg
                            .lines()
                            .rev()
                            .find(|l| !l.trim().is_empty())
                            .unwrap_or("");
                        return Err(format!(
                            "the package didn't install ({last}). Try the command instead"
                        ));
                    }
                }
                let _ = std::fs::remove_file(file);
                restart(std::process::Command::new(exe()))
            }
            #[cfg(not(unix))]
            Err("not supported here".into())
        }
        Kind::Windows => {
            // The installer closes this app, installs quietly with a progress bar (/P), then
            // opens the new version (/R).
            let mut c = std::process::Command::new(file);
            c.args(["/P", "/R"]);
            restart(c)
        }
        Kind::ServerLinux => {
            #[cfg(all(unix, not(target_os = "android")))]
            {
                replace_server(file)?;
                let _ = std::fs::remove_file(file);
                set(|j| j.phase = "restarting");
                std::thread::spawn(|| {
                    std::thread::sleep(Duration::from_millis(800));
                    use std::os::unix::process::CommandExt;
                    let e = std::process::Command::new(exe())
                        .args(std::env::args_os().skip(1))
                        .exec();
                    eprintln!("fluidgallery: couldn't restart after the update: {e}");
                    std::process::exit(1);
                });
                Ok(())
            }
            #[cfg(not(all(unix, not(target_os = "android"))))]
            Err("not supported here".into())
        }
        _ => Err("this copy can't update itself".into()),
    }
}

/// Starts the new version and quits this one, once the page has heard it's restarting.
fn restart(mut c: std::process::Command) -> Result<(), String> {
    // The AppImage runtime sets these for the running copy; the new one sets its own.
    for v in ["APPIMAGE", "APPDIR", "ARGV0", "OWD"] {
        c.env_remove(v);
    }
    c.spawn().map_err(|e| {
        format!("installed, but couldn't start the new version: {e}. Open FluidGallery again")
    })?;
    set(|j| j.phase = "restarting");
    std::thread::spawn(|| {
        std::thread::sleep(Duration::from_millis(800));
        std::process::exit(0);
    });
    Ok(())
}

/// Replaces fluidgallery-server and fluidgallery-ai next to the running server with the
/// ones in the checked .tar.gz. If anything fails, what was replaced is put back.
#[cfg(all(unix, not(target_os = "android")))]
fn replace_server(archive: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    let dir = exe()
        .parent()
        .ok_or("can't find the server's folder")?
        .to_path_buf();
    let staging = dir.join(".fluidgallery-update");
    let _ = std::fs::remove_dir_all(&staging);
    std::fs::create_dir_all(&staging).map_err(|e| format!("can't unpack the update: {e}"))?;
    let unpack = (|| -> Result<Vec<(PathBuf, PathBuf)>, String> {
        let f = std::fs::File::open(archive).map_err(|e| e.to_string())?;
        let mut tar = tar::Archive::new(flate2::read::GzDecoder::new(f));
        let mut found = Vec::new();
        for entry in tar.entries().map_err(|e| e.to_string())? {
            let mut entry = entry.map_err(|e| e.to_string())?;
            let path = entry.path().map_err(|e| e.to_string())?.into_owned();
            let name = path.file_name().map(|n| n.to_string_lossy().into_owned());
            if let Some(name @ ("fluidgallery-server" | "fluidgallery-ai")) = name.as_deref() {
                if !entry.header().entry_type().is_file() {
                    continue;
                }
                let to = staging.join(name);
                entry.unpack(&to).map_err(|e| e.to_string())?;
                let _ = std::fs::set_permissions(&to, std::fs::Permissions::from_mode(0o755));
                found.push((to, dir.join(name)));
            }
        }
        if !found
            .iter()
            .any(|(_, t)| t.ends_with("fluidgallery-server"))
        {
            return Err("the download isn't a FluidGallery server".into());
        }
        Ok(found)
    })();
    let files = match unpack {
        Ok(f) => f,
        Err(e) => {
            let _ = std::fs::remove_dir_all(&staging);
            return Err(format!("can't unpack the update: {e}. Nothing was changed"));
        }
    };
    let mut done: Vec<(PathBuf, PathBuf)> = Vec::new();
    for (from, to) in &files {
        let old = to.with_extension("old");
        let had = to.exists();
        if had {
            if let Err(e) = std::fs::rename(to, &old) {
                undo(&done);
                let _ = std::fs::remove_dir_all(&staging);
                return Err(format!(
                    "can't replace {}: {e}. Nothing was changed",
                    to.display()
                ));
            }
        }
        if let Err(e) = std::fs::rename(from, to) {
            if had {
                let _ = std::fs::rename(&old, to);
            }
            undo(&done);
            let _ = std::fs::remove_dir_all(&staging);
            return Err(format!(
                "can't replace {}: {e}. Nothing was changed",
                to.display()
            ));
        }
        done.push((to.clone(), old));
    }
    for (_, old) in &done {
        let _ = std::fs::remove_file(old);
    }
    let _ = std::fs::remove_dir_all(&staging);
    Ok(())
}

#[cfg(all(unix, not(target_os = "android")))]
fn undo(done: &[(PathBuf, PathBuf)]) {
    for (target, old) in done.iter().rev() {
        let _ = std::fs::remove_file(target);
        let _ = std::fs::rename(old, target);
    }
}

// ---------- API ----------

#[derive(Deserialize)]
struct InfoQ {
    #[serde(default)]
    check: Option<u8>,
}

/// This copy's version and how it updates; with ?check=1, also asks GitHub for the newest.
async fn info(State(st): State<App>, Query(q): Query<InfoQ>) -> R<Json<Value>> {
    let k = kind(st.cfg.key_login);
    let current = env!("CARGO_PKG_VERSION");
    let mut v = json!({
        "current": current,
        "kind": k,
        "installed": k.label(),
        "method": k.method(),
        "releases": RELEASES,
        "job": job().lock().unwrap().clone(),
    });
    if q.check == Some(1) {
        let rel = tokio::task::spawn_blocking(latest)
            .await
            .map_err(|e| ApiError(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
            .map_err(|e| ApiError(StatusCode::BAD_GATEWAY, e))?;
        let available = newer(&rel.version, current);
        let asset = k.asset(&rel.version);
        let has_asset = asset.as_deref().map(|a| rel.asset(a).is_some());
        let mut method = k.method();
        // A release without this copy's file: link to the release instead.
        if has_asset == Some(false) && matches!(method, Method::Button | Method::Download) {
            method = Method::Page;
        }
        v["latest"] = json!(rel.version);
        v["available"] = json!(available);
        v["notes"] = json!(rel.notes);
        v["page"] = json!(rel.page);
        v["method"] = json!(method);
        if let Some(c) = k.command(&rel.version) {
            v["command"] = json!(c);
        }
        if method == Method::Download {
            if let Some(u) = asset.as_deref().and_then(|a| rel.asset(a)) {
                v["download"] = json!(u);
            }
        }
    }
    Ok(Json(v))
}

#[derive(Deserialize)]
struct StartB {
    version: String,
}

/// Update now: downloads, checks and installs `version` in the background.
async fn start(State(st): State<App>, Json(b): Json<StartB>) -> R<Json<Job>> {
    let k = kind(st.cfg.key_login);
    if k.method() != Method::Button {
        return Err(bad("this copy updates another way"));
    }
    parse_version(&b.version).ok_or_else(|| bad("no such version"))?;
    {
        let mut j = job().lock().unwrap();
        if matches!(j.phase, "downloading" | "installing" | "restarting") {
            return Ok(Json(j.clone()));
        }
        *j = Job {
            phase: "downloading",
            version: b.version.clone(),
            ..Default::default()
        };
    }
    tokio::task::spawn_blocking(move || run(st, k, b.version));
    Ok(Json(job().lock().unwrap().clone()))
}

async fn progress() -> Json<Job> {
    Json(job().lock().unwrap().clone())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions() {
        assert_eq!(parse_version("v0.2.1"), Some((0, 2, 1)));
        assert_eq!(parse_version("1.10.0"), Some((1, 10, 0)));
        assert_eq!(parse_version("1.2"), None);
        assert_eq!(parse_version("1.2.3-beta"), None);
        assert!(newer("0.2.1", "0.2.0"));
        assert!(newer("v1.0.0", "0.9.9"));
        assert!(newer("0.10.0", "0.9.0"));
        assert!(!newer("0.2.0", "0.2.0"));
        assert!(!newer("0.1.9", "0.2.0"));
        assert!(!newer("garbage", "0.2.0"));
    }

    #[test]
    fn sums() {
        let s = parse_sums(include_str!("../tests/data/SHA256SUMS-0.2.0"));
        assert_eq!(s.len(), 7);
        assert!(s.iter().any(|(n, h)| n == "FluidGallery_0.2.0_android.apk"
            && h == "7614ac0f31b345286dac5f8ea4aafcd2e5e859c16559d34e14b07f072b20da63"));
        assert_eq!(parse_sums("abc  x\n*  y\n").len(), 0);
    }

    #[test]
    fn release_from_github() {
        let v = json!({
            "tag_name": "v0.3.0", "draft": false, "prerelease": false,
            "body": "### Added\n- Updates\n\n### Which file to download\n| x |",
            "assets": [
                {"name": "FluidGallery_0.3.0_android.apk", "browser_download_url": "https://github.com/Lin8x/FluidGallery/releases/download/v0.3.0/FluidGallery_0.3.0_android.apk"},
                {"name": "SHA256SUMS", "browser_download_url": "https://evil.example/SHA256SUMS"}
            ]
        });
        let r = parse_release(&v).unwrap();
        assert_eq!(r.version, "0.3.0");
        assert_eq!(r.notes, "### Added\n- Updates");
        assert!(r.asset("FluidGallery_0.3.0_android.apk").is_some());
        // Files from anywhere else are ignored.
        assert!(r.asset("SHA256SUMS").is_none());
        assert!(parse_release(&json!({"tag_name": "v0.3.0", "prerelease": true})).is_err());
    }

    #[test]
    fn assets_match_release_names() {
        // The names the Release workflow publishes (release.yml).
        assert_eq!(
            Kind::Android.asset("0.2.0").unwrap(),
            "FluidGallery_0.2.0_android.apk"
        );
        assert_eq!(
            Kind::AppImage.asset("0.2.0").unwrap(),
            "FluidGallery_0.2.0_amd64.AppImage"
        );
        assert_eq!(
            Kind::Deb.asset("0.2.0").unwrap(),
            "FluidGallery_0.2.0_amd64.deb"
        );
        assert_eq!(
            Kind::Windows.asset("0.2.0").unwrap(),
            "FluidGallery_0.2.0_x64-setup.exe"
        );
        let sums = parse_sums(include_str!("../tests/data/SHA256SUMS-0.2.0"));
        for k in [
            Kind::Android,
            Kind::AppImage,
            Kind::Deb,
            Kind::Windows,
            Kind::ServerLinux,
            Kind::ServerWindows,
        ] {
            let a = k.asset("0.2.0").unwrap();
            assert!(
                sums.iter().any(|(n, _)| *n == a),
                "{a} isn't a release file"
            );
        }
    }
}
