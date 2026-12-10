use fg_core::sync::Change;
use fg_core::{Filter, ItemPatch, Library, View};
use std::path::Path;

fn write_png(p: &Path, seed: u8) {
    let img = image::RgbImage::from_fn(16, 16, |x, y| image::Rgb([seed, x as u8 * 9, y as u8 * 9]));
    std::fs::create_dir_all(p.parent().unwrap()).unwrap();
    img.save(p).unwrap();
}

fn lib_with(t: &Path, name: &str, files: &[(&str, u8)]) -> Library {
    let dir = t.join(name).join("photos");
    for (f, s) in files {
        write_png(&dir.join(f), *s);
    }
    std::fs::create_dir_all(&dir).unwrap();
    let lib = Library::open(t.join(name).join("data")).unwrap();
    lib.add_folder(dir.to_str().unwrap()).unwrap();
    lib.scan_all(&|_| {}).unwrap();
    lib
}

fn every(lib: &Library) -> Vec<fg_core::Item> {
    let mut v = Vec::new();
    for view in [View::Library, View::Hidden, View::Trash] {
        v.extend(
            lib.list(&Filter {
                view,
                ..Default::default()
            })
            .unwrap(),
        );
    }
    v
}

fn by_name<'a>(v: &'a [fg_core::Item], n: &str) -> &'a fg_core::Item {
    v.iter()
        .find(|i| i.name == n)
        .unwrap_or_else(|| panic!("{n} missing"))
}

/// Sends `from`'s changes after `cur` to `to`; returns the new cursor and how many won.
fn push(from: &Library, to: &Library, cur: i64) -> (i64, usize) {
    let (cs, next) = from.changes_since(cur, 10_000).unwrap();
    (next, to.apply_changes(&cs).unwrap())
}

fn album_members(lib: &Library, name: &str) -> Vec<String> {
    let a = lib.albums().unwrap().into_iter().find(|a| a.name == name);
    let Some(a) = a else { return vec![] };
    let items = every(lib);
    let mut v: Vec<String> = lib
        .album_item_ids(a.id)
        .unwrap()
        .into_iter()
        .map(|id| items.iter().find(|i| i.id == id).unwrap().name.clone())
        .collect();
    v.sort();
    v
}

const FILES: &[(&str, u8)] = &[("a.png", 1), ("b.png", 2), ("c.png", 3), ("d.png", 4)];

#[test]
fn two_devices_converge() {
    let t = tempfile::tempdir().unwrap();
    let a = lib_with(t.path(), "a", FILES);
    let b = lib_with(t.path(), "b", FILES);
    assert_ne!(a.device_id().unwrap(), b.device_id().unwrap());
    let ia = every(&a);
    let id = |n: &str| by_name(&ia, n).id;
    a.patch(
        &[id("a.png")],
        &ItemPatch {
            fav: Some(true),
            ..Default::default()
        },
    )
    .unwrap();
    a.patch(
        &[id("c.png")],
        &ItemPatch {
            hidden: Some(true),
            ..Default::default()
        },
    )
    .unwrap();
    a.patch(
        &[id("b.png")],
        &ItemPatch {
            taken: Some(1_000_000),
            ..Default::default()
        },
    )
    .unwrap();
    let trip = a.create_album("Trip").unwrap();
    a.add_to_album(trip, &[id("b.png"), id("c.png")]).unwrap();
    a.trash(&[id("d.png")]).unwrap();

    let (ca, won) = push(&a, &b, 0);
    assert!(won >= 7, "{won}");
    let ib = every(&b);
    assert!(by_name(&ib, "a.png").fav);
    assert!(by_name(&ib, "c.png").hidden);
    assert_eq!(by_name(&ib, "b.png").taken, 1_000_000);
    assert!(by_name(&ib, "d.png").deleted.is_some());
    assert_eq!(album_members(&b, "Trip"), vec!["b.png", "c.png"]);

    // B's own log now holds A's changes; sending them back changes nothing.
    let (cb, back) = push(&b, &a, 0);
    assert_eq!(back, 0);

    // Edits on B flow to A.
    std::thread::sleep(std::time::Duration::from_millis(5));
    let ib = every(&b);
    let idb = |n: &str| by_name(&ib, n).id;
    b.patch(
        &[idb("a.png")],
        &ItemPatch {
            fav: Some(false),
            ..Default::default()
        },
    )
    .unwrap();
    b.restore(&[idb("d.png")]).unwrap();
    let tb = b
        .albums()
        .unwrap()
        .into_iter()
        .find(|x| x.name == "Trip")
        .unwrap()
        .id;
    b.rename_album(tb, "Summer trip").unwrap();
    b.remove_from_album(tb, &[idb("c.png")]).unwrap();
    let (_, won) = push(&b, &a, cb);
    assert_eq!(won, 4);
    let ia = every(&a);
    assert!(!by_name(&ia, "a.png").fav);
    assert!(by_name(&ia, "d.png").deleted.is_none());
    assert_eq!(album_members(&a, "Summer trip"), vec!["b.png"]);
    assert!(album_members(&a, "Trip").is_empty());

    // And nothing bounces back to B as new.
    let (_, won) = push(&a, &b, ca);
    assert_eq!(won, 0);

    // Deleting the album on A removes it on B.
    let sa = a.albums().unwrap()[0].id;
    a.delete_album(sa).unwrap();
    push(&a, &b, 0);
    assert!(b.albums().unwrap().is_empty());
    // A later rename from an old device doesn't bring it back.
    let uid_change: Vec<Change> = b
        .changes_since(0, 10_000)
        .unwrap()
        .0
        .into_iter()
        .filter(|c| c.kind == "album" && c.field == "name")
        .collect();
    let mut late = uid_change[0].clone();
    late.value = "Zombie".into();
    late.ts += 1_000_000;
    b.apply_changes(&[late]).unwrap();
    assert!(b.albums().unwrap().is_empty());
}

