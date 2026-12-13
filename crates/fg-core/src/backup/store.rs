//! Where a backup's files are kept: a folder here, or a storage service the server reaches
//! over the network (S3, WebDAV, the services rclone knows). Keys are `/`-separated paths
//! inside the backup, such as `snapshots/1765000000-a1b2c3` or `data/ab/abcdef…`.

use crate::{Error, Result};
use std::path::{Path, PathBuf};

/// Storage for one backup. Everything stored is already encrypted.
pub trait Store: Send + Sync {
    /// Reads a whole file. A missing file is an `io::ErrorKind::NotFound` error
    /// (see [`not_found`]).
    fn get(&self, key: &str) -> Result<Vec<u8>>;
    /// Writes a whole file, so that a reader sees either nothing or all of it.
    fn put(&self, key: &str, data: &[u8]) -> Result<()>;
    /// Every file under `dir` (searching inside its subfolders), as paths relative to `dir`,
    /// with their sizes. A missing `dir` gives an empty list.
    fn list(&self, dir: &str) -> Result<Vec<(String, u64)>>;
    /// Removes a file. Removing one that isn't there is fine.
    fn delete(&self, key: &str) -> Result<()>;
    /// Gets the place ready before the first write (creates folders, for example).
    fn prepare(&self) -> Result<()> {
        Ok(())
    }
}

/// The error a [`Store`] returns for a file that isn't there.
pub fn not_found(key: &str) -> Error {
    Error::Io(std::io::Error::new(
        std::io::ErrorKind::NotFound,
        format!("{key} not found"),
    ))
}

pub fn is_not_found(e: &Error) -> bool {
    matches!(e, Error::Io(e) if e.kind() == std::io::ErrorKind::NotFound)
}

/// A folder on this computer: a second disk, a USB drive or a mounted network share.
pub struct Folder(PathBuf);

impl Folder {
    pub fn new(dir: impl AsRef<Path>) -> Self {
        Folder(dir.as_ref().to_path_buf())
    }

    pub fn dir(&self) -> &Path {
        &self.0
    }

    fn path(&self, key: &str) -> PathBuf {
        key.split('/').fold(self.0.clone(), |p, c| p.join(c))
    }
}

impl Store for Folder {
    fn get(&self, key: &str) -> Result<Vec<u8>> {
        Ok(std::fs::read(self.path(key))?)
    }

    fn put(&self, key: &str, data: &[u8]) -> Result<()> {
        super::write_atomic(&self.path(key), data)
    }

    fn list(&self, dir: &str) -> Result<Vec<(String, u64)>> {
        fn walk(p: &Path, rel: &str, out: &mut Vec<(String, u64)>) -> std::io::Result<()> {
            for e in std::fs::read_dir(p)? {
                let e = e?;
                let Ok(name) = e.file_name().into_string() else {
                    continue;
                };
                let r = if rel.is_empty() {
                    name.clone()
                } else {
                    format!("{rel}/{name}")
                };
                let t = e.file_type()?;
                if t.is_dir() {
                    walk(&e.path(), &r, out)?;
                } else if !name.contains(".tmp") {
                    out.push((r, e.metadata().map(|m| m.len()).unwrap_or(0)));
                }
            }
            Ok(())
        }
        let mut out = Vec::new();
        match walk(&self.path(dir), "", &mut out) {
            Ok(()) => Ok(out),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(vec![]),
            Err(e) => Err(e.into()),
        }
    }

    fn delete(&self, key: &str) -> Result<()> {
        match std::fs::remove_file(self.path(key)) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.into()),
            _ => Ok(()),
        }
    }

    fn prepare(&self) -> Result<()> {
        std::fs::create_dir_all(self.0.join("data"))?;
        std::fs::create_dir_all(self.0.join("snapshots"))?;
        Ok(())
    }
}
