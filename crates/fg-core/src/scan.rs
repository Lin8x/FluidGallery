use crate::db::now;
use crate::meta;
use crate::{Library, Result};
use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use std::collections::HashSet;
use std::ffi::OsStr;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

#[derive(Debug, Default, Clone, Serialize)]
pub struct ScanReport {
    pub seen: u64,
    pub added: u64,
    pub updated: u64,
    pub moved: u64,
    pub missing: u64,
    pub errors: Vec<String>,
}

/// Videos are hashed from their size plus the first and last 4 MiB: enough to find duplicates
/// and moves without reading gigabytes.
const VIDEO_SAMPLE: u64 = 4 * 1024 * 1024;

impl Library {
    /// Scans every library folder.
    pub fn scan_all(&self, progress: &dyn Fn(&ScanReport)) -> Result<ScanReport> {
        let mut total = ScanReport::default();
        let folders = self.folders()?;
        for f in &folders {
            // A folder inside another library folder is scanned with that one.
            if folders.iter().any(|o| o != f && crate::model::inside(f, o)) {
                continue;
            }
            // One folder that can't be read (not allowed, or an SD card that's out) shouldn't
            // stop the others from being scanned.
            let r = match self.scan_folder(Path::new(f), progress) {
                Ok(r) => r,
                Err(e) => {
                    total
                        .errors
                        .push(crate::model::folder_error(f, e).to_string());
                    continue;
                }
            };
            total.seen += r.seen;
            total.added += r.added;
            total.updated += r.updated;
            total.moved += r.moved;
            total.missing += r.missing;
            total.errors.extend(r.errors);
        }
        if total.added + total.updated + total.moved > 0 {
            // Files that just turned up get the favorites, albums and so on that linked
            // devices gave them.
            self.reconcile()?;
        }
        Ok(total)
    }

