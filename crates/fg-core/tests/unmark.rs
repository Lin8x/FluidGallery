//! Finding and removing a mark that sits still on a moving picture.

use fg_core::unmark::Mark;
use fg_core::video::{Look, Part};
use fg_core::Library;
use std::path::Path;
use std::process::Command;

fn has_ffmpeg() -> bool {
    Command::new("ffmpeg")
        .arg("-version")
        .output()
        .is_ok_and(|o| o.status.success())
}

/// White bars as lettering, near the bottom right of a 640×360 picture.
const BARS: &str = "drawbox=x=520:y=310:w=5:h=24:color=white:t=fill,drawbox=x=532:y=310:w=5:h=24:color=white:t=fill,drawbox=x=544:y=310:w=16:h=5:color=white:t=fill,drawbox=x=566:y=310:w=5:h=24:color=white:t=fill,drawbox=x=578:y=329:w=16:h=5:color=white:t=fill";

fn sample(to: &Path, scroll: bool, extra: &str) {
    let moving = if scroll {
        "scroll=h=0.013:v=0.007,"
    } else {
        ""
    };
    let ok = Command::new("ffmpeg")
        .args(["-v", "error", "-y", "-f", "lavfi", "-i"])
        .arg("mandelbrot=size=640x360:rate=25:end_pts=1:start_scale=0.8:end_scale=0.8")
        .arg("-vf")
        .arg(format!(
            "eq=brightness=-0.15:contrast=0.6,{moving}{BARS}{extra}"
        ))
        .args([
            "-t", "4", "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p",
        ])
        .arg(to)
        .status()
        .unwrap()
        .success();
    assert!(ok, "made the sample");
}

/// How much white there is where the bars were, 0 to 1, at a time of a video.
fn white(p: &Path, t: f64) -> f64 {
    let mut c = Command::new("ffmpeg");
    c.args(["-v", "error"]);
    if t > 0.0 {
        c.args(["-ss", &t.to_string()]);
    }
    let out = c
        .arg("-i")
        .arg(p)
        .args(["-frames:v", "1", "-vf", "crop=74:24:520:310"])
        .args(["-f", "rawvideo", "-pix_fmt", "gray", "-"])
        .output()
        .unwrap()
        .stdout;
    assert_eq!(out.len(), 74 * 24, "read a frame");
    out.iter().filter(|v| **v > 215).count() as f64 / out.len() as f64
}

