//! Cutting videos with FFmpeg: keep some parts (trim, or cut out the middle) and join them,
//! or save each part as its own video. The original is never changed.
//!
//! Fast mode copies the streams, so nothing is re-encoded and quality is untouched, but each
//! part starts at the keyframe at or before the chosen time. Exact mode re-encodes (H.264 and
//! AAC) so cuts land on the chosen frame.
//!
//! A [`Look`] adds removing watermarks (see [`crate::unmark`]), speed, crop, color, stabilizing, a slow zoom, a text overlay (a PNG the
//! browser draws), a music track and the export format. Any of those re-encodes.

use crate::thumb::{ffmpeg_available, ffmpeg_bin};
use crate::unmark::{self, Mark};
use crate::{Error, Library, Result};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// A part to keep, in seconds.
#[derive(Debug, Clone, Copy, serde::Deserialize, serde::Serialize)]
pub struct Part {
    pub start: f64,
    pub end: f64,
}

/// Everything beyond cutting. The default changes nothing.
#[derive(Debug, Clone, Default, serde::Deserialize, serde::Serialize)]
#[serde(default)]
pub struct Look {
    /// Playback speed, 0.25 to 4. 0 or 1 is normal.
    pub speed: f64,
    /// "", "bw", "warm", "cool", "vivid", "fade" or "vintage".
    pub filter: String,
    /// -1 to 1; 0 is unchanged.
    pub brightness: f64,
    pub contrast: f64,
    pub saturation: f64,
    /// Fractions of the frame: x, y, width, height.
    pub crop: Option<[f64; 4]>,
    pub stabilize: bool,
    /// A slow push-in over the whole video.
    pub zoom: bool,
    /// The video's own sound, 0 (muted) to 2. None is unchanged.
    pub volume: Option<f64>,
    /// A PNG drawn over the result, from `stage_upload`.
    pub overlay: Option<String>,
    /// When the overlay shows, in seconds of the result. None is the whole video.
    pub overlay_from: Option<f64>,
    pub overlay_to: Option<f64>,
    /// An audio file from `stage_upload`, looped under the video.
    pub music: Option<String>,
    pub music_volume: Option<f64>,
    /// "", "mp4", "mov", "webm" or "gif".
    pub format: String,
    /// Output height in pixels; 0 keeps the size. Never scales up.
    pub height: u32,
    /// Watermarks and logos to remove, on the original frame.
    pub remove: Vec<Mark>,
}

const FILTERS: [&str; 7] = ["", "bw", "warm", "cool", "vivid", "fade", "vintage"];
const FORMATS: [&str; 5] = ["", "mp4", "mov", "webm", "gif"];

