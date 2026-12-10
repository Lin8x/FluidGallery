use fg_core::backup::{Include, Repo};
use fg_core::{Filter, ItemPatch, Library, View};
use std::collections::HashSet;
use std::path::Path;

/// Cheap Argon2 settings so tests stay fast. Real backups use the defaults.
const M: u32 = 256;
const T: u32 = 1;

fn noise(seed: u32, len: usize) -> Vec<u8> {
    let mut x = seed.wrapping_mul(2_654_435_761).wrapping_add(1);
    (0..len)
        .map(|_| {
            x ^= x << 13;
            x ^= x >> 17;
            x ^= x << 5;
            x as u8
        })
        .collect()
}

fn write_png(p: &Path, w: u32, h: u32, seed: u32) {
    let img = image::RgbImage::from_raw(w, h, noise(seed, (w * h * 3) as usize)).unwrap();
    std::fs::create_dir_all(p.parent().unwrap()).unwrap();
    img.save(p).unwrap();
}

fn setup() -> (tempfile::TempDir, Library) {
    let t = tempfile::tempdir().unwrap();
    let photos = t.path().join("Photos");
    write_png(&photos.join("a.png"), 32, 32, 1);
    write_png(&photos.join("trip/b.png"), 40, 30, 2);
    write_png(&photos.join("trip/c.png"), 30, 40, 3);
    // Bigger than one 4 MiB chunk.
    write_png(&photos.join("big.png"), 1300, 1100, 4);
    let lib = Library::open(t.path().join("data")).unwrap();
    lib.add_folder(photos.to_str().unwrap()).unwrap();
    lib.scan_all(&|_| {}).unwrap();
    (t, lib)
}

fn all(lib: &Library) -> Vec<fg_core::Item> {
    let mut v = lib.list(&Filter::default()).unwrap();
    v.extend(
        lib.list(&Filter {
            view: View::Hidden,
            ..Default::default()
        })
        .unwrap(),
    );
    v.sort_by(|a, b| a.name.cmp(&b.name));
    v
}

#[test]
fn passphrase_and_key() {
    let t = tempfile::tempdir().unwrap();
    let dir = t.path().join("bk");
    let r = Repo::init_with(&dir, "correct horse", M, T).unwrap();
    assert!(Repo::exists(&dir));
    assert!(
        Repo::init_with(&dir, "again again", M, T).is_err(),
        "must not overwrite a backup"
    );
    let key = r.key_hex();
    assert!(Repo::open(&dir, "correct horse").is_ok());
    let e = Repo::open(&dir, "wrong").err().unwrap().to_string();
    assert!(e.contains("wrong passphrase"), "{e}");
    assert!(Repo::open_with_key(&dir, &key).is_ok());
    assert!(Repo::open_with_key(&dir, &"00".repeat(32)).is_err());
    // Nothing readable on disk.
    let cfg = std::fs::read_to_string(dir.join("fluidgallery-backup.json")).unwrap();
    assert!(!cfg.contains(&key));
    assert!(!cfg.contains("correct horse"));
}

#[test]
fn backup_incremental_restore_and_organization() {
    let (t, lib) = setup();
    let items = all(&lib);
    assert_eq!(items.len(), 4);
    let id = |n: &str| items.iter().find(|i| i.name == n).unwrap().id;
    lib.patch(
        &[id("a.png")],
        &ItemPatch {
            fav: Some(true),
            ..Default::default()
        },
    )
    .unwrap();
    lib.patch(
        &[id("c.png")],
        &ItemPatch {
            hidden: Some(true),
            ..Default::default()
        },
    )
    .unwrap();
    let alb = lib.create_album("Trip").unwrap();
    lib.add_to_album(alb, &[id("b.png"), id("c.png")]).unwrap();
    lib.set_setting("preview_size", "\"large\"").unwrap();
    lib.set_setting("backup_dests", "[secret]").unwrap();

    let repo = Repo::init_with(t.path().join("bk"), "test passphrase", M, T).unwrap();
    let s1 = repo.backup(&lib, &Include::default(), &|_| {}).unwrap();
    assert_eq!(s1.items.len(), 4);
    assert!(
        s1.items
            .iter()
            .find(|i| i.rel == "big.png")
            .unwrap()
            .chunks
            .len()
            >= 2
    );
    let set = s1.settings.as_ref().unwrap();
    assert!(set.contains_key("preview_size"));
    assert!(!set.contains_key("salt") && !set.contains_key("lock_hash"));

    // No plaintext file names in the backup folder.
    for e in walkdir::WalkDir::new(t.path().join("bk")) {
        let e = e.unwrap();
        if e.file_type().is_file() {
            let d = std::fs::read(e.path()).unwrap();
            assert!(
                !d.windows(5).any(|w| w == b"trip/"),
                "{}",
                e.path().display()
            );
        }
    }

    // Second run writes nothing new.
    let newb = std::cell::Cell::new(u64::MAX);
    let s2 = repo
        .backup(&lib, &Include::default(), &|p| newb.set(p.new_bytes))
        .unwrap();
    assert_eq!(s2.items.len(), 4);
    assert_eq!(newb.get(), 0);
    assert_eq!(repo.snapshots().unwrap().len(), 2);

    // Restore into a fresh place, byte for byte.
    let snap = repo.load(&s2.id).unwrap();
    let out = t.path().join("restored");
    let got = repo.restore(&snap, &out, None, &|_| {}).unwrap();
    assert_eq!(got.len(), 4);
    for rel in ["a.png", "trip/b.png", "trip/c.png", "big.png"] {
        let a = std::fs::read(t.path().join("Photos").join(rel)).unwrap();
        let b = std::fs::read(out.join("Photos").join(rel)).unwrap();
        assert_eq!(a, b, "{rel}");
    }
    // Restoring again never overwrites.
    std::fs::write(out.join("Photos/a.png"), b"mine").unwrap();
    repo.restore(&snap, &out, None, &|_| {}).unwrap();
    assert_eq!(std::fs::read(out.join("Photos/a.png")).unwrap(), b"mine");
    std::fs::remove_file(out.join("Photos/a.png")).unwrap();
    repo.restore(&snap, &out, None, &|_| {}).unwrap();

    // A new library gets favorites, hidden flags, albums and settings back.
    let lib2 = Library::open(t.path().join("data2")).unwrap();
    lib2.add_folder(out.join("Photos").to_str().unwrap())
        .unwrap();
    lib2.scan_all(&|_| {}).unwrap();
    let n = lib2.apply_snapshot(&snap, &got, true).unwrap();
    assert_eq!(n, 4);
    let items2 = all(&lib2);
    let get = |n: &str| items2.iter().find(|i| i.name == n).unwrap();
    assert!(get("a.png").fav);
    assert!(get("c.png").hidden);
    let albums = lib2.albums().unwrap();
    let trip = albums.iter().find(|a| a.name == "Trip").unwrap();
    assert_eq!(lib2.album_item_ids(trip.id).unwrap().len(), 2);
    assert_eq!(
        lib2.setting("preview_size").unwrap().as_deref(),
        Some("\"large\"")
    );
    assert!(lib2.setting("backup_dests").unwrap().is_none());
}

