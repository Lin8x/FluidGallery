use fg_core::meta::{self, StripOptions};
use fg_core::{Filter, ItemPatch, Library, View};
use img_parts::ImageEXIF;
use std::path::Path;

/// A small big-endian TIFF/EXIF block: Make, Model, Orientation, DateTimeOriginal and GPS.
fn exif_block(date: &str, lat: f64, lon: f64, orient: u16) -> Vec<u8> {
    struct E {
        tag: u16,
        typ: u16,
        count: u32,
        data: Vec<u8>,
    }
    fn ascii(tag: u16, s: &str) -> E {
        let mut d = s.as_bytes().to_vec();
        d.push(0);
        E {
            tag,
            typ: 2,
            count: d.len() as u32,
            data: d,
        }
    }
    fn long(tag: u16, v: u32) -> E {
        E {
            tag,
            typ: 4,
            count: 1,
            data: v.to_be_bytes().to_vec(),
        }
    }
    fn short(tag: u16, v: u16) -> E {
        E {
            tag,
            typ: 3,
            count: 1,
            data: [v.to_be_bytes().to_vec(), vec![0, 0]].concat(),
        }
    }
    fn dms(tag: u16, v: f64) -> E {
        let v = v.abs();
        let d = v.floor();
        let m = ((v - d) * 60.0).floor();
        let s = ((v - d) * 60.0 - m) * 60.0 * 1000.0;
        let mut data = vec![];
        for (n, dn) in [(d as u32, 1u32), (m as u32, 1), (s.round() as u32, 1000)] {
            data.extend(n.to_be_bytes());
            data.extend(dn.to_be_bytes());
        }
        E {
            tag,
            typ: 5,
            count: 3,
            data,
        }
    }
    // Lay out: header(8) | IFD0 | ExifIFD | GPSIFD | data
    fn ifd(entries: &[E], at: u32, next_data: &mut u32, data: &mut Vec<u8>) -> Vec<u8> {
        let _ = at;
        let mut out = (entries.len() as u16).to_be_bytes().to_vec();
        for e in entries {
            out.extend(e.tag.to_be_bytes());
            out.extend(e.typ.to_be_bytes());
            out.extend(e.count.to_be_bytes());
            if e.data.len() <= 4 {
                let mut d = e.data.clone();
                d.resize(4, 0);
                out.extend(d);
            } else {
                out.extend(next_data.to_be_bytes());
                data.extend(&e.data);
                *next_data += e.data.len() as u32;
                if *next_data % 2 == 1 {
                    data.push(0);
                    *next_data += 1;
                }
            }
        }
        out.extend(0u32.to_be_bytes());
        out
    }
    let size = |n: usize| 2 + 12 * n as u32 + 4;
    let ifd0_at = 8u32;
    let exif_at = ifd0_at + size(5);
    let gps_at = exif_at + size(1);
    let data_at = gps_at + size(4);
    let mut data = vec![];
    let mut nd = data_at;
    let i0 = ifd(
        &[
            ascii(0x010f, "Testcam"),
            ascii(0x0110, "Testcam Z9"),
            short(0x0112, orient),
            long(0x8769, exif_at),
            long(0x8825, gps_at),
        ],
        ifd0_at,
        &mut nd,
        &mut data,
    );
    let ie = ifd(&[ascii(0x9003, date)], exif_at, &mut nd, &mut data);
    let ig = ifd(
        &[
            ascii(0x0001, if lat < 0.0 { "S" } else { "N" }),
            dms(0x0002, lat),
            ascii(0x0003, if lon < 0.0 { "W" } else { "E" }),
            dms(0x0004, lon),
        ],
        gps_at,
        &mut nd,
        &mut data,
    );
    [
        b"MM\0\x2a".to_vec(),
        ifd0_at.to_be_bytes().to_vec(),
        i0,
        ie,
        ig,
        data,
    ]
    .concat()
}