#[test]
fn newest_wins_and_bad_entries_are_skipped() {
    let t = tempfile::tempdir().unwrap();
    let a = lib_with(t.path(), "a", &FILES[..1]);
    let hash = every(&a)[0].hash.clone().unwrap();
    let c = |v: &str, ts: i64, o: &str| Change {
        kind: "item".into(),
        key: hash.clone(),
        field: "fav".into(),
        value: v.into(),
        ts,
        origin: o.into(),
    };
    let far = 9_000_000_000_000;
    assert_eq!(
        a.apply_changes(&[c("1", far, "bb"), c("0", far - 1, "cc")])
            .unwrap(),
        1
    );
    assert!(every(&a)[0].fav);
    // Same time: the higher device id wins, the same way everywhere.
    assert_eq!(a.apply_changes(&[c("0", far, "aa")]).unwrap(), 0);
    assert_eq!(a.apply_changes(&[c("0", far, "cc")]).unwrap(), 1);
    assert!(!every(&a)[0].fav);
    let bad = [
        Change {
            field: "path".into(),
            ..c("1", far + 5, "dd")
        },
        Change {
            key: "../x".into(),
            ..c("1", far + 5, "dd")
        },
        c("yes", far + 5, "dd"),
        c("1", far + 5, "not hex"),
        Change {
            kind: "album".into(),
            field: "name".into(),
            value: " ".into(),
            ..c("1", far + 5, "dd")
        },
    ];
    assert_eq!(a.apply_changes(&bad).unwrap(), 0);
    assert!(!every(&a)[0].fav);
}

#[test]
fn files_that_arrive_later_get_their_state() {
    let t = tempfile::tempdir().unwrap();
    let a = lib_with(t.path(), "a", FILES);
    let ia = every(&a);
    a.patch(
        &[by_name(&ia, "a.png").id],
        &ItemPatch {
            fav: Some(true),
            ..Default::default()
        },
    )
    .unwrap();
    let al = a.create_album("Later").unwrap();
    a.add_to_album(al, &[by_name(&ia, "b.png").id]).unwrap();

    let c = lib_with(t.path(), "c", &[]);
    push(&a, &c, 0);
    assert_eq!(album_members(&c, "Later"), Vec::<String>::new());
    write_png(&t.path().join("c/photos/x/a-copy.png"), 1);
    write_png(&t.path().join("c/photos/b.png"), 2);
    c.scan_all(&|_| {}).unwrap();
    let ic = every(&c);
    assert!(by_name(&ic, "a-copy.png").fav);
    assert_eq!(album_members(&c, "Later"), vec!["b.png"]);
}

#[test]
fn compaction_keeps_the_latest() {
    let t = tempfile::tempdir().unwrap();
    let a = lib_with(t.path(), "a", &FILES[..1]);
    let id = every(&a)[0].id;
    for i in 0..10 {
        a.patch(
            &[id],
            &ItemPatch {
                fav: Some(i % 2 == 0),
                ..Default::default()
            },
        )
        .unwrap();
    }
    let before = a.changes_since(0, 1000).unwrap().0.len();
    assert_eq!(before, 10);
    assert_eq!(a.compact_changes().unwrap(), 9);
    let left = a.changes_since(0, 1000).unwrap().0;
    assert_eq!(left.len(), 1);
    assert_eq!(left[0].value, "0");
}

#[test]
fn existing_library_is_logged_once() {
    let t = tempfile::tempdir().unwrap();
    let a = lib_with(t.path(), "a", FILES);
    let ia = every(&a);
    a.patch(
        &[ia[0].id],
        &ItemPatch {
            fav: Some(true),
            ..Default::default()
        },
    )
    .unwrap();
    let n = a.changes_since(0, 1000).unwrap().0.len();
    drop(a);
    // Reopening doesn't log the same things again.
    let a = Library::open(t.path().join("a/data")).unwrap();
    assert_eq!(a.changes_since(0, 1000).unwrap().0.len(), n);
}
