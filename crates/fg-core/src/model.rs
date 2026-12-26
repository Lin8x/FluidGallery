use crate::db::now;
use crate::query::NOT_IN_HIDDEN_FOLDER;
use crate::{Error, Library, Result};
use rusqlite::{params, OptionalExtension, Row};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Item {
    pub id: i64,
    pub path: String,
    pub name: String,
    pub kind: String,
    pub mime: String,
    pub size: i64,
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub taken: i64,
    pub duration: Option<f64>,
    pub lat: Option<f64>,
    pub lon: Option<f64>,
    pub make: Option<String>,
    pub model: Option<String>,
    pub lens: Option<String>,
    pub iso: Option<i64>,
    pub fnumber: Option<f64>,
    pub exposure: Option<String>,
    pub focal: Option<f64>,
    pub orient: Option<i64>,
    pub fav: bool,
    pub hidden: bool,
    pub deleted: Option<i64>,
    pub missing: bool,
    pub hash: Option<String>,
    /// The file is encrypted (see `vault`): `path` is the encrypted file, and the name, place and
    /// camera are empty until `Library::vault_reveal`.
    #[serde(default)]
    pub encrypted: bool,
    #[serde(skip)]
    pub sealed: Option<Vec<u8>>,
}

pub(crate) const ITEM_COLS: &str = "id,path,name,kind,mime,size,width,height,taken,duration,lat,lon,make,model,lens,iso,fnumber,exposure,focal,orient,fav,hidden,deleted,missing,hash,vault";

