//! Files another app opened with FluidGallery are shown, not added.

use fg_core::{Filter, ItemPatch, Library, View};
use std::path::{Path, PathBuf};

fn png(p: &Path, c: u8) {
    std::fs::create_dir_all(p.parent().unwrap()).unwrap();
    image::RgbImage::from_pixel(20, 10, image::Rgb([c, 1, 2]))
        .save(p)
        .unwrap();
}

/// A copy the Android app made of a file it can't reach.
fn copy(t: &Path, n: &str, name: &str, c: u8) -> PathBuf {
    let p = t
        .join("Android/data/io.github.lin8x.fluidgallery/files/Opened")
        .join(n)
        .join(name);
    png(&p, c);
    std::fs::canonicalize(p).unwrap()
}

fn setup(t: &Path) -> Library {
    png(&t.join("DCIM/a.png"), 1);
    let lib = Library::open(t.join("data")).unwrap();
    lib.add_folder(t.join("DCIM").to_str().unwrap()).unwrap();
    lib.scan_all(&|_| {}).unwrap();
    lib
}

fn count(lib: &Library, view: View) -> usize {
    let f = Filter {
        view,
        ..Default::default()
    };
    lib.list(&f).unwrap().len()
}

#[test]
fn an_opened_file_never_shows_in_the_library() {
    let t = tempfile::tempdir().unwrap();
    let lib = setup(t.path());
    let p = copy(t.path(), "1", "IMG_20261230_063800_123.png", 9);
    let id = lib.open_file(&p).unwrap();
    assert_eq!(lib.open_file(&p).unwrap(), id);
    lib.hash_pending().unwrap();

    assert_eq!(count(&lib, View::Library), 1);
    assert_eq!(lib.stats().unwrap().items, 1);
    let all = Filter {
        hidden_folders: true, // what backups ask for
        ..Default::default()
    };
    assert_eq!(lib.list(&all).unwrap().len(), 1);
    let here = Filter {
        folder: Some(p.parent().unwrap().to_string_lossy().to_string()),
        ..Default::default()
    };
    assert!(lib.list(&here).unwrap().is_empty());
    assert_eq!(lib.shareable_after(0, 10).unwrap().len(), 1);
    let hash = lib.item(id).unwrap().hash.unwrap();
    assert!(lib.shareable_path(&hash).unwrap().is_none());
    assert!(!lib
        .shown_paths()
        .unwrap()
        .contains(&p.to_string_lossy().to_string()));

    assert_eq!(lib.close_opened(Some(&[id]), &[]).unwrap(), 1);
    assert!(lib.item(id).is_err());
    assert!(!p.exists());
    assert_eq!(count(&lib, View::Library), 1);
}

#[test]
fn the_other_apps_own_file_is_never_deleted() {
    let t = tempfile::tempdir().unwrap();
    let lib = setup(t.path());
    let p = t.path().join("Private/b.png");
    png(&p, 5);
    lib.open_file(&p).unwrap();
    assert_eq!(count(&lib, View::Library), 1);
    // As at the next start, after the app was closed with the photo open.
    assert_eq!(lib.close_opened(None, &[]).unwrap(), 1);
    assert!(p.exists());
}

#[test]
fn library_files_are_left_alone() {
    let t = tempfile::tempdir().unwrap();
    let lib = setup(t.path());
    let old = lib.open_file(&t.path().join("DCIM/a.png")).unwrap();
    // Not scanned yet, but in a library folder.
    png(&t.path().join("DCIM/new.png"), 7);
    let new = lib.open_file(&t.path().join("DCIM/new.png")).unwrap();
    assert_eq!(count(&lib, View::Library), 2);
    assert_eq!(lib.close_opened(Some(&[old, new]), &[]).unwrap(), 0);
    assert_eq!(count(&lib, View::Library), 2);
}

#[test]
fn what_was_done_to_an_opened_file_is_kept() {
    let t = tempfile::tempdir().unwrap();
    let lib = setup(t.path());
    let fav = lib.open_file(&copy(t.path(), "1", "f.png", 20)).unwrap();
    let edited = lib.open_file(&copy(t.path(), "2", "e.png", 21)).unwrap();
    let back = lib.open_file(&copy(t.path(), "3", "s.png", 22)).unwrap();
    let patch = ItemPatch {
        fav: Some(true),
        ..Default::default()
    };
    lib.patch(&[fav], &patch).unwrap();
    let new = std::fs::read(t.path().join("DCIM/a.png")).unwrap();
    for id in [edited, back] {
        let r = lib.save_edit(id, &new, "image/png", &serde_json::json!({}), true);
        assert_eq!(r.unwrap(), id);
    }
    assert_eq!(count(&lib, View::Library), 1);
    assert_eq!(lib.close_opened(None, &[back]).unwrap(), 1);
    assert!(lib.item(back).is_err());
    assert_eq!(count(&lib, View::Library), 3);
}

#[test]
fn a_capture_moved_to_the_gallery_while_open_shows_up() {
    let t = tempfile::tempdir().unwrap();
    let lib = setup(t.path());
    let p = t.path().join("Private/b.png");
    png(&p, 5);
    lib.open_file(&p).unwrap();
    lib.hash_pending().unwrap();
    std::fs::rename(&p, t.path().join("DCIM/b.png")).unwrap();
    lib.scan_all(&|_| {}).unwrap();
    assert_eq!(count(&lib, View::Library), 2);
    assert_eq!(lib.close_opened(None, &[]).unwrap(), 0);
}

#[test]
fn captures_let_in_before_move_to_hidden() {
    let t = tempfile::tempdir().unwrap();
    let lib = setup(t.path());
    // As 0.10.0 did it.
    let private = lib
        .index_path(&copy(t.path(), "1", "IMG_20261230_063800_123.png", 30))
        .unwrap();
    let other = lib
        .index_path(&copy(t.path(), "2", "from-a-chat.png", 31))
        .unwrap();
    let public = lib
        .index_path(&copy(t.path(), "3", "IMG_20261230_063800_124.png", 1))
        .unwrap();
    drop(lib);
    let db = rusqlite::Connection::open(t.path().join("data/catalog.db")).unwrap();
    db.execute_batch("ALTER TABLE items DROP COLUMN opened; PRAGMA user_version=4;")
        .unwrap();
    drop(db);

    let lib = Library::open(t.path().join("data")).unwrap();
    assert!(lib.item(private).unwrap().hidden);
    assert!(!lib.item(other).unwrap().hidden);
    assert!(!lib.item(public).unwrap().hidden);
    // Only once: it can be taken out of Hidden again.
    let show = ItemPatch {
        hidden: Some(false),
        ..Default::default()
    };
    lib.patch(&[private], &show).unwrap();
    drop(lib);
    let lib = Library::open(t.path().join("data")).unwrap();
    assert!(!lib.item(private).unwrap().hidden);
}
