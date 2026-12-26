//! Saving edits made in the editor. The browser renders the result; this module puts it in
//! place without losing anything:
//!
//! - **Save** replaces the file, after keeping the untouched original in
//!   `<data>/originals/`, together with the edit recipe. Revert puts the original back, and
//!   the editor can reopen the original with the recipe to change any edit later.
//! - **Save as copy** writes `<name> (edited).<ext>` next to the original.

use crate::{Error, Library, Result};
use img_parts::{Bytes, ImageEXIF};
use rusqlite::{params, OptionalExtension};
use std::path::{Path, PathBuf};

pub(crate) const SCHEMA: &str = "CREATE TABLE IF NOT EXISTS edits(
  item     INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  original TEXT NOT NULL,      -- the untouched file, kept in the data folder
  recipe   TEXT NOT NULL,      -- the editor's settings, JSON
  saved    INTEGER NOT NULL
);";

/// What a saved edit keeps.
#[derive(Debug, Clone, serde::Serialize)]
pub struct EditInfo {
    pub recipe: serde_json::Value,
    pub saved: i64,
    #[serde(skip)]
    pub original: PathBuf,
}

fn ext_for(mime: &str) -> Option<&'static str> {
    Some(match mime {
        "image/jpeg" => "jpg",
        "image/png" => "png",
        "image/webp" => "webp",
        "image/tiff" => "tif",
        "image/avif" => "avif",
        _ => return None,
    })
}

fn same_format(path: &Path, mime: &str) -> bool {
    crate::meta::kind_of(path)
        .map(|(_, m)| m == mime)
        .unwrap_or(false)
}

/// Sets the EXIF Orientation tag in a TIFF block to 1 (the editor's output is upright).
fn upright(tiff: &mut [u8]) {
    let le = match tiff.get(..2) {
        Some(b"II") => true,
        Some(b"MM") => false,
        _ => return,
    };
    let u16_at = |b: &[u8], i: usize| -> Option<u16> {
        let s: [u8; 2] = b.get(i..i + 2)?.try_into().ok()?;
        Some(if le {
            u16::from_le_bytes(s)
        } else {
            u16::from_be_bytes(s)
        })
    };
    let u32_at = |b: &[u8], i: usize| -> Option<u32> {
        let s: [u8; 4] = b.get(i..i + 4)?.try_into().ok()?;
        Some(if le {
            u32::from_le_bytes(s)
        } else {
            u32::from_be_bytes(s)
        })
    };
    let Some(ifd) = u32_at(tiff, 4).map(|v| v as usize) else {
        return;
    };
    let Some(n) = u16_at(tiff, ifd) else { return };
    for k in 0..n as usize {
        let e = ifd + 2 + k * 12;
        if u16_at(tiff, e) == Some(0x0112) {
            if let Some(v) = tiff.get_mut(e + 8..e + 10) {
                v.copy_from_slice(&if le {
                    1u16.to_le_bytes()
                } else {
                    1u16.to_be_bytes()
                });
            }
            return;
        }
    }
}

/// Which of the original's details (EXIF) an edited JPEG keeps.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Details {
    None,
    All,
    /// Camera and dates, but no location.
    NoLocation,
}

impl Details {
    pub fn from_query(v: u8) -> Self {
        match v {
            1 => Details::All,
            2 => Details::NoLocation,
            _ => Details::None,
        }
    }
}