fn write_jpeg(p: &Path, w: u32, h: u32, color: [u8; 3], exif: Option<Vec<u8>>) {
    let img = image::RgbImage::from_pixel(w, h, image::Rgb(color));
    let mut buf = vec![];
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, 85)
        .encode_image(&img)
        .unwrap();
    let mut j = img_parts::jpeg::Jpeg::from_bytes(buf.into()).unwrap();
    if let Some(e) = exif {
        j.set_exif(Some(e.into()));
    }
    std::fs::create_dir_all(p.parent().unwrap()).unwrap();
    std::fs::write(p, j.encoder().bytes()).unwrap();
}

fn setup() -> (tempfile::TempDir, Library, std::path::PathBuf) {
    let t = tempfile::tempdir().unwrap();
    let photos = t.path().join("Photos");
    write_jpeg(
        &photos.join("2024/beach.jpg"),
        64,
        48,
        [30, 120, 200],
        Some(exif_block("2024:06:21 18:04:11", 38.7223, -9.1393, 1)),
    );
    write_jpeg(
        &photos.join("2024/beach copy.jpg"),
        64,
        48,
        [30, 120, 200],
        Some(exif_block("2024:06:21 18:04:11", 38.7223, -9.1393, 1)),
    );
    write_jpeg(
        &photos.join("2023/portrait.jpg"),
        40,
        60,
        [200, 100, 50],
        Some(exif_block("2023:01:02 09:00:00", -33.8688, 151.2093, 6)),
    );
    write_jpeg(
        &photos.join("Screenshots/Screenshot_2025.jpg"),
        30,
        60,
        [240, 240, 240],
        None,
    );
    std::fs::write(photos.join("notes.txt"), "not a photo").unwrap();
    std::fs::create_dir_all(photos.join(".hidden")).unwrap();
    write_jpeg(&photos.join(".hidden/skip.jpg"), 8, 8, [0, 0, 0], None);
    let lib = Library::open(t.path().join("data")).unwrap();
    lib.add_folder(photos.to_str().unwrap()).unwrap();
    (t, lib, photos)
}

#[test]
fn scan_reads_metadata_and_groups() {
    let (_t, lib, _p) = setup();
    let r = lib.scan_all(&|_| {}).unwrap();
    assert_eq!((r.seen, r.added), (4, 4), "{:?}", r.errors);
    let all = lib.list(&Filter::default()).unwrap();
    assert_eq!(all.len(), 4);
    let beach = all.iter().find(|i| i.name == "beach.jpg").unwrap();
    assert_eq!(
        beach.taken,
        meta::parse_exif_date("2024:06:21 18:04:11").unwrap()
    );
    assert_eq!(beach.make.as_deref(), Some("Testcam"));
    assert_eq!(
        beach.model.as_deref(),
        Some("Z9"),
        "repeated make is dropped from the model"
    );
    assert!(
        (beach.lat.unwrap() - 38.7223).abs() < 1e-3 && (beach.lon.unwrap() + 9.1393).abs() < 1e-3
    );
    let portrait = all.iter().find(|i| i.name == "portrait.jpg").unwrap();
    assert_eq!(
        (portrait.width, portrait.height),
        (Some(60), Some(40)),
        "rotated 90 degrees: size as shown"
    );
    assert!(portrait.lat.unwrap() < 0.0);

    let years = lib.timeline(&Filter::default(), "year", 0).unwrap();
    assert_eq!(years[0].key, "2025".to_string().max(years[0].key.clone()));
    assert!(years.iter().any(|b| b.key == "2024" && b.count == 2));
    assert_eq!(lib.places(0.5).unwrap().len(), 2);
    assert_eq!(lib.duplicates().unwrap().len(), 1);
    assert_eq!(lib.screenshots().unwrap().len(), 1);
    let c = lib.cleanup_summary().unwrap();
    assert_eq!((c.duplicates, c.screenshots), (1, 1));
    assert_eq!(
        lib.list(&Filter {
            q: Some("beach".into()),
            ..Default::default()
        })
        .unwrap()
        .len(),
        2
    );
    assert_eq!(
        lib.list(&Filter {
            camera: Some("Testcam Z9".into()),
            ..Default::default()
        })
        .unwrap()
        .len(),
        3
    );
    assert_eq!(
        lib.list(&Filter {
            bbox: Some([-40.0, 140.0, -30.0, 160.0]),
            ..Default::default()
        })
        .unwrap()
        .len(),
        1
    );

    // Rescan: nothing changes.
    let r2 = lib.scan_all(&|_| {}).unwrap();
    assert_eq!((r2.added, r2.updated, r2.missing), (0, 0, 0));
}

