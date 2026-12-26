//! Hidden items are encrypted, come back exactly as they were, and are never lost on the way.

use fg_core::vault::DIR;
use fg_core::{Filter, Item, ItemPatch, Library, View};
use std::path::{Path, PathBuf};

const KEK: [u8; 32] = [7; 32];

struct T {
    _t: tempfile::TempDir,
    dir: PathBuf,
    lib: Library,
    recovery: String,
}

fn png(p: &Path, c: u8) {
    std::fs::create_dir_all(p.parent().unwrap()).unwrap();
    image::RgbImage::from_fn(400, 300, |x, y| {
        image::Rgb([c, (x % 251) as u8, (y % 241) as u8])
    })
    .save(p)
    .unwrap();
}

fn open(dir: &Path) -> Library {
    let l = Library::open(dir.join("data")).unwrap();
    l.vault_finish().unwrap();
    l
}

fn setup() -> T {
    let t = tempfile::tempdir().unwrap();
    let dir = std::fs::canonicalize(t.path()).unwrap();
    for (i, n) in ["a.png", "trip/b.png", "trip/c.jpg"].iter().enumerate() {
        png(&dir.join("Photos").join(n), i as u8 * 60);
    }
    let lib = open(&dir);
    lib.add_folder(dir.join("Photos").to_str().unwrap())
        .unwrap();
    lib.scan_all(&|_| {}).unwrap();
    let v = lib.vault_new().unwrap();
    lib.vault_start(&v, &KEK).unwrap();
    T {
        _t: t,
        dir,
        lib,
        recovery: v.recovery.clone(),
    }
}

fn list(l: &Library, view: View) -> Vec<Item> {
    l.list(&Filter {
        view,
        ..Default::default()
    })
    .unwrap()
}

fn named(l: &Library, n: &str) -> Item {
    list(l, View::Library)
        .into_iter()
        .find(|i| i.name == n)
        .unwrap()
}

fn hidden(v: bool) -> ItemPatch {
    ItemPatch {
        hidden: Some(v),
        ..Default::default()
    }
}

fn hide(l: &Library, id: i64) {
    l.patch(&[id], &hidden(true)).unwrap();
    assert!(l.vault_hide(id).unwrap());
}

/// Every file under `dir` that holds these bytes, or has this name.
fn traces(dir: &Path, name: &str, bytes: &[u8]) -> Vec<PathBuf> {
    walkdir::WalkDir::new(dir)
        .into_iter()
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().is_file())
        .filter(|e| {
            let d = std::fs::read(e.path()).unwrap();
            let has = |n: &[u8]| d.windows(n.len()).any(|w| w == n);
            e.file_name().to_string_lossy().contains(name) || has(name.as_bytes()) || has(bytes)
        })
        .map(|e| e.into_path())
        .collect()
}

#[test]
fn hiding_encrypts_and_showing_brings_back_the_same_file() {
    let t = setup();
    let l = &t.lib;
    let it = named(l, "b.png");
    let path = PathBuf::from(&it.path);
    let before = std::fs::read(&path).unwrap();
    let mtime = std::fs::metadata(&path).unwrap().modified().unwrap();
    fg_core::thumb::get(l, &it, 320).unwrap();
    l.take_written().unwrap();
    hide(l, it.id);

    assert!(!path.exists());
    assert_eq!(
        l.take_written().unwrap(),
        std::slice::from_ref(&it.path),
        "Android is told that the file is gone"
    );
    assert!(!l.shown_paths().unwrap().contains(&it.path));
    let h = l.item(it.id).unwrap();
    assert!(h.encrypted && h.hidden && h.name.is_empty());
    assert!(l.vault_pending().unwrap().is_empty());
    // Scans leave it alone, and don't lose it.
    l.scan_all(&|_| {}).unwrap();
    l.check_missing().unwrap();
    assert!(!l.item(it.id).unwrap().missing);
    assert_eq!(list(l, View::Library).len(), 2);

    // The preview and the content open while unlocked, and not when locked.
    let small = fg_core::thumb::bytes(l, &h, 320).unwrap();
    assert!(image::load_from_memory(&small).unwrap().width() <= 320);
    assert_eq!(l.vault_reader(&h).unwrap().all().unwrap(), before);
    let mut r = h.clone();
    l.vault_reveal(&mut r);
    assert_eq!((r.name.as_str(), &r.path), ("b.png", &it.path));
    l.vault_lock();
    assert!(l.vault_reader(&h).is_err());
    assert!(fg_core::thumb::bytes(l, &h, 320).is_err());
    assert!(l.patch(&[it.id], &hidden(false)).is_err());
    assert!(!l.vault_unlock(&[8; 32]).unwrap(), "another PIN");
    assert!(!l.vault_is_open());
    assert!(l.vault_unlock(&KEK).unwrap());

    l.patch(&[it.id], &hidden(false)).unwrap();
    assert_eq!(std::fs::read(&path).unwrap(), before);
    let secs =
        |t: std::time::SystemTime| t.duration_since(std::time::UNIX_EPOCH).unwrap().as_secs();
    assert_eq!(
        secs(std::fs::metadata(&path).unwrap().modified().unwrap()),
        secs(mtime)
    );
    let back = l.item(it.id).unwrap();
    assert_eq!(back, it, "exactly as before");
    let left = std::fs::read_dir(t.dir.join("Photos").join(DIR))
        .unwrap()
        .flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x == "fgh"))
        .count();
    assert_eq!(left, 0);
    l.scan_all(&|_| {}).unwrap();
    assert_eq!(list(l, View::Library).len(), 3);
}