/// Removes the GPS block from a TIFF (EXIF) block in place: its entries and the values they
/// point to are zeroed and the block is left empty.
fn strip_gps(tiff: &mut [u8]) {
    let le = match tiff.get(..2) {
        Some(b"II") => true,
        Some(b"MM") => false,
        _ => return,
    };
    let rd16 = |b: &[u8], i: usize| -> Option<u16> {
        let s: [u8; 2] = b.get(i..i + 2)?.try_into().ok()?;
        Some(if le {
            u16::from_le_bytes(s)
        } else {
            u16::from_be_bytes(s)
        })
    };
    let rd32 = |b: &[u8], i: usize| -> Option<u32> {
        let s: [u8; 4] = b.get(i..i + 4)?.try_into().ok()?;
        Some(if le {
            u32::from_le_bytes(s)
        } else {
            u32::from_be_bytes(s)
        })
    };
    let Some(ifd) = rd32(tiff, 4).map(|v| v as usize) else {
        return;
    };
    let Some(n) = rd16(tiff, ifd) else { return };
    let mut gps = None;
    for k in 0..n as usize {
        let e = ifd + 2 + k * 12;
        if rd16(tiff, e) == Some(0x8825) {
            gps = rd32(tiff, e + 8).map(|v| v as usize);
        }
    }
    let Some(g) = gps else { return };
    let Some(gn) = rd16(tiff, g) else { return };
    for k in 0..gn as usize {
        let e = g + 2 + k * 12;
        let (Some(ty), Some(cnt)) = (rd16(tiff, e + 2), rd32(tiff, e + 4)) else {
            break;
        };
        let size = match ty {
            1 | 2 | 6 | 7 => 1,
            3 | 8 => 2,
            4 | 9 | 11 => 4,
            5 | 10 | 12 => 8,
            _ => 1,
        } * cnt as usize;
        if size > 4 {
            if let Some(off) = rd32(tiff, e + 8).map(|v| v as usize) {
                if let Some(v) = tiff.get_mut(off..off + size) {
                    v.fill(0);
                }
            }
        }
        if let Some(v) = tiff.get_mut(e..e + 12) {
            v.fill(0);
        }
    }
    if let Some(v) = tiff.get_mut(g..g + 2) {
        v.fill(0);
    }
}

/// Copies the original's EXIF (camera, dates, location) into the edited JPEG.
fn carry_metadata(original: &[u8], edited: &[u8], d: Details) -> Option<Vec<u8>> {
    if d == Details::None {
        return None;
    }
    let src = img_parts::jpeg::Jpeg::from_bytes(Bytes::copy_from_slice(original)).ok()?;
    let mut exif = src.exif()?.to_vec();
    upright(&mut exif);
    drop_preview(&mut exif);
    if d == Details::NoLocation {
        // img-parts hands the block with its "Exif\0\0" header when present.
        let start = if exif.starts_with(b"Exif\0\0") { 6 } else { 0 };
        strip_gps(&mut exif[start..]);
    }
    let mut out = img_parts::jpeg::Jpeg::from_bytes(Bytes::copy_from_slice(edited)).ok()?;
    out.set_exif(Some(Bytes::from(exif)));
    Some(out.encoder().bytes().to_vec())
}

/// Unlinks the small preview stored in an EXIF block: it shows the photo before the edit.
fn drop_preview(exif: &mut [u8]) {
    let start = if exif.starts_with(b"Exif\0\0") { 6 } else { 0 };
    let t = &mut exif[start..];
    let le = t.starts_with(b"II");
    let int = |b: &[u8]| {
        b.iter().enumerate().fold(0usize, |v, (i, x)| {
            let shift = if le { i } else { b.len() - 1 - i };
            v | (*x as usize) << (8 * shift)
        })
    };
    // The first directory: a count, 12 bytes for each entry, then where the preview's one is.
    let Some(dir) = t.get(4..8).map(int) else {
        return;
    };
    let Some(n) = t.get(dir..dir.saturating_add(2)).map(int) else {
        return;
    };
    let next = dir + 2 + n * 12;
    if let Some(p) = t.get_mut(next..next + 4) {
        p.fill(0);
    }
}

fn write_atomic(dest: &Path, data: &[u8]) -> Result<()> {
    let tmp = dest.with_file_name(format!(
        ".{}.fg-tmp",
        dest.file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default()
    ));
    std::fs::write(&tmp, data)?;
    std::fs::rename(&tmp, dest).inspect_err(|_| {
        let _ = std::fs::remove_file(&tmp);
    })?;
    Ok(())
}

