//! FluidGallery for Linux and Windows: a Tauri window around the same server and web app.
//!
//! The library server runs inside this process on a random loopback port. It only answers
//! requests for that exact host and port, and only after the window signs in with a key
//! made fresh at every launch, so other programs and web pages on this computer can't use it.
//! Closing the window quits the app: nothing keeps running in the background.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use fluidgallery_server::{auth, open, serve, spawn_background, Config};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let data = app.path().app_data_dir()?;
            // First run: start with the usual Pictures and Videos folders.
            let first_run = !data.join("catalog.db").exists();
            let mut libraries = Vec::new();
            if first_run {
                for d in [app.path().picture_dir(), app.path().video_dir()]
                    .into_iter()
                    .flatten()
                {
                    if d.is_dir() {
                        libraries.push(d);
                    }
                }
            }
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
                if let Err(e) = serve(state, listener, std::future::pending()).await {
                    eprintln!("fluidgallery: the library server stopped: {e}");
                }
            });

            let start = format!("{origin}/api/key?k={key}");
            let own = origin.clone();
            let handle = app.handle().clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(start.parse()?))
                .title("FluidGallery")
                .inner_size(1280.0, 820.0)
                .min_inner_size(380.0, 520.0)
                .center()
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