#[test]
fn favorites_hidden_trash_albums() {
    let (_t, lib, _p) = setup();
    lib.scan_all(&|_| {}).unwrap();
    let ids: Vec<i64> = lib
        .list(&Filter::default())
        .unwrap()
        .iter()
        .map(|i| i.id)
        .collect();
    lib.patch(
        &ids[..1],
        &ItemPatch {
            fav: Some(true),
            ..Default::default()
        },
    )
    .unwrap();
    lib.patch(
        &ids[1..2],
        &ItemPatch {
            hidden: Some(true),
            ..Default::default()
        },
    )
    .unwrap();
    assert_eq!(
        lib.count(&Filter {
            view: View::Favorites,
            ..Default::default()
        })
        .unwrap(),
        1
    );
    assert_eq!(
        lib.count(&Filter {
            view: View::Hidden,
            ..Default::default()
        })
        .unwrap(),
        1
    );
    assert_eq!(
        lib.count(&Filter::default()).unwrap(),
        3,
        "hidden items leave the library"
    );

    let a = lib.create_album("Lisbon").unwrap();
    let b = lib.create_album("Trip").unwrap();
    assert!(lib.create_album("  ").is_err());
    lib.add_to_album(a, &ids[..2]).unwrap();
    lib.add_to_album(b, &ids[2..]).unwrap();
    assert_eq!(
        lib.album(a).unwrap().count,
        1,
        "hidden items aren't counted"
    );
    lib.merge_albums(a, &[b]).unwrap();
    assert_eq!(lib.albums().unwrap().len(), 1);
    assert_eq!(
        lib.count(&Filter {
            album: Some(a),
            ..Default::default()
        })
        .unwrap(),
        3
    );

    lib.trash(&ids[2..3]).unwrap();
    assert_eq!(
        lib.count(&Filter {
            view: View::Trash,
            ..Default::default()
        })
        .unwrap(),
        1
    );
    lib.restore(&ids[2..3]).unwrap();
    assert_eq!(
        lib.count(&Filter {
            view: View::Trash,
            ..Default::default()
        })
        .unwrap(),
        0
    );

    // Purge only touches trashed items, and removes the file.
    let it = lib.item(ids[3]).unwrap();
    assert_eq!(lib.purge(&ids[3..4]).unwrap(), 0);
    lib.trash(&ids[3..4]).unwrap();
    assert_eq!(lib.purge(&ids[3..4]).unwrap(), 1);
    assert!(!Path::new(&it.path).exists());
    assert!(lib.item(ids[3]).is_err());
    lib.delete_album(a).unwrap();
    assert!(
        lib.item(ids[0]).is_ok(),
        "deleting an album keeps its photos"
    );
}

