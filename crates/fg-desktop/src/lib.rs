//! FluidGallery for Linux, Windows and Android: a Tauri window around the same server and
//! web app.
//!
//! The library server runs inside this process on a random loopback port. It only answers
//! requests for that exact host and port, and only after the window signs in with a key
//! made fresh at every launch, so other programs and web pages on this device can't use it.
//! Closing the window quits the app: nothing keeps running in the background.

#[cfg(desktop)]
mod opened;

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
/// the phone's photos nothing is found, and it's tried again at the next start (GalleryActivity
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

/// The app icons to choose from in Settings, the default one first (design/icons).
#[cfg(desktop)]
const ICONS: [(&str, &[u8]); 7] = [
    ("moonlit", include_bytes!("../icons/choice/moonlit.png")),
    ("dark", include_bytes!("../icons/choice/dark.png")),
    ("light", include_bytes!("../icons/choice/light.png")),
    ("minimal", include_bytes!("../icons/choice/minimal.png")),
    ("violet", include_bytes!("../icons/choice/violet.png")),
    ("sky", include_bytes!("../icons/choice/sky.png")),
    ("sunrise", include_bytes!("../icons/choice/sunrise.png")),
];

#[cfg(desktop)]
fn icon(id: &str) -> Option<tauri::image::Image<'static>> {
    let (_, png) = ICONS.iter().find(|(k, _)| *k == id)?;
    tauri::image::Image::from_bytes(png).ok()
}

/// The dock and app menu take their icon from the icon theme, by the name in the installed
/// package's .desktop file, and one in the person's own theme folder wins. So the picked icon
/// goes there, in the sizes the package installs, and the default one is just taking it away
/// again. Nothing to do when the app isn't installed from a package (the AppImage).
#[cfg(target_os = "linux")]
fn set_menu_icon(id: &str, data_home: &std::path::Path) -> std::io::Result<()> {
    let sizes = ["32x32", "128x128", "256x256@2", "512x512"];
    let own = |s: &str| data_home.join(format!("icons/hicolor/{s}/apps/fluidgallery.png"));
    for s in sizes {
        let f = own(s);
        // Never touch an icon the person put there themselves.
        if let Ok(now) = std::fs::read(&f) {
            if !ICONS.iter().any(|(_, png)| *png == now) {
                continue;
            }
        }
        if id == ICONS[0].0 {
            match std::fs::remove_file(&f) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e),
                _ => {}
            }
        } else if let Some((_, png)) = ICONS.iter().find(|(k, _)| *k == id) {
            std::fs::create_dir_all(f.parent().unwrap_or(data_home))?;
            std::fs::write(&f, png)?;
        }
    }
    Ok(())
}

/// Settings › Appearance › App icon. On Android the page asks GalleryActivity instead.
#[tauri::command]
fn set_app_icon(window: tauri::WebviewWindow, id: String) -> Result<(), String> {
    #[cfg(desktop)]
    {
        let i = icon(&id).ok_or("there's no such app icon")?;
        window.set_icon(i).map_err(|e| e.to_string())?;
        #[cfg(target_os = "linux")]
        if std::path::Path::new("/usr/share/icons/hicolor/128x128/apps/fluidgallery.png").exists() {
            let data = window.path().data_dir().map_err(|e| e.to_string())?;
            set_menu_icon(&id, &data).map_err(|e| format!("couldn't change the menu icon: {e}"))?;
        }
    }
    #[cfg(mobile)]
    let _ = (window, id);
    Ok(())
}

/// The files the app was opened with since the last call, for the page (web/src/lib/desktop.js).
/// On Android the page asks GalleryActivity instead.
#[tauri::command]
fn take_opened(app: tauri::AppHandle) -> Option<serde_json::Value> {
    #[cfg(desktop)]
    return app.state::<opened::Pending>().take();
    #[cfg(mobile)]
    {
        let _ = app;
        None
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // First of the plugins, so a second start hands over its files and quits before anything else.
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            opened::again(app, &args, std::path::Path::new(&cwd))
        }))
        .manage(opened::Pending::from_start());
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![set_app_icon, take_opened])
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
                // GalleryActivity also adds them and scans straight away.)
                default_folders: default_folders(app),
                find_folders: if cfg!(target_os = "android") {
                    folders::Finder::Android
                } else {
                    folders::Finder::Home
                },
            })?;
            let origin = format!("http://{addr}");
            // The icon picked in Settings, from the first moment the window shows.
            #[cfg(desktop)]
            let picked = state
                .lib
                .setting("app_icon")
                .ok()
                .flatten()
                .and_then(|v| icon(v.trim_matches('"')));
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
            #[cfg(desktop)]
            let window = match picked {
                Some(i) => window.icon(i)?,
                None => window,
            };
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

#[cfg(all(test, desktop))]
mod tests {
    use super::*;

    #[test]
    fn icons_match_the_ones_in_settings() {
        let listed = include_str!("../../../web/src/lib/app-icons.js");
        assert!(listed.contains(&format!("DEFAULT_ICON = '{}'", ICONS[0].0)));
        assert_eq!(listed.matches("['").count(), ICONS.len());
        for (id, _) in ICONS {
            assert!(listed.contains(&format!("['{id}', ")), "{id}");
            assert!(icon(id).is_some(), "{id} can't be read");
        }
        assert!(icon("nope").is_none());
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn menu_icon_is_switched_and_put_back() {
        let home = std::env::temp_dir().join(format!("fg-icon-{}", std::process::id()));
        let at = |s: &str| home.join(format!("icons/hicolor/{s}/apps/fluidgallery.png"));
        set_menu_icon("dark", &home).unwrap();
        assert_eq!(std::fs::read(at("128x128")).unwrap(), ICONS[1].1);
        // Somebody's own icon stays through both.
        std::fs::write(at("512x512"), b"mine").unwrap();
        set_menu_icon("violet", &home).unwrap();
        assert_eq!(std::fs::read(at("128x128")).unwrap(), ICONS[4].1);
        set_menu_icon("moonlit", &home).unwrap();
        assert!(!at("128x128").exists());
        assert_eq!(std::fs::read(at("512x512")).unwrap(), b"mine");
        std::fs::remove_dir_all(&home).unwrap();
    }
}
