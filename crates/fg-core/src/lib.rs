//! FluidGallery core: the catalog of photos and videos, folder scanning, metadata,
//! thumbnails, albums, favorites, hidden items and the trash.
//!
//! Everything here is synchronous and runs on the caller's thread. The catalog is one
//! SQLite file in WAL mode; thumbnails are cached as small JPEG files next to it and are
//! kept even after the original is gone, so a photo that was backed up and removed from
//! this device can still be recognized.

#[cfg(feature = "ai")]
pub mod ai;
pub mod backup;
mod db;
pub mod edit;
pub mod folders;
pub mod meta;
mod model;
mod opened;
pub mod privacy;
mod query;
mod scan;
pub mod sync;

/// Small sealing helpers shared by backups and device linking.
pub mod crypto {
    pub use crate::backup::{argon2id, hex, open_blob, random, seal, unhex};
}
pub mod thumb;
pub mod unmark;
pub mod vault;
pub mod video;
mod written;

pub use db::now;
pub use folders::{FolderEntry, FolderPage};
pub use model::*;
pub use query::{Filter, IndexRow, View};
pub use scan::{content_hash, ScanReport};

use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("database: {0}")]
    Db(#[from] rusqlite::Error),
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
    #[error("image: {0}")]
    Image(#[from] image::ImageError),
    #[error("not found")]
    NotFound,
    #[error("{0}")]
    Invalid(String),
}

pub type Result<T> = std::result::Result<T, Error>;

/// One library: a catalog database plus its thumbnail cache.
pub struct Library {
    pub(crate) conn: Mutex<rusqlite::Connection>,
    data_dir: PathBuf,
    /// Files this library wrote or deleted, for the system's own photo index (see `written`).
    written: Mutex<std::collections::BTreeSet<PathBuf>>,
    vault: vault::State,
}

impl Library {
    /// Opens (or creates) the library whose catalog and cache live in `data_dir`.
    pub fn open(data_dir: impl AsRef<Path>) -> Result<Self> {
        let data_dir = data_dir.as_ref().to_path_buf();
        std::fs::create_dir_all(data_dir.join("thumbs"))?;
        let conn = db::open(&data_dir.join("catalog.db"))?;
        Ok(Self {
            conn: Mutex::new(conn),
            data_dir,
            written: Mutex::default(),
            vault: Default::default(),
        })
    }

    /// An in-memory library for tests. Thumbnails go to `data_dir`.
    pub fn open_in_memory(data_dir: impl AsRef<Path>) -> Result<Self> {
        let data_dir = data_dir.as_ref().to_path_buf();
        std::fs::create_dir_all(data_dir.join("thumbs"))?;
        let conn = db::open_memory()?;
        Ok(Self {
            conn: Mutex::new(conn),
            data_dir,
            written: Mutex::default(),
            vault: Default::default(),
        })
    }

    pub fn data_dir(&self) -> &Path {
        &self.data_dir
    }

    pub(crate) fn db(&self) -> std::sync::MutexGuard<'_, rusqlite::Connection> {
        self.conn.lock().unwrap_or_else(|e| e.into_inner())
    }
}
