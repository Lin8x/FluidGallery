//! Photos and videos the desktop app is opened with: "Open with" in a file manager, a double
//! click once it's the default app, "Edit with FluidGallery" (`--edit`) or the command line.
//!
//! The page takes them with `take_opened` when it's ready, or at once when it hears `fg-open`,
//! exactly as it does on Android (GalleryActivity.kt). The files stay where they are and out of
//! the library.

use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::Manager;

/// What one start of the app asks for.
#[derive(Debug, Default, PartialEq)]
struct Files {
    edit: bool,
    paths: Vec<PathBuf>,
}

/// The files in a command line (the first argument is the app itself), as full paths. File
/// managers pass paths or file: links. Unknown options are left alone.
fn parse(args: &[String], cwd: &Path) -> Files {
    let mut out = Files::default();
    let mut options = true;
    for a in args.iter().skip(1) {
        if options && a.starts_with('-') {
            match a.as_str() {
                "--" => options = false,
                "--edit" => out.edit = true,
                _ => {}
            }
            continue;
        }
        let path = if a.starts_with("file:") {
            url::Url::parse(a).ok().and_then(|u| u.to_file_path().ok())
        } else {
            Some(cwd.join(a))
        };
        if let Some(p) = path.filter(|_| !a.is_empty()) {
            if !out.paths.contains(&p) {
                out.paths.push(p);
            }
        }
    }
    out
}

/// Files waiting for the page to take them.
#[derive(Default)]
pub struct Pending(Mutex<(u64, Files)>);

impl Pending {
    /// With the files this start of the app was given.
    pub fn from_start() -> Self {
        let args: Vec<String> = std::env::args_os()
            .map(|a| a.to_string_lossy().into_owned())
            .collect();
        let me = Self::default();
        me.add(parse(&args, &std::env::current_dir().unwrap_or_default()));
        me
    }

    /// Adds files and returns the number of this addition. Windows starts the app once for each
    /// selected file, so what comes in before the page takes it opens together.
    fn add(&self, new: Files) -> u64 {
        let mut g = self.0.lock().unwrap_or_else(|e| e.into_inner());
        g.0 += 1;
        if g.1.edit != new.edit {
            g.1 = new;
        } else {
            for p in new.paths {
                if !g.1.paths.contains(&p) {
                    g.1.paths.push(p);
                }
            }
        }
        g.0
    }

    fn is_last(&self, n: u64) -> bool {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).0 == n
    }

    /// In the shape GalleryActivity's takeOpened has.
    pub fn take(&self) -> Option<Value> {
        let f = std::mem::take(&mut self.0.lock().unwrap_or_else(|e| e.into_inner()).1);
        if f.paths.is_empty() {
            return None;
        }
        let files: Vec<Value> = f
            .paths
            .iter()
            .map(|p| json!({ "path": p.to_string_lossy(), "writable": false }))
            .collect();
        let mode = if f.edit { "edit" } else { "view" };
        Some(json!({ "mode": mode, "add": false, "files": files, "error": "" }))
    }
}