#[test]
fn nothing_readable_stays_behind() {
    let t = setup();
    let it = named(&t.lib, "a.png");
    let bytes = std::fs::read(&it.path).unwrap();
    for s in [320, 1440] {
        fg_core::thumb::get(&t.lib, &it, s).unwrap();
    }
    let preview = std::fs::read(fg_core::thumb::path(&t.lib, it.id, 320)).unwrap();
    hide(&t.lib, it.id);
    let T { _t, dir, lib, .. } = t;
    drop(lib);
    // Closing the catalog folds its journal in. The move itself is remembered for ten minutes.
    let db = rusqlite::Connection::open(dir.join("data/catalog.db")).unwrap();
    db.execute_batch(
        "PRAGMA secure_delete=ON; DELETE FROM vault_work; PRAGMA wal_checkpoint(TRUNCATE)",
    )
    .unwrap();
    drop(db);
    let none: Vec<PathBuf> = vec![];
    assert_eq!(traces(&dir, "a.png", &bytes[60..124]), none);
    assert_eq!(traces(&dir, "a.png", &preview[700..764]), none);
}

#[test]
fn hiding_works_while_locked() {
    let t = setup();
    t.lib.vault_lock();
    let it = named(&t.lib, "a.png");
    hide(&t.lib, it.id);
    assert!(!Path::new(&it.path).exists());
    assert!(t.lib.vault_unlock(&KEK).unwrap());
    let h = t.lib.item(it.id).unwrap();
    assert_eq!(t.lib.vault_meta(&h).unwrap().path, it.path);
}

#[test]
fn an_interrupted_move_is_finished_at_the_next_start() {
    let t = setup();
    let it = named(&t.lib, "a.png");
    let bytes = std::fs::read(&it.path).unwrap();
    let mtime = std::fs::metadata(&it.path).unwrap().modified().unwrap();
    hide(&t.lib, it.id);
    let sealed = t.lib.item(it.id).unwrap().path;
    // The power went right before the readable file was removed.
    std::fs::write(&it.path, &bytes).unwrap();
    std::fs::File::options()
        .write(true)
        .open(&it.path)
        .unwrap()
        .set_modified(mtime)
        .unwrap();
    // A scan at that moment doesn't add it as a new photo.
    t.lib.scan_all(&|_| {}).unwrap();
    assert_eq!(list(&t.lib, View::Library).len(), 2);
    let T { _t, dir, lib, .. } = t;
    drop(lib);
    let lib = open(&dir);
    assert!(!Path::new(&it.path).exists());
    assert!(Path::new(&sealed).exists());
    // Another photo that got the same name isn't touched.
    png(Path::new(&it.path), 200);
    drop(lib);
    let lib = open(&dir);
    assert!(Path::new(&it.path).exists());

    // And the other way: shown again, but the encrypted file wasn't removed yet.
    assert!(lib.vault_unlock(&KEK).unwrap());
    let copy = std::fs::read(&sealed).unwrap();
    lib.patch(&[it.id], &hidden(false)).unwrap();
    let back = lib.item(it.id).unwrap();
    assert_eq!(back.name, "a (2).png", "the new photo keeps its name");
    assert_eq!(std::fs::read(&back.path).unwrap(), bytes);
    std::fs::write(&sealed, copy).unwrap();
    let db = rusqlite::Connection::open(dir.join("data/catalog.db")).unwrap();
    db.execute(
        "INSERT INTO vault_work(sealed,plain,hiding,at) VALUES(?,?,0,0)",
        [&sealed, &back.path],
    )
    .unwrap();
    drop((db, lib));
    let lib = open(&dir);
    assert!(!Path::new(&sealed).exists());
    assert!(lib.vault_unlock(&KEK).unwrap());
    assert_eq!(lib.vault_adopt().unwrap(), 0);
}

