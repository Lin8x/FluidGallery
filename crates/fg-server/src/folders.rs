//! Finding the folders where photos and videos usually are, for the folder checklist in the
//! welcome tour and Settings › Library and folders ("Auto-detect").
//!
//! On Android every folder that holds photos or videos directly is offered on its own
//! (Camera, Screenshots, WhatsApp Images…), so any of them can be left out. On Linux and
//! Windows the usual Pictures, Videos and Downloads folders are offered whole: their
//! subfolders are usually years and events, not sources.

use serde::Serialize;
use std::path::{Path, PathBuf};

/// Where to look for photo folders.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Finder {
    /// Nothing to suggest (Docker and NAS setups name their folders).
    None,
    /// The user's Pictures, Videos and Downloads folders (Linux and Windows).
    Home,
    /// The phone's storage and SD cards.
    Android,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Found {
    pub path: String,
    /// The folder's name, like "Camera".
    pub name: String,
    /// Where it is, for telling apart two folders with the same name, like "DCIM/Camera".
    pub place: String,
    /// Photos and videos found (in this folder only on Android, with subfolders elsewhere).
    pub count: u64,
    /// Counting stopped early: there are more than `count`.
    pub more: bool,
}

/// Folders on a phone that are never anyone's photos.
const SKIP: [&str; 4] = [".thumbnails", "thumbnails", "Android", "LOST.DIR"];

/// The folders worth offering, best first.
pub fn find(finder: Finder) -> Vec<Found> {
    match finder {
        Finder::None => Vec::new(),
        Finder::Home => home_folders()
            .into_iter()
            .filter_map(|d| {
                let (count, more) = count_media(&d, 20_000);
                let name = d.file_name()?.to_string_lossy().to_string();
                Some(Found {
                    path: d.to_string_lossy().to_string(),
                    place: d.to_string_lossy().to_string(),
                    name,
                    count,
                    more,
                })
            })
            .collect(),
        Finder::Android => android_volumes()
            .iter()
            .flat_map(|v| find_on_phone(v))
            .collect(),
    }
}

/// Pictures, Videos and Downloads in the user's home (Linux and Windows), where they exist.
pub fn home_folders() -> Vec<PathBuf> {
    let mut v = crate::home_media_folders();
    if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
        let conf = std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".config"))
            .join("user-dirs.dirs");
        let conf = std::fs::read_to_string(conf).unwrap_or_default();
        let dl = conf
            .lines()
            .find_map(|l| {
                l.trim()
                    .strip_prefix("XDG_DOWNLOAD_DIR")?
                    .trim_start()
                    .strip_prefix('=')
            })
            .map(|v| {
                PathBuf::from(
                    v.trim()
                        .trim_matches('"')
                        .replace("$HOME", &home.to_string_lossy()),
                )
            })
            .unwrap_or_else(|| home.join("Downloads"));
        if dl != home {
            v.push(dl);
        }
    }
    if let Some(profile) = std::env::var_os("USERPROFILE").map(PathBuf::from) {
        v.push(profile.join("Downloads"));
    }
    let mut out: Vec<PathBuf> = Vec::new();
    for d in v {
        if d.is_dir() && !out.contains(&d) {
            out.push(d);
        }
    }
    out
}

/// The phone's own storage as Android names it for this app. Usually /storage/emulated/0, but
/// not for a second user, a work profile or a cloned app (/storage/emulated/10, /150…), so
/// GalleryActivity passes Android's own answer in `FG_STORAGE`.
pub fn android_storage() -> PathBuf {
    std::env::var_os("FG_STORAGE")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .unwrap_or_else(|| PathBuf::from("/storage/emulated/0"))
}

/// Where a copy of an edited file goes when it can't go next to it: a file another app handed
/// over is kept in this app's own folder (Android/data/…), which no other app can look into,
/// so its copy goes to Pictures/FluidGallery instead. None for files anywhere else.
pub fn shared_copy_dir(file: &Path, storage: &Path) -> Option<PathBuf> {
    file.starts_with(storage.join("Android"))
        .then(|| storage.join("Pictures/FluidGallery"))
}

