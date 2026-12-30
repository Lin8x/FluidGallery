//! Files another app only wanted to show ("Open with", "Edit with").
//!
//! The viewer and the editors work on catalog items, so such a file gets one, marked `opened`.
//! It's kept out of the library, search, albums, people, backups and linked devices, because
//! looking at a file isn't adding it: FluidCamera's private captures, for one, must not turn up
//! in the gallery. When it's closed the item goes again, together with the app's own copy of
//! the file, unless something was done to it that's worth keeping.

use crate::{Error, Library, Result};
use rusqlite::{params, OptionalExtension};
use std::path::{Path, PathBuf};

/// Where the Android app copies files it can't reach by path (GalleryActivity.copyIn).
pub(crate) const COPIES: &str = "/io.github.lin8x.fluidgallery/files/Opened/";

/// The app's own copy, which it may delete, and not the other app's file.
fn is_copy(path: &str) -> bool {
    path.contains(COPIES)
}

impl Library {
    /// The item for a file another app opened. A file that isn't in the library, and that a
    /// scan wouldn't add either, stays out of it until [`Library::close_opened`] decides.
    pub fn open_file(&self, p: &Path) -> Result<i64> {
        let p = std::fs::canonicalize(p)?;
        let path = p.to_string_lossy().to_string();
        let known: Option<i64> = self
            .db()
            .query_row("SELECT id FROM items WHERE path=?", [&path], |r| r.get(0))
            .optional()?;
        if known.is_some() || (!is_copy(&path) && self.scans(&p)?) {
            return self.index_path(&p);
        }
        self.add_opened(&p)
    }

    /// Done looking at these opened files (all of them with None). Those that were edited, made
    /// a favorite, hidden or put in an album join the library. `saved_back` are edits the other
    /// app has got back, which is where they belong. Returns how many items went.
    pub fn close_opened(&self, ids: Option<&[i64]>, saved_back: &[i64]) -> Result<usize> {
        type Row = (i64, String, bool, bool, bool);
        let rows: Vec<Row> = {
            let db = self.db();
            let mut st = db.prepare(
                "SELECT id, path, deleted IS NOT NULL,
                   fav=1 OR hidden=1 OR id IN (SELECT item FROM album_items),
                   id IN (SELECT item FROM edits)
                 FROM items WHERE opened=1",
            )?;
            let v = st
                .query_map([], |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
                })?
                .collect::<rusqlite::Result<_>>()?;
            v
        };
        let mut n = 0;
        for (id, path, deleted, chosen, edited) in rows {
            if ids.is_some_and(|ids| !ids.contains(&id)) {
                continue;
            }
            let copy = is_copy(&path);
            let keep = if deleted {
                // Deleting a copy is done at once; the other app's file goes by the trash.
                !copy
            } else {
                chosen
                    || (edited && !saved_back.contains(&id))
                    || (!copy && self.scans(Path::new(&path))?)
            };
            if keep {
                self.db()
                    .execute("UPDATE items SET opened=0 WHERE id=?", [id])?;
                continue;
            }
            if copy {
                match std::fs::remove_file(&path) {
                    Ok(()) => {}
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                    Err(e) => return Err(e.into()),
                }
                // Each copy has a folder of its own; this leaves one that isn't empty alone.
                if let Some(dir) = Path::new(&path).parent() {
                    let _ = std::fs::remove_dir(dir);
                }
            }
            let original: Option<PathBuf> = self.original_path(id)?;
            n += self
                .db()
                .execute("DELETE FROM items WHERE id=? AND opened=1", params![id])?;
            crate::thumb::remove_cached(self, id);
            if let Some(o) = original {
                let _ = std::fs::remove_file(o);
            }
        }
        Ok(n)
    }

    fn add_opened(&self, p: &Path) -> Result<i64> {
        let (kind, mime) =
            crate::meta::kind_of(p).ok_or_else(|| Error::Invalid("not a photo or video".into()))?;
        self.insert_opened(p, kind, mime)
    }
}
