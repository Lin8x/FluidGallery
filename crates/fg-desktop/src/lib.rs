//! FluidGallery for Linux, Windows and Android: a Tauri window around the same server and
//! web app.
//!
//! The library server runs inside this process on a random loopback port. It only answers
//! requests for that exact host and port, and only after the window signs in with a key
//! made fresh at every launch, so other programs and web pages on this device can't use it.
//! Closing the window quits the app: nothing keeps running in the background.

use fluidgallery_server::{
    auth, folders, home_media_folders, open, serve, spawn_background, Config,
};
use std::path::PathBuf;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

/// The folders a library starts with: the usual Pictures and Videos folders (and OneDrive
/// Pictures on Windows). They show in Settings, where any of them can be removed. On Android
/// there are none here: finding the phone's photo folders means looking through its storage,
/// which held up every start behind a blank screen, so it happens after the window is up
/// (`find_phone_folders`).
fn default_folders(app: &tauri::App) -> Vec<PathBuf> {
    #[cfg(target_os = "android")]
    let found: Vec<PathBuf> = {
        let _ = app;
        Vec::new()
    };
    #[cfg(not(target_os = "android"))]
    let found: Vec<PathBuf> = {
        let mut v: Vec<PathBuf> = [app.path().picture_dir(), app.path().video_dir()]
            .into_iter()
            .flatten()
            .chain(home_media_folders())
            .collect();
        v.sort();
        v.dedup();
        v
    };
    found.into_iter().filter(|d| d.is_dir()).collect()
}

/// A library without folders on Android gets every folder found with photos or videos in it
/// (Camera, Screenshots, WhatsApp Images…), once, in the background. Until the app may read
/// the phone's photos nothing is found, and it's tried again at the next start (MainActivity
/// also does it as soon as access is given).
#[cfg(target_os = "android")]
fn find_phone_folders(state: &fluidgallery_server::App) {
    let st = state.clone();
    tauri::async_runtime::spawn(async move {
        let st2 = st.clone();
        let added = tauri::async_runtime::spawn_blocking(move || {
            let lib = &st2.lib;
            let empty = lib.folders().map(|f| f.is_empty()).unwrap_or(false);
            if !empty || lib.setting("default_folders").ok().flatten().is_some() {
                return false;
            }
            let mut added = false;
            for f in folders::find(folders::Finder::Android) {
                added |= lib.add_folder(&f.path).is_ok();
            }
            if added {
                let _ = lib.set_setting("default_folders", "1");
            }
            added
        })
        .await
        .unwrap_or(false);
        if added {
            fluidgallery_server::api::start_scan(&st);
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
            let listener =
                tauri::async_runtime::block_on(tokio::net::TcpListener::bind("127.0.0.1:0"))?;
            let addr = listener.local_addr()?;
            let key = auth::token();
            let state = open(Config {
                data,
                libraries: Vec::new(),
                bind: addr,
                password: Some(key.clone()),
                scan_minutes: 30,
                read_only: false,
                allowed_host: Some(addr.to_string()),
                key_login: true,
                // A library without folders starts with the usual photo folders, once. On
                // Android they can look missing until the app may read them, so they are
                // tried again at each start until they're added. (Once access is granted,
                // MainActivity also adds them and scans straight away.)
                default_folders: default_folders(app),
                find_folders: if cfg!(target_os = "android") {
                    folders::Finder::Android
                } else {
                    folders::Finder::Home
                },
            })?;
            let origin = format!("http://{addr}");
            #[cfg(target_os = "android")]
            find_phone_folders(&state);
            tauri::async_runtime::spawn(async move {
                spawn_background(&state);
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
                // Small enough to reach every layout by resizing, down to phone width and a
                // half-height split; the app adapts to whatever space it gets (docs/layout.md).
                .min_inner_size(320.0, 300.0)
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
