//! Removing a watermark or logo from a video with FFmpeg's `removelogo`, which fills marked
//! pixels from the ones around them.
//!
//! A mark that sits still while the picture moves gives itself away: in the middle value
//! ("median") of many frames the scene blurs together and the mark stays sharp. That finds
//! marks ([`Library::find_marks`]) and, inside a box, tells the lettering from the picture, so
//! only the lettering is filled and as little of the picture as possible is made up.

use crate::thumb::{ffmpeg_available, ffmpeg_bin};
use crate::video::{run, Part};
use crate::{Error, Library, Result};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};

/// Something to remove from a video.
#[derive(Debug, Clone, Default, PartialEq, serde::Deserialize, serde::Serialize)]
#[serde(default)]
pub struct Mark {
    /// Fractions of the frame: x, y, width, height.
    pub area: [f64; 4],
    /// Fill the whole box instead of only the lettering found in it.
    pub whole: bool,
    /// When it shows, in seconds of the original. None is from the start, or to the end.
    pub from: Option<f64>,
    pub to: Option<f64>,
}

/// What [`Library::find_marks`] found.
#[derive(Debug, Default)]
pub struct Found {
    /// Fractions of the frame: x, y, width, height.
    pub boxes: Vec<[f64; 4]>,
    /// The camera holds still, so a mark can't be told from the scene.
    pub still: bool,
}

/// A picture the size of the video, white where it should be filled.
///
/// `removelogo` can't fill what touches the edge of the frame: there's nothing beyond it to
/// fill from. So the frame is first made larger on those sides with its own mirror image, and
/// cut back afterwards.
#[derive(Debug)]
pub struct Mask {
    path: PathBuf,
    size: (usize, usize),
    /// Mirrored pixels added on the left, top, right and bottom.
    edge: [usize; 4],
    from: Option<f64>,
    to: Option<f64>,
}

pub(crate) fn check(marks: &[Mark]) -> Result<()> {
    let bad = |m: &str| Err(Error::Invalid(m.into()));
    if marks.len() > 20 {
        return bad("that's too many marks to remove at once");
    }
    for m in marks {
        let [x, y, w, h] = m.area;
        let ok = m
            .area
            .iter()
            .all(|v| v.is_finite() && (0.0..=1.0).contains(v))
            && w >= 0.002
            && h >= 0.002
            && x + w <= 1.001
            && y + h <= 1.001;
        if !ok {
            return bad("a mark is outside the video");
        }
        // Filling uses what's around the box, so some of the picture has to be left.
        if w * h > 0.4 {
            return bad("that box is too large to fill; draw it closer around the mark");
        }
        if [m.from, m.to].into_iter().flatten().any(|t| !t.is_finite())
            || m.from >= m.to && m.to.is_some()
        {
            return bad("a mark ends before it starts");
        }
    }
    Ok(())
}

/// The `removelogo` steps. With `part`, times count from the start of that part.
pub(crate) fn filters(masks: &[Mask], part: Option<Part>) -> Vec<String> {
    let mut out = Vec::new();
    for m in masks {
        let mut f = format!("removelogo=f={}", escape(&m.path));
        let [l, t, r, b] = m.edge;
        let (w, h) = m.size;
        if let Some(p) = part {
            let (from, to) = (m.from.unwrap_or(0.0), m.to.unwrap_or(1e9));
            if to <= p.start || from >= p.end {
                continue;
            }
            if m.from.is_some() || m.to.is_some() {
                f += &format!(
                    ":enable='between(t,{:.3},{:.3})'",
                    (from - p.start).max(0.0),
                    to - p.start
                );
            }
        }
        if m.edge == [0; 4] {
            out.push(f);
            continue;
        }
        out.push(format!("pad={}:{}:{l}:{t}", w + l + r, h + t + b));
        out.push(format!(
            "fillborders={l}:{r}:{t}:{b}:mode=mirror,{f},crop={w}:{h}:{l}:{t}"
        ));
    }
    out
}

/// A path as a filter option: escaped once for the option and once for the filter chain.
fn escape(p: &Path) -> String {
    let twice = |s: &str, special: &str| -> String {
        s.chars()
            .flat_map(|c| special.contains(c).then_some('\\').into_iter().chain([c]))
            .collect()
    };
    let s = p.to_string_lossy();
    let s = if cfg!(windows) {
        s.replace('\\', "/")
    } else {
        s.to_string()
    };
    twice(&twice(&s, "\\':"), "\\'[],;")
}

/// An RGB picture.
struct Rgb {
    w: usize,
    h: usize,
    px: Vec<u8>,
}

