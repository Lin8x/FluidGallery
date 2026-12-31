//! macOS icon files are photos too: desktops ask an image viewer to open them.

use fg_core::{thumb, Library};

#[test]
fn opens_a_mac_icon() {
    let dir = tempfile::tempdir().unwrap();
    // Red in the middle, see-through (over black) around it, in two sizes.
    let mut family = icns::IconFamily::new();
    for n in [16u32, 128] {
        let mut px = Vec::new();
        for y in 0..n {
            for x in 0..n {
                let inside = (n / 4..n * 3 / 4).contains(&x) && (n / 4..n * 3 / 4).contains(&y);
                px.extend(if inside { [255, 0, 0, 255] } else { [0; 4] });
            }
        }
        let img = icns::Image::from_data(icns::PixelFormat::RGBA, n, n, px).unwrap();
        family.add_icon(&img).unwrap();
    }
    let file = dir.path().join("App.icns");
    family.write(std::fs::File::create(&file).unwrap()).unwrap();

    let lib = Library::open(dir.path().join("data")).unwrap();
    let id = lib.open_file(&file).unwrap();
    let it = lib.item(id).unwrap();
    assert_eq!(it.mime, "image/x-icns");
    assert_eq!((it.width, it.height), (Some(128), Some(128)));
    let small = image::load_from_memory(&thumb::bytes(&lib, &it, thumb::SMALL).unwrap()).unwrap();
    let small = small.to_rgb8();
    let near = |p: &image::Rgb<u8>, w: [u8; 3]| (0..3).all(|c| p[c].abs_diff(w[c]) < 12);
    assert!(near(small.get_pixel(64, 64), [255, 0, 0]));
    assert!(near(small.get_pixel(2, 2), [255, 255, 255]));

    // Not an icon after all: an error, not a crash.
    let bad = dir.path().join("bad.icns");
    std::fs::write(&bad, b"icns\0\0\0\x40nope").unwrap();
    assert!(thumb::decode(&bad).is_err());
}