#[test]
fn moves_and_missing_keep_thumbnails() {
    let (_t, lib, photos) = setup();
    lib.scan_all(&|_| {}).unwrap();
    let beach = lib
        .list(&Filter {
            q: Some("beach.jpg".into()),
            ..Default::default()
        })
        .unwrap()
        .into_iter()
        .find(|i| i.name == "beach.jpg")
        .unwrap();
    lib.add_to_album(lib.create_album("Keep").unwrap(), &[beach.id])
        .unwrap();
    let t = fg_core::thumb::get(&lib, &beach, 300).unwrap();
    assert!(t.exists());
    let small = image::open(&t).unwrap();
    assert!(small.width() <= fg_core::thumb::SMALL);

    // Moved: same item, new path, album kept.
    std::fs::create_dir_all(photos.join("moved")).unwrap();
    std::fs::rename(
        photos.join("2024/beach.jpg"),
        photos.join("moved/beach-renamed.jpg"),
    )
    .unwrap();
    let r = lib.scan_all(&|_| {}).unwrap();
    assert_eq!((r.moved, r.added), (1, 0), "{r:?}");
    let it = lib.item(beach.id).unwrap();
    assert!(it.path.ends_with("beach-renamed.jpg") && !it.missing);
    assert_eq!(lib.albums_of(beach.id).unwrap().len(), 1);

    // Gone: marked missing, thumbnail still served.
    std::fs::remove_file(&it.path).unwrap();
    let r = lib.scan_all(&|_| {}).unwrap();
    assert_eq!(r.missing, 1);
    let it = lib.item(beach.id).unwrap();
    assert!(it.missing);
    assert!(fg_core::thumb::get(&lib, &it, 300).is_ok());
    assert_eq!(
        lib.count(&Filter {
            view: View::Missing,
            ..Default::default()
        })
        .unwrap(),
        1
    );
}

#[test]
fn strip_removes_location_but_keeps_pixels_and_rotation() {
    let t = tempfile::tempdir().unwrap();
    let p = t.path().join("a.jpg");
    write_jpeg(
        &p,
        32,
        16,
        [10, 200, 30],
        Some(exif_block("2024:06:21 18:04:11", 51.5, -0.12, 6)),
    );
    let data = std::fs::read(&p).unwrap();
    assert!(meta::has_private_metadata(&data));
    let out = meta::strip(&data, "image/jpeg", StripOptions::SAFE).unwrap();
    assert!(
        !meta::has_private_metadata(&out),
        "only orientation is left"
    );
    std::fs::write(t.path().join("b.jpg"), &out).unwrap();
    let b = meta::read_basic(&t.path().join("b.jpg"), "photo");
    assert_eq!((b.lat, b.make.clone(), b.orient), (None, None, Some(6)));
    let (x, y) = (
        image::load_from_memory(&data).unwrap().to_rgb8(),
        image::load_from_memory(&out).unwrap().to_rgb8(),
    );
    assert_eq!(x.as_raw(), y.as_raw(), "pixels untouched");
    let none = meta::strip(&data, "image/jpeg", StripOptions::default()).unwrap();
    assert_eq!(
        meta::read_basic(&t.path().join("b.jpg"), "photo").orient,
        Some(6)
    );
    assert!(fg_core::meta::all_tags(&p).iter().any(|t| t.name == "Make"));
    assert!(img_parts::jpeg::Jpeg::from_bytes(none.into())
        .unwrap()
        .exif()
        .is_none());
}

#[test]
fn removing_a_folder_forgets_its_items_only() {
    let (_t, lib, photos) = setup();
    lib.scan_all(&|_| {}).unwrap();
    let f = lib.folders().unwrap();
    assert_eq!(f.len(), 1);
    lib.remove_folder(&f[0]).unwrap();
    assert_eq!(lib.count(&Filter::default()).unwrap(), 0);
    assert!(photos.join("2023/portrait.jpg").exists());
}

#[test]
fn a_folder_that_cant_be_read_doesnt_stop_the_scan() {
    let t = tempfile::tempdir().unwrap();
    let photos = t.path().join("photos");
    write_jpeg(&photos.join("a.jpg"), 8, 8, [10, 20, 30], None);
    write_jpeg(&photos.join("Camera/b.jpg"), 8, 8, [30, 20, 10], None);
    let gone = t.path().join("card");
    std::fs::create_dir_all(&gone).unwrap();
    let lib = Library::open(t.path().join("data")).unwrap();
    lib.add_folder(&gone.to_string_lossy()).unwrap();
    lib.add_folder(&photos.to_string_lossy()).unwrap();
    // A folder inside another one is scanned once, with it.
    lib.add_folder(&photos.join("Camera").to_string_lossy())
        .unwrap();
    std::fs::remove_dir(&gone).unwrap();
    let r = lib.scan_all(&|_| {}).unwrap();
    assert_eq!(r.seen, 2);
    assert_eq!(r.added, 2);
    assert_eq!(r.errors.len(), 1, "{:?}", r.errors);
    assert!(r.errors[0].contains("doesn't exist"), "{:?}", r.errors);
    // Adding a folder that isn't there says so in words.
    let e = lib
        .add_folder(&gone.to_string_lossy())
        .unwrap_err()
        .to_string();
    assert!(e.contains("doesn't exist"), "{e}");
}

