use fg_core::video::Part;
use fg_core::Library;
use std::process::Command;

fn has_ffmpeg() -> bool {
    Command::new("ffmpeg")
        .arg("-version")
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

#[test]
fn cut_join_split_and_exact() {
    if !has_ffmpeg() {
        eprintln!("skipped: no FFmpeg");
        return;
    }
    let t = tempfile::tempdir().unwrap();
    let dir = t.path().join("videos");
    std::fs::create_dir_all(&dir).unwrap();
    let src = dir.join("clip.mp4");
    let ok = Command::new("ffmpeg")
        .args([
            "-v",
            "error",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=160x120:rate=25",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440",
        ])
        .args([
            "-t",
            "6",
            "-c:v",
            "libx264",
            "-g",
            "25",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-shortest",
        ])
        .arg(&src)
        .status()
        .unwrap()
        .success();
    assert!(ok);
    let before = std::fs::read(&src).unwrap();
    let lib = Library::open(t.path().join("data")).unwrap();
    lib.add_folder(dir.to_str().unwrap()).unwrap();
    lib.scan_all(&|_| {}).unwrap();
    let id = lib.list(&Default::default()).unwrap()[0].id;
    let taken = lib.item(id).unwrap().taken;

    // Cut the middle out: 0–2 and 4–6 joined, about 4 s.
    let parts = [
        Part {
            start: 0.0,
            end: 2.0,
        },
        Part {
            start: 4.0,
            end: 6.0,
        },
    ];
    let ids = lib.cut_video(id, &parts, false, false, None).unwrap();
    assert_eq!(ids.len(), 1);
    let joined = lib.item(ids[0]).unwrap();
    assert_eq!(joined.name, "clip (edited).mp4");
    let d = joined.duration.unwrap();
    assert!((3.5..4.6).contains(&d), "{d}");
    assert_eq!(joined.taken, taken);

    // Split into two files.
    let ids = lib.cut_video(id, &parts, true, false, None).unwrap();
    let names: Vec<String> = ids.iter().map(|i| lib.item(*i).unwrap().name).collect();
    assert_eq!(names, ["clip (part 1).mp4", "clip (part 2).mp4"]);

    // Exact trim re-encodes to the frame.
    let ids = lib
        .cut_video(
            id,
            &[Part {
                start: 1.3,
                end: 2.5,
            }],
            false,
            true,
            None,
        )
        .unwrap();
    let d = lib.item(ids[0]).unwrap().duration.unwrap();
    assert!((1.1..1.35).contains(&d), "{d}");

    // Bad parts are refused; the original is untouched.
    assert!(lib.cut_video(id, &[], false, false, None).is_err());
    assert!(lib
        .cut_video(
            id,
            &[Part {
                start: 3.0,
                end: 2.0
            }],
            false,
            false,
            None
        )
        .is_err());
    assert!(lib
        .cut_video(
            id,
            &[
                Part {
                    start: 0.0,
                    end: 3.0
                },
                Part {
                    start: 2.0,
                    end: 4.0
                }
            ],
            false,
            false,
            None
        )
        .is_err());
    assert_eq!(std::fs::read(&src).unwrap(), before);
}

#[test]
fn speed_crop_text_music_and_formats() {
    if !has_ffmpeg() {
        eprintln!("skipped: no FFmpeg");
        return;
    }
    use fg_core::video::Look;
    let t = tempfile::tempdir().unwrap();
    let dir = t.path().join("videos");
    std::fs::create_dir_all(&dir).unwrap();
    let src = dir.join("clip.mp4");
    let ff = |args: &[&str], out: &std::path::Path| {
        assert!(Command::new("ffmpeg")
            .args(["-v", "error", "-y"])
            .args(args)
            .arg(out)
            .status()
            .unwrap()
            .success())
    };
    ff(
        &[
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=160x120:rate=25",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440",
            "-t",
            "4",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-shortest",
        ],
        &src,
    );
    let music = t.path().join("m.wav");
    ff(
        &["-f", "lavfi", "-i", "sine=frequency=880", "-t", "1"],
        &music,
    );
    let lib = Library::open(t.path().join("data")).unwrap();
    lib.add_folder(dir.to_str().unwrap()).unwrap();
    lib.scan_all(&|_| {}).unwrap();
    let id = lib.list(&Default::default()).unwrap()[0].id;
    let all = [Part {
        start: 0.0,
        end: 4.0,
    }];

    // Twice as fast, cropped to the left half, in black and white: about 2 s at 80x120.
    let look = Look {
        speed: 2.0,
        crop: Some([0.0, 0.0, 0.5, 1.0]),
        filter: "bw".into(),
        stabilize: true,
        ..Default::default()
    };
    let ids = lib.edit_video(id, &all, false, false, None, &look).unwrap();
    let it = lib.item(ids[0]).unwrap();
    assert!(
        (1.8..2.3).contains(&it.duration.unwrap()),
        "{:?}",
        it.duration
    );
    assert_eq!((it.width, it.height), (Some(80), Some(120)));

    // Text over the first second, music under the sound, smaller, as WebM.
    let mut png = std::io::Cursor::new(Vec::new());
    image::RgbaImage::from_pixel(10, 10, image::Rgba([255, 0, 0, 128]))
        .write_to(&mut png, image::ImageFormat::Png)
        .unwrap();
    let overlay = lib.stage_upload("overlay", &png.into_inner()).unwrap();
    let mu = lib
        .stage_upload("music", &std::fs::read(&music).unwrap())
        .unwrap();
    let look = Look {
        overlay: Some(overlay.clone()),
        overlay_to: Some(1.0),
        music: Some(mu.clone()),
        music_volume: Some(0.5),
        height: 60,
        format: "webm".into(),
        zoom: true,
        ..Default::default()
    };
    let parts = [
        Part {
            start: 0.0,
            end: 1.0,
        },
        Part {
            start: 2.0,
            end: 4.0,
        },
    ];
    let ids = lib
        .edit_video(id, &parts, false, false, None, &look)
        .unwrap();
    let it = lib.item(ids[0]).unwrap();
    assert_eq!(it.name, "clip (edited).webm");
    // WebM details come from FFmpeg here; the scanner reads MP4 and MOV.
    let info = Command::new("ffmpeg")
        .args(["-hide_banner", "-i", &it.path])
        .output()
        .unwrap();
    let info = String::from_utf8_lossy(&info.stderr);
    assert!(
        info.contains("vp9") && info.contains("80x60") && info.contains("opus"),
        "{info}"
    );
    assert!(
        info.contains("Duration: 00:00:03") || info.contains("Duration: 00:00:02.9"),
        "{info}"
    );
    // Uploads are used once.
    assert!(lib.edit_video(id, &all, false, false, None, &look).is_err());

    // GIF, muted.
    let look = Look {
        format: "gif".into(),
        volume: Some(0.0),
        ..Default::default()
    };
    let ids = lib.edit_video(id, &all, false, false, None, &look).unwrap();
    assert_eq!(lib.item(ids[0]).unwrap().name, "clip (trimmed).gif");

    // Out-of-range settings are refused.
    for bad in [
        Look {
            speed: 9.0,
            ..Default::default()
        },
        Look {
            crop: Some([0.8, 0.0, 0.5, 1.0]),
            ..Default::default()
        },
        Look {
            filter: "nope".into(),
            ..Default::default()
        },
        Look {
            music: Some("../../etc/passwd".into()),
            ..Default::default()
        },
    ] {
        assert!(lib.edit_video(id, &all, false, false, None, &bad).is_err());
    }
    assert!(lib.stage_upload("overlay", b"not a png").is_err());
}

#[test]
fn videos_lose_their_details_without_ffmpeg() {
    if !has_ffmpeg() {
        eprintln!("skipped: no FFmpeg to make the sample");
        return;
    }
    let t = tempfile::tempdir().unwrap();
    // MOV keeps the place in udta/©xyz (what phones write); MP4 here in meta/keys.
    for (ext, flags) in [
        ("mov", "+faststart"),
        ("mp4", "+faststart+use_metadata_tags"),
    ] {
        let src = t.path().join(format!("phone.{ext}"));
        let ok = Command::new("ffmpeg")
            .args([
                "-v",
                "error",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "testsrc=size=64x48:rate=10:duration=1",
            ])
            .args([
                "-metadata",
                "location=+37.3349-122.0090/",
                "-metadata",
                "creation_time=2024-06-21T18:04:11Z",
            ])
            .args(["-metadata", "make=Phone Maker", "-movflags", flags])
            .arg(&src)
            .status()
            .unwrap()
            .success();
        assert!(ok, "made the sample");
        let before = fg_core::meta::read_basic(&src, "video");
        assert!(
            before.taken.is_some()
                && String::from_utf8_lossy(&std::fs::read(&src).unwrap()).contains("37.3349"),
            "the sample has a place and a date"
        );
        let data = std::fs::read(&src).unwrap();
        let mime = fg_core::meta::kind_of(&src).unwrap().1;
        let out = fg_core::meta::strip(&data, mime, fg_core::meta::StripOptions::SAFE).unwrap();
        assert_eq!(out.len(), data.len(), "same size: nothing moved");
        let dst = t.path().join(format!("clean.{ext}"));
        std::fs::write(&dst, &out).unwrap();
        let after = fg_core::meta::read_basic(&dst, "video");
        assert_eq!((after.lat, after.taken), (None, None));
        assert_eq!((after.width, after.height), (Some(64), Some(48)));
        assert!(!String::from_utf8_lossy(&out).contains("37.3349"));
        assert!(!String::from_utf8_lossy(&out).contains("Phone Maker"));
        let probe = Command::new("ffmpeg")
            .args(["-v", "error", "-i"])
            .arg(&dst)
            .args(["-f", "null", "-"])
            .output()
            .unwrap();
        assert!(
            probe.status.success() && probe.stderr.is_empty(),
            "still plays: {}",
            String::from_utf8_lossy(&probe.stderr)
        );
    }
    assert!(fg_core::meta::strip_mp4(b"not a video at all").is_none());
}

/// Only making a whole video smaller skips the cutting pass; a phone video stored sideways
/// still has to come out upright.
#[test]
fn whole_video_changes_keep_length_and_rotation() {
    if !has_ffmpeg() {
        eprintln!("skipped: no FFmpeg");
        return;
    }
    use fg_core::video::Look;
    let t = tempfile::tempdir().unwrap();
    let dir = t.path().join("videos");
    std::fs::create_dir_all(&dir).unwrap();
    let ff = |args: &[&str], out: &std::path::Path| {
        assert!(Command::new("ffmpeg")
            .args(["-v", "error", "-y"])
            .args(args)
            .arg(out)
            .status()
            .unwrap()
            .success())
    };
    let flat = dir.join("flat.mp4");
    let src = "testsrc2=size=320x240:rate=25:duration=3";
    let enc = ["-c:v", "libx264", "-pix_fmt", "yuv420p"];
    ff(&[&["-f", "lavfi", "-i", src][..], &enc[..]].concat(), &flat);
    let flat_s = flat.to_str().unwrap().to_string();
    ff(
        &["-display_rotation", "90", "-i", &flat_s, "-c", "copy"],
        &dir.join("turned.mp4"),
    );
    let lib = Library::open(t.path().join("data")).unwrap();
    lib.add_folder(dir.to_str().unwrap()).unwrap();
    lib.scan_all(&|_| {}).unwrap();
    let look = Look {
        height: 120,
        ..Default::default()
    };
    for it in lib.list(&Default::default()).unwrap() {
        let whole = [Part {
            start: 0.0,
            end: it.duration.unwrap(),
        }];
        let ids = lib
            .edit_video(it.id, &whole, false, false, None, &look)
            .unwrap();
        let made = lib.item(ids[0]).unwrap();
        let d = made.duration.unwrap();
        assert!((2.8..3.2).contains(&d), "{}: {d}", it.name);
        let size = (made.width.unwrap(), made.height.unwrap());
        let want = if it.name == "turned.mp4" {
            (90, 120)
        } else {
            (160, 120)
        };
        assert_eq!(size, want, "{}", it.name);
        assert_eq!(lib.take_written().unwrap(), [made.path]);
    }
}