#[test]
fn verify_forget_and_partial() {
    let (t, lib) = setup();
    let dir = t.path().join("bk");
    let repo = Repo::init_with(&dir, "test passphrase", M, T).unwrap();
    let s1 = repo.backup(&lib, &Include::default(), &|_| {}).unwrap();
    assert!(repo.verify().unwrap().damaged.is_empty());

    // Only some items.
    let only: HashSet<usize> = [s1.items.iter().position(|i| i.rel == "a.png").unwrap()].into();
    let out = t.path().join("one");
    assert_eq!(
        repo.restore(&s1, &out, Some(&only), &|_| {}).unwrap().len(),
        1
    );
    assert!(out.join("Photos/a.png").exists() && !out.join("Photos/big.png").exists());

    // Damage one chunk.
    let c = &s1.items[0].chunks[0];
    let p = dir.join("data").join(&c[..2]).join(c);
    let mut d = std::fs::read(&p).unwrap();
    let n = d.len() - 3;
    d[n] ^= 0xff;
    std::fs::write(&p, d).unwrap();
    let v = repo.verify().unwrap();
    assert_eq!(v.damaged, vec![c.clone()]);

    // A new file, then forget the first snapshot: only its unique chunks go.
    write_png(&t.path().join("Photos/new.png"), 20, 20, 9);
    lib.scan_all(&|_| {}).unwrap();
    std::fs::remove_file(t.path().join("Photos/trip/b.png")).unwrap();
    lib.scan_all(&|_| {}).unwrap();
    let s2 = repo.backup(&lib, &Include::default(), &|_| {}).unwrap();
    assert!(s2.items.iter().all(|i| i.rel != "trip/b.png"));
    let freed = repo.forget(&s1.id).unwrap();
    assert!(freed > 0);
    assert_eq!(repo.snapshots().unwrap().len(), 1);
    let v = repo.verify().unwrap();
    assert!(v.missing.is_empty());
}

#[test]
fn unsafe_paths_are_skipped() {
    let (t, lib) = setup();
    let repo = Repo::init_with(t.path().join("bk"), "test passphrase", M, T).unwrap();
    let mut s = repo.backup(&lib, &Include::default(), &|_| {}).unwrap();
    s.items[0].rel = "../../escape.png".into();
    s.items[1].rel = "/etc/x.png".into();
    let out = t.path().join("r");
    let errs = std::cell::RefCell::new(vec![]);
    let got = repo
        .restore(&s, &out, None, &|p| *errs.borrow_mut() = p.errors.clone())
        .unwrap();
    assert_eq!(got.len(), 2);
    assert_eq!(
        errs.borrow()
            .iter()
            .filter(|e| e.contains("unsafe"))
            .count(),
        2
    );
    assert!(!t.path().join("escape.png").exists());
}

#[test]
fn include_filters() {
    let (t, lib) = setup();
    let items = all(&lib);
    let c = items.iter().find(|i| i.name == "c.png").unwrap().id;
    lib.patch(
        &[c],
        &ItemPatch {
            hidden: Some(true),
            ..Default::default()
        },
    )
    .unwrap();
    let repo = Repo::init_with(t.path().join("bk"), "test passphrase", M, T).unwrap();
    let inc = Include {
        hidden: false,
        settings: false,
        ..Default::default()
    };
    let s = repo.backup(&lib, &inc, &|_| {}).unwrap();
    assert_eq!(s.items.len(), 3);
    assert!(s.settings.is_none());
}