#[test]
fn big_jpeg_previews_are_decoded_scaled_and_rotated() {
    let t = tempfile::tempdir().unwrap();
    let p = t.path().join("big.jpg");
    // Wider than tall, with "rotate 90°" in its EXIF: the preview must come out taller than wide.
    write_jpeg(
        &p,
        4000,
        3000,
        [120, 130, 140],
        Some(exif_block("2024:01:02 03:04:05", 1.0, 2.0, 6)),
    );
    let start = std::time::Instant::now();
    let img = fg_core::thumb::decode_at_least(&p, fg_core::thumb::SMALL).unwrap();
    let fast = start.elapsed();
    // 4000×3000 at 1/8 is 500×375: still at least 320 on both sides.
    assert_eq!((img.width(), img.height()), (375, 500));
    let full = fg_core::thumb::decode(&p).unwrap();
    assert_eq!((full.width(), full.height()), (3000, 4000));
    eprintln!("scaled decode took {fast:?}");
}

#[test]
fn index_paths_updates_only_what_changed() {
    let (t, lib, photos) = setup();
    lib.scan_all(&|_| {}).unwrap();
    let count = || {
        lib.list(&Filter::default())
            .unwrap()
            .iter()
            .filter(|i| !i.missing)
            .count()
    };
    assert_eq!(count(), 4);

    // A new photo, a whole new folder, a hidden one and one outside the library.
    write_jpeg(&photos.join("2025/new.jpg"), 32, 24, [10, 200, 10], None);
    write_jpeg(&photos.join("Trip/a.jpg"), 32, 24, [1, 2, 3], None);
    write_jpeg(&photos.join("Trip/b.jpg"), 32, 24, [4, 5, 6], None);
    write_jpeg(&photos.join(".hidden/also-skip.jpg"), 8, 8, [9, 9, 9], None);
    write_jpeg(&t.path().join("elsewhere/x.jpg"), 8, 8, [7, 7, 7], None);
    let (r, ids) = lib
        .index_paths(&[
            photos.join("2025/new.jpg"),
            photos.join("Trip"),
            photos.join("Trip/a.jpg"),
            photos.join(".hidden/also-skip.jpg"),
            t.path().join("elsewhere/x.jpg"),
            photos.join("notes.txt"),
        ])
        .unwrap();
    assert_eq!(r.added, 3, "{r:?}");
    assert_eq!(ids.len(), 1, "files given on their own come back by id");
    assert_eq!(lib.item(ids[0]).unwrap().name, "new.jpg");
    assert_eq!(count(), 7);

    // Same again: nothing to do.
    let (r, ids) = lib.index_paths(&[photos.join("2025/new.jpg")]).unwrap();
    assert_eq!((r.added, r.updated, ids.len()), (0, 0, 0));

    // Renamed: the same item at its new place, wherever the old name comes in the batch.
    std::fs::rename(photos.join("2025/new.jpg"), photos.join("2025/renamed.jpg")).unwrap();
    let (r, _) = lib
        .index_paths(&[photos.join("2025/new.jpg"), photos.join("2025/renamed.jpg")])
        .unwrap();
    assert_eq!((r.moved, r.added), (1, 0), "{r:?}");
    assert_eq!(count(), 7);

    // A folder deleted: everything in it is missing.
    std::fs::remove_dir_all(photos.join("Trip")).unwrap();
    let (r, _) = lib.index_paths(&[photos.join("Trip")]).unwrap();
    assert_eq!(r.missing, 2, "{r:?}");
    assert_eq!(count(), 5);

    // Deleted without saying which: check_missing finds it.
    std::fs::remove_file(photos.join("2025/renamed.jpg")).unwrap();
    assert_eq!(lib.check_missing().unwrap(), 1);
    assert_eq!(lib.check_missing().unwrap(), 0);
    assert_eq!(count(), 4);
}