/// The phone's own storage, then any SD cards (named like /storage/1A2B-3C4D).
pub fn android_volumes() -> Vec<PathBuf> {
    let mut v = vec![android_storage()];
    if let Ok(rd) = std::fs::read_dir("/storage") {
        let mut cards: Vec<PathBuf> = rd
            .flatten()
            .map(|e| e.path())
            .filter(|p| {
                let n = p
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default();
                n != "emulated" && n != "self" && !n.starts_with('.') && p.is_dir()
            })
            .collect();
        cards.sort();
        v.extend(cards);
    }
    v
}

/// Every folder on one phone volume that holds photos or videos itself.
pub fn find_on_phone(volume: &Path) -> Vec<Found> {
    // Where phones and apps keep photos. Android/media holds WhatsApp's and other apps'.
    let roots = [
        "DCIM",
        "Pictures",
        "Movies",
        "Download",
        "Documents",
        "Android/media",
    ];
    let mut out = Vec::new();
    let mut budget = 100_000usize;
    for r in roots {
        let root = volume.join(r);
        if root.is_dir() {
            walk(volume, &root, 0, &mut budget, &mut out);
        }
    }
    out
}

fn walk(volume: &Path, dir: &Path, depth: usize, budget: &mut usize, out: &mut Vec<Found>) {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return;
    };
    let mut count = 0u64;
    let mut subs = Vec::new();
    let mut nomedia = false;
    for e in rd.flatten() {
        if *budget == 0 {
            break;
        }
        *budget -= 1;
        let name = e.file_name();
        let name = name.to_string_lossy();
        if name == ".nomedia" {
            nomedia = true;
            continue;
        }
        if name.starts_with('.') {
            continue;
        }
        let Ok(t) = e.file_type() else { continue };
        if t.is_dir() {
            // Android/media is looked at on purpose; other Android folders are app data.
            let in_media = dir.ends_with("Android/media");
            if in_media || !SKIP.contains(&name.as_ref()) {
                subs.push(e.path());
            }
        } else if t.is_file() && fg_core::meta::kind_of(&e.path()).is_some() {
            count += 1;
        }
    }
    // Apps mark their caches and stickers with .nomedia; a gallery leaves those out.
    if nomedia {
        return;
    }
    if count > 0 {
        let rel = dir.strip_prefix(volume).unwrap_or(dir);
        let card = !volume.starts_with("/storage/emulated") && volume != android_storage();
        let place = if card {
            format!("SD card/{}", rel.to_string_lossy())
        } else {
            rel.to_string_lossy().to_string()
        };
        out.push(Found {
            path: dir.to_string_lossy().to_string(),
            name: dir
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default(),
            place,
            count,
            more: false,
        });
    }
    if depth < 6 {
        subs.sort();
        for s in subs {
            walk(volume, &s, depth + 1, budget, out);
        }
    }
}

/// What one folder looks like to the app: whether it can be listed, what's in it at the top,
/// and whether a photo in it can be opened. For the report in Settings › Library and folders.
pub fn check(dir: &Path) -> serde_json::Value {
    use serde_json::json;
    let mut v = json!({ "path": dir.to_string_lossy() });
    v["exists"] = json!(dir.exists());
    match std::fs::canonicalize(dir) {
        Ok(c) if c != dir => v["real"] = json!(c.to_string_lossy()),
        Ok(_) => {}
        Err(e) => v["realError"] = json!(e.to_string()),
    }
    match std::fs::read_dir(dir) {
        Err(e) => v["listError"] = json!(e.to_string()),
        Ok(rd) => {
            let (mut files, mut media, mut dirs, mut errors) = (0u64, 0u64, 0u64, 0u64);
            let mut sample: Option<PathBuf> = None;
            for e in rd.take(5000) {
                let Ok(e) = e else {
                    errors += 1;
                    continue;
                };
                match e.file_type() {
                    Ok(t) if t.is_dir() => dirs += 1,
                    Ok(t) if t.is_file() => {
                        files += 1;
                        if fg_core::meta::kind_of(&e.path()).is_some() {
                            media += 1;
                            sample.get_or_insert(e.path());
                        }
                    }
                    Ok(_) => {}
                    Err(_) => errors += 1,
                }
            }
            v["files"] = json!(files);
            v["media"] = json!(media);
            v["folders"] = json!(dirs);
            if errors > 0 {
                v["entryErrors"] = json!(errors);
            }
            if let Some(s) = sample {
                use std::io::Read;
                let r = std::fs::File::open(&s).and_then(|mut f| f.read(&mut [0u8; 16]));
                v["openPhoto"] = json!(match r {
                    Ok(_) => "ok".to_string(),
                    Err(e) => e.to_string(),
                });
            }
        }
    }
    v
}