/// Dropping write permission from a folder keeps files in it from being removed.
#[cfg(unix)]
#[test]
fn a_photo_that_cant_be_removed_stays_as_it_was() {
    use std::os::unix::fs::PermissionsExt;
    let t = setup();
    let it = named(&t.lib, "b.png");
    let trip = Path::new(&it.path).parent().unwrap();
    std::fs::set_permissions(trip, std::fs::Permissions::from_mode(0o555)).unwrap();
    if std::fs::write(trip.join("probe"), b"").is_ok() {
        return; // root ignores permissions
    }
    t.lib.patch(&[it.id], &hidden(true)).unwrap();
    let e = t.lib.vault_hide(it.id).unwrap_err().to_string();
    assert!(e.contains("isn't allowed"), "{e}");
    let now = t.lib.item(it.id).unwrap();
    assert!(!now.encrypted && now.path == it.path && now.lat == it.lat);
    assert_eq!(t.lib.vault_adopt().unwrap(), 0, "no copy is left either");
    std::fs::set_permissions(trip, std::fs::Permissions::from_mode(0o755)).unwrap();
    assert!(t.lib.vault_hide(it.id).unwrap());
}

#[test]
fn the_recovery_key_opens_it_after_a_reinstall() {
    let t = setup();
    let it = named(&t.lib, "b.png");
    let bytes = std::fs::read(&it.path).unwrap();
    t.lib
        .patch(
            &[it.id],
            &ItemPatch {
                fav: Some(true),
                ..Default::default()
            },
        )
        .unwrap();
    hide(&t.lib, it.id);
    let T {
        _t,
        dir,
        lib,
        recovery,
    } = t;
    // The forgotten PIN first.
    lib.vault_lock();
    assert!(!lib.vault_unlock_recovery("0000-0000").unwrap());
    assert!(lib.vault_unlock_recovery(&recovery.to_lowercase()).unwrap());
    lib.vault_change_pin(&[9; 32], &[("lock_hash", "x".into())])
        .unwrap();
    lib.vault_lock();
    assert!(!lib.vault_unlock(&KEK).unwrap());
    assert!(lib.vault_unlock(&[9; 32]).unwrap());
    drop(lib);

    // Uninstalled: the app's own folder is gone.
    std::fs::remove_dir_all(dir.join("data")).unwrap();
    let lib = open(&dir);
    lib.add_folder(dir.join("Photos").to_str().unwrap())
        .unwrap();
    lib.scan_all(&|_| {}).unwrap();
    assert!(lib.vault_foreign().unwrap());
    // Somebody hid photos under a new key before thinking of that.
    let a = named(&lib, "a.png");
    let v = lib.vault_new().unwrap();
    lib.vault_start(&v, &KEK).unwrap();
    hide(&lib, a.id);
    assert_eq!(lib.vault_recover(&v.recovery, &KEK).unwrap(), None);
    assert_eq!(lib.vault_recover(&recovery, &KEK).unwrap(), Some(1));
    assert!(!lib.vault_foreign().unwrap());
    let all = list(&lib, View::Hidden);
    assert_eq!(all.len(), 2);
    let b = all.iter().find(|i| i.id != a.id).unwrap();
    assert!(b.fav);
    lib.patch(&[b.id], &hidden(false)).unwrap();
    assert_eq!(std::fs::read(&it.path).unwrap(), bytes);

    // On an install without a key of its own, the old one is taken over.
    std::fs::remove_dir_all(dir.join("data")).unwrap();
    let lib = open(&dir);
    lib.add_folder(dir.join("Photos").to_str().unwrap())
        .unwrap();
    assert_eq!(lib.vault_recover(&v.recovery, &KEK).unwrap(), Some(1));
    lib.vault_lock();
    assert!(lib.vault_unlock(&KEK).unwrap());
    let it = &list(&lib, View::Hidden)[0];
    assert_eq!(lib.vault_meta(it).unwrap().name(), "a.png");
}