#[test]
fn folders_browse_and_hide_with_their_subfolders() {
    let (_t, lib, _p) = setup();
    let root = lib.folders().unwrap()[0].clone();
    let sep = std::path::MAIN_SEPARATOR;
    write_jpeg(
        Path::new(&format!("{root}{sep}2024{sep}Trip{sep}sea.jpg")),
        16,
        16,
        [0, 90, 160],
        Some(exif_block("2024:07:01 10:00:00", 38.7, -9.1, 1)),
    );
    lib.scan_all(&|_| {}).unwrap();
    let all = |f: Filter| lib.count(&f).unwrap();
    assert_eq!(all(Filter::default()), 5);

    // The top lists the library folder with everything in it.
    let top = lib.browse_folders(None, false).unwrap();
    assert_eq!(top.folders.len(), 1);
    assert_eq!(
        (top.folders[0].path.as_str(), top.folders[0].count),
        (root.as_str(), 5)
    );
    // Inside: the subfolders by name, each with what's in it and below it.
    let page = lib.browse_folders(Some(&root), false).unwrap();
    assert!(page.parent.is_none());
    let names: Vec<_> = page.folders.iter().map(|f| f.name.as_str()).collect();
    assert_eq!(names, ["2023", "2024", "Screenshots"]);
    let y2024 = page.folders[1].clone();
    assert_eq!((y2024.count, y2024.here, y2024.folders), (3, 2, 1));
    let trip = lib.browse_folders(Some(&y2024.path), false).unwrap();
    assert_eq!(trip.parent.as_deref(), Some(root.as_str()));
    assert_eq!(trip.folders[0].name, "Trip");
    // Only the items right in a folder, not in its subfolders.
    let here = |p: &str| {
        all(Filter {
            folder: Some(p.into()),
            ..Default::default()
        })
    };
    assert_eq!(here(&y2024.path), 2);
    assert_eq!(here(&trip.folders[0].path), 1);
    assert_eq!(here(&root), 0);

    // Hiding 2024 hides Trip too, everywhere in the gallery.
    lib.hide_folder(&format!("{}{sep}", y2024.path)).unwrap();
    assert_eq!(
        lib.hidden_folders().unwrap(),
        std::slice::from_ref(&y2024.path)
    );
    assert_eq!(all(Filter::default()), 2);
    assert_eq!(
        all(Filter {
            q: Some("sea".into()),
            ..Default::default()
        }),
        0
    );
    assert_eq!(lib.stats().unwrap().items, 2);
    assert_eq!(lib.places(0.5).unwrap().len(), 1);
    assert_eq!(lib.duplicates().unwrap().len(), 0);
    // A folder whose name only starts the same isn't hidden.
    lib.hide_folder(&format!("{root}{sep}202")).unwrap();
    assert_eq!(all(Filter::default()), 2);
    lib.show_folder(&format!("{root}{sep}202")).unwrap();
    // Still there when browsing, marked hidden, and its photos open from there.
    let page = lib.browse_folders(Some(&root), false).unwrap();
    assert!(page.folders[1].hidden && !page.folders[0].hidden);
    let trip = lib.browse_folders(Some(&y2024.path), false).unwrap();
    assert_eq!(
        trip.folders[0].hidden_by.as_deref(),
        Some(y2024.path.as_str())
    );
    assert_eq!(here(&trip.folders[0].path), 1);
    // Backups and previews still see every item.
    assert_eq!(
        all(Filter {
            hidden_folders: true,
            ..Default::default()
        }),
        5
    );

    lib.show_folder(&y2024.path).unwrap();
    assert_eq!(all(Filter::default()), 5);
    assert!(lib.browse_folders(Some("/nowhere"), false).is_err());
}

