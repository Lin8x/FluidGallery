use fg_core::{ItemPatch, Library};
use img_parts::{Bytes, ImageEXIF};
use std::path::Path;

/// Little-endian TIFF block: Make "Abc" and Orientation 6.
fn tiny_exif() -> Vec<u8> {
    let mut t = b"II*\0".to_vec();
    t.extend(8u32.to_le_bytes());
    t.extend(2u16.to_le_bytes());
    // Make, ASCII, 4 bytes inline
    t.extend(0x010fu16.to_le_bytes());
    t.extend(2u16.to_le_bytes());
    t.extend(4u32.to_le_bytes());
    t.extend(b"Abc\0");
    // Orientation, SHORT, 1
    t.extend(0x0112u16.to_le_bytes());
    t.extend(3u16.to_le_bytes());
    t.extend(1u32.to_le_bytes());
    t.extend(6u16.to_le_bytes());
    t.extend([0, 0]);
    t.extend(0u32.to_le_bytes());
    t
}

fn jpeg(w: u32, h: u32, c: u8, exif: bool) -> Vec<u8> {
    let img = image::RgbImage::from_pixel(w, h, image::Rgb([c, 100, 200]));
    let mut out = std::io::Cursor::new(Vec::new());
    img.write_to(&mut out, image::ImageFormat::Jpeg).unwrap();
    let data = out.into_inner();
    if !exif {
        return data;
    }
    let mut j = img_parts::jpeg::Jpeg::from_bytes(Bytes::from(data)).unwrap();
    j.set_exif(Some(Bytes::from(tiny_exif())));
    j.encoder().bytes().to_vec()
}

fn setup(t: &Path) -> (Library, i64, std::path::PathBuf) {
    let dir = t.join("photos");
    std::fs::create_dir_all(&dir).unwrap();
    let p = dir.join("pic.jpg");
    std::fs::write(&p, jpeg(40, 30, 10, true)).unwrap();
    let lib = Library::open(t.join("data")).unwrap();
    lib.add_folder(dir.to_str().unwrap()).unwrap();
    lib.scan_all(&|_| {}).unwrap();
    let id = lib.list(&Default::default()).unwrap()[0].id;
    (lib, id, p)
}

#[test]
fn save_keeps_the_original_and_reverts() {
    let t = tempfile::tempdir().unwrap();
    let (lib, id, p) = setup(t.path());
    let before = std::fs::read(&p).unwrap();
    let old_hash = lib.item(id).unwrap().hash;
    lib.patch(
        &[id],
        &ItemPatch {
            fav: Some(true),
            ..Default::default()
        },
    )
    .unwrap();
    let recipe = serde_json::json!({ "adj": { "exposure": 20 } });

    let nid = lib
        .save_edit(id, &jpeg(30, 40, 200, false), "image/jpeg", &recipe, true)
        .unwrap();
    assert_eq!(nid, id, "same item, same albums and favorites");
    let it = lib.item(id).unwrap();
    assert!(it.fav);
    assert_ne!(it.hash, old_hash);
    assert_eq!((it.width, it.height), (Some(30), Some(40)));
    // Details carried over, turned upright.
    let saved = std::fs::read(&p).unwrap();
    let ex = img_parts::jpeg::Jpeg::from_bytes(Bytes::from(saved))
        .unwrap()
        .exif()
        .unwrap();
    assert!(ex.windows(3).any(|w| w == b"Abc"));
    assert_eq!(it.orient, Some(1));
    let info = lib.edit_info(id).unwrap().unwrap();
    assert_eq!(info.recipe["adj"]["exposure"], 20);
    assert_eq!(
        std::fs::read(lib.original_path(id).unwrap().unwrap()).unwrap(),
        before
    );

    // A second save keeps the very first original.
    lib.save_edit(id, &jpeg(30, 40, 90, false), "image/jpeg", &recipe, false)
        .unwrap();
    assert_eq!(
        std::fs::read(lib.original_path(id).unwrap().unwrap()).unwrap(),
        before
    );

    lib.revert_edit(id).unwrap();
    assert_eq!(std::fs::read(&p).unwrap(), before);
    assert!(lib.edit_info(id).unwrap().is_none());
    assert_eq!(lib.item(id).unwrap().hash, old_hash);
    assert!(lib.item(id).unwrap().fav);
}

#[test]
fn copy_of_a_hidden_photo_is_hidden() {
    let t = tempfile::tempdir().unwrap();
    let (lib, id, _) = setup(t.path());
    let shown = lib
        .save_copy(id, &jpeg(20, 20, 1, false), "image/jpeg", false, None)
        .unwrap();
    assert!(!lib.item(shown).unwrap().hidden);
    lib.patch(
        &[id],
        &fg_core::ItemPatch {
            hidden: Some(true),
            ..Default::default()
        },
    )
    .unwrap();
    let copy = lib
        .save_copy(id, &jpeg(20, 20, 2, false), "image/jpeg", false, None)
        .unwrap();
    assert!(lib.item(copy).unwrap().hidden);
}