/// Makes TIFF or AVIF from the editor's exact PNG.
pub fn convert_png(png: &[u8], mime: &str) -> Result<Vec<u8>> {
    match mime {
        "image/tiff" => {
            let img = image::load_from_memory_with_format(png, image::ImageFormat::Png)
                .map_err(|_| Error::Invalid("that isn't a valid image".into()))?;
            let mut out = std::io::Cursor::new(Vec::new());
            img.write_to(&mut out, image::ImageFormat::Tiff)
                .map_err(|e| Error::Invalid(format!("couldn't make the TIFF: {e}")))?;
            Ok(out.into_inner())
        }
        "image/avif" => {
            if !crate::thumb::ffmpeg_available() {
                return Err(Error::Invalid("AVIF needs FFmpeg".into()));
            }
            let dir = tempfile_dir()?;
            let (inp, outp) = (dir.join("in.png"), dir.join("out.avif"));
            std::fs::write(&inp, png)?;
            let mut ok = false;
            for codec in [
                ["-c:v", "libaom-av1", "-crf", "28"],
                ["-c:v", "libsvtav1", "-crf", "30"],
            ] {
                let st = std::process::Command::new(crate::thumb::ffmpeg_bin())
                    .args(["-v", "error", "-y", "-i"])
                    .arg(&inp)
                    .args(codec)
                    .args(["-still-picture", "1", "-pix_fmt", "yuv420p"])
                    .arg(&outp)
                    .stdout(std::process::Stdio::null())
                    .stderr(std::process::Stdio::null())
                    .status();
                if st.map(|s| s.success()).unwrap_or(false) && outp.exists() {
                    ok = true;
                    break;
                }
            }
            let data = std::fs::read(&outp).ok();
            let _ = std::fs::remove_dir_all(&dir);
            match data {
                Some(d) if ok => Ok(d),
                _ => Err(Error::Invalid(
                    "this copy of FFmpeg can't make AVIF; choose another format".into(),
                )),
            }
        }
        _ => Ok(png.to_vec()),
    }
}

fn tempfile_dir() -> Result<PathBuf> {
    let d = std::env::temp_dir().join(format!("fg-conv-{}-{}", std::process::id(), crate::now()));
    std::fs::create_dir_all(&d)?;
    Ok(d)
}

fn check_image(data: &[u8], mime: &str) -> Result<()> {
    if mime == "image/avif" {
        return if data
            .get(4..12)
            .is_some_and(|b| b == b"ftypavif" || b == b"ftypavis")
        {
            Ok(())
        } else {
            Err(Error::Invalid("that isn't a valid image".into()))
        };
    }
    let fmt = match mime {
        "image/jpeg" => image::ImageFormat::Jpeg,
        "image/png" => image::ImageFormat::Png,
        "image/webp" => image::ImageFormat::WebP,
        "image/tiff" => image::ImageFormat::Tiff,
        _ => {
            return Err(Error::Invalid(
                "save as JPEG, PNG, WebP, TIFF or AVIF".into(),
            ))
        }
    };
    // Only the header: enough to refuse anything that isn't an image of that kind.
    image::ImageReader::with_format(std::io::Cursor::new(data), fmt)
        .into_dimensions()
        .map_err(|_| Error::Invalid("that isn't a valid image".into()))?;
    Ok(())
}

/// The details that come from a photo's content.
fn with_content(m: crate::vault::Meta, data: &[u8]) -> crate::vault::Meta {
    let mut m = m;
    m.size = data.len() as i64;
    m.hash = Some(blake3::hash(data).to_hex()[..32].to_string());
    let tag = |t| {
        exif::Reader::new()
            .read_from_container(&mut std::io::Cursor::new(data))
            .ok()?
            .get_field(t, exif::In::PRIMARY)?
            .value
            .get_uint(0)
    };
    m.orient = tag(exif::Tag::Orientation).map(i64::from);
    if let Ok((w, h)) = image::ImageReader::new(std::io::Cursor::new(data))
        .with_guessed_format()
        .map_err(image::ImageError::IoError)
        .and_then(|r| r.into_dimensions())
    {
        let turned = matches!(m.orient, Some(5..=8));
        (m.width, m.height) = if turned {
            (Some(h as i64), Some(w as i64))
        } else {
            (Some(w as i64), Some(h as i64))
        };
    }
    m
}

/// A chosen name: no folders, no hidden files, nothing a file system would refuse.
fn clean_name(name: Option<&str>) -> Option<String> {
    name.map(|n| {
        n.chars()
            .filter(|c| {
                !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
                    && !c.is_control()
            })
            .collect::<String>()
            .trim()
            .trim_start_matches('.')
            .chars()
            .take(120)
            .collect::<String>()
    })
    .filter(|n| !n.is_empty())
}