/// Items straight in the catalog, without files: enough to test big libraries quickly.
fn fill_catalog(data: &Path, n: i64) {
    let db = rusqlite::Connection::open(data.join("catalog.db")).unwrap();
    db.execute(
        "WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x<?)
         INSERT INTO items(path,name,kind,mime,size,mtime,hash,taken,added)
         SELECT '/none/'||x||'.jpg', x||'.jpg', 'photo', 'image/jpeg', x, x, 'h'||x, x*86400, 0 FROM c",
        [n],
    )
    .unwrap();
}

#[test]
fn big_libraries_are_covered_to_the_oldest_photo() {
    let t = tempfile::tempdir().unwrap();
    let lib = Library::open(t.path()).unwrap();
    fill_catalog(t.path(), 7000);
    // The grid's short list has everything, newest first.
    let rows = lib.index(&Filter::default()).unwrap();
    assert_eq!(rows.len(), 7000);
    assert_eq!((rows[0].1, rows[6999].1), (7000 * 86400, 86400));
    // Previews are wanted for all of them, not only the newest 5000, a batch at a time.
    let mut done = std::collections::HashSet::new();
    let mut left = 0;
    loop {
        let batch = lib.without_thumbs(2000, &mut done, &|_, _| true).unwrap();
        if batch.is_empty() {
            break;
        }
        left += batch.len();
        done.extend(batch);
    }
    assert_eq!(left, 7000);
    // Asking for everything, as a backup does, gives everything.
    let all = lib
        .list(&Filter {
            limit: Some(1_000_000),
            ..Default::default()
        })
        .unwrap();
    assert_eq!(all.len(), 7000);
}

#[test]
fn index_flags_and_picking_by_id() {
    let (_t, lib, _p) = setup();
    lib.scan_all(&|_| {}).unwrap();
    let all = lib.list(&Filter::default()).unwrap();
    let ids: Vec<i64> = all.iter().map(|i| i.id).collect();
    let rows = lib.index(&Filter::default()).unwrap();
    assert_eq!(rows.iter().map(|r| r.0).collect::<Vec<_>>(), ids);
    lib.patch(
        &ids[..1],
        &ItemPatch {
            fav: Some(true),
            ..Default::default()
        },
    )
    .unwrap();
    assert_eq!(lib.index(&Filter::default()).unwrap()[0].4, 4);
    // Hidden items don't come back by id either, unless the hidden view is asked for.
    lib.patch(
        &ids[1..2],
        &ItemPatch {
            hidden: Some(true),
            ..Default::default()
        },
    )
    .unwrap();
    let pick = |view| {
        lib.list(&Filter {
            view,
            ids: Some(ids[..2].to_vec()),
            ..Default::default()
        })
        .unwrap()
        .iter()
        .map(|i| i.id)
        .collect::<Vec<_>>()
    };
    assert_eq!(pick(View::Library), ids[..1]);
    assert_eq!(pick(View::Hidden), ids[1..2]);
}

#[test]
fn a_scan_ends_with_every_content_hash() {
    let (_t, lib, photos) = setup();
    lib.scan_all(&|_| {}).unwrap();
    for i in lib.list(&Filter::default()).unwrap() {
        let want = fg_core::content_hash(Path::new(&i.path)).unwrap();
        assert_eq!(i.hash.as_deref(), Some(want.as_str()), "{}", i.name);
    }
    // Moved while nobody watched: still the same item, not a new one and a missing one.
    let id = |n: &str| {
        lib.list(&Filter::default())
            .unwrap()
            .iter()
            .find(|i| i.name == n)
            .map(|i| i.id)
    };
    let before = id("beach.jpg").unwrap();
    let from = lib.item(before).unwrap().path;
    std::fs::rename(from, photos.join("moved.jpg")).unwrap();
    let r = lib.scan_all(&|_| {}).unwrap();
    assert_eq!((r.added, r.moved, r.missing), (0, 1, 0), "{:?}", r.errors);
    assert_eq!(id("moved.jpg"), Some(before));
}