impl Look {
    fn speed(&self) -> f64 {
        if self.speed == 0.0 {
            1.0
        } else {
            self.speed
        }
    }
    /// Work done on each part before joining.
    fn per_part(&self) -> bool {
        self.speed() != 1.0
            || !self.filter.is_empty()
            || self.brightness != 0.0
            || self.contrast != 0.0
            || self.saturation != 0.0
            || self.crop.is_some()
            || self.stabilize
            || !self.remove.is_empty()
            || self.volume.is_some_and(|v| v != 1.0)
    }
    /// Work done on the joined result.
    fn final_pass(&self) -> bool {
        self.zoom
            || self.overlay.is_some()
            || self.music.is_some()
            || self.height > 0
            || matches!(self.format.as_str(), "webm" | "gif" | "mov")
    }
    pub fn is_plain(&self) -> bool {
        !self.per_part() && !self.final_pass()
    }
    fn check(&self) -> Result<()> {
        let bad = |m: &str| Err(Error::Invalid(m.into()));
        if !(0.25..=4.0).contains(&self.speed()) {
            return bad("speed must be between 0.25× and 4×");
        }
        if !FILTERS.contains(&self.filter.as_str()) {
            return bad("unknown filter");
        }
        if !FORMATS.contains(&self.format.as_str()) {
            return bad("unknown format");
        }
        for v in [self.brightness, self.contrast, self.saturation] {
            if !(-1.0..=1.0).contains(&v) {
                return bad("adjustments go from -1 to 1");
            }
        }
        for v in [self.volume, self.music_volume].into_iter().flatten() {
            if !(0.0..=2.0).contains(&v) {
                return bad("volume goes from 0 to 2");
            }
        }
        if let Some([x, y, w, h]) = self.crop {
            let ok = [x, y, w, h]
                .iter()
                .all(|v| v.is_finite() && (0.0..=1.0).contains(v))
                && w >= 0.05
                && h >= 0.05
                && x + w <= 1.001
                && y + h <= 1.001;
            if !ok {
                return bad("the crop is outside the video");
            }
        }
        if self.height > 4320 {
            return bad("that size is too large");
        }
        unmark::check(&self.remove)?;
        for t in [&self.overlay, &self.music].into_iter().flatten() {
            if !valid_token(t) {
                return bad("that upload has expired; add it again");
            }
        }
        Ok(())
    }
    fn video_filters(&self) -> Vec<String> {
        let mut f = Vec::new();
        if let Some([x, y, w, h]) = self.crop {
            f.push(format!(
                "crop=trunc(iw*{w:.4}/2)*2:trunc(ih*{h:.4}/2)*2:iw*{x:.4}:ih*{y:.4}"
            ));
        }
        if self.stabilize {
            f.push("deshake".into());
        }
        if self.brightness != 0.0 || self.contrast != 0.0 || self.saturation != 0.0 {
            f.push(format!(
                "eq=brightness={:.3}:contrast={:.3}:saturation={:.3}",
                self.brightness * 0.3,
                1.0 + self.contrast * 0.6,
                1.0 + self.saturation
            ));
        }
        match self.filter.as_str() {
            "bw" => f.push("hue=s=0".into()),
            "warm" => f.push("colorbalance=rs=0.12:gs=0.03:bs=-0.12:rm=0.08:bm=-0.08".into()),
            "cool" => f.push("colorbalance=rs=-0.1:bs=0.12:rm=-0.06:bm=0.08".into()),
            "vivid" => f.push("eq=saturation=1.45:contrast=1.1".into()),
            "fade" => f.push("eq=contrast=0.82:brightness=0.05:saturation=0.75".into()),
            "vintage" => f.push("curves=preset=vintage".into()),
            _ => {}
        }
        if self.speed() != 1.0 {
            f.push(format!("setpts=PTS/{:.4}", self.speed()));
        }
        f
    }
    fn audio_filters(&self) -> Vec<String> {
        let mut f = Vec::new();
        let mut sp = self.speed();
        // atempo takes 0.5 to 2 per step in older FFmpeg.
        while sp > 2.0 {
            f.push("atempo=2".to_string());
            sp /= 2.0;
        }
        while sp < 0.5 {
            f.push("atempo=0.5".to_string());
            sp /= 0.5;
        }
        if sp != 1.0 {
            f.push(format!("atempo={sp:.4}"));
        }
        if let Some(v) = self.volume.filter(|v| *v != 1.0) {
            f.push(format!("volume={v:.3}"));
        }
        f
    }
}

/// Uploads (overlay PNGs, music) wait in `tmp/` under a random name until a save uses them.
pub fn valid_token(t: &str) -> bool {
    t.len() == 23
        && t.starts_with("up-")
        && t[3..19].bytes().all(|b| b.is_ascii_hexdigit())
        && matches!(&t[19..], ".png" | ".aud")
}