#[test]
fn a_new_recovery_key_replaces_the_old_one() {
    let t = setup();
    hide(&t.lib, named(&t.lib, "a.png").id);
    let v = t.lib.vault_new().unwrap();
    t.lib.vault_start(&v, &KEK).unwrap();
    t.lib.vault_lock();
    assert!(!t.lib.vault_unlock_recovery(&t.recovery).unwrap());
    assert!(t.lib.vault_unlock_recovery(&v.recovery).unwrap());
    let it = &list(&t.lib, View::Hidden)[0];
    assert!(t.lib.vault_reader(it).is_ok());
    let d = t.dir.join("Photos").join(DIR);
    let keys: Vec<_> = std::fs::read_dir(d)
        .unwrap()
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().ends_with(".json"))
        .collect();
    assert_eq!(keys.len(), 1);
    assert!(!std::fs::read_to_string(keys[0].path())
        .unwrap()
        .contains("\"pin\""));
}

fn jpg(c: u8) -> Vec<u8> {
    let mut v = std::io::Cursor::new(Vec::new());
    image::RgbImage::from_pixel(90, 60, image::Rgb([c, 9, 9]))
        .write_to(&mut v, image::ImageFormat::Jpeg)
        .unwrap();
    v.into_inner()
}

#[test]
fn editing_a_hidden_photo_keeps_it_encrypted() {
    let t = setup();
    let l = &t.lib;
    let it = named(l, "c.jpg");
    let first = std::fs::read(&it.path).unwrap();
    hide(l, it.id);
    let recipe = serde_json::json!({ "x": 1 });
    assert_eq!(
        l.save_edit(it.id, &jpg(1), "image/jpeg", &recipe, true)
            .unwrap(),
        it.id
    );
    l.save_edit(it.id, &jpg(2), "image/jpeg", &recipe, true)
        .unwrap();
    let e = l.item(it.id).unwrap();
    assert_eq!((e.width, e.height, e.encrypted), (Some(90), Some(60), true));
    let th = image::load_from_memory(&fg_core::thumb::bytes(l, &e, 320).unwrap()).unwrap();
    assert_eq!(th.width(), 90, "the preview shows the edit");
    assert_eq!(
        l.vault_original(it.id).unwrap().unwrap().all().unwrap(),
        first
    );
    let copy = l
        .save_copy(it.id, &jpg(3), "image/jpeg", false, None)
        .unwrap();
    let c = l.item(copy).unwrap();
    assert!(c.hidden && c.encrypted);
    assert_eq!(l.vault_meta(&c).unwrap().name(), "c (edited).jpg");
    assert_eq!(
        traces(&t.dir.join("data/originals"), ".jpg", &first[..64]).len(),
        1
    );

    // Shown with its edit, which can still be undone, then hidden and undone there.
    l.patch(&[it.id], &hidden(false)).unwrap();
    assert_eq!(std::fs::read(&it.path).unwrap(), jpg(2));
    let o = l.original_path(it.id).unwrap().unwrap();
    assert_eq!(std::fs::read(&o).unwrap(), first);
    hide(l, it.id);
    assert!(!o.exists(), "the kept original is encrypted too");
    l.revert_edit(it.id).unwrap();
    assert!(l.edit_info(it.id).unwrap().is_none());
    let e = l.item(it.id).unwrap();
    assert_eq!(l.vault_reader(&e).unwrap().all().unwrap(), first);
    l.patch(&[it.id, copy], &hidden(false)).unwrap();
    assert_eq!(std::fs::read(&it.path).unwrap(), first);
}

#[test]
fn videos_cut_from_a_hidden_one_are_encrypted() {
    if !fg_core::thumb::ffmpeg_available() {
        return;
    }
    let t = setup();
    let p = t.dir.join("Photos/clip.mp4");
    assert!(std::process::Command::new("ffmpeg")
        .args([
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=160x120:rate=10:duration=3"
        ])
        .arg(&p)
        .status()
        .unwrap()
        .success());
    t.lib.scan_all(&|_| {}).unwrap();
    let it = named(&t.lib, "clip.mp4");
    hide(&t.lib, it.id);
    let h = t.lib.item(it.id).unwrap();
    assert!(!fg_core::thumb::bytes(&t.lib, &h, 320).unwrap().is_empty());
    let part = serde_json::from_value(serde_json::json!({ "start": 0.0, "end": 1.0 })).unwrap();
    let ids = t
        .lib
        .edit_video(it.id, &[part], false, true, None, &Default::default())
        .unwrap();
    let c = t.lib.item(ids[0]).unwrap();
    assert!(c.encrypted && c.hidden && c.duration.unwrap() < 1.5);
    assert_eq!(
        std::fs::read_dir(t.dir.join("data/tmp")).unwrap().count(),
        0
    );
    let found = traces(&t.dir.join("Photos"), "clip", b"ftypisom");
    assert!(found.is_empty(), "{found:?}");
}