#[test]
fn copies_and_refusals() {
    let t = tempfile::tempdir().unwrap();
    let (lib, id, p) = setup(t.path());
    let before = std::fs::read(&p).unwrap();
    let c1 = lib
        .save_copy(id, &jpeg(20, 20, 1, false), "image/jpeg", false, None)
        .unwrap();
    let c2 = lib
        .save_copy(id, &jpeg(20, 20, 2, false), "image/jpeg", false, None)
        .unwrap();
    assert_ne!(c1, c2);
    assert_eq!(lib.item(c1).unwrap().name, "pic (edited).jpg");
    assert_eq!(lib.item(c2).unwrap().name, "pic (edited 2).jpg");
    assert_eq!(std::fs::read(&p).unwrap(), before);

    // A PNG copy into another folder joins the library.
    let mut png = std::io::Cursor::new(Vec::new());
    image::RgbImage::new(8, 8)
        .write_to(&mut png, image::ImageFormat::Png)
        .unwrap();
    let elsewhere = t.path().join("data/edited");
    let c3 = lib
        .save_copy(id, png.get_ref(), "image/png", true, Some(&elsewhere))
        .unwrap();
    assert!(lib.item(c3).unwrap().path.ends_with("pic (edited).png"));
    assert!(lib.folders().unwrap().iter().any(|f| f.ends_with("edited")));

    // Changing the type in place, or sending something that isn't an image, is refused.
    assert!(lib
        .save_edit(
            id,
            png.get_ref(),
            "image/png",
            &serde_json::json!({}),
            false
        )
        .is_err());
    assert!(lib
        .save_edit(
            id,
            b"not an image",
            "image/jpeg",
            &serde_json::json!({}),
            false
        )
        .is_err());
    assert!(lib.revert_edit(id).is_err());
    assert_eq!(std::fs::read(&p).unwrap(), before);
}

/// Other apps on a phone only see files Android was told about: every file an edit writes is
/// handed on once, and hidden photos never are.
#[test]
fn written_files_are_listed_for_the_system() {
    let t = tempfile::tempdir().unwrap();
    let (lib, id, p) = setup(t.path());
    let real = |p: &Path| p.canonicalize().unwrap().to_string_lossy().to_string();
    let none = serde_json::json!({});
    assert!(
        lib.take_written().unwrap().is_empty(),
        "a scan writes nothing"
    );
    assert_eq!(lib.shown_paths().unwrap(), [real(&p)]);

    lib.save_edit(id, &jpeg(30, 40, 200, false), "image/jpeg", &none, true)
        .unwrap();
    assert_eq!(lib.take_written().unwrap(), [real(&p)]);
    assert!(lib.take_written().unwrap().is_empty(), "handed on once");

    let copy = lib
        .save_copy(id, &jpeg(30, 40, 90, false), "image/jpeg", true, None)
        .unwrap();
    let copy_path = lib.item(copy).unwrap().path;
    assert_eq!(
        lib.take_written().unwrap(),
        std::slice::from_ref(&copy_path)
    );
    lib.revert_edit(id).unwrap();
    assert_eq!(lib.take_written().unwrap(), [real(&p)]);

    // Deleted for good: listed too, so it doesn't linger in other apps.
    lib.trash(&[copy]).unwrap();
    lib.purge(&[copy]).unwrap();
    assert_eq!(lib.take_written().unwrap(), [copy_path]);

    // Hidden: neither the photo nor its copies, until it's shown again.
    let hide = |v| ItemPatch {
        hidden: Some(v),
        ..Default::default()
    };
    lib.patch(&[id], &hide(true)).unwrap();
    lib.save_edit(id, &jpeg(30, 40, 20, false), "image/jpeg", &none, true)
        .unwrap();
    lib.save_copy(id, &jpeg(30, 40, 50, false), "image/jpeg", true, None)
        .unwrap();
    assert!(lib.take_written().unwrap().is_empty());
    assert!(lib.shown_paths().unwrap().is_empty());
    lib.patch(&[id], &hide(false)).unwrap();
    assert_eq!(lib.take_written().unwrap(), [real(&p)]);

    // Not in the catalog yet: kept until it is.
    let new = p.with_file_name("sent.jpg");
    std::fs::write(&new, jpeg(20, 20, 5, false)).unwrap();
    lib.wrote(&new);
    assert!(lib.take_written().unwrap().is_empty());
    lib.index_path(&new).unwrap();
    assert_eq!(lib.take_written().unwrap(), [real(&new)]);
}