impl Library {
    /// Keeps an upload for a later save and answers its token. `kind` is "overlay" or "music".
    pub fn stage_upload(&self, kind: &str, data: &[u8]) -> Result<String> {
        let ext = match kind {
            "overlay" => {
                image::load_from_memory_with_format(data, image::ImageFormat::Png)
                    .map_err(|_| Error::Invalid("the text layer isn't a PNG".into()))?;
                "png"
            }
            "music" => "aud",
            _ => return Err(Error::Invalid("unknown upload".into())),
        };
        let mut b = [0u8; 8];
        getrandom::fill(&mut b).expect("system random source");
        let hex: String = b.iter().map(|x| format!("{x:02x}")).collect();
        let token = format!("up-{hex}.{ext}");
        let dir = self.data_dir().join("tmp");
        std::fs::create_dir_all(&dir)?;
        // Old uploads nobody used.
        if let Ok(rd) = std::fs::read_dir(&dir) {
            for e in rd.flatten() {
                let old = e
                    .metadata()
                    .and_then(|m| m.modified())
                    .ok()
                    .and_then(|m| m.elapsed().ok())
                    .is_some_and(|age| age.as_secs() > 6 * 3600);
                if old && valid_token(&e.file_name().to_string_lossy()) {
                    let _ = std::fs::remove_file(e.path());
                }
            }
        }
        std::fs::write(dir.join(&token), data)?;
        Ok(token)
    }

    fn upload_path(&self, token: &str) -> Result<PathBuf> {
        let p = self.data_dir().join("tmp").join(token);
        if valid_token(token) && p.exists() {
            Ok(p)
        } else {
            Err(Error::Invalid(
                "that upload has expired; add it again".into(),
            ))
        }
    }
}

/// What FFmpeg says about a file: size, frame rate, length and whether it has sound.
#[derive(Debug, Default)]
struct Probe {
    w: u32,
    h: u32,
    fps: f64,
    dur: f64,
    audio: bool,
    /// Stored sideways with a note to turn it, as phones do: `w` and `h` are before turning.
    turned: bool,
}

fn probe(p: &Path) -> Probe {
    let out = Command::new(ffmpeg_bin())
        .args(["-hide_banner", "-nostdin", "-i"])
        .arg(p)
        .output();
    let text = out
        .map(|o| String::from_utf8_lossy(&o.stderr).to_string())
        .unwrap_or_default();
    let mut r = Probe {
        fps: 30.0,
        ..Default::default()
    };
    for line in text.lines() {
        let l = line.trim();
        if let Some(d) = l.strip_prefix("Duration: ") {
            let hms = d.split(',').next().unwrap_or("");
            let v: Vec<f64> = hms.split(':').filter_map(|x| x.parse().ok()).collect();
            if v.len() == 3 {
                r.dur = v[0] * 3600.0 + v[1] * 60.0 + v[2];
            }
        }
        if l.starts_with("displaymatrix:") || l.starts_with("rotate ") {
            r.turned = true;
        }
        if l.starts_with("Stream") && l.contains("Audio:") {
            r.audio = true;
        }
        if l.starts_with("Stream") && l.contains("Video:") && r.w == 0 {
            for tok in l.split([',', ' ']) {
                if let Some((a, b)) = tok.split_once('x') {
                    if let (Ok(w), Ok(h)) = (a.parse::<u32>(), b.parse::<u32>()) {
                        if w > 0 && h > 0 {
                            r.w = w;
                            r.h = h;
                            break;
                        }
                    }
                }
            }
            if let Some(i) = l.find(" fps") {
                if let Some(v) = l[..i]
                    .rsplit([' ', ','])
                    .next()
                    .and_then(|v| v.parse().ok())
                {
                    r.fps = v;
                }
            }
        }
    }
    r
}

fn check(parts: &[Part], duration: Option<f64>) -> Result<()> {
    if parts.is_empty() || parts.len() > 200 {
        return Err(Error::Invalid("choose at least one part to keep".into()));
    }
    let mut prev = -1.0;
    for p in parts {
        if !(p.start.is_finite() && p.end.is_finite())
            || p.start < 0.0
            || p.end - p.start < 0.05
            || p.start < prev
        {
            return Err(Error::Invalid("the parts overlap or are too short".into()));
        }
        if let Some(d) = duration {
            if p.start > d + 0.5 {
                return Err(Error::Invalid(
                    "a part starts after the end of the video".into(),
                ));
            }
        }
        prev = p.end;
    }
    Ok(())
}

