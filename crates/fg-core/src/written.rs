//! Telling the system about files this library writes. Android keeps an index of the phone's
//! photos and videos (MediaStore), and other apps only see what's in it: a photo saved by path
//! stays invisible to them until something asks Android to look at the file. The library notes
//! what it wrote or deleted here, and the Android app hands that on (GalleryActivity.kt).

use crate::query::NOT_IN_HIDDEN_FOLDER;
use crate::{Library, Result};
use rusqlite::OptionalExtension;
use std::path::{Path, PathBuf};

/// Nobody collects the list on other systems: keep it from growing without end.
const MOST: usize = 10_000;

impl Library {
    /// Notes a file that was written, replaced or deleted.
    pub fn wrote(&self, p: &Path) {
        let mut w = self.written.lock().unwrap_or_else(|e| e.into_inner());
        if w.len() < MOST {
            w.insert(p.to_path_buf());
        }
    }

    /// What was written or deleted since the last call. Hidden photos, and those in hidden
    /// folders, are left out: other apps shouldn't be pointed to them.
    pub fn take_written(&self) -> Result<Vec<String>> {
        let all = std::mem::take(&mut *self.written.lock().unwrap_or_else(|e| e.into_inner()));
        let db = self.db();
        let mut st = db.prepare(&format!(
            "SELECT hidden=0 AND {NOT_IN_HIDDEN_FOLDER} FROM items i WHERE path=?"
        ))?;
        let mut out = Vec::new();
        for p in all {
            let path = real(&p).to_string_lossy().to_string();
            let shown: Option<bool> = st.query_row([&path], |r| r.get(0)).optional()?;
            match shown {
                Some(true) => out.push(path),
                Some(false) => {}
                None if !p.exists() => out.push(path),
                // Not in the catalog yet, so it isn't known whether it's hidden: ask again later.
                None => self.wrote(&p),
            }
        }
        Ok(out)
    }

    /// Every file of the library other apps may see: on this device and not hidden.
    pub fn shown_paths(&self) -> Result<Vec<String>> {
        let db = self.db();
        let mut st = db.prepare(&format!(
            "SELECT path FROM items i WHERE missing=0 AND deleted IS NULL AND hidden=0 AND {NOT_IN_HIDDEN_FOLDER} ORDER BY id"
        ))?;
        let v = st
            .query_map([], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }
}

/// The catalog keeps real paths (`index_path`).
fn real(p: &Path) -> PathBuf {
    std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf())
}