impl Item {
    pub(crate) fn from_row(r: &Row) -> rusqlite::Result<Self> {
        let sealed: Option<Vec<u8>> = r.get(25)?;
        Ok(Self {
            id: r.get(0)?,
            path: r.get(1)?,
            name: r.get(2)?,
            kind: r.get(3)?,
            mime: r.get(4)?,
            size: r.get(5)?,
            width: r.get(6)?,
            height: r.get(7)?,
            taken: r.get(8)?,
            duration: r.get(9)?,
            lat: r.get(10)?,
            lon: r.get(11)?,
            make: r.get(12)?,
            model: r.get(13)?,
            lens: r.get(14)?,
            iso: r.get(15)?,
            fnumber: r.get(16)?,
            exposure: r.get(17)?,
            focal: r.get(18)?,
            orient: r.get(19)?,
            fav: r.get::<_, i64>(20)? != 0,
            hidden: r.get::<_, i64>(21)? != 0,
            deleted: r.get(22)?,
            missing: r.get::<_, i64>(23)? != 0,
            hash: r.get(24)?,
            encrypted: sealed.is_some(),
            sealed,
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Album {
    pub id: i64,
    pub name: String,
    pub cover: Option<i64>,
    pub count: i64,
    pub created: i64,
}

/// What can be changed on one or more items at once.
#[derive(Debug, Default, Clone, Deserialize)]
pub struct ItemPatch {
    pub fav: Option<bool>,
    pub hidden: Option<bool>,
    pub taken: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Stats {
    pub items: i64,
    pub photos: i64,
    pub videos: i64,
    pub bytes: i64,
    pub hidden: i64,
    pub trash: i64,
    pub favorites: i64,
    pub albums: i64,
    pub missing: i64,
}

impl Library {
    pub fn item(&self, id: i64) -> Result<Item> {
        let db = self.db();
        db.query_row(
            &format!("SELECT {ITEM_COLS} FROM items WHERE id=?"),
            [id],
            Item::from_row,
        )
        .optional()?
        .ok_or(Error::NotFound)
    }

    /// Showing encrypted items again puts their files back first, which needs the vault open.
    /// Hidden ones are encrypted afterwards, by `vault_hide`.
    pub fn patch(&self, ids: &[i64], p: &ItemPatch) -> Result<usize> {
        if p.hidden == Some(false) {
            for id in ids {
                match self.vault_show(*id) {
                    Ok(()) | Err(Error::NotFound) => {}
                    Err(e) => return Err(e),
                }
            }
        }
        self.hash_now(ids)?;
        let mut db = self.db();
        let tx = db.transaction()?;
        let mut n = 0;
        for id in ids {
            if let Some(v) = p.fav {
                n += tx.execute("UPDATE items SET fav=? WHERE id=?", params![v as i64, id])?;
            }
            if let Some(v) = p.hidden {
                n += tx.execute(
                    "UPDATE items SET hidden=? WHERE id=?",
                    params![v as i64, id],
                )?;
            }
            if let Some(v) = p.taken {
                n += tx.execute("UPDATE items SET taken=? WHERE id=?", params![v, id])?;
            }
        }
        tx.commit()?;
        drop(db);
        if p.hidden == Some(false) {
            // Not hidden any more: other apps may be told about it (see `written`).
            for id in ids {
                if let Ok(it) = self.item(*id) {
                    self.wrote(std::path::Path::new(&it.path));
                }
            }
        }
        Ok(n)
    }

    /// Moves items to the trash. Nothing is removed from disk until [`Library::purge`].
    pub fn trash(&self, ids: &[i64]) -> Result<usize> {
        self.hash_now(ids)?;
        let mut db = self.db();
        let tx = db.transaction()?;
        let t = now();
        let mut n = 0;
        for id in ids {
            n += tx.execute(
                "UPDATE items SET deleted=? WHERE id=? AND deleted IS NULL",
                params![t, id],
            )?;
        }
        tx.commit()?;
        Ok(n)
    }

    pub fn restore(&self, ids: &[i64]) -> Result<usize> {
        self.hash_now(ids)?;
        let mut db = self.db();
        let tx = db.transaction()?;
        let mut n = 0;
        for id in ids {
            n += tx.execute("UPDATE items SET deleted=NULL WHERE id=?", [id])?;
        }
        tx.commit()?;
        Ok(n)
    }

    /// Deletes trashed items for good: the file on disk, its catalog row and its thumbnails.
    /// Only items already in the trash are touched.
    pub fn purge(&self, ids: &[i64]) -> Result<usize> {
        let mut n = 0;
        for id in ids {
            let it = match self.item(*id) {
                Ok(it) => it,
                Err(Error::NotFound) => continue,
                Err(e) => return Err(e),
            };
            if it.deleted.is_none() {
                continue;
            }
            match std::fs::remove_file(&it.path) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(e.into()),
            }
            self.wrote(std::path::Path::new(&it.path));
            crate::thumb::remove_cached(self, *id);
            if let Ok(Some(orig)) = self.original_path(*id) {
                let _ = std::fs::remove_file(orig);
            }
            n += self.db().execute("DELETE FROM items WHERE id=?", [id])?;
        }
        Ok(n)
    }

    /// Purges items that have been in the trash longer than `days`.
    pub fn purge_expired(&self, days: i64) -> Result<usize> {
        let cutoff = now() - days * 86_400;
        let ids: Vec<i64> = {
            let db = self.db();
            let mut st =
                db.prepare("SELECT id FROM items WHERE deleted IS NOT NULL AND deleted < ?")?;
            let v = st
                .query_map([cutoff], |r| r.get(0))?
                .collect::<rusqlite::Result<_>>()?;
            v
        };
        self.purge(&ids)
    }

    // ---------- albums ----------

    pub fn albums(&self) -> Result<Vec<Album>> {
        let db = self.db();
        let mut st = db.prepare(
            &format!("SELECT a.id,a.name,COALESCE(a.cover,(SELECT ai.item FROM album_items ai JOIN items i ON i.id=ai.item WHERE ai.album=a.id AND i.deleted IS NULL AND i.hidden=0 AND {NOT_IN_HIDDEN_FOLDER} ORDER BY i.taken DESC LIMIT 1)),
                    (SELECT COUNT(*) FROM album_items ai JOIN items i ON i.id=ai.item WHERE ai.album=a.id AND i.deleted IS NULL AND i.hidden=0 AND {NOT_IN_HIDDEN_FOLDER}),a.created
             FROM albums a ORDER BY a.name COLLATE NOCASE"),
        )?;
        let v = st
            .query_map([], |r| {
                Ok(Album {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    cover: r.get(2)?,
                    count: r.get(3)?,
                    created: r.get(4)?,
                })
            })?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }

    pub fn album(&self, id: i64) -> Result<Album> {
        self.albums()?
            .into_iter()
            .find(|a| a.id == id)
            .ok_or(Error::NotFound)
    }

    pub fn create_album(&self, name: &str) -> Result<i64> {
        let name = name.trim();
        if name.is_empty() {
            return Err(Error::Invalid("album name is empty".into()));
        }
        let db = self.db();
        db.execute(
            "INSERT INTO albums(name,created,uid) VALUES(?,?,lower(hex(randomblob(16))))",
            params![name, now()],
        )?;
        Ok(db.last_insert_rowid())
    }

    pub fn rename_album(&self, id: i64, name: &str) -> Result<()> {
        let name = name.trim();
        if name.is_empty() {
            return Err(Error::Invalid("album name is empty".into()));
        }
        let n = self
            .db()
            .execute("UPDATE albums SET name=? WHERE id=?", params![name, id])?;
        if n == 0 {
            Err(Error::NotFound)
        } else {
            Ok(())
        }
    }

    pub fn set_album_cover(&self, id: i64, item: Option<i64>) -> Result<()> {
        self.db()
            .execute("UPDATE albums SET cover=? WHERE id=?", params![item, id])?;
        Ok(())
    }

    /// Deletes the album only; its photos stay in the library.
    pub fn delete_album(&self, id: i64) -> Result<()> {
        self.db().execute("DELETE FROM albums WHERE id=?", [id])?;
        Ok(())
    }

    pub fn add_to_album(&self, album: i64, ids: &[i64]) -> Result<usize> {
        self.hash_now(ids)?;
        let mut db = self.db();
        let tx = db.transaction()?;
        let t = now();
        let mut n = 0;
        for id in ids {
            n += tx.execute(
                "INSERT OR IGNORE INTO album_items(album,item,added) VALUES(?,?,?)",
                params![album, id, t],
            )?;
        }
        tx.commit()?;
        Ok(n)
    }

    pub fn remove_from_album(&self, album: i64, ids: &[i64]) -> Result<usize> {
        self.hash_now(ids)?;
        let mut db = self.db();
        let tx = db.transaction()?;
        let mut n = 0;
        for id in ids {
            n += tx.execute(
                "DELETE FROM album_items WHERE album=? AND item=?",
                params![album, id],
            )?;
        }
        tx.commit()?;
        Ok(n)
    }

    /// Combines albums into the first one and deletes the others.
    pub fn merge_albums(&self, into: i64, from: &[i64]) -> Result<()> {
        let mut db = self.db();
        let tx = db.transaction()?;
        for a in from.iter().filter(|a| **a != into) {
            tx.execute(
                "INSERT OR IGNORE INTO album_items(album,item,added) SELECT ?,item,added FROM album_items WHERE album=?",
                params![into, a],
            )?;
            tx.execute("DELETE FROM albums WHERE id=?", [a])?;
        }
        tx.commit()?;
        Ok(())
    }

    pub fn albums_of(&self, item: i64) -> Result<Vec<i64>> {
        let db = self.db();
        let mut st = db.prepare("SELECT album FROM album_items WHERE item=?")?;
        let v = st
            .query_map([item], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }

    // ---------- folders and settings ----------

    pub fn folders(&self) -> Result<Vec<String>> {
        let db = self.db();
        let mut st = db.prepare("SELECT path FROM folders ORDER BY path")?;
        let v = st
            .query_map([], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }

    pub fn add_folder(&self, path: &str) -> Result<()> {
        let p = std::fs::canonicalize(path).map_err(|e| folder_error(path, e.into()))?;
        if let Err(e) = std::fs::read_dir(&p) {
            if p.is_dir() {
                return Err(folder_error(path, e.into()));
            }
        }
        if !p.is_dir() {
            return Err(Error::Invalid(format!("{path} is not a folder")));
        }
        self.db().execute(
            "INSERT OR IGNORE INTO folders(path) VALUES(?)",
            [p.to_string_lossy()],
        )?;
        Ok(())
    }

    /// Stops watching a folder. Its items leave the catalog; files on disk are not touched.
    pub fn remove_folder(&self, path: &str) -> Result<()> {
        let db = self.db();
        db.execute("DELETE FROM folders WHERE path=?", [path])?;
        let prefix = format!(
            "{}{}",
            path.trim_end_matches(std::path::MAIN_SEPARATOR),
            std::path::MAIN_SEPARATOR
        );
        db.execute(
            "DELETE FROM items WHERE substr(path,1,length(?))=?",
            params![prefix, prefix],
        )?;
        Ok(())
    }

    pub fn setting(&self, key: &str) -> Result<Option<String>> {
        Ok(self
            .db()
            .query_row("SELECT value FROM settings WHERE key=?", [key], |r| {
                r.get(0)
            })
            .optional()?)
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        self.db().execute(
            "INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            params![key, value],
        )?;
        Ok(())
    }

    pub fn remove_setting(&self, key: &str) -> Result<()> {
        self.db()
            .execute("DELETE FROM settings WHERE key=?", [key])?;
        Ok(())
    }

    pub fn settings(&self) -> Result<serde_json::Map<String, serde_json::Value>> {
        let db = self.db();
        let mut st = db.prepare("SELECT key,value FROM settings")?;
        let mut m = serde_json::Map::new();
        for r in st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))? {
            let (k, v) = r?;
            m.insert(
                k,
                serde_json::from_str(&v).unwrap_or(serde_json::Value::String(v)),
            );
        }
        Ok(m)
    }

    pub fn stats(&self) -> Result<Stats> {
        let db = self.db();
        Ok(db.query_row(
            &format!("SELECT
               COUNT(*) FILTER (WHERE deleted IS NULL AND hidden=0 AND {V}),
               COUNT(*) FILTER (WHERE deleted IS NULL AND hidden=0 AND {V} AND kind IN ('photo','gif','live')),
               COUNT(*) FILTER (WHERE deleted IS NULL AND hidden=0 AND {V} AND kind='video'),
               COALESCE(SUM(size) FILTER (WHERE missing=0),0),
               COUNT(*) FILTER (WHERE deleted IS NULL AND hidden=1),
               COUNT(*) FILTER (WHERE deleted IS NOT NULL),
               COUNT(*) FILTER (WHERE deleted IS NULL AND hidden=0 AND {V} AND fav=1),
               (SELECT COUNT(*) FROM albums),
               COUNT(*) FILTER (WHERE missing=1)
             FROM items i", V = NOT_IN_HIDDEN_FOLDER),
            [],
            |r| {
                Ok(Stats {
                    items: r.get(0)?,
                    photos: r.get(1)?,
                    videos: r.get(2)?,
                    bytes: r.get(3)?,
                    hidden: r.get(4)?,
                    trash: r.get(5)?,
                    favorites: r.get(6)?,
                    albums: r.get(7)?,
                    missing: r.get(8)?,
                })
            },
        )?)
    }
}

/// Whether `path` is inside the folder `dir` (not the folder itself).
pub(crate) fn inside(path: &str, dir: &str) -> bool {
    let dir = dir.trim_end_matches(std::path::MAIN_SEPARATOR);
    path.strip_prefix(dir)
        .is_some_and(|rest| rest.starts_with(std::path::MAIN_SEPARATOR) && rest.len() > 1)
}

/// Says in words why a library folder can't be used, instead of "os error 13".
pub(crate) fn folder_error(path: &str, e: Error) -> Error {
    match &e {
        Error::Io(io) if io.kind() == std::io::ErrorKind::PermissionDenied => Error::Invalid(format!(
            "FluidGallery isn't allowed to read {path}. Allow it to read your files, then try again."
        )),
        Error::Io(io) if io.kind() == std::io::ErrorKind::NotFound => {
            Error::Invalid(format!("{path} doesn't exist (anymore)."))
        }
        _ => e,
    }
}