pub(crate) fn run(cmd: &mut Command) -> Result<()> {
    let out = cmd
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .output()?;
    if out.status.success() {
        Ok(())
    } else {
        let msg = String::from_utf8_lossy(&out.stderr);
        Err(Error::Invalid(format!(
            "FFmpeg couldn't cut this video: {}",
            msg.lines().last().unwrap_or("unknown error").trim()
        )))
    }
}

/// H.264 for the finished file. "veryfast" takes less than half the time of FFmpeg's default,
/// "medium", for about the same size and quality.
const FINAL: [&str; 2] = ["-preset", "veryfast"];
/// For a file the whole-video pass reads right after and that's then deleted: as fast as it
/// goes, with quality to spare instead of a small size.
const BETWEEN: [&str; 2] = ["-preset", "ultrafast"];

/// Writes one part to `dest`, with the look's per-part changes. `between` when the whole-video
/// pass still follows.
#[allow(clippy::too_many_arguments)]
fn cut(
    src: &Path,
    p: Part,
    dest: &Path,
    exact: bool,
    look: &Look,
    masks: &[unmark::Mask],
    between: bool,
) -> Result<()> {
    let mut c = Command::new(ffmpeg_bin());
    c.args(["-v", "error", "-nostdin", "-y", "-ss"])
        .arg(format!("{:.3}", p.start))
        .arg("-t")
        .arg(format!("{:.3}", p.end - p.start))
        .arg("-i")
        .arg(src)
        .args(["-map", "0:v?"]);
    if look.volume != Some(0.0) {
        c.args(["-map", "0:a?"]);
    }
    c.args(["-map_metadata", "0"]);
    // Marks first: they're placed on the original frame, at its own times.
    let mut vf = unmark::filters(masks, Some(p));
    vf.extend(look.video_filters());
    if !vf.is_empty() {
        c.arg("-vf").arg(vf.join(","));
    }
    let af = look.audio_filters();
    if !af.is_empty() {
        c.arg("-af").arg(af.join(","));
    }
    if exact || look.per_part() {
        c.args(["-c:v", "libx264"])
            .args(if between { BETWEEN } else { FINAL })
            .args(["-crf", if between { "12" } else { "18" }])
            .args(["-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k"]);
    } else {
        c.args(["-c", "copy", "-avoid_negative_ts", "make_zero"]);
    }
    if dest.extension().is_some_and(|e| {
        e.eq_ignore_ascii_case("mp4")
            || e.eq_ignore_ascii_case("mov")
            || e.eq_ignore_ascii_case("m4v")
    }) {
        c.args(["-movflags", "+faststart"]);
    }
    c.arg(dest);
    run(&mut c)
}