impl Library {
    /// [`Library::save_edit_with`] for an encrypted item: nothing readable touches the disk.
    fn save_hidden_edit(
        &self,
        it: &crate::Item,
        data: &[u8],
        mime: &str,
        recipe: &serde_json::Value,
        details: Details,
    ) -> Result<i64> {
        if it.mime != mime {
            return Err(Error::Invalid(
                "this changes the file type: save it as a copy".into(),
            ));
        }
        let first = match self.vault_original(it.id)? {
            Some(r) => r.all()?,
            None => self.vault_reader(it)?.all()?,
        };
        let out = (mime == "image/jpeg")
            .then(|| carry_metadata(&first, data, details))
            .flatten()
            .unwrap_or_else(|| data.to_vec());
        // The encrypted file as it is becomes the kept original.
        let keep = match self.original_path(it.id)? {
            Some(p) => p,
            None => {
                let dir = self.data_dir().join("originals");
                std::fs::create_dir_all(&dir)?;
                let ext = ext_for(mime).expect("checked");
                let p = dir.join(format!(
                    "{}-{}.{ext}.fgh",
                    it.id,
                    it.hash.clone().unwrap_or_default()
                ));
                std::fs::copy(&it.path, &p)?;
                std::fs::File::open(&p)?.sync_all()?;
                p
            }
        };
        let meta = crate::vault::Meta {
            mtime: crate::now(),
            taken: it.taken,
            fav: it.fav,
            ..with_content(self.vault_meta(it)?, &out)
        };
        self.vault_replace(it, &meta, &out, Some((&keep, &recipe.to_string())))?;
        Ok(it.id)
    }

    /// [`Library::save_copy_with`] for an encrypted item: the copy is encrypted too.
    fn save_hidden_copy(
        &self,
        it: &crate::Item,
        data: &[u8],
        mime: &str,
        details: Details,
        name: Option<&str>,
    ) -> Result<i64> {
        let src = self.vault_meta(it)?;
        let out = if mime == "image/jpeg" {
            carry_metadata(&self.vault_reader(it)?.all()?, data, details)
                .unwrap_or_else(|| data.to_vec())
        } else {
            data.to_vec()
        };
        let old = Path::new(&src.path);
        let ext = ext_for(mime).expect("checked");
        let stem = clean_name(name).unwrap_or_else(|| {
            let s = old.file_stem().map(|s| s.to_string_lossy().to_string());
            format!("{} (edited)", s.unwrap_or_else(|| "photo".into()))
        });
        let now = crate::now();
        let keep = details != Details::None;
        let place = details == Details::All;
        let base = if keep {
            src.clone()
        } else {
            Default::default()
        };
        let meta = crate::vault::Meta {
            path: old
                .with_file_name(format!("{stem}.{ext}"))
                .to_string_lossy()
                .to_string(),
            kind: "photo".into(),
            mime: mime.into(),
            mtime: now,
            taken: if keep { it.taken } else { now },
            lat: base.lat.filter(|_| place),
            lon: base.lon.filter(|_| place),
            fav: false,
            duration: None,
            ..with_content(base, &out)
        };
        let img = crate::thumb::decode_bytes(&out).ok();
        self.vault_add(it, &meta, &mut &out[..], img.as_ref())
    }

    fn revert_hidden_edit(&self, it: &crate::Item) -> Result<i64> {
        let keep = self.original_path(it.id)?.ok_or(Error::NotFound)?;
        let data = self.vault_original(it.id)?.ok_or(Error::NotFound)?.all()?;
        let meta = crate::vault::Meta {
            mtime: crate::now(),
            taken: it.taken,
            fav: it.fav,
            ..with_content(self.vault_meta(it)?, &data)
        };
        self.vault_replace(it, &meta, &data, None)?;
        let _ = std::fs::remove_file(keep);
        Ok(it.id)
    }

    /// Adds or refreshes one file in the catalog. Returns its item id.
    pub fn index_path(&self, p: &Path) -> Result<i64> {
        let p = std::fs::canonicalize(p)?;
        let (kind, mime) = crate::meta::kind_of(&p)
            .ok_or_else(|| Error::Invalid("not a photo or video".into()))?;
        let path = p.to_string_lossy().to_string();
        let mut rep = crate::ScanReport::default();
        self.index_file(&p, &path, kind, mime, &mut rep)?;
        Ok(self
            .db()
            .query_row("SELECT id FROM items WHERE path=?", [&path], |r| r.get(0))?)
    }