fn ppm(d: &[u8]) -> Option<Rgb> {
    // "P6", width, height and 255, each followed by one white space.
    let mut at = 0;
    let mut word = || {
        let s = at;
        while at < d.len() && !d[at].is_ascii_whitespace() {
            at += 1;
        }
        let w = std::str::from_utf8(&d[s..at]).ok();
        at += 1;
        w
    };
    if word()? != "P6" {
        return None;
    }
    let (w, h) = (word()?.parse().ok()?, word()?.parse().ok()?);
    if word()? != "255" {
        return None;
    }
    let px = d.get(at..at + w * h * 3)?.to_vec();
    Some(Rgb { w, h, px })
}

/// The frame at `t`, no wider or higher than `max` when given.
fn frame(src: &Path, t: f64, max: Option<u32>) -> Option<Rgb> {
    let mut c = Command::new(ffmpeg_bin());
    c.args(["-v", "error", "-nostdin", "-ss"])
        .arg(format!("{t:.3}"))
        .arg("-i")
        .arg(src)
        .args(["-map", "0:v:0", "-frames:v", "1"]);
    if let Some(m) = max {
        c.arg("-vf").arg(format!(
            "scale='min({m},iw)':'min({m},ih)':force_original_aspect_ratio=decrease"
        ));
    }
    let out = c
        .args(["-c:v", "ppm", "-pix_fmt", "rgb24", "-f", "image2pipe", "-"])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    ppm(&out.stdout)
}

const SAMPLES: usize = 24;
const SMALL: u32 = 720;

/// Frames spread over a stretch of the video.
fn frames(src: &Path, from: f64, to: f64) -> Result<Vec<Rgb>> {
    let next = std::sync::atomic::AtomicUsize::new(0);
    let got = Mutex::new(Vec::new());
    std::thread::scope(|s| {
        for _ in 0..4 {
            s.spawn(|| loop {
                let i = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                if i >= SAMPLES {
                    return;
                }
                let t = from + (to - from) * (i as f64 + 0.5) / SAMPLES as f64;
                if let Some(f) = frame(src, t, Some(SMALL)) {
                    got.lock().unwrap().push(f);
                }
            });
        }
    });
    let mut v = got.into_inner().unwrap();
    let size = v.first().map(|f| (f.w, f.h));
    v.retain(|f| Some((f.w, f.h)) == size);
    if v.is_empty() {
        return Err(Error::Invalid("FFmpeg couldn't read this video".into()));
    }
    Ok(v)
}

fn median(fs: &[Rgb]) -> Rgb {
    let mut v = vec![0u8; fs.len()];
    let px = (0..fs[0].px.len())
        .map(|i| {
            for (a, f) in v.iter_mut().zip(fs) {
                *a = f.px[i];
            }
            let mid = v.len() / 2;
            *v.select_nth_unstable(mid).1
        })
        .collect();
    Rgb {
        w: fs[0].w,
        h: fs[0].h,
        px,
    }
}

type Key = (PathBuf, u64, u64);

/// The median of a stretch. The last few are kept, so previews of the same video are quick.
fn still(src: &Path, from: f64, to: f64) -> Result<Arc<Rgb>> {
    static KEPT: Mutex<Vec<(Key, Arc<Rgb>)>> = Mutex::new(Vec::new());
    let key = (src.to_path_buf(), from.to_bits(), to.to_bits());
    if let Some((_, m)) = KEPT.lock().unwrap().iter().find(|(k, _)| *k == key) {
        return Ok(m.clone());
    }
    let m = Arc::new(median(&frames(src, from, to)?));
    let mut kept = KEPT.lock().unwrap();
    if kept.len() >= 4 {
        kept.remove(0);
    }
    kept.push((key, m.clone()));
    Ok(m)
}

fn grow(m: &[bool], w: usize, h: usize, r: usize) -> Vec<bool> {
    let pass = |src: &[bool], n: usize, count: usize, step: usize, stride: usize| {
        let mut o = src.to_vec();
        for j in 0..count {
            let mut left = 0;
            for i in 0..n {
                let p = j * stride + i * step;
                left = if src[p] { r + 1 } else { left };
                o[p] |= left > 0;
                left = left.saturating_sub(1);
            }
            left = 0;
            for i in (0..n).rev() {
                let p = j * stride + i * step;
                left = if src[p] { r + 1 } else { left };
                o[p] |= left > 0;
                left = left.saturating_sub(1);
            }
        }
        o
    };
    pass(&pass(m, w, h, 1, w), h, w, w, 1)
}