/// The whole-video changes: slow zoom, size, text overlay, music and the export format.
fn finish(lib: &Library, src: &Path, dest: &Path, look: &Look) -> Result<()> {
    let pr = probe(src);
    if pr.w == 0 {
        return Err(Error::Invalid(
            "FFmpeg couldn't read the edited video".into(),
        ));
    }
    let gif = look.format == "gif";
    let target = match (look.height, gif) {
        (0, true) => pr.h.min(480),
        (0, false) => pr.h,
        (h, _) => h.min(pr.h),
    };
    let (w, h) = if target == pr.h {
        (pr.w, pr.h)
    } else {
        let w = ((pr.w as f64 * target as f64 / pr.h as f64 / 2.0).round() as u32 * 2).max(2);
        (w, target / 2 * 2)
    };
    let mut c = Command::new(ffmpeg_bin());
    c.args(["-v", "error", "-nostdin", "-y", "-i"]).arg(src);
    let mut graph = Vec::new();
    let mut v = "[0:v]".to_string();
    let mut chain = Vec::new();
    if look.zoom {
        let frames = (pr.dur * pr.fps).max(1.0);
        chain.push(format!(
            "zoompan=z='1+0.25*on/{frames:.0}':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={}x{}:fps={:.3}",
            pr.w, pr.h, pr.fps
        ));
    }
    if (w, h) != (pr.w, pr.h) {
        chain.push(format!("scale={w}:{h}"));
    }
    if gif {
        chain.push("fps=12".into());
    }
    if !chain.is_empty() {
        graph.push(format!("{v}{}[vb]", chain.join(",")));
        v = "[vb]".into();
    }
    let mut next = 1;
    if let Some(t) = &look.overlay {
        c.args(["-loop", "1", "-i"]).arg(lib.upload_path(t)?);
        let from = look.overlay_from.unwrap_or(0.0).max(0.0);
        let to = look.overlay_to.unwrap_or(1e9);
        graph.push(format!("[{next}:v]scale={w}:{h}[ov]"));
        graph.push(format!(
            "{v}[ov]overlay=0:0:shortest=1:enable='between(t,{from:.3},{to:.3})'[vo]"
        ));
        v = "[vo]".into();
        next += 1;
    }
    let mut a = (pr.audio && !gif).then(|| "0:a".to_string());
    if let (Some(t), false) = (&look.music, gif) {
        c.args(["-stream_loop", "-1", "-i"])
            .arg(lib.upload_path(t)?);
        let mv = look.music_volume.unwrap_or(1.0);
        graph.push(format!("[{next}:a]volume={mv:.3}[mu]"));
        if pr.audio {
            graph.push("[0:a][mu]amix=inputs=2:duration=first:normalize=0[am]".into());
        } else {
            graph.push(format!("[mu]atrim=0:{:.3}[am]", pr.dur));
        }
        a = Some("[am]".into());
    }
    if gif {
        graph.push(format!(
            "{v}split[g1][g2];[g1]palettegen=stats_mode=diff[pal];[g2][pal]paletteuse=dither=bayer:bayer_scale=4[vg]"
        ));
        v = "[vg]".into();
    }
    if !graph.is_empty() {
        c.arg("-filter_complex").arg(graph.join(";"));
    }
    let vmap = if v == "[0:v]" { "0:v".to_string() } else { v };
    c.args(["-map", &vmap]);
    if let Some(a) = &a {
        c.args(["-map", a]);
    }
    c.args(["-map_metadata", "0"]);
    match look.format.as_str() {
        "gif" => {
            c.args(["-loop", "0"]);
        }
        "webm" => {
            c.args([
                "-c:v",
                "libvpx-vp9",
                "-crf",
                "32",
                "-b:v",
                "0",
                "-row-mt",
                "1",
                "-c:a",
                "libopus",
                "-b:a",
                "128k",
                "-deadline",
                "good",
                "-cpu-used",
                "4",
            ]);
        }
        _ => {
            c.args(["-c:v", "libx264", "-crf", "20"]).args(FINAL).args([
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-movflags",
                "+faststart",
            ]);
        }
    }
    if look.music.is_some() && pr.dur > 0.0 {
        c.arg("-t").arg(format!("{:.3}", pr.dur));
    }
    c.arg(dest);
    run(&mut c)
}

fn free_name(dir: &Path, stem: &str, label: &str, ext: &str) -> PathBuf {
    let mut dest = dir.join(format!("{stem} ({label}).{ext}"));
    let mut n = 2;
    while dest.exists() {
        dest = dir.join(format!("{stem} ({label} {n}).{ext}"));
        n += 1;
    }
    dest
}

impl Library {
    /// Keeps `parts` of a video. `split` saves each part as its own file; otherwise they're
    /// joined into one. Files go next to the original, or into `dir` when given.
    /// Returns the new item ids.
    pub fn cut_video(
        &self,
        id: i64,
        parts: &[Part],
        split: bool,
        exact: bool,
        dir: Option<&Path>,
    ) -> Result<Vec<i64>> {
        self.edit_video(id, parts, split, exact, dir, &Look::default())
    }