#[test]
fn finds_and_removes_a_still_mark() {
    if !has_ffmpeg() {
        eprintln!("skipped: no FFmpeg");
        return;
    }
    let t = tempfile::tempdir().unwrap();
    let dir = t.path().join("videos");
    std::fs::create_dir_all(&dir).unwrap();
    sample(&dir.join("moving.mp4"), true, "");
    sample(&dir.join("still.mp4"), false, "");
    // Everything FFmpeg gives a meaning to in a filter, in the path of the mask.
    let data = if cfg!(windows) {
        "da'ta, [x];1"
    } else {
        "da'ta, [x];1:2\\3"
    };
    let lib = Library::open(t.path().join(data)).unwrap();
    lib.add_folder(dir.to_str().unwrap()).unwrap();
    lib.scan_all(&|_| {}).unwrap();
    let items = lib.list(&Default::default()).unwrap();
    let id = |n: &str| items.iter().find(|i| i.name == n).unwrap().id;
    let moving = id("moving.mp4");

    let f = lib.find_marks(moving).unwrap();
    assert!(!f.still);
    assert_eq!(f.boxes.len(), 1, "{:?}", f.boxes);
    let [x, y, w, h] = f.boxes[0];
    assert!(x < 520.0 / 640.0 && x + w > 594.0 / 640.0, "{:?}", f.boxes);
    assert!(y < 310.0 / 360.0 && y + h > 334.0 / 360.0, "{:?}", f.boxes);
    assert!(w < 0.25 && h < 0.2, "close around the mark: {:?}", f.boxes);

    // A camera that holds still gives nothing to go by, and says so.
    let f = lib.find_marks(id("still.mp4")).unwrap();
    assert!(f.still && f.boxes.is_empty(), "{f:?}");

    let src = dir.join("moving.mp4");
    let before = std::fs::read(&src).unwrap();
    assert!(white(&src, 1.0) > 0.2);
    let all = [Part {
        start: 0.0,
        end: 4.0,
    }];
    for whole in [false, true] {
        let mark = Mark {
            area: [x, y, w, h],
            whole,
            ..Default::default()
        };
        let look = Look {
            remove: vec![mark.clone()],
            ..Default::default()
        };
        let ids = lib
            .edit_video(moving, &all, false, false, None, &look)
            .unwrap();
        let out = lib.item(ids[0]).unwrap();
        assert_eq!((out.width, out.height), (Some(640), Some(360)));
        assert!(white(Path::new(&out.path), 1.0) < 0.02, "whole: {whole}");
        let jpg = lib.preview_marks(moving, &[mark], 1.0).unwrap();
        let p = t.path().join("preview.jpg");
        std::fs::write(&p, jpg).unwrap();
        assert!(white(&p, 0.0) < 0.02);
    }

    // A box in the corner has nothing beyond it to fill from; no odd colors may show up there.
    let corner = Mark {
        area: [0.7, 0.7, 0.3, 0.3],
        whole: true,
        ..Default::default()
    };
    let jpg = lib.preview_marks(moving, &[corner], 1.0).unwrap();
    let img = image::load_from_memory(&jpg).unwrap().to_rgb8();
    let (mut lo, mut hi) = ([255u8; 3], [0u8; 3]);
    for (x, y, p) in img.enumerate_pixels() {
        // Around the box and inside it.
        let ring = (420..640).contains(&x) && (230..360).contains(&y);
        let inside = x >= 450 && y >= 254;
        for c in 0..3 {
            if ring && !inside {
                lo[c] = lo[c].min(p[c]);
                hi[c] = hi[c].max(p[c]);
            }
        }
    }
    for (x, y, p) in img.enumerate_pixels() {
        if x >= 450 && y >= 254 {
            for c in 0..3 {
                assert!(
                    p[c] as i32 >= lo[c] as i32 - 25 && p[c] as i32 <= hi[c] as i32 + 25,
                    "{p:?} at {x},{y} is outside {lo:?} to {hi:?}"
                );
            }
        }
    }

    // Only from 1 s to 2 s of the original, in a part that starts at 0.5 s and runs at 2×.
    let look = Look {
        speed: 2.0,
        remove: vec![Mark {
            area: [x, y, w, h],
            whole: true,
            from: Some(1.0),
            to: Some(2.0),
        }],
        ..Default::default()
    };
    let part = [Part {
        start: 0.5,
        end: 3.5,
    }];
    let ids = lib
        .edit_video(moving, &part, false, false, None, &look)
        .unwrap();
    let out = lib.item(ids[0]).unwrap().path;
    for (at, gone) in [(0.12, false), (0.5, true), (1.1, false)] {
        assert_eq!(white(Path::new(&out), at) < 0.02, gone, "at {at}");
    }
    assert!(!lib.item(ids[0]).unwrap().hidden);
    let hide = fg_core::ItemPatch {
        hidden: Some(true),
        ..Default::default()
    };
    lib.patch(&[moving], &hide).unwrap();
    let ids = lib
        .edit_video(moving, &part, false, false, None, &look)
        .unwrap();
    assert!(
        lib.item(ids[0]).unwrap().hidden,
        "hidden, like the original"
    );
    assert_eq!(std::fs::read(&src).unwrap(), before, "original unchanged");
    let left = std::fs::read_dir(t.path().join(data).join("tmp")).unwrap();
    assert_eq!(left.count(), 0, "masks are cleaned up");

    for area in [
        [0.9, 0.0, 0.5, 0.1],
        [0.0, 0.0, 1.0, 1.0],
        [f64::NAN, 0.0, 0.1, 0.1],
    ] {
        let mark = Mark {
            area,
            ..Default::default()
        };
        assert!(lib.preview_marks(moving, &[mark], 0.0).is_err());
    }
}