/// Pixel box of a mark on a w×h frame: x, y, right, bottom.
fn pixels(m: &Mark, w: usize, h: usize) -> [usize; 4] {
    let [x, y, bw, bh] = m.area;
    let at = |v: f64, n: usize| ((v * n as f64).round() as usize).min(n);
    let (x0, y0) = (at(x, w).min(w - 1), at(y, h).min(h - 1));
    [x0, y0, at(x + bw, w).max(x0 + 1), at(y + bh, h).max(y0 + 1)]
}

/// The lettering inside a box: what differs from a smooth fill between the box's edges, more
/// than the picture around the box does. None when it doesn't stand out.
fn strokes(img: &Rgb, b: [usize; 4]) -> Option<Vec<bool>> {
    let [x0, y0, x1, y1] = b;
    let (w, h) = (img.w, img.h);
    let at = |x: usize, y: usize, c: usize| img.px[(y * w + x) * 3 + c] as f32;
    let (bw, bh) = (x1 - x0, y1 - y0);
    // Fill the box from its rim, starting from a blend of the four sides.
    let (l, r) = (x0.saturating_sub(1), x1.min(w - 1));
    let (t, u) = (y0.saturating_sub(1), y1.min(h - 1));
    let (gw, gh) = (r - l + 1, u - t + 1);
    if gw < 3 || gh < 3 {
        return None;
    }
    let known = |gx: usize, gy: usize| {
        let (x, y) = (l + gx, t + gy);
        !(x0..x1).contains(&x) || !(y0..y1).contains(&y)
    };
    let mut fill = vec![[0f32; 3]; gw * gh];
    for gy in 0..gh {
        for gx in 0..gw {
            for (c, v) in fill[gy * gw + gx].iter_mut().enumerate() {
                if known(gx, gy) {
                    *v = at(l + gx, t + gy, c);
                    continue;
                }
                // Only sides that lie outside the box count; at the frame's edge there's none.
                let (mut s, mut n) = (0.0, 0.0);
                for (kx, ky, d) in [
                    (0, gy, gx),
                    (gw - 1, gy, gw - 1 - gx),
                    (gx, 0, gy),
                    (gx, gh - 1, gh - 1 - gy),
                ] {
                    if known(kx, ky) {
                        let k = 1.0 / d.max(1) as f32;
                        s += at(l + kx, t + ky, c) * k;
                        n += k;
                    }
                }
                *v = if n > 0.0 { s / n } else { 0.0 };
            }
        }
    }
    let off = |x: usize, y: usize| {
        let f = fill[(y - t) * gw + x - l];
        (0..3).fold(0f32, |m, c| m.max((at(x, y, c) - f[c]).abs()))
    };
    // How rough the picture itself is next to the box.
    let pad = bh.max(8);
    let mut rough = Vec::new();
    for y in y0.saturating_sub(pad)..(y1 + pad).min(h) {
        for x in x0.saturating_sub(pad)..(x1 + pad).min(w) {
            let d = (bh / 4).max(2);
            if (x0..x1).contains(&x) && (y0..y1).contains(&y) || x < d || x + d >= w {
                continue;
            }
            let mean = |c| (at(x - d, y, c) + at(x + d, y, c)) / 2.0;
            rough.push((0..3).fold(0f32, |m, c| m.max((at(x, y, c) - mean(c)).abs())));
        }
    }
    rough.sort_by(f32::total_cmp);
    let noise = rough.get(rough.len() * 19 / 20).copied().unwrap_or(0.0);
    let hi = (noise * 1.5).max(10.0);
    let mut m = vec![false; w * h];
    let mut n = 0;
    for y in y0..y1 {
        for x in x0..x1 {
            if off(x, y) > hi {
                m[y * w + x] = true;
                n += 1;
            }
        }
    }
    let share = n as f64 / (bw * bh) as f64;
    // Anti-aliased edges, shadows and compression smear around the strokes.
    (0.01..0.6)
        .contains(&share)
        .then(|| grow(&m, w, h, (bh / 14).max(2)))
}

