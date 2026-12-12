//! FluidGallery for Linux, Windows and Android: a Tauri window around the same server and
//! web app.
//!
//! The library server runs inside this process on a random loopback port. It only answers
//! requests for that exact host and port, and only after the window signs in with a key
//! made fresh at every launch, so other programs and web pages on this device can't use it.
//! Closing the window quits the app: nothing keeps running in the background.

use fluidgallery_server::{auth, open, serve, spawn_background, Config};
use std::path::PathBuf;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

/// Where Android keeps the photos and videos people take and save.
#[cfg(target_os = "android")]
const ANDROID_MEDIA: [&str; 3] = [
    "/storage/emulated/0/DCIM",
    "/storage/emulated/0/Pictures",
    "/storage/emulated/0/Movies",
];

/// The folders a new library starts with: the usual Pictures and Videos folders.
fn default_folders(app: &tauri::App) -> Vec<PathBuf> {
    #[cfg(target_os = "android")]
    let found: Vec<PathBuf> = {
        let _ = app;
        ANDROID_MEDIA.iter().map(PathBuf::from).collect()
    };
    #[cfg(not(target_os = "android"))]
    let found: Vec<PathBuf> = [app.path().picture_dir(), app.path().video_dir()]
        .into_iter()
        .flatten()
        .collect();
    found.into_iter().filter(|d| d.is_dir()).collect()
}

/// On Android the app asks for access to photos and videos as it opens, so the first scan
/// usually runs before the answer. Watch the media folders for a few minutes and scan again
/// as soon as more files become visible.
#[cfg(target_os = "android")]
fn rescan_when_access_granted(state: &fluidgallery_server::App) {
    fn visible() -> usize {
        ANDROID_MEDIA
            .iter()
            .filter_map(|d| std::fs::read_dir(d).ok())
            .map(|r| r.count())
            .sum()
    }
    let st = state.clone();
    tauri::async_runtime::spawn(async move {
        let mut seen = visible();
        for _ in 0..200 {
            tokio::time::sleep(std::time::Duration::from_secs(3)).await;
            let now = visible();
            if now > seen {
                fluidgallery_server::api::start_scan(&st);
            }
            seen = seen.max(now);
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let data = app.path().app_data_dir()?;
            // First run: start with the usual Pictures and Videos folders.
            let first_run = !data.join("catalog.db").exists();
            let libraries = if first_run {
                default_folders(app)
            } else {
                Vec::new()
            };
            let listener =
                tauri::async_runtime::block_on(tokio::net::TcpListener::bind("127.0.0.1:0"))?;
            let addr = listener.local_addr()?;
            let key = auth::token();
            let state = open(Config {
                data,
                libraries,
                bind: addr,
                password: Some(key.clone()),
                scan_minutes: 30,
                read_only: false,
                allowed_host: Some(addr.to_string()),
                key_login: true,
            })?;
            let origin = format!("http://{addr}");
            tauri::async_runtime::spawn(async move {
                spawn_background(&state);
                #[cfg(target_os = "android")]
                rescan_when_access_granted(&state);
                if let Err(e) = serve(state, listener, std::future::pending()).await {
                    eprintln!("fluidgallery: the library server stopped: {e}");
                }
            });

            let start = format!("{origin}/api/key?k={key}");
            let own = origin.clone();
            let handle = app.handle().clone();
            let window =
                WebviewWindowBuilder::new(app, "main", WebviewUrl::External(start.parse()?));
            #[cfg(desktop)]
            let window = window
                .title("FluidGallery")
                .inner_size(1280.0, 820.0)
                .min_inner_size(380.0, 520.0)
                .center();
            window
                // Links to anything but the library (a map, the project page) open in the
                // system browser, never inside the app window.
                .on_navigation(move |url| {
                    let ok = url.as_str().starts_with(&own)
                        || url.scheme() == "tauri"
                        || url.as_str() == "about:blank";
                    if !ok && matches!(url.scheme(), "http" | "https") {
                        use tauri_plugin_opener::OpenerExt;
                        let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    ok
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("FluidGallery couldn't start");
}