    /// Adds new and changed files under `root`, notices moved files (same content, new place)
    /// and marks files that are gone as missing. Missing items keep their thumbnails.
    pub fn scan_folder(&self, root: &Path, progress: &dyn Fn(&ScanReport)) -> Result<ScanReport> {
        let mut rep = ScanReport::default();
        let data = std::fs::canonicalize(self.data_dir()).ok();
        let root = std::fs::canonicalize(root)?;
        let mut seen: HashSet<String> = HashSet::new();
        let walker = walkdir::WalkDir::new(&root)
            .follow_links(false)
            .into_iter()
            .filter_entry(|e| {
                let is_data = data.as_deref().map(|d| e.path() == d).unwrap_or(false);
                !(e.depth() > 0 && skipped(e.file_name())) && !is_data
            });
        for e in walker {
            let e = match e {
                Ok(e) => e,
                Err(err) => {
                    rep.errors.push(err.to_string());
                    continue;
                }
            };
            if !e.file_type().is_file() {
                continue;
            }
            let Some((kind, mime)) = meta::kind_of(e.path()) else {
                continue;
            };
            rep.seen += 1;
            let path = e.path().to_string_lossy().to_string();
            seen.insert(path.clone());
            if let Err(err) = self.index_file(e.path(), &path, kind, mime, &mut rep) {
                rep.errors.push(format!("{path}: {err}"));
            }
            if rep.seen % 200 == 0 {
                progress(&rep);
            }
        }
        // Anything under this root we didn't see is missing now.
        let prefix = format!(
            "{}{}",
            root.to_string_lossy()
                .trim_end_matches(std::path::MAIN_SEPARATOR),
            std::path::MAIN_SEPARATOR
        );
        let gone: Vec<i64> = {
            let db = self.db();
            let mut st = db.prepare(
                "SELECT id,path FROM items WHERE missing=0 AND substr(path,1,length(?1))=?1",
            )?;
            let rows = st.query_map([&prefix], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))
            })?;
            let mut v = Vec::new();
            for r in rows {
                let (id, p) = r?;
                if !seen.contains(&p) {
                    v.push(id);
                }
            }
            v
        };
        {
            let mut db = self.db();
            let tx = db.transaction()?;
            for id in &gone {
                tx.execute("UPDATE items SET missing=1 WHERE id=?", [id])?;
            }
            tx.commit()?;
        }
        rep.missing = gone.len() as u64;
        progress(&rep);
        Ok(rep)
    }

    pub(crate) fn index_file(
        &self,
        p: &Path,
        path: &str,
        kind: &str,
        mime: &str,
        rep: &mut ScanReport,
    ) -> Result<Option<i64>> {
        let md = std::fs::metadata(p)?;
        let size = md.len() as i64;
        let mtime = md
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        let existing: Option<(i64, i64, i64, i64)> = self
            .db()
            .query_row(
                "SELECT id,size,mtime,missing FROM items WHERE path=?",
                [path],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .optional()?;
        if let Some((id, s, m, missing)) = existing {
            if s == size && m == mtime {
                if missing != 0 {
                    self.db()
                        .execute("UPDATE items SET missing=0 WHERE id=?", [id])?;
                }
                return Ok(None);
            }
        }
        let hash = hash_file(p, kind == "video", md.len())?;
        let b = meta::read_basic(p, kind);
        let taken = b.taken.unwrap_or(mtime);
        let name = p
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        let db = self.db();
        if let Some((id, ..)) = existing {
            db.execute(
                "UPDATE items SET size=?,mtime=?,hash=?,width=?,height=?,taken=?,duration=?,lat=?,lon=?,make=?,model=?,lens=?,iso=?,fnumber=?,exposure=?,focal=?,orient=?,missing=0 WHERE id=?",
                params![size, mtime, hash, b.width, b.height, taken, b.duration, b.lat, b.lon, b.make, b.model, b.lens, b.iso, b.fnumber, b.exposure, b.focal, b.orient, id],
            )?;
            drop(db);
            crate::thumb::remove_cached(self, id);
            rep.updated += 1;
            return Ok(Some(id));
        }
        // Same content as an item whose file disappeared: it was moved or renamed.
        // (The old file may not be marked missing yet if the scan hasn't reached that point.)
        let moved: Option<i64> = {
            let mut st = db.prepare("SELECT id,path FROM items WHERE hash=? AND size=?")?;
            let rows = st.query_map(params![hash, size], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))
            })?;
            let mut found = None;
            for r in rows {
                let (id, old) = r?;
                if !Path::new(&old).exists() {
                    found = Some(id);
                    break;
                }
            }
            found
        };
        if let Some(id) = moved {
            db.execute(
                "UPDATE items SET path=?,name=?,mtime=?,missing=0 WHERE id=?",
                params![path, name, mtime, id],
            )?;
            rep.moved += 1;
            return Ok(Some(id));
        }
        db.execute(
            "INSERT INTO items(path,name,kind,mime,size,mtime,hash,width,height,taken,duration,lat,lon,make,model,lens,iso,fnumber,exposure,focal,orient,added)
             VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            params![path, name, kind, mime, size, mtime, hash, b.width, b.height, taken, b.duration, b.lat, b.lon, b.make, b.model, b.lens, b.iso, b.fnumber, b.exposure, b.focal, b.orient, now()],
        )?;
        rep.added += 1;
        Ok(Some(db.last_insert_rowid()))
    }

    /// Brings just these files and folders up to date, as a full scan would, without reading
    /// the rest of the library: new and changed files are added, folders are checked inside,
    /// and paths that are gone are marked missing (with everything under them). For changes
    /// the system reports as they happen (a file watcher, Android's media index), so a new
    /// photo shows up within a second instead of at the next full scan. Paths outside the
    /// library folders, or that a scan would skip (hidden folders and the like), are ignored.
    /// Also returns the ids of the items added, changed or moved.
    pub fn index_paths(&self, paths: &[PathBuf]) -> Result<(ScanReport, Vec<i64>)> {
        let mut rep = ScanReport::default();
        let mut ids = Vec::new();
        let folders: Vec<PathBuf> = self.folders()?.into_iter().map(PathBuf::from).collect();
        let data = std::fs::canonicalize(self.data_dir()).ok();
        let mut paths: Vec<PathBuf> = paths.iter().map(|p| real_path(p)).collect();
        paths.sort();
        paths.dedup();
        // A folder in the list is checked whole, so the files under it needn't be again.
        let mut kept: Vec<PathBuf> = Vec::new();
        for p in paths {
            if kept.last().is_some_and(|k| p.starts_with(k) && k.is_dir()) {
                continue;
            }
            kept.push(p);
        }
        for p in kept {
            let Some(root) = folders.iter().find(|f| p.starts_with(f)) else {
                continue;
            };
            let rel = p.strip_prefix(root).unwrap_or(&p);
            if rel.iter().any(skipped) || data.as_deref().is_some_and(|d| p.starts_with(d)) {
                continue;
            }
            let path = p.to_string_lossy().to_string();
            match std::fs::symlink_metadata(&p) {
                Ok(md) if md.is_dir() => match self.scan_folder(&p, &|_| {}) {
                    Ok(r) => {
                        rep.seen += r.seen;
                        rep.added += r.added;
                        rep.updated += r.updated;
                        rep.moved += r.moved;
                        rep.missing += r.missing;
                        rep.errors.extend(r.errors);
                    }
                    Err(e) => rep.errors.push(format!("{path}: {e}")),
                },
                Ok(md) if md.is_file() => {
                    let Some((kind, mime)) = meta::kind_of(&p) else {
                        continue;
                    };
                    rep.seen += 1;
                    match self.index_file(&p, &path, kind, mime, &mut rep) {
                        Ok(Some(id)) => ids.push(id),
                        Ok(None) => {}
                        Err(e) => rep.errors.push(format!("{path}: {e}")),
                    }
                }
                // Links aren't followed by a scan either.
                Ok(_) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                    let under = format!(
                        "{}{}",
                        path.trim_end_matches(std::path::MAIN_SEPARATOR),
                        std::path::MAIN_SEPARATOR
                    );
                    rep.missing += self.db().execute(
                        "UPDATE items SET missing=1 WHERE missing=0 AND (path=?1 OR substr(path,1,length(?2))=?2)",
                        params![path, under],
                    )? as u64;
                }
                Err(e) => rep.errors.push(format!("{path}: {e}")),
            }
        }
        if rep.added + rep.updated + rep.moved > 0 {
            self.reconcile()?;
        }
        Ok((rep, ids))
    }

    /// Marks missing every item whose file is gone, without looking for new files: cheap
    /// enough to run whenever something may have been deleted outside the app.
    pub fn check_missing(&self) -> Result<u64> {
        let all: Vec<(i64, String)> = {
            let db = self.db();
            let mut st = db.prepare("SELECT id,path FROM items WHERE missing=0")?;
            let rows = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
            rows.collect::<rusqlite::Result<_>>()?
        };
        // A folder that can't be read right now (an SD card that's out) is left alone, as a
        // scan would.
        let readable: Vec<PathBuf> = self
            .folders()?
            .into_iter()
            .map(PathBuf::from)
            .filter(|f| std::fs::read_dir(f).is_ok())
            .collect();
        let gone: Vec<i64> = all
            .into_iter()
            .filter(|(_, p)| {
                readable.iter().any(|f| Path::new(p).starts_with(f))
                    && matches!(std::fs::symlink_metadata(p), Err(e) if e.kind() == std::io::ErrorKind::NotFound)
            })
            .map(|(id, _)| id)
            .collect();
        let mut db = self.db();
        let tx = db.transaction()?;
        for id in &gone {
            tx.execute("UPDATE items SET missing=1 WHERE id=?", [id])?;
        }
        tx.commit()?;
        Ok(gone.len() as u64)
    }

    /// Items that don't have a grid thumbnail yet (for background generation after a scan).
    pub fn without_thumbs(&self, limit: i64) -> Result<Vec<crate::Item>> {
        let items = self.list(&crate::Filter {
            limit: Some(5000),
            hidden_folders: true,
            ..Default::default()
        })?;
        let hidden = self.list(&crate::Filter {
            view: crate::View::Hidden,
            limit: Some(5000),
            ..Default::default()
        })?;
        Ok(items
            .into_iter()
            .chain(hidden)
            .filter(|i| !i.missing && !crate::thumb::path(self, i.id, crate::thumb::SMALL).exists())
            .take(limit as usize)
            .collect())
    }
}