/// Draws the masks for `marks` into `dir`, one for each time range.
pub(crate) fn masks(
    src: &Path,
    duration: Option<f64>,
    marks: &[Mark],
    dir: &Path,
) -> Result<Vec<Mask>> {
    let mut out: Vec<Mask> = Vec::new();
    let mut left: Vec<&Mark> = marks.iter().collect();
    if left.is_empty() {
        return Ok(out);
    }
    let dur = duration.filter(|d| *d > 0.0).unwrap_or(1.0);
    // The size after rotation, which is what the filters see.
    let full = frame(src, dur / 2.0, None)
        .or_else(|| frame(src, 0.0, None))
        .ok_or_else(|| Error::Invalid("FFmpeg couldn't read this video".into()))?;
    let (w, h) = (full.w, full.h);
    while let Some(first) = left.first().copied() {
        let same: Vec<&Mark>;
        (same, left) = left
            .into_iter()
            .partition(|m| m.from == first.from && m.to == first.to);
        let mut img = image::GrayImage::new(w as u32, h as u32);
        let mut edge = [0; 4];
        for m in same {
            let small = if m.whole {
                None
            } else {
                let from = m.from.unwrap_or(0.0).clamp(0.0, dur);
                let s = still(src, from, m.to.unwrap_or(dur).clamp(from, dur))?;
                strokes(&s, pixels(m, s.w, s.h)).map(|k| (k, s.w, s.h))
            };
            let [x0, y0, x1, y1] = pixels(m, w, h);
            for (side, gap, deep, most) in [
                (0, x0, x1, w),
                (1, y0, y1, h),
                (2, w - x1, w - x0, w),
                (3, h - y1, h - y0, h),
            ] {
                if gap < 8 {
                    edge[side] = edge[side].max((deep + 16).min(most) / 2 * 2);
                }
            }
            for y in y0..y1 {
                for x in x0..x1 {
                    let on = small
                        .as_ref()
                        .is_none_or(|(k, sw, sh)| k[(y * sh / h) * sw + x * sw / w]);
                    if on {
                        img.put_pixel(x as u32, y as u32, image::Luma([255]));
                    }
                }
            }
        }
        if edge != [0; 4] {
            let [l, t, r, b] = edge;
            let back = |v: usize, before: usize, n: usize| match v {
                v if v < before => before - 1 - v,
                v if v < before + n => v - before,
                v => 2 * n + before - 1 - v,
            };
            img = image::GrayImage::from_fn((w + l + r) as u32, (h + t + b) as u32, |x, y| {
                *img.get_pixel(back(x as usize, l, w) as u32, back(y as usize, t, h) as u32)
            });
        }
        let path = dir.join(format!("mask-{}.png", out.len()));
        img.save_with_format(&path, image::ImageFormat::Png)
            .map_err(|e| Error::Invalid(e.to_string()))?;
        out.push(Mask {
            path,
            size: (w, h),
            edge,
            from: first.from,
            to: first.to,
        });
    }
    Ok(out)
}

/// Edges that stay put over all the frames, grouped into boxes.
fn find(fs: &[Rgb]) -> Found {
    let (w, h, n) = (fs[0].w, fs[0].h, fs.len());
    if n < 6 || w < 32 || h < 32 {
        return Found::default();
    }
    let luma: Vec<Vec<i32>> = fs
        .iter()
        .map(|f| {
            f.px.as_chunks::<3>()
                .0
                .iter()
                .map(|p| (p[0] as i32 * 77 + p[1] as i32 * 150 + p[2] as i32 * 29) >> 8)
                .collect()
        })
        .collect();
    const EDGE: i32 = 14;
    let mut on = vec![false; w * h];
    let (mut stay, mut usual) = (0usize, 0usize);
    let (mut gx, mut gy) = (vec![0i32; n], vec![0i32; n]);
    for y in 1..h - 1 {
        for x in 1..w - 1 {
            let i = y * w + x;
            for k in 0..n {
                gx[k] = luma[k][i + 1] - luma[k][i - 1];
                gy[k] = luma[k][i + w] - luma[k][i - w];
                usual += (gx[k].abs() + gy[k].abs() > EDGE) as usize;
            }
            let mx = *gx.select_nth_unstable(n / 2).1;
            let my = *gy.select_nth_unstable(n / 2).1;
            if mx.abs() + my.abs() <= EDGE {
                continue;
            }
            // The same edge has to be there in nearly every frame, not just on average.
            let there = luma
                .iter()
                .filter(|l| {
                    let (a, b) = (l[i + 1] - l[i - 1], l[i + w] - l[i - w]);
                    (a * mx + b * my) * 3 > mx * mx + my * my
                })
                .count();
            if there * 5 >= n * 4 {
                on[i] = true;
                stay += 1;
            }
        }
    }
    // Most edges staying put means the camera does too.
    if stay * n > usual / 2 && stay > w * h / 200 {
        return Found {
            still: true,
            ..Default::default()
        };
    }
    let join = (w.max(h) / 60).max(3);
    let wide = grow(&on, w, h, join);
    let mut seen = vec![false; w * h];
    let mut boxes = Vec::new();
    for i in 0..w * h {
        if !wide[i] || seen[i] {
            continue;
        }
        let mut st = vec![i];
        seen[i] = true;
        let (mut x0, mut y0, mut x1, mut y1, mut c) = (w, h, 0, 0, 0usize);
        while let Some(p) = st.pop() {
            let (x, y) = (p % w, p / w);
            if on[p] {
                c += 1;
                (x0, y0) = (x0.min(x), y0.min(y));
                (x1, y1) = (x1.max(x), y1.max(y));
            }
            let around = [
                (x > 0).then(|| p - 1),
                (x + 1 < w).then(|| p + 1),
                (y > 0).then(|| p - w),
                (y + 1 < h).then(|| p + w),
            ];
            for q in around.into_iter().flatten() {
                if wide[q] && !seen[q] {
                    seen[q] = true;
                    st.push(q);
                }
            }
        }
        if c < 25 {
            continue;
        }
        let (bw, bh) = (x1 - x0 + 1, y1 - y0 + 1);
        // Black bars and frames run along the whole picture; specks and thin lines aren't marks.
        if bw > w * 3 / 5 || bh > h * 2 / 5 || bw < 6 || bh < 6 || c * 25 < bw * bh {
            continue;
        }
        let p = (bh / 6).max(4);
        let (l, t) = (x0.saturating_sub(p), y0.saturating_sub(p));
        let (r, b) = ((x1 + p + 1).min(w), (y1 + p + 1).min(h));
        boxes.push((
            c,
            [
                l as f64 / w as f64,
                t as f64 / h as f64,
                (r - l) as f64 / w as f64,
                (b - t) as f64 / h as f64,
            ],
        ));
    }
    boxes.sort_by_key(|b| std::cmp::Reverse(b.0));
    boxes.truncate(5);
    Found {
        boxes: boxes.into_iter().map(|b| b.1).collect(),
        still: false,
    }
}