#[test]
fn backups_hold_hidden_items_locked_or_not() {
    use fg_core::backup::{Include, Repo};
    let t = setup();
    let a = named(&t.lib, "a.png");
    let b = named(&t.lib, "b.png");
    let bytes = std::fs::read(&a.path).unwrap();
    hide(&t.lib, a.id);
    let repo = Repo::init_with(t.dir.join("bk"), "a long passphrase", 64, 1).unwrap();
    let s = repo.backup(&t.lib, &Include::default(), &|_| {}).unwrap();
    assert_eq!(s.items.len(), 3);
    let keys = s.settings.as_ref().unwrap();
    assert!(!keys.keys().any(|k| k == "vault_key" || k == "salt"));
    // Locked: a.png as the last backup has it, b.png as its encrypted file with the key file.
    hide(&t.lib, b.id);
    t.lib.vault_lock();
    let s = repo.backup(&t.lib, &Include::default(), &|_| {}).unwrap();
    assert_eq!(s.items.len(), 4);
    let to = t.dir.join("back");
    let got = repo.restore(&s, &to, None, &|_| {}).unwrap();
    assert_eq!(std::fs::read(to.join("Photos/a.png")).unwrap(), bytes);
    // On a new device: a.png with the backup's passphrase alone, b.png with the recovery key.
    let l = Library::open(t.dir.join("data2")).unwrap();
    l.add_folder(to.to_str().unwrap()).unwrap();
    l.scan_all(&|_| {}).unwrap();
    l.apply_snapshot(&s, &got, true).unwrap();
    assert!(!l.vault_on());
    assert_eq!(l.vault_pending().unwrap().len(), 1);
    // The vault folder was restored one level down from the library folder.
    l.add_folder(to.join("Photos").to_str().unwrap()).unwrap();
    assert_eq!(l.vault_recover(&t.recovery, &KEK).unwrap(), Some(1));
    // Unlocked again: everything readable with the passphrase.
    assert!(t.lib.vault_unlock(&KEK).unwrap());
    let s = repo.backup(&t.lib, &Include::default(), &|_| {}).unwrap();
    assert!(s.items.iter().all(|i| !i.rel.starts_with(DIR)) && s.items.len() == 3);
}

#[test]
fn a_linked_device_showing_a_photo_waits_for_the_key() {
    let t = setup();
    let it = named(&t.lib, "a.png");
    hide(&t.lib, it.id);
    t.lib.vault_lock();
    let hash = it.hash.clone().unwrap();
    t.lib
        .apply_changes(&[fg_core::sync::Change {
            kind: "item".into(),
            key: hash,
            field: "hidden".into(),
            value: "0".into(),
            ts: (fg_core::now() + 5) * 1000,
            origin: "ab".repeat(16),
        }])
        .unwrap();
    assert!(t.lib.item(it.id).unwrap().hidden, "not half shown");
    assert_eq!(t.lib.vault_shown_elsewhere().unwrap(), [it.id]);
    assert!(t.lib.vault_unlock(&KEK).unwrap());
    t.lib.patch(&[it.id], &hidden(false)).unwrap();
    assert!(Path::new(&it.path).exists());
    assert!(t.lib.vault_shown_elsewhere().unwrap().is_empty());
}

#[test]
fn deleting_and_erasing() {
    let t = setup();
    let l = &t.lib;
    let (a, b) = (named(l, "a.png"), named(l, "b.png"));
    hide(l, a.id);
    hide(l, b.id);
    let (pa, pb) = (l.item(a.id).unwrap().path, l.item(b.id).unwrap().path);
    l.trash(&[a.id]).unwrap();
    assert_eq!(l.purge(&[a.id]).unwrap(), 1);
    assert!(!Path::new(&pa).exists());
    // The panic PIN: the key is gone, the encrypted file only when that was asked for.
    l.panic_wipe(false).unwrap();
    assert!(!l.vault_on() && !l.vault_is_open());
    assert!(Path::new(&pb).exists());
    l.add_folder(t.dir.join("Photos").to_str().unwrap())
        .unwrap();
    assert_eq!(l.vault_recover(&t.recovery, &KEK).unwrap(), Some(1));
    l.panic_wipe(true).unwrap();
    assert!(!Path::new(&pb).exists());
}