    /// Like [`Library::cut_video`], with speed, crop, color, text, music and format.
    pub fn edit_video(
        &self,
        id: i64,
        parts: &[Part],
        split: bool,
        exact: bool,
        dir: Option<&Path>,
        look: &Look,
    ) -> Result<Vec<i64>> {
        look.check()?;
        let exact = exact || !look.is_plain();
        if !ffmpeg_available() {
            return Err(Error::Invalid(
                "cutting videos needs FFmpeg on this device".into(),
            ));
        }
        let it = self.item(id)?;
        if it.kind != "video" || it.missing {
            return Err(Error::Invalid("that isn't a video on this device".into()));
        }
        check(parts, it.duration)?;
        // FFmpeg needs a file it can read: a copy in the app's own folder for as long as it
        // runs, next to which its output goes until that's encrypted too.
        let plain = it
            .encrypted
            .then(|| self.vault_plain(&it, false))
            .transpose()?;
        let src = plain
            .as_ref()
            .map_or_else(|| PathBuf::from(&it.path), |p| p.path.clone());
        let out_dir = match dir.filter(|_| plain.is_none()) {
            Some(d) => {
                std::fs::create_dir_all(d)?;
                let root = d.to_string_lossy().to_string();
                if !self
                    .folders()?
                    .iter()
                    .any(|f| Path::new(&root).starts_with(f))
                {
                    self.add_folder(&root)?;
                }
                d.to_path_buf()
            }
            None => src
                .parent()
                .map(Path::to_path_buf)
                .ok_or_else(|| Error::Invalid("no folder".into()))?,
        };
        let stem = src
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "video".into());
        let ext = if matches!(look.format.as_str(), "mov" | "webm" | "gif") {
            look.format.clone()
        } else if exact {
            "mp4".to_string()
        } else {
            src.extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_else(|| "mp4".into())
        };
        let fin = look.final_pass();
        let work = self
            .data_dir()
            .join("tmp")
            .join(format!("edit-{}-{}", id, crate::now()));
        let needs_work = fin || !look.remove.is_empty();
        if needs_work {
            std::fs::create_dir_all(&work)?;
        }
        let r = unmark::masks(&src, it.duration, &look.remove, &work).and_then(|masks| {
            self.edit_parts(
                id, &src, parts, split, exact, look, &masks, &out_dir, &stem, &ext, &work,
            )
        });
        if needs_work {
            let _ = std::fs::remove_dir_all(&work);
        }
        let made = r?;
        for t in [&look.overlay, &look.music].into_iter().flatten() {
            if let Ok(p) = self.upload_path(t) {
                let _ = std::fs::remove_file(p);
            }
        }
        let mut ids = Vec::new();
        for m in made {
            if plain.is_some() {
                ids.push(self.add_hidden_video(&it, &m)?);
                continue;
            }
            // Keep the original's date: the new file's own time is "now".
            let nid = self.index_path(&m)?;
            self.db().execute(
                "UPDATE items SET taken=? WHERE id=?",
                rusqlite::params![it.taken, nid],
            )?;
            // A video made from a hidden one is just as private.
            if it.hidden {
                self.db()
                    .execute("UPDATE items SET hidden=1 WHERE id=?", [nid])?;
                self.hash_now(&[nid])?;
                self.log_item_state(nid)?;
            }
            self.wrote(&m);
            ids.push(nid);
        }
        Ok(ids)
    }

    fn add_hidden_video(&self, from: &crate::Item, made: &Path) -> Result<i64> {
        let (kind, mime) = crate::meta::kind_of(made)
            .ok_or_else(|| Error::Invalid("not a photo or video".into()))?;
        let b = crate::meta::read_basic(made, kind);
        let folder = PathBuf::from(self.vault_meta(from)?.path);
        let meta = crate::vault::Meta {
            path: folder
                .with_file_name(made.file_name().unwrap_or_default())
                .to_string_lossy()
                .to_string(),
            kind: kind.into(),
            mime: mime.into(),
            size: std::fs::metadata(made)?.len() as i64,
            mtime: crate::now(),
            hash: Some(crate::content_hash(made)?),
            taken: from.taken,
            width: b.width,
            height: b.height,
            duration: b.duration,
            orient: b.orient,
            ..Default::default()
        };
        let frame = crate::thumb::video_frame(made).ok();
        self.vault_add(from, &meta, &mut std::fs::File::open(made)?, frame.as_ref())
    }

    #[allow(clippy::too_many_arguments)]
    fn edit_parts(
        &self,
        id: i64,
        src: &Path,
        parts: &[Part],
        split: bool,
        exact: bool,
        look: &Look,
        masks: &[unmark::Mask],
        out_dir: &Path,
        stem: &str,
        ext: &str,
        work: &Path,
    ) -> Result<Vec<PathBuf>> {
        let fin = look.final_pass();
        // Writes `make`'s output to dest, through the whole-video pass when there is one.
        let produce = |dest: &Path, n: usize, make: &dyn Fn(&Path) -> Result<()>| -> Result<()> {
            let r = if fin {
                let mid = work.join(format!("mid-{n}.mp4"));
                make(&mid).and_then(|_| finish(self, &mid, dest, look))
            } else {
                make(dest)
            };
            if r.is_err() {
                let _ = std::fs::remove_file(dest);
            }
            r
        };
        // The whole video with only whole-video changes needs no cutting first.
        let whole = fin && !look.per_part() && parts.len() == 1 && {
            let pr = probe(src);
            !pr.turned && pr.dur > 0.0 && parts[0].start < 0.01 && parts[0].end > pr.dur - 0.05
        };
        let mut made = Vec::new();
        if whole {
            let dest = free_name(out_dir, stem, "trimmed", ext);
            finish(self, src, &dest, look).inspect_err(|_| {
                let _ = std::fs::remove_file(&dest);
            })?;
            made.push(dest);
        } else if split || parts.len() == 1 {
            for (i, p) in parts.iter().enumerate() {
                let label = if parts.len() == 1 {
                    "trimmed".to_string()
                } else {
                    format!("part {}", i + 1)
                };
                let dest = free_name(out_dir, stem, &label, ext);
                produce(&dest, i, &|to| cut(src, *p, to, exact, look, masks, fin))?;
                made.push(dest);
            }
        } else {
            // Cut each part, then join them without re-encoding again.
            let tmp = self
                .data_dir()
                .join("tmp")
                .join(format!("cut-{}-{}", id, crate::now()));
            std::fs::create_dir_all(&tmp)?;
            let seg_ext = if fin { "mp4" } else { ext };
            let result = (|| -> Result<PathBuf> {
                let mut list = String::new();
                for (i, p) in parts.iter().enumerate() {
                    let seg = tmp.join(format!("{i}.{seg_ext}"));
                    cut(src, *p, &seg, exact, look, masks, fin)?;
                    list += &format!("file '{}'\n", seg.to_string_lossy().replace('\'', "'\\''"));
                }
                let lf = tmp.join("list.txt");
                std::fs::write(&lf, list)?;
                let dest = free_name(out_dir, stem, "edited", ext);
                produce(&dest, 0, &|to| {
                    let mut c = Command::new(ffmpeg_bin());
                    c.args([
                        "-v", "error", "-nostdin", "-y", "-f", "concat", "-safe", "0", "-i",
                    ])
                    .arg(&lf)
                    .args(["-map", "0", "-c", "copy"])
                    .arg(to);
                    run(&mut c)
                })?;
                Ok(dest)
            })();
            let _ = std::fs::remove_dir_all(&tmp);
            made.push(result?);
        }
        Ok(made)
    }
}
