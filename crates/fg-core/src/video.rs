//! Cutting videos with FFmpeg: keep some parts (trim, or cut out the middle) and join them,
//! or save each part as its own video. The original is never changed.
//!
//! Fast mode copies the streams, so nothing is re-encoded and quality is untouched, but each
//! part starts at the keyframe at or before the chosen time. Exact mode re-encodes (H.264 and
//! AAC) so cuts land on the chosen frame.

use crate::thumb::{ffmpeg_available, ffmpeg_bin};
use crate::{Error, Library, Result};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// A part to keep, in seconds.
#[derive(Debug, Clone, Copy, serde::Deserialize, serde::Serialize)]
pub struct Part {
    pub start: f64,
    pub end: f64,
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

fn run(cmd: &mut Command) -> Result<()> {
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

/// Writes one part to `dest`.
fn cut(src: &Path, p: Part, dest: &Path, exact: bool) -> Result<()> {
    let mut c = Command::new(ffmpeg_bin());
    c.args(["-v", "error", "-nostdin", "-y", "-ss"])
        .arg(format!("{:.3}", p.start))
        .arg("-i")
        .arg(src)
        .args(["-map", "0:v?", "-map", "0:a?", "-map_metadata", "0"]);
    if exact {
        c.args([
            "-c:v", "libx264", "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a",
            "aac", "-b:a", "192k",
        ]);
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
    c.arg("-t").arg(format!("{:.3}", p.end - p.start));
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
        let src = PathBuf::from(&it.path);
        let out_dir = match dir {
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
        let ext = if exact {
            "mp4".to_string()
        } else {
            src.extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_else(|| "mp4".into())
        };
        let mut made = Vec::new();
        if split || parts.len() == 1 {
            for (i, p) in parts.iter().enumerate() {
                let label = if parts.len() == 1 {
                    "trimmed".to_string()
                } else {
                    format!("part {}", i + 1)
                };
                let dest = free_name(&out_dir, &stem, &label, &ext);
                if let Err(e) = cut(&src, *p, &dest, exact) {
                    let _ = std::fs::remove_file(&dest);
                    return Err(e);
                }
                made.push(dest);
            }
        } else {
            // Cut each part, then join them without re-encoding again.
            let tmp = self
                .data_dir()
                .join("tmp")
                .join(format!("cut-{}-{}", id, crate::now()));
            std::fs::create_dir_all(&tmp)?;
            let result = (|| -> Result<PathBuf> {
                let mut list = String::new();
                for (i, p) in parts.iter().enumerate() {
                    let seg = tmp.join(format!("{i}.{ext}"));
                    cut(&src, *p, &seg, exact)?;
                    list += &format!("file '{}'\n", seg.to_string_lossy().replace('\'', "'\\''"));
                }
                let lf = tmp.join("list.txt");
                std::fs::write(&lf, list)?;
                let dest = free_name(&out_dir, &stem, "edited", &ext);
                let mut c = Command::new(ffmpeg_bin());
                c.args([
                    "-v", "error", "-nostdin", "-y", "-f", "concat", "-safe", "0", "-i",
                ])
                .arg(&lf)
                .args(["-map", "0", "-c", "copy"])
                .arg(&dest);
                if let Err(e) = run(&mut c) {
                    let _ = std::fs::remove_file(&dest);
                    return Err(e);
                }
                Ok(dest)
            })();
            let _ = std::fs::remove_dir_all(&tmp);
            made.push(result?);
        }
        let mut ids = Vec::new();
        for m in made {
            // Keep the original's date: the new file's own time is "now".
            let nid = self.index_path(&m)?;
            self.db().execute(
                "UPDATE items SET taken=? WHERE id=?",
                rusqlite::params![it.taken, nid],
            )?;
            ids.push(nid);
        }
        Ok(ids)
    }
}
