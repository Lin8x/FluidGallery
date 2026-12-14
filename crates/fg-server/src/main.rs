//! fluidgallery-server: serves the FluidGallery web app and its API from one small process.
//!
//! Local use needs no setup. Listening on anything but loopback needs a password file,
//! so a library is never exposed to the network by accident.

use fluidgallery_server::{open, serve, spawn_background, Config};

use std::net::SocketAddr;
use std::path::PathBuf;

const HELP: &str = "fluidgallery-server — private photo and video library server

USAGE: fluidgallery-server [OPTIONS]

  --data DIR            Catalog and thumbnail cache        [env FG_DATA, default ~/.local/share/fluidgallery or /data]
  --library DIR         A folder of photos to include; repeat for more [env FG_LIBRARY, separated by ':']
  --bind ADDR           Address to listen on               [env FG_BIND, default 127.0.0.1:8787]
  --password-file FILE  Require this password to sign in   [env FG_PASSWORD_FILE]
                        Required when --bind isn't a loopback address.
  --scan-minutes N      Rescan the library every N minutes, 0 = only on request [env FG_SCAN_MINUTES, default 60]
  --read-only           Never change or delete files on disk (trash still works in the catalog) [env FG_READ_ONLY=1]
  --healthcheck         Exit 0 if a server on --bind answers (for container health checks)
  --version             Print the version
  --help                Show this help
";

fn parse_config() -> Result<Config, String> {
    let mut args = std::env::args().skip(1);
    let env = |k: &str| std::env::var(k).ok().filter(|v| !v.is_empty());
    let mut data = env("FG_DATA").map(PathBuf::from);
    let mut libraries: Vec<PathBuf> = env("FG_LIBRARY")
        .map(|v| std::env::split_paths(&v).collect())
        .unwrap_or_default();
    let mut bind = env("FG_BIND").unwrap_or_else(|| "127.0.0.1:8787".into());
    let mut pw_file = env("FG_PASSWORD_FILE").map(PathBuf::from);
    let mut scan_minutes: u64 = env("FG_SCAN_MINUTES")
        .and_then(|v| v.parse().ok())
        .unwrap_or(60);
    let mut read_only = env("FG_READ_ONLY")
        .map(|v| v == "1" || v == "true")
        .unwrap_or(false);
    while let Some(a) = args.next() {
        let mut val = || args.next().ok_or_else(|| format!("{a} needs a value"));
        match a.as_str() {
            "--data" => data = Some(val()?.into()),
            "--library" => libraries.push(val()?.into()),
            "--bind" => bind = val()?,
            "--password-file" => pw_file = Some(val()?.into()),
            "--scan-minutes" => {
                scan_minutes = val()?
                    .parse()
                    .map_err(|_| "--scan-minutes needs a number")?
            }
            "--read-only" => read_only = true,
            "--healthcheck" => std::process::exit(healthcheck(&bind)),
            "--version" | "-V" => {
                println!("fluidgallery-server {}", env!("CARGO_PKG_VERSION"));
                std::process::exit(0)
            }
            "--help" | "-h" => {
                print!("{HELP}");
                std::process::exit(0)
            }
            _ => return Err(format!("unknown option {a}\n\n{HELP}")),
        }
    }
    let libraries_given = !libraries.is_empty();
    let data = data.unwrap_or_else(|| {
        if std::path::Path::new("/.dockerenv").exists() {
            PathBuf::from("/data")
        } else {
            std::env::var_os("XDG_DATA_HOME")
                .map(PathBuf::from)
                .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")))
                .or_else(|| std::env::var_os("LOCALAPPDATA").map(PathBuf::from))
                .unwrap_or_else(|| PathBuf::from("."))
                .join("fluidgallery")
        }
    });
    let bind: SocketAddr = bind
        .parse()
        .map_err(|_| format!("--bind: '{bind}' isn't an address like 127.0.0.1:8787"))?;
    let password = match pw_file {
        Some(f) => {
            let p = std::fs::read_to_string(&f)
                .map_err(|e| format!("can't read the password file {}: {e}", f.display()))?;
            let p = p.trim_end_matches(['\n', '\r']).to_string();
            if p.chars().count() < 8 {
                return Err("the password must be at least 8 characters".into());
            }
            Some(p)
        }
        None => None,
    };
    if password.is_none() && !bind.ip().is_loopback() {
        return Err(format!(
            "refusing to listen on {bind} without a password. Set --password-file (or FG_PASSWORD_FILE), or bind to 127.0.0.1."
        ));
    }
    Ok(Config {
        data,
        libraries,
        bind,
        password,
        scan_minutes,
        read_only,
        allowed_host: None,
        key_login: false,
        // A server started with no --library (the Linux or Windows download run by hand)
        // starts with the user's Pictures and Videos. Docker and NAS setups name theirs.
        default_folders: if libraries_given || std::path::Path::new("/.dockerenv").exists() {
            Vec::new()
        } else {
            fluidgallery_server::home_media_folders()
        },
        find_folders: if std::path::Path::new("/.dockerenv").exists() {
            fluidgallery_server::folders::Finder::None
        } else {
            fluidgallery_server::folders::Finder::Home
        },
    })
}

/// Asks a running server for its status without needing curl in the image.
fn healthcheck(bind: &str) -> i32 {
    use std::io::{Read, Write};
    let Ok(mut addr) = bind.parse::<SocketAddr>() else {
        return 1;
    };
    if addr.ip().is_unspecified() {
        addr.set_ip(if addr.is_ipv4() {
            [127, 0, 0, 1].into()
        } else {
            std::net::Ipv6Addr::LOCALHOST.into()
        });
    }
    let Ok(mut s) = std::net::TcpStream::connect_timeout(&addr, std::time::Duration::from_secs(3))
    else {
        return 1;
    };
    let _ = s.set_read_timeout(Some(std::time::Duration::from_secs(3)));
    if s.write_all(b"GET /api/status HTTP/1.0\r\nHost: localhost\r\n\r\n")
        .is_err()
    {
        return 1;
    }
    let mut buf = [0u8; 16];
    match s.read(&mut buf) {
        Ok(n) if n >= 12 && &buf[9..12] == b"200" => 0,
        _ => 1,
    }
}

#[tokio::main]
async fn main() {
    let cfg = match parse_config() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("fluidgallery-server: {e}");
            std::process::exit(2)
        }
    };
    let state = match open(cfg) {
        Ok(s) => s,
        Err(e) => {
            eprintln!("fluidgallery-server: {e}");
            std::process::exit(1)
        }
    };
    spawn_background(&state);
    let listener = match tokio::net::TcpListener::bind(state.cfg.bind).await {
        Ok(l) => l,
        Err(e) => {
            eprintln!(
                "fluidgallery-server: can't listen on {}: {e}",
                state.cfg.bind
            );
            std::process::exit(1)
        }
    };
    println!(
        "FluidGallery {} on http://{} (library data in {}{})",
        env!("CARGO_PKG_VERSION"),
        state.cfg.bind,
        state.cfg.data.display(),
        if state.cfg.password.is_some() {
            ", sign-in required"
        } else {
            ""
        }
    );
    let shutdown = async {
        let ctrl_c = tokio::signal::ctrl_c();
        #[cfg(unix)]
        {
            let mut term =
                tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
                    .expect("signal handler");
            tokio::select! { _ = ctrl_c => {}, _ = term.recv() => {} }
        }
        #[cfg(not(unix))]
        let _ = ctrl_c.await;
    };
    if let Err(e) = serve(state, listener, shutdown).await {
        eprintln!("fluidgallery-server: {e}");
    }
}