/// Folders and files a scan leaves out: hidden ones, NAS thumbnail folders and the recycle bin.
fn skipped(name: &OsStr) -> bool {
    name.to_str().is_some_and(|n| n.starts_with('.')) || name == "@eaDir" || name == "$RECYCLE.BIN"
}

/// The path as the library folders store it (they're canonical): the file's own when it
/// exists, else its folder's with the name added, since a deleted file can't be resolved.
fn real_path(p: &Path) -> PathBuf {
    if let Ok(r) = std::fs::canonicalize(p) {
        return r;
    }
    match (
        p.parent().and_then(|d| std::fs::canonicalize(d).ok()),
        p.file_name(),
    ) {
        (Some(d), Some(n)) => d.join(n),
        _ => p.to_path_buf(),
    }
}

/// The content hash the catalog uses to match a file across moves and devices.
pub fn content_hash(p: &Path) -> Result<String> {
    let len = std::fs::metadata(p)?.len();
    let video = crate::meta::kind_of(p)
        .map(|(k, _)| k == "video")
        .unwrap_or(false);
    hash_file(p, video, len)
}

fn hash_file(p: &Path, sample: bool, len: u64) -> Result<String> {
    let mut f = std::fs::File::open(p)?;
    let mut h = blake3::Hasher::new();
    if sample && len > 2 * VIDEO_SAMPLE {
        h.update(&len.to_le_bytes());
        let mut buf = vec![0u8; VIDEO_SAMPLE as usize];
        f.read_exact(&mut buf)?;
        h.update(&buf);
        f.seek(SeekFrom::End(-(VIDEO_SAMPLE as i64)))?;
        f.read_exact(&mut buf)?;
        h.update(&buf);
    } else {
        std::io::copy(&mut f, &mut h)?;
    }
    Ok(h.finalize().to_hex()[..32].to_string())
}