/// A minimal EXIF block holding `preview` as the stored small picture, and a rotation.
fn exif_with_preview(preview: &[u8], orient: u16) -> Vec<u8> {
    let mut b = b"MM\0*\0\0\0\x08".to_vec();
    let entry = |tag: u16, typ: u16, v: u32| {
        let mut e = [tag.to_be_bytes(), typ.to_be_bytes()].concat();
        e.extend(1u32.to_be_bytes());
        e.extend(v.to_be_bytes());
        e
    };
    // First directory at 8 (one entry), the preview's at 26 (three), then the picture at 68.
    b.extend(1u16.to_be_bytes());
    b.extend(entry(0x0112, 3, (orient as u32) << 16));
    b.extend(26u32.to_be_bytes());
    b.extend(3u16.to_be_bytes());
    b.extend(entry(0x0103, 3, 6 << 16));
    b.extend(entry(0x0201, 4, 68));
    b.extend(entry(0x0202, 4, preview.len() as u32));
    b.extend(0u32.to_be_bytes());
    assert_eq!(b.len(), 68);
    b.extend(preview);
    b
}

#[test]
fn the_cameras_own_preview_is_used_when_it_fits() {
    let t = tempfile::tempdir().unwrap();
    let small = |w, h| {
        let p = t.path().join("small.jpg");
        write_jpeg(&p, w, h, [250, 10, 10], None);
        std::fs::read(p).unwrap()
    };
    let photo = |name: &str, pre: Vec<u8>| {
        let p = t.path().join(name);
        write_jpeg(
            &p,
            1600,
            1200,
            [10, 10, 250],
            Some(exif_with_preview(&pre, 6)),
        );
        p
    };
    // Same shape: taken from the stored one (red), turned the way the photo is.
    let p = photo("good.jpg", small(512, 384));
    let img = fg_core::thumb::embedded_preview(&p).unwrap().to_rgb8();
    assert_eq!(img.dimensions(), (384, 512));
    assert!(img.get_pixel(100, 100)[0] > 200);
    // Too small, or another shape (black bars): the photo itself is read instead.
    assert!(fg_core::thumb::embedded_preview(&photo("tiny.jpg", small(160, 120))).is_none());
    assert!(fg_core::thumb::embedded_preview(&photo("bars.jpg", small(512, 288))).is_none());
}

#[test]
fn an_edit_drops_the_stored_preview_of_the_old_version() {
    let t = tempfile::tempdir().unwrap();
    let dir = t.path().join("p");
    let p = dir.join("a.jpg");
    write_jpeg(&t.path().join("s.jpg"), 512, 384, [250, 10, 10], None);
    let pre = std::fs::read(t.path().join("s.jpg")).unwrap();
    write_jpeg(
        &p,
        1600,
        1200,
        [10, 10, 250],
        Some(exif_with_preview(&pre, 1)),
    );
    assert!(fg_core::thumb::embedded_preview(&p).is_some());
    let lib = Library::open(t.path().join("data")).unwrap();
    lib.add_folder(dir.to_str().unwrap()).unwrap();
    lib.scan_all(&|_| {}).unwrap();
    let id = lib.list(&Filter::default()).unwrap()[0].id;
    write_jpeg(&t.path().join("e.jpg"), 1600, 1200, [10, 250, 10], None);
    let edited = std::fs::read(t.path().join("e.jpg")).unwrap();
    let copy = lib
        .save_copy(id, &edited, "image/jpeg", true, None)
        .unwrap();
    let c = lib.item(copy).unwrap();
    assert!(fg_core::thumb::embedded_preview(Path::new(&c.path)).is_none());
    let th = fg_core::thumb::get(&lib, &c, fg_core::thumb::SMALL).unwrap();
    assert!(image::open(th).unwrap().to_rgb8().get_pixel(50, 50)[1] > 200);
}
