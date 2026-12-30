use crate::model::{Item, ITEM_COLS};
use crate::{Library, Result};
use rusqlite::types::Value;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum View {
    #[default]
    Library,
    Favorites,
    Videos,
    Photos,
    Hidden,
    Trash,
    /// Originals no longer on disk; only their saved previews remain.
    Missing,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct Filter {
    #[serde(default)]
    pub view: View,
    pub album: Option<i64>,
    /// Only photos showing this person.
    pub person: Option<i64>,
    /// Free text: matched against the file name, camera, lens and folder.
    pub q: Option<String>,
    /// Unix seconds, inclusive.
    pub from: Option<i64>,
    /// Unix seconds, exclusive.
    pub to: Option<i64>,
    pub camera: Option<String>,
    /// Only items with a location inside this box: south, west, north, east.
    pub bbox: Option<[f64; 4]>,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
    /// "taken" (newest first, the default), "oldest", "name", "size", "added".
    pub sort: Option<String>,
    /// Only the photos and videos right in this folder (not in its subfolders). Browsing a
    /// folder shows it even when it's hidden from the gallery.
    pub folder: Option<String>,
    /// Only these items (the rest of the filter still applies).
    #[serde(default)]
    pub ids: Option<Vec<i64>>,
    /// Also items in folders hidden from the gallery (backups and previews need every item).
    #[serde(skip)]
    pub hidden_folders: bool,
    /// Only the decoy library (set by the server for a decoy unlock, never by a client).
    #[serde(skip)]
    pub decoy: bool,
}

/// One item in [`Library::index`]: id, taken, file time, size, flags and duration in seconds.
/// Flags: the kind (0 photo, 1 video, 2 GIF, 3 live), plus 4 for a favorite and 8 when the
/// original is gone. Sent as a plain list to keep it small.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct IndexRow(pub i64, pub i64, pub i64, pub i64, pub i64, pub i64);

#[derive(Debug, Clone, Serialize)]
pub struct Bucket {
    /// "2024", "2024-06" or "2024-06-21".
    pub key: String,
    pub count: i64,
    pub cover: i64,
    pub from: i64,
    pub to: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct Place {
    pub lat: f64,
    pub lon: f64,
    pub count: i64,
    pub cover: i64,
    pub from: i64,
    pub to: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct DupGroup {
    pub hash: String,
    pub items: Vec<Item>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Cleanup {
    pub duplicates: i64,
    pub duplicate_bytes: i64,
    pub screenshots: i64,
    pub screenshot_bytes: i64,
    pub large_videos: i64,
    pub large_video_bytes: i64,
}

#[cfg(windows)]
macro_rules! sep {
    () => {
        "\\"
    };
}
#[cfg(not(windows))]
macro_rules! sep {
    () => {
        "/"
    };
}
/// The path separator, as it's written in the catalog's paths.
pub(crate) const SEP: &str = sep!();
/// `i.path` is not in a folder hidden from the gallery, nor in any folder inside one, and isn't
/// just being looked at for another app (see `opened`).
pub(crate) const NOT_IN_HIDDEN_FOLDER: &str = concat!(
    "i.opened=0 AND NOT EXISTS (SELECT 1 FROM hidden_folders hf WHERE substr(i.path,1,length(hf.path)+1)=hf.path||'",
    sep!(),
    "')"
);

pub(crate) const SCREENSHOT: &str = "(lower(name) LIKE 'screenshot%' OR lower(name) LIKE 'screen shot%' OR lower(name) LIKE 'scr\\_%' ESCAPE '\\' OR lower(path) LIKE '%/screenshots/%')";
/// The decoy library: item ids saved by the server under the setting `lock_decoy_items`.
pub(crate) const DECOY_IDS: &str = "(SELECT CAST(value AS INTEGER) FROM json_each(COALESCE((SELECT value FROM settings WHERE key='lock_decoy_items'),'[]')))";
pub const LARGE_VIDEO_BYTES: i64 = 200 * 1024 * 1024;

impl Filter {
    fn where_sql(&self, args: &mut Vec<Value>) -> String {
        let mut w: Vec<String> = Vec::new();
        match self.view {
            View::Trash => w.push("i.deleted IS NOT NULL".into()),
            View::Hidden => w.push("i.deleted IS NULL AND i.hidden=1".into()),
            v => {
                w.push("i.deleted IS NULL AND i.hidden=0".into());
                w.push("i.opened=0".into());
                if self.folder.is_none() && !self.hidden_folders {
                    w.push(NOT_IN_HIDDEN_FOLDER.into());
                }
                match v {
                    View::Favorites => w.push("i.fav=1".into()),
                    View::Videos => w.push("i.kind='video'".into()),
                    View::Photos => w.push("i.kind<>'video'".into()),
                    View::Missing => w.push("i.missing=1".into()),
                    _ => {}
                }
            }
        }
        if self.decoy {
            w.push(format!("i.id IN {DECOY_IDS}"));
        }
        if let Some(a) = self.album {
            w.push("i.id IN (SELECT item FROM album_items WHERE album=?)".into());
            args.push(Value::Integer(a));
        }
        if let Some(dir) = &self.folder {
            let prefix = format!("{}{SEP}", dir.trim_end_matches(SEP));
            w.push("substr(i.path,1,length(?))=? AND instr(substr(i.path,length(?)+1),?)=0".into());
            for _ in 0..3 {
                args.push(Value::Text(prefix.clone()));
            }
            args.push(Value::Text(SEP.into()));
        }
        if let Some(ids) = &self.ids {
            let list: Vec<String> = ids.iter().map(i64::to_string).collect();
            w.push(format!("i.id IN ({})", list.join(",")));
        }
        if let Some(p) = self.person {
            w.push("i.id IN (SELECT item FROM faces WHERE person=?)".into());
            args.push(Value::Integer(p));
        }
        if let Some(q) = self.q.as_deref().map(str::trim).filter(|q| !q.is_empty()) {
            for word in q.split_whitespace() {
                let like = format!(
                    "%{}%",
                    word.replace('\\', "\\\\")
                        .replace('%', "\\%")
                        .replace('_', "\\_")
                );
                w.push("(i.path LIKE ? ESCAPE '\\' OR COALESCE(i.make,'')||' '||COALESCE(i.model,'') LIKE ? ESCAPE '\\' OR COALESCE(i.lens,'') LIKE ? ESCAPE '\\')".into());
                for _ in 0..3 {
                    args.push(Value::Text(like.clone()));
                }
            }
        }
        if let Some(f) = self.from {
            w.push("i.taken>=?".into());
            args.push(Value::Integer(f));
        }
        if let Some(t) = self.to {
            w.push("i.taken<?".into());
            args.push(Value::Integer(t));
        }
        if let Some(c) = &self.camera {
            w.push("TRIM(COALESCE(i.make,'')||' '||COALESCE(i.model,''))=?".into());
            args.push(Value::Text(c.clone()));
        }
        if let Some([s, wst, n, e]) = self.bbox {
            w.push("i.lat BETWEEN ? AND ? AND i.lon BETWEEN ? AND ?".into());
            args.extend([
                Value::Real(s),
                Value::Real(n),
                Value::Real(wst),
                Value::Real(e),
            ]);
        }
        w.join(" AND ")
    }

    fn order_sql(&self) -> &'static str {
        match self.sort.as_deref() {
            Some("oldest") => "i.taken ASC, i.id ASC",
            Some("name") => "i.name COLLATE NOCASE ASC",
            Some("size") => "i.size DESC",
            Some("added") => "i.added DESC, i.id DESC",
            _ if self.view == View::Trash => "i.deleted DESC",
            _ => "i.taken DESC, i.id DESC",
        }
    }
}

impl Library {
    pub fn list(&self, f: &Filter) -> Result<Vec<Item>> {
        let mut args = Vec::new();
        let w = f.where_sql(&mut args);
        let sql = format!(
            "SELECT {} FROM items i WHERE {w} ORDER BY {} LIMIT ? OFFSET ?",
            ITEM_COLS
                .split(',')
                .map(|c| format!("i.{c}"))
                .collect::<Vec<_>>()
                .join(","),
            f.order_sql()
        );
        args.push(Value::Integer(f.limit.unwrap_or(500).max(1)));
        args.push(Value::Integer(f.offset.unwrap_or(0).max(0)));
        let db = self.db();
        let mut st = db.prepare(&sql)?;
        let v = st
            .query_map(rusqlite::params_from_iter(args), Item::from_row)?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }

    /// Every matching item in order, with only what the grid needs to lay them all out:
    /// tens of thousands take a few milliseconds and a few hundred kilobytes, so the whole
    /// library can be scrolled at once. `limit` and `offset` don't apply.
    pub fn index(&self, f: &Filter) -> Result<Vec<IndexRow>> {
        let mut args = Vec::new();
        let w = f.where_sql(&mut args);
        let db = self.db();
        let mut st = db.prepare(&format!(
            "SELECT i.id,i.taken,i.mtime,i.size,i.kind,i.fav,i.missing,i.duration
             FROM items i WHERE {w} ORDER BY {}",
            f.order_sql()
        ))?;
        let v = st
            .query_map(rusqlite::params_from_iter(args), |r| {
                let kind = match r.get_ref(4)?.as_str()? {
                    "video" => 1,
                    "gif" => 2,
                    "live" => 3,
                    _ => 0,
                };
                Ok(IndexRow(
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    kind + 4 * r.get::<_, i64>(5)? + 8 * r.get::<_, i64>(6)?,
                    r.get::<_, Option<f64>>(7)?.map_or(0, |d| d.round() as i64),
                ))
            })?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }

    pub fn count(&self, f: &Filter) -> Result<i64> {
        let mut args = Vec::new();
        let w = f.where_sql(&mut args);
        let db = self.db();
        Ok(db.query_row(
            &format!("SELECT COUNT(*) FROM items i WHERE {w}"),
            rusqlite::params_from_iter(args),
            |r| r.get(0),
        )?)
    }

    /// Groups the filtered items by year, month or day (local time is the client's job:
    /// pass `tz_offset` in seconds east of UTC).
    pub fn timeline(&self, f: &Filter, scale: &str, tz_offset: i64) -> Result<Vec<Bucket>> {
        let fmt = match scale {
            "year" | "years" => "%Y",
            "day" | "days" => "%Y-%m-%d",
            _ => "%Y-%m",
        };
        let mut args = vec![Value::Text(fmt.into()), Value::Integer(tz_offset)];
        let w = f.where_sql(&mut args);
        let sql = format!(
            "SELECT strftime(?, i.taken + ?, 'unixepoch') AS k, COUNT(*), MAX(i.id), MIN(i.taken), MAX(i.taken)
             FROM items i WHERE {w} GROUP BY k ORDER BY k DESC"
        );
        let db = self.db();
        let mut st = db.prepare(&sql)?;
        let v = st
            .query_map(rusqlite::params_from_iter(args), |r| {
                Ok(Bucket {
                    key: r.get(0)?,
                    count: r.get(1)?,
                    cover: r.get(2)?,
                    from: r.get(3)?,
                    to: r.get(4)?,
                })
            })?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }

    /// Clusters located items on a grid of `cell` degrees.
    pub fn places(&self, cell: f64) -> Result<Vec<Place>> {
        let cell = if cell > 0.0 { cell } else { 0.05 };
        let db = self.db();
        let mut st = db.prepare(&format!(
            "SELECT AVG(lat), AVG(lon), COUNT(*), MAX(id), MIN(taken), MAX(taken) FROM items i
             WHERE lat IS NOT NULL AND lon IS NOT NULL AND deleted IS NULL AND hidden=0 AND {NOT_IN_HIDDEN_FOLDER}
             GROUP BY CAST(lat/?1 AS INTEGER), CAST(lon/?1 AS INTEGER) ORDER BY COUNT(*) DESC",
        ))?;
        let v = st
            .query_map([cell], |r| {
                Ok(Place {
                    lat: r.get(0)?,
                    lon: r.get(1)?,
                    count: r.get(2)?,
                    cover: r.get(3)?,
                    from: r.get(4)?,
                    to: r.get(5)?,
                })
            })?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }

    /// Camera names ("Make Model") with counts, most used first.
    pub fn cameras(&self) -> Result<Vec<(String, i64)>> {
        let db = self.db();
        let mut st = db.prepare(&format!(
            "SELECT TRIM(COALESCE(make,'')||' '||COALESCE(model,'')) c, COUNT(*) FROM items i
             WHERE deleted IS NULL AND hidden=0 AND {NOT_IN_HIDDEN_FOLDER} AND c<>'' GROUP BY c ORDER BY 2 DESC",
        ))?;
        let v = st
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }

    /// Exact duplicates (same content hash), newest group first.
    pub fn duplicates(&self) -> Result<Vec<DupGroup>> {
        let hashes: Vec<String> = {
            let db = self.db();
            let mut st = db.prepare(&format!(
                "SELECT hash FROM items i WHERE hash IS NOT NULL AND deleted IS NULL AND hidden=0 AND {NOT_IN_HIDDEN_FOLDER}
                 GROUP BY hash HAVING COUNT(*)>1 ORDER BY MAX(taken) DESC LIMIT 500",
            ))?;
            let v = st
                .query_map([], |r| r.get(0))?
                .collect::<rusqlite::Result<_>>()?;
            v
        };
        let db = self.db();
        let mut st = db.prepare(&format!(
            "SELECT {ITEM_COLS} FROM items i WHERE hash=? AND deleted IS NULL AND hidden=0 AND {NOT_IN_HIDDEN_FOLDER} ORDER BY taken ASC, id ASC"
        ))?;
        let mut out = Vec::new();
        for h in hashes {
            let items = st
                .query_map([&h], Item::from_row)?
                .collect::<rusqlite::Result<_>>()?;
            out.push(DupGroup { hash: h, items });
        }
        Ok(out)
    }

    pub fn screenshots(&self) -> Result<Vec<Item>> {
        self.list_where(&format!(
            "{SCREENSHOT} AND deleted IS NULL AND hidden=0 AND {NOT_IN_HIDDEN_FOLDER} ORDER BY taken ASC"
        ))
    }

    pub fn large_videos(&self) -> Result<Vec<Item>> {
        self.list_where(&format!("kind='video' AND size>={LARGE_VIDEO_BYTES} AND deleted IS NULL AND hidden=0 AND {NOT_IN_HIDDEN_FOLDER} ORDER BY size DESC"))
    }

    fn list_where(&self, w: &str) -> Result<Vec<Item>> {
        let db = self.db();
        let mut st = db.prepare(&format!(
            "SELECT {ITEM_COLS} FROM items i WHERE {w} LIMIT 5000"
        ))?;
        let v = st
            .query_map([], Item::from_row)?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }

    pub fn cleanup_summary(&self) -> Result<Cleanup> {
        let db = self.db();
        let (d, db_) = db.query_row(
            &format!("SELECT COALESCE(SUM(c-1),0), COALESCE(SUM((c-1)*s),0) FROM
               (SELECT COUNT(*) c, MAX(size) s FROM items i WHERE hash IS NOT NULL AND deleted IS NULL AND hidden=0 AND {NOT_IN_HIDDEN_FOLDER} GROUP BY hash HAVING c>1)"),
            [],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)),
        )?;
        let (s, sb) = db.query_row(
            &format!("SELECT COUNT(*), COALESCE(SUM(size),0) FROM items i WHERE {SCREENSHOT} AND deleted IS NULL AND hidden=0 AND {NOT_IN_HIDDEN_FOLDER}"),
            [],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)),
        )?;
        let (v, vb) = db.query_row(
            &format!("SELECT COUNT(*), COALESCE(SUM(size),0) FROM items i WHERE kind='video' AND size>=? AND deleted IS NULL AND hidden=0 AND {NOT_IN_HIDDEN_FOLDER}"),
            [LARGE_VIDEO_BYTES],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)),
        )?;
        Ok(Cleanup {
            duplicates: d,
            duplicate_bytes: db_,
            screenshots: s,
            screenshot_bytes: sb,
            large_videos: v,
            large_video_bytes: vb,
        })
    }
}
