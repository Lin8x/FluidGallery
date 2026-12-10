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

/// Copies the original's EXIF (camera, dates, location) into the edited JPEG.
fn carry_metadata(original: &[u8], edited: &[u8]) -> Option<Vec<u8>> {
    let src = img_parts::jpeg::Jpeg::from_bytes(Bytes::copy_from_slice(original)).ok()?;
    let mut exif = src.exif()?.to_vec();
    upright(&mut exif);
    let mut out = img_parts::jpeg::Jpeg::from_bytes(Bytes::copy_from_slice(edited)).ok()?;
    out.set_exif(Some(Bytes::from(exif)));
    Some(out.encoder().bytes().to_vec())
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

fn check_image(data: &[u8], mime: &str) -> Result<()> {
    let fmt = match mime {
        "image/jpeg" => image::ImageFormat::Jpeg,
        "image/png" => image::ImageFormat::Png,
        "image/webp" => image::ImageFormat::WebP,
        _ => return Err(Error::Invalid("save as JPEG, PNG or WebP".into())),
    };
    // Only the header: enough to refuse anything that isn't an image of that kind.
    image::ImageReader::with_format(std::io::Cursor::new(data), fmt)
        .into_dimensions()
        .map_err(|_| Error::Invalid("that isn't a valid image".into()))?;
    Ok(())
}

impl Library {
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
        check_image(data, mime)?;
        let it = self.item(id)?;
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
        let out = if keep_details && mime == "image/jpeg" {
            std::fs::read(&original)
                .ok()
                .and_then(|o| carry_metadata(&o, data))
                .unwrap_or_else(|| data.to_vec())
        } else {
            data.to_vec()
        };
        write_atomic(&path, &out)?;
        let nid = self.index_path(&path)?;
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
        check_image(data, mime)?;
        let it = self.item(id)?;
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
        let mut dest = dir.join(format!("{stem} (edited).{ext}"));
        let mut n = 2;
        while dest.exists() {
            dest = dir.join(format!("{stem} (edited {n}).{ext}"));
            n += 1;
        }
        let out = if keep_details && mime == "image/jpeg" {
            std::fs::read(&src)
                .ok()
                .and_then(|o| carry_metadata(&o, data))
                .unwrap_or_else(|| data.to_vec())
        } else {
            data.to_vec()
        };
        std::fs::write(&dest, &out)?;
        self.index_path(&dest)
    }

    /// Puts the original back and forgets the edit.
    pub fn revert_edit(&self, id: i64) -> Result<i64> {
        let e = self.edit_info(id)?.ok_or(Error::NotFound)?;
        let it = self.item(id)?;
        let data = std::fs::read(&e.original)?;
        write_atomic(Path::new(&it.path), &data)?;
        self.db().execute("DELETE FROM edits WHERE item=?", [id])?;
        let _ = std::fs::remove_file(&e.original);
        let nid = self.index_path(Path::new(&it.path))?;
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