/// The storage checks for the report: each phone volume and the places photos usually are on
/// it (Android), or the home folders elsewhere.
pub fn storage_report(finder: Finder) -> Vec<serde_json::Value> {
    match finder {
        Finder::None => Vec::new(),
        Finder::Home => home_folders().iter().map(|d| check(d)).collect(),
        Finder::Android => {
            let mut out = Vec::new();
            for vol in android_volumes() {
                out.push(check(&vol));
                for r in [
                    "DCIM",
                    "DCIM/Camera",
                    "Pictures",
                    "Pictures/Screenshots",
                    "DCIM/Screenshots",
                    "Download",
                ] {
                    let d = vol.join(r);
                    if d.exists() {
                        out.push(check(&d));
                    }
                }
            }
            out
        }
    }
}

/// Counts photos and videos under `dir`, looking at no more than `limit` entries.
fn count_media(dir: &Path, limit: usize) -> (u64, bool) {
    let mut n = 0;
    let mut seen = 0;
    let mut stack = vec![dir.to_path_buf()];
    while let Some(d) = stack.pop() {
        let Ok(rd) = std::fs::read_dir(&d) else {
            continue;
        };
        for e in rd.flatten() {
            seen += 1;
            if seen > limit {
                return (n, true);
            }
            if e.file_name().to_string_lossy().starts_with('.') {
                continue;
            }
            match e.file_type() {
                Ok(t) if t.is_dir() => stack.push(e.path()),
                Ok(t) if t.is_file() && fg_core::meta::kind_of(&e.path()).is_some() => n += 1,
                _ => {}
            }
        }
    }
    (n, false)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn touch(p: &Path) {
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, b"x").unwrap();
    }

    #[test]
    fn copies_of_handed_over_files_go_where_other_apps_look() {
        let storage = Path::new("/storage/emulated/0");
        let own = storage.join("Android/data/io.github.lin8x.fluidgallery/files/Opened/1/a.jpg");
        assert_eq!(
            shared_copy_dir(&own, storage),
            Some(storage.join("Pictures/FluidGallery"))
        );
        assert_eq!(
            shared_copy_dir(&storage.join("DCIM/Camera/a.jpg"), storage),
            None
        );
    }

    #[test]
    fn finds_phone_folders_with_photos() {
        let t = std::env::temp_dir().join(format!("fg-find-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&t);
        touch(&t.join("DCIM/Camera/a.jpg"));
        touch(&t.join("DCIM/Camera/b.mp4"));
        touch(&t.join("DCIM/Screenshots/s.png"));
        touch(&t.join("DCIM/.thumbnails/t.jpg"));
        touch(&t.join("Pictures/Telegram/x.jpg"));
        touch(&t.join("Pictures/Stickers/.nomedia"));
        touch(&t.join("Pictures/Stickers/s.webp"));
        touch(&t.join("Download/doc.pdf"));
        touch(&t.join("Android/data/app/c.jpg"));
        touch(&t.join("Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Images/w.jpg"));
        let f = find_on_phone(&t);
        let places: Vec<&str> = f.iter().map(|f| f.place.as_str()).collect();
        assert_eq!(
            places,
            [
                "SD card/DCIM/Camera",
                "SD card/DCIM/Screenshots",
                "SD card/Pictures/Telegram",
                "SD card/Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Images",
            ]
        );
        assert_eq!(f[0].count, 2);
        assert_eq!(f[0].name, "Camera");
        let _ = std::fs::remove_dir_all(&t);
    }

    #[test]
    fn checks_what_a_folder_holds() {
        let t = std::env::temp_dir().join(format!("fg-check-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&t);
        touch(&t.join("a.jpg"));
        touch(&t.join("notes.txt"));
        touch(&t.join("sub/b.png"));
        let v = check(&t);
        assert_eq!(v["exists"], true);
        assert_eq!(v["files"], 2);
        assert_eq!(v["media"], 1);
        assert_eq!(v["folders"], 1);
        assert_eq!(v["openPhoto"], "ok");
        assert!(v.get("listError").is_none());
        let gone = check(&t.join("nope"));
        assert_eq!(gone["exists"], false);
        assert!(gone["listError"].is_string());
        let _ = std::fs::remove_dir_all(&t);
    }
}