/// The app was started again while it's running: bring its window up and open the files there.
pub fn again(app: &tauri::AppHandle, args: &[String], cwd: &Path) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
    let files = parse(args, cwd);
    if files.paths.is_empty() {
        return;
    }
    let n = app.state::<Pending>().add(files);
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        // A moment for the other files of the same selection.
        tokio::time::sleep(Duration::from_millis(250)).await;
        if app.state::<Pending>().is_last(n) {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.eval("window.dispatchEvent(new Event('fg-open'))");
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(a: &[&str]) -> Vec<String> {
        std::iter::once("fluidgallery")
            .chain(a.iter().copied())
            .map(String::from)
            .collect()
    }

    #[cfg(unix)]
    #[test]
    fn reads_paths_links_and_edit() {
        let cwd = Path::new("/home/me");
        let f = parse(
            &args(&["a b.jpg", "/x/c.png", "file:///x/%C3%A9%20d.mp4"]),
            cwd,
        );
        assert!(!f.edit);
        let want: Vec<PathBuf> = ["/home/me/a b.jpg", "/x/c.png", "/x/é d.mp4"]
            .iter()
            .map(PathBuf::from)
            .collect();
        assert_eq!(f.paths, want);
        let f = parse(&args(&["--edit", "--other", "/x/c.png", "/x/c.png"]), cwd);
        assert!(f.edit);
        assert_eq!(f.paths, [PathBuf::from("/x/c.png")]);
        let f = parse(&args(&["--", "--edit"]), cwd);
        assert!(!f.edit);
        assert_eq!(f.paths, [PathBuf::from("/home/me/--edit")]);
        assert_eq!(parse(&args(&[]), cwd), Files::default());
    }

    #[test]
    fn files_that_come_together_open_together() {
        let p = Pending::default();
        assert_eq!(p.take(), None);
        let one = |edit, s: &str| Files {
            edit,
            paths: vec![s.into()],
        };
        p.add(one(false, "a.jpg"));
        let n = p.add(one(false, "b.jpg"));
        assert!(p.is_last(n));
        let v = p.take().unwrap();
        assert_eq!(v["mode"], "view");
        assert_eq!(v["files"].as_array().unwrap().len(), 2);
        assert_eq!(p.take(), None);
        // Editing something is a new wish, not one more file to look at.
        p.add(one(false, "a.jpg"));
        p.add(one(true, "b.jpg"));
        let v = p.take().unwrap();
        assert_eq!(v["mode"], "edit");
        assert_eq!(v["files"][0]["path"], "b.jpg");
        assert_eq!(v["files"].as_array().unwrap().len(), 1);
    }

    /// Every type the library knows is registered with the system, and nothing else is.
    mod registered {
        use fg_core::meta::kind_of;
        use std::collections::BTreeSet;
        use std::path::Path;

        const MAIN: &str = include_str!("../linux/fluidgallery.desktop");
        const EDITOR: &str = include_str!("../linux/fluidgallery-editor.desktop");
        const MENU: &str = include_str!("../linux/fluidgallery-servicemenu.desktop");
        const NSH: &str = include_str!("../windows/file-types.nsh");

        fn mimes(desktop: &str) -> BTreeSet<&str> {
            let line = desktop.lines().find_map(|l| l.strip_prefix("MimeType="));
            line.unwrap().split(';').filter(|s| !s.is_empty()).collect()
        }

        /// `(extension, class, editable)` from the installer's list.
        fn windows() -> Vec<(&'static str, &'static str, bool)> {
            NSH.lines()
                .filter_map(|l| l.trim().strip_prefix("!insertmacro ${DO} "))
                .map(|l| {
                    let w: Vec<&str> = l.split_whitespace().collect();
                    (w[0], w[1], w[2] == "1")
                })
                .collect()
        }

        /// The extensions named in `kind_of`, read from its source.
        fn known() -> BTreeSet<&'static str> {
            let src = include_str!("../../fg-core/src/meta.rs");
            let body = src.split("Some(match ext.as_str() {").nth(1).unwrap();
            let body = body.split("_ => return None").next().unwrap();
            body.lines()
                .filter_map(|l| l.split_once("=>"))
                .flat_map(|(exts, _)| exts.split('|'))
                .map(|e| e.trim().trim_matches('"'))
                .collect()
        }

        #[test]
        fn windows_has_every_extension() {
            let listed: BTreeSet<&str> = windows().iter().map(|w| w.0).collect();
            assert_eq!(listed, known());
            for (ext, class, edit) in windows() {
                let (kind, mime) = kind_of(Path::new(&format!("a.{ext}"))).unwrap();
                assert_eq!(class == "Video", kind == "video", "{ext}");
                assert_eq!(edit, mimes(EDITOR).contains(mime), "{ext}");
            }
        }

        #[test]
        fn linux_has_every_type() {
            let all = mimes(MAIN);
            for ext in known() {
                let (_, mime) = kind_of(Path::new(&format!("a.{ext}"))).unwrap();
                // Cameras' raw formats each have their own type.
                let mime = match ext {
                    "cr2" => "image/x-canon-cr2",
                    "cr3" => "image/x-canon-cr3",
                    "nef" => "image/x-nikon-nef",
                    "arw" => "image/x-sony-arw",
                    "orf" => "image/x-olympus-orf",
                    "rw2" => "image/x-panasonic-rw2",
                    "raf" => "image/x-fuji-raf",
                    _ => mime,
                };
                assert!(all.contains(mime), "{ext}: {mime}");
            }
            // What KDE's Default Applications asks of an image viewer.
            for m in ["png", "jpeg", "webp", "avif", "heif", "bmp", "x-icns"] {
                assert!(all.contains(format!("image/{m}").as_str()), "{m}");
            }
            assert!(mimes(EDITOR).is_subset(&all));
            assert_eq!(mimes(EDITOR), mimes(MENU));
        }
    }
}