    pub fn edit_info(&self, id: i64) -> Result<Option<EditInfo>> {
        let r: Option<(String, String, i64)> = self
            .db()
            .query_row(
                "SELECT original,recipe,saved FROM edits WHERE item=?",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        Ok(r.map(|(o, rc, s)| EditInfo {
            recipe: serde_json::from_str(&rc).unwrap_or_default(),
            saved: s,
            original: PathBuf::from(o),
        }))
    }

    /// Replaces the file with the edited image, keeping the first original for revert.
    pub fn save_edit(
        &self,
        id: i64,
        data: &[u8],
        mime: &str,
        recipe: &serde_json::Value,
        keep_details: bool,
    ) -> Result<i64> {
        let d = if keep_details {
            Details::All
        } else {
            Details::None
        };
        self.save_edit_with(id, data, mime, recipe, d)
    }

    pub fn save_edit_with(
        &self,
        id: i64,
        data: &[u8],
        mime: &str,
        recipe: &serde_json::Value,
        details: Details,
    ) -> Result<i64> {
        check_image(data, mime)?;
        self.hash_now(&[id])?;
        let it = self.item(id)?;
        if it.encrypted {
            return self.save_hidden_edit(&it, data, mime, recipe, details);
        }
        let path = PathBuf::from(&it.path);
        if !same_format(&path, mime) {
            return Err(Error::Invalid(
                "this changes the file type: save it as a copy".into(),
            ));
        }
        let prior = self.edit_info(id)?;
        let original = match &prior {
            Some(e) => e.original.clone(),
            None => {
                let dir = self.data_dir().join("originals");
                std::fs::create_dir_all(&dir)?;
                let ext = path
                    .extension()
                    .map(|e| e.to_string_lossy().to_string())
                    .unwrap_or_default();
                let keep = dir.join(format!(
                    "{id}-{}.{ext}",
                    it.hash.clone().unwrap_or_default()
                ));
                std::fs::copy(&path, &keep)?;
                keep
            }
        };
        let out = if mime == "image/jpeg" {
            std::fs::read(&original)
                .ok()
                .and_then(|o| carry_metadata(&o, data, details))
                .unwrap_or_else(|| data.to_vec())
        } else {
            data.to_vec()
        };
        write_atomic(&path, &out)?;
        let nid = self.index_path(&path)?;
        self.wrote(&path);
        self.db().execute(
            "INSERT INTO edits(item,original,recipe,saved) VALUES(?1,?2,?3,?4)
             ON CONFLICT(item) DO UPDATE SET recipe=?3, saved=?4",
            params![
                nid,
                original.to_string_lossy(),
                recipe.to_string(),
                crate::now()
            ],
        )?;
        self.log_item_state(nid)?;
        Ok(nid)
    }

    /// Writes the edited image next to the original (or into `dir` when given) and adds it.
    pub fn save_copy(
        &self,
        id: i64,
        data: &[u8],
        mime: &str,
        keep_details: bool,
        dir: Option<&Path>,
    ) -> Result<i64> {
        let d = if keep_details {
            Details::All
        } else {
            Details::None
        };
        self.save_copy_with(id, data, mime, d, dir, None)
    }

    /// Like [`Library::save_copy`], with a choice of details and a file name (no extension).
    pub fn save_copy_with(
        &self,
        id: i64,
        data: &[u8],
        mime: &str,
        details: Details,
        dir: Option<&Path>,
        name: Option<&str>,
    ) -> Result<i64> {
        check_image(data, mime)?;
        let it = self.item(id)?;
        if it.encrypted {
            return self.save_hidden_copy(&it, data, mime, details, name);
        }
        let src = PathBuf::from(&it.path);
        let ext = ext_for(mime).expect("checked");
        let dir = match dir {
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
            .unwrap_or_else(|| "photo".into());
        let chosen = clean_name(name);
        let mut dest = match &chosen {
            Some(n) => dir.join(format!("{n}.{ext}")),
            None => dir.join(format!("{stem} (edited).{ext}")),
        };
        let mut n = 2;
        while dest.exists() {
            dest = match &chosen {
                Some(c) => dir.join(format!("{c} ({n}).{ext}")),
                None => dir.join(format!("{stem} (edited {n}).{ext}")),
            };
            n += 1;
        }
        let out = if mime == "image/jpeg" {
            std::fs::read(&src)
                .ok()
                .and_then(|o| carry_metadata(&o, data, details))
                .unwrap_or_else(|| data.to_vec())
        } else {
            data.to_vec()
        };
        std::fs::write(&dest, &out)?;
        let nid = self.index_path(&dest)?;
        // Formats that can't carry the date (PNG, WebP, TIFF, AVIF) still sit beside the
        // original in the timeline, unless every detail was removed.
        if details != Details::None {
            self.db().execute(
                "UPDATE items SET taken=? WHERE id=? AND (taken IS NULL OR taken>=?)",
                rusqlite::params![it.taken, nid, crate::now() - 120],
            )?;
        }
        // A copy of a hidden photo is just as private, here and on linked devices.
        if it.hidden {
            self.db()
                .execute("UPDATE items SET hidden=1 WHERE id=?", [nid])?;
            self.hash_now(&[nid])?;
            self.log_item_state(nid)?;
        }
        self.wrote(&dest);
        Ok(nid)
    }

    /// Puts the original back and forgets the edit.
    pub fn revert_edit(&self, id: i64) -> Result<i64> {
        let e = self.edit_info(id)?.ok_or(Error::NotFound)?;
        let it = self.item(id)?;
        if it.encrypted {
            return self.revert_hidden_edit(&it);
        }
        let data = std::fs::read(&e.original)?;
        write_atomic(Path::new(&it.path), &data)?;
        self.db().execute("DELETE FROM edits WHERE item=?", [id])?;
        let _ = std::fs::remove_file(&e.original);
        let nid = self.index_path(Path::new(&it.path))?;
        self.wrote(Path::new(&it.path));
        self.log_item_state(nid)?;
        Ok(nid)
    }

    /// The untouched original of an edited item.
    pub fn original_path(&self, id: i64) -> Result<Option<PathBuf>> {
        Ok(self
            .edit_info(id)?
            .map(|e| e.original)
            .filter(|p| p.exists()))
    }
}

#[cfg(test)]
mod details_tests {
    use super::*;

    /// TIFF with one GPS pointer whose block holds a latitude (3 rationals, 24 bytes).
    fn tiff_with_gps() -> Vec<u8> {
        let mut t = b"II*\0".to_vec();
        t.extend(8u32.to_le_bytes());
        // IFD0 at 8: one entry, GPS pointer to 26
        t.extend(1u16.to_le_bytes());
        t.extend(0x8825u16.to_le_bytes());
        t.extend(4u16.to_le_bytes());
        t.extend(1u32.to_le_bytes());
        t.extend(26u32.to_le_bytes());
        t.extend(0u32.to_le_bytes());
        // GPS IFD at 26: GPSLatitude, RATIONAL x3 at 44
        t.extend(1u16.to_le_bytes());
        t.extend(2u16.to_le_bytes());
        t.extend(5u16.to_le_bytes());
        t.extend(3u32.to_le_bytes());
        t.extend(44u32.to_le_bytes());
        t.extend(0u32.to_le_bytes());
        for v in [40u32, 1, 26, 1, 46, 1] {
            t.extend(v.to_le_bytes());
        }
        t
    }

    #[test]
    fn strip_gps_clears_location() {
        let mut t = tiff_with_gps();
        assert_eq!(t.len(), 68);
        strip_gps(&mut t);
        assert_eq!(&t[26..28], &[0, 0], "GPS block is empty");
        assert!(t[44..].iter().all(|b| *b == 0), "coordinates are zeroed");
        assert_eq!(&t[10..12], &0x8825u16.to_le_bytes(), "IFD0 is untouched");
    }

    #[test]
    fn strip_gps_ignores_junk() {
        let mut j = b"nope".to_vec();
        strip_gps(&mut j);
        let mut short = b"II*\0\xff\xff\xff\xff".to_vec();
        strip_gps(&mut short);
    }

    #[test]
    fn png_to_tiff() {
        let img = image::RgbImage::from_pixel(4, 3, image::Rgb([10, 20, 30]));
        let mut png = std::io::Cursor::new(Vec::new());
        img.write_to(&mut png, image::ImageFormat::Png).unwrap();
        let tif = convert_png(&png.into_inner(), "image/tiff").unwrap();
        let back = image::load_from_memory_with_format(&tif, image::ImageFormat::Tiff).unwrap();
        assert_eq!((back.width(), back.height()), (4, 3));
        assert!(convert_png(b"junk", "image/tiff").is_err());
    }
}