/// The video itself, or a readable copy of an encrypted one for as long as this is kept.
enum Source {
    File(PathBuf),
    Copy(crate::vault::PlainCopy),
}

impl std::ops::Deref for Source {
    type Target = Path;
    fn deref(&self) -> &Path {
        match self {
            Source::File(p) => p,
            Source::Copy(c) => &c.path,
        }
    }
}

impl Library {
    fn video_file(&self, id: i64) -> Result<(Source, f64)> {
        if !ffmpeg_available() {
            return Err(Error::Invalid(
                "editing videos needs FFmpeg on this device".into(),
            ));
        }
        let it = self.item(id)?;
        if it.kind != "video" || it.missing {
            return Err(Error::Invalid("that isn't a video on this device".into()));
        }
        let src = if it.encrypted {
            Source::Copy(self.vault_plain(&it, false)?)
        } else {
            Source::File(PathBuf::from(&it.path))
        };
        Ok((src, it.duration.unwrap_or(1.0)))
    }

    /// Looks for a watermark or logo that sits still while the picture moves.
    pub fn find_marks(&self, id: i64) -> Result<Found> {
        let (src, dur) = self.video_file(id)?;
        Ok(find(&frames(&src, 0.0, dur)?))
    }

    /// The frame at `t` with the marks removed, as a JPEG.
    pub fn preview_marks(&self, id: i64, marks: &[Mark], t: f64) -> Result<Vec<u8>> {
        check(marks)?;
        let (src, dur) = self.video_file(id)?;
        let t = if t.is_finite() {
            t.clamp(0.0, dur)
        } else {
            0.0
        };
        let now: Vec<Mark> = marks
            .iter()
            .filter(|m| m.from.unwrap_or(0.0) <= t && t <= m.to.unwrap_or(f64::MAX))
            .cloned()
            .collect();
        let mut b = [0u8; 8];
        getrandom::fill(&mut b).expect("system random source");
        let dir = self
            .data_dir()
            .join("tmp")
            .join(format!("marks-{:016x}", u64::from_ne_bytes(b)));
        std::fs::create_dir_all(&dir)?;
        let r = (|| {
            let mut vf = filters(&masks(&src, Some(dur), &now, &dir)?, None);
            vf.push("scale='min(1280,iw)':-2".into());
            let out = dir.join("frame.jpg");
            run(Command::new(ffmpeg_bin())
                .args(["-v", "error", "-nostdin", "-y", "-ss"])
                .arg(format!("{t:.3}"))
                .arg("-i")
                .arg(&*src)
                .args(["-map", "0:v:0", "-frames:v", "1", "-q:v", "3", "-vf"])
                .arg(vf.join(","))
                .arg(&out))?;
            // Right at the end there may be no frame left to show.
            std::fs::read(&out).map_err(|_| Error::Invalid("there's no frame here".into()))
        })();
        let _ = std::fs::remove_dir_all(&dir);
        r
    }
}
