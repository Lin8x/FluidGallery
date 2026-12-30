//! Sync between linked devices: a change log of what people do to their library
//! (favorites, hidden, the trash, dates, albums), merged last-writer-wins per field.
//!
//! Items are matched across devices by content hash, albums by a random id. SQLite
//! triggers log local changes as they happen, so nothing else in the core needs to know
//! about sync. A change is only logged when it differs from the newest logged value for
//! that field, which also keeps changes that arrive from other devices from being logged
//! twice. State for items this device doesn't have yet is kept, and applied when the file
//! turns up (see [`Library::reconcile`]).

use crate::{Library, Result};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

const NOW_MS: &str = "CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)";
const DEV: &str = "(SELECT value FROM settings WHERE key='device_id')";

pub(crate) fn latest(kind: &str, key: &str, field: &str) -> String {
    format!(
        "(SELECT value FROM changes WHERE kind='{kind}' AND key={key} AND field='{field}' ORDER BY ts DESC, origin DESC LIMIT 1)"
    )
}

fn log(kind: &str, key: &str, field: &str, value: &str) -> String {
    format!("INSERT INTO changes(kind,key,field,value,ts,origin) VALUES('{kind}',{key},'{field}',{value},{NOW_MS},{DEV});")
}

/// Change log table, triggers and the album ids. Safe to run on every start.
pub(crate) fn init(conn: &Connection) -> rusqlite::Result<()> {
    let has_uid: bool = conn
        .prepare("SELECT 1 FROM pragma_table_info('albums') WHERE name='uid'")?
        .exists([])?;
    if !has_uid {
        conn.execute_batch("ALTER TABLE albums ADD COLUMN uid TEXT")?;
    }
    conn.execute_batch("UPDATE albums SET uid=lower(hex(randomblob(16))) WHERE uid IS NULL")?;
    conn.execute_batch("CREATE UNIQUE INDEX IF NOT EXISTS albums_uid ON albums(uid)")?;
    conn.execute(
        "INSERT OR IGNORE INTO settings(key,value) VALUES('device_id', lower(hex(randomblob(16))))",
        [],
    )?;
    let fresh = !conn
        .prepare("SELECT 1 FROM sqlite_master WHERE name='changes'")?
        .exists([])?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS changes(
           seq    INTEGER PRIMARY KEY AUTOINCREMENT,
           kind   TEXT NOT NULL,   -- item | album | member
           key    TEXT NOT NULL,   -- item hash | album uid | album uid/item hash
           field  TEXT NOT NULL,
           value  TEXT NOT NULL,
           ts     INTEGER NOT NULL, -- unix milliseconds
           origin TEXT NOT NULL     -- device id
         );
         CREATE INDEX IF NOT EXISTS changes_key ON changes(kind,key,field,ts);",
    )?;
    let mut sql = String::new();
    // Items: one trigger per synced field.
    for (field, val, changed) in [
        ("fav", "CAST(new.fav AS TEXT)", "old.fav IS NOT new.fav"),
        (
            "hidden",
            "CAST(new.hidden AS TEXT)",
            "old.hidden IS NOT new.hidden",
        ),
        (
            "taken",
            "CAST(new.taken AS TEXT)",
            "old.taken IS NOT new.taken",
        ),
        (
            "deleted",
            "CASE WHEN new.deleted IS NULL THEN '0' ELSE '1' END",
            "(old.deleted IS NULL) IS NOT (new.deleted IS NULL)",
        ),
    ] {
        sql += &format!(
            "CREATE TRIGGER IF NOT EXISTS sync_item_{field} AFTER UPDATE OF {field} ON items
             WHEN new.hash IS NOT NULL AND {changed} AND {latest} IS NOT {val}
             BEGIN {log} END;\n",
            latest = latest("item", "new.hash", field),
            log = log("item", "new.hash", field, val),
        );
    }
    let mkey = "(SELECT uid FROM albums WHERE id=new.album)||'/'||(SELECT hash FROM items WHERE id=new.item)";
    let okey = "(SELECT uid FROM albums WHERE id=old.album)||'/'||(SELECT hash FROM items WHERE id=old.item)";
    sql += &format!(
        "CREATE TRIGGER IF NOT EXISTS sync_album_new AFTER INSERT ON albums
         WHEN new.uid IS NOT NULL AND {ln} IS NOT new.name BEGIN {lg} END;
         CREATE TRIGGER IF NOT EXISTS sync_album_name AFTER UPDATE OF name ON albums
         WHEN new.uid IS NOT NULL AND {ln} IS NOT new.name BEGIN {lg} END;
         CREATE TRIGGER IF NOT EXISTS sync_album_del AFTER DELETE ON albums
         WHEN old.uid IS NOT NULL AND {ld} IS NOT '1' BEGIN {lgd} END;
         CREATE TRIGGER IF NOT EXISTS sync_member_in AFTER INSERT ON album_items
         WHEN {mkey} IS NOT NULL AND {lmi} IS NOT '1' BEGIN {lgmi} END;
         CREATE TRIGGER IF NOT EXISTS sync_member_out AFTER DELETE ON album_items
         WHEN {okey} IS NOT NULL AND {lmo} IS NOT '0' BEGIN {lgmo} END;",
        ln = latest("album", "new.uid", "name"),
        lg = log("album", "new.uid", "name", "new.name"),
        ld = latest("album", "old.uid", "deleted"),
        lgd = log("album", "old.uid", "deleted", "'1'"),
        lmi = latest("member", mkey, "in"),
        lgmi = log("member", mkey, "in", "'1'"),
        lmo = latest("member", okey, "in"),
        lgmo = log("member", okey, "in", "'0'"),
    );
    conn.execute_batch(&sql)?;
    if fresh {
        // Log what's already there so a newly linked device gets it.
        conn.execute_batch(&format!(
            "INSERT INTO changes(kind,key,field,value,ts,origin)
               SELECT 'item',hash,'fav','1',{NOW_MS},{DEV} FROM items WHERE fav=1 AND hash IS NOT NULL GROUP BY hash;
             INSERT INTO changes(kind,key,field,value,ts,origin)
               SELECT 'item',hash,'hidden','1',{NOW_MS},{DEV} FROM items WHERE hidden=1 AND hash IS NOT NULL GROUP BY hash;
             INSERT INTO changes(kind,key,field,value,ts,origin)
               SELECT 'item',hash,'deleted','1',{NOW_MS},{DEV} FROM items WHERE deleted IS NOT NULL AND hash IS NOT NULL GROUP BY hash;
             INSERT INTO changes(kind,key,field,value,ts,origin)
               SELECT 'album',uid,'name',name,{NOW_MS},{DEV} FROM albums;
             INSERT INTO changes(kind,key,field,value,ts,origin)
               SELECT 'member',a.uid||'/'||i.hash,'in','1',{NOW_MS},{DEV}
               FROM album_items m JOIN albums a ON a.id=m.album JOIN items i ON i.id=m.item
               WHERE i.hash IS NOT NULL GROUP BY a.uid, i.hash;"
        ))?;
    }
    Ok(())
}

/// One logged change.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Change {
    pub kind: String,
    pub key: String,
    pub field: String,
    pub value: String,
    pub ts: i64,
    pub origin: String,
}

const FIELDS: &[(&str, &str)] = &[
    ("item", "fav"),
    ("item", "hidden"),
    ("item", "taken"),
    ("item", "deleted"),
    ("album", "name"),
    ("album", "deleted"),
    ("member", "in"),
];

fn valid(c: &Change) -> bool {
    let hexish =
        |s: &str| !s.is_empty() && s.len() <= 64 && s.bytes().all(|b| b.is_ascii_hexdigit());
    FIELDS.contains(&(c.kind.as_str(), c.field.as_str()))
        && hexish(&c.origin)
        && match c.kind.as_str() {
            "member" => c
                .key
                .split_once('/')
                .map(|(a, b)| hexish(a) && hexish(b))
                .unwrap_or(false),
            _ => hexish(&c.key),
        }
        && match (c.kind.as_str(), c.field.as_str()) {
            ("album", "name") => !c.value.trim().is_empty() && c.value.len() <= 200,
            ("item", "taken") => c.value.parse::<i64>().is_ok(),
            _ => c.value == "0" || c.value == "1",
        }
}

impl Library {
    /// This device's id in the sync network.
    pub fn device_id(&self) -> Result<String> {
        Ok(self.db().query_row(
            "SELECT value FROM settings WHERE key='device_id'",
            [],
            |r| r.get(0),
        )?)
    }

    /// The newest change number on this device.
    pub fn change_seq(&self) -> Result<i64> {
        Ok(self
            .db()
            .query_row("SELECT IFNULL(MAX(seq),0) FROM changes", [], |r| r.get(0))?)
    }

    /// Changes after `seq`, oldest first, and the number to ask from next time.
    pub fn changes_since(&self, seq: i64, limit: usize) -> Result<(Vec<Change>, i64)> {
        let db = self.db();
        let mut st = db.prepare(
            "SELECT seq,kind,key,field,value,ts,origin FROM changes WHERE seq>? ORDER BY seq LIMIT ?",
        )?;
        let mut last = seq;
        let mut out = Vec::new();
        let rows = st.query_map(params![seq, limit as i64], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                Change {
                    kind: r.get(1)?,
                    key: r.get(2)?,
                    field: r.get(3)?,
                    value: r.get(4)?,
                    ts: r.get(5)?,
                    origin: r.get(6)?,
                },
            ))
        })?;
        for r in rows {
            let (s, c) = r?;
            last = s;
            out.push(c);
        }
        Ok((out, last))
    }

    /// Merges changes from another device. Returns how many were newer than what's here.
    /// Bad entries are skipped.
    pub fn apply_changes(&self, cs: &[Change]) -> Result<usize> {
        let mut db = self.db();
        let tx = db.transaction()?;
        let mut won = Vec::new();
        for c in cs.iter().filter(|c| valid(c)) {
            let cur: Option<(i64, String)> = tx
                .query_row(
                    "SELECT ts,origin FROM changes WHERE kind=? AND key=? AND field=? ORDER BY ts DESC, origin DESC LIMIT 1",
                    params![c.kind, c.key, c.field],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            if cur
                .map(|(ts, o)| (c.ts, c.origin.as_str()) > (ts, o.as_str()))
                .unwrap_or(true)
            {
                tx.execute(
                    "INSERT INTO changes(kind,key,field,value,ts,origin) VALUES(?,?,?,?,?,?)",
                    params![c.kind, c.key, c.field, c.value, c.ts, c.origin],
                )?;
                won.push(c.clone());
            }
        }
        // Albums before their members.
        won.sort_by_key(|c| c.kind != "album");
        for c in &won {
            apply_one(&tx, &c.kind, &c.key, &c.field)?;
        }
        tx.commit()?;
        Ok(won.len())
    }

    /// Brings every item and album in line with the newest logged state. Runs after a scan
    /// so files that turn up later get their favorites, albums and so on.
    pub fn reconcile(&self) -> Result<()> {
        let mut db = self.db();
        let tx = db.transaction()?;
        let keys: Vec<(String, String, String)> = {
            let mut st = tx.prepare(
                "SELECT DISTINCT kind,key,field FROM changes ORDER BY kind<>'album', kind, key",
            )?;
            let v = st
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                .collect::<rusqlite::Result<_>>()?;
            v
        };
        for (k, key, f) in &keys {
            apply_one(&tx, k, key, f)?;
        }
        tx.commit()?;
        Ok(())
    }

    /// Files that may be copied to a linked device: not hidden, not in the trash, still on
    /// disk. Ordered by id, so a device can continue where it stopped.
    pub fn shareable_after(&self, after: i64, limit: usize) -> Result<Vec<SharedFile>> {
        let db = self.db();
        let mut st = db.prepare(
            "SELECT id,hash,name,size,taken,kind,path FROM items
             WHERE id>? AND hidden=0 AND opened=0 AND deleted IS NULL AND missing=0 AND hash IS NOT NULL
             ORDER BY id LIMIT ?",
        )?;
        let v = st
            .query_map(params![after, limit as i64], |r| {
                Ok(SharedFile {
                    id: r.get(0)?,
                    hash: r.get(1)?,
                    name: r.get(2)?,
                    size: r.get(3)?,
                    taken: r.get(4)?,
                    kind: r.get(5)?,
                    path: r.get(6)?,
                })
            })?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }

    /// Whether any item here, in any state, has this content.
    pub fn has_hash(&self, hash: &str) -> Result<bool> {
        Ok(self
            .db()
            .prepare("SELECT 1 FROM items WHERE hash=?")?
            .exists([hash])?)
    }

    /// Path of a shareable file with this content.
    pub fn shareable_path(&self, hash: &str) -> Result<Option<String>> {
        Ok(self
            .db()
            .query_row(
                "SELECT path FROM items WHERE hash=? AND hidden=0 AND opened=0 AND deleted IS NULL AND missing=0 LIMIT 1",
                [hash],
                |r| r.get(0),
            )
            .optional()?)
    }

    /// Logs an item's favorite and hidden flags under its current hash (after its content
    /// changed, so linked devices that get the new version see the same flags).
    pub fn log_item_state(&self, id: i64) -> Result<()> {
        let db = self.db();
        for f in ["fav", "hidden"] {
            db.execute(
                &format!(
                    "INSERT INTO changes(kind,key,field,value,ts,origin)
                     SELECT 'item',hash,'{f}',CAST({f} AS TEXT),{NOW_MS},{DEV} FROM items
                     WHERE id=? AND hash IS NOT NULL AND {f}=1 AND {latest} IS NOT '1'",
                    latest = latest("item", "items.hash", f)
                ),
                [id],
            )?;
        }
        Ok(())
    }

    /// Drops log entries that a newer one replaced.
    pub fn compact_changes(&self) -> Result<usize> {
        Ok(self.db().execute(
            "DELETE FROM changes WHERE seq NOT IN (
               SELECT (SELECT seq FROM changes c2 WHERE c2.kind=c.kind AND c2.key=c.key AND c2.field=c.field
                       ORDER BY ts DESC, origin DESC LIMIT 1)
               FROM (SELECT DISTINCT kind,key,field FROM changes) c)",
            [],
        )?)
    }
}

/// A file offered to a linked device.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SharedFile {
    pub id: i64,
    pub hash: String,
    pub name: String,
    pub size: i64,
    pub taken: i64,
    pub kind: String,
    #[serde(skip)]
    pub path: String,
}

/// Applies the newest logged value of one field to the catalog.
fn apply_one(tx: &Connection, kind: &str, key: &str, field: &str) -> rusqlite::Result<()> {
    let v: Option<String> = tx
        .query_row(
            "SELECT value FROM changes WHERE kind=? AND key=? AND field=? ORDER BY ts DESC, origin DESC LIMIT 1",
            params![kind, key, field],
            |r| r.get(0),
        )
        .optional()?;
    let Some(v) = v else { return Ok(()) };
    match (kind, field) {
        ("item", "fav") | ("item", "hidden") => {
            // An encrypted item is shown again once its file is back (`vault_shown_elsewhere`).
            let keep = if field == "hidden" && v == "0" {
                " AND vault IS NULL"
            } else {
                ""
            };
            tx.execute(
                &format!("UPDATE items SET {field}=?1 WHERE hash=?2 AND {field} IS NOT ?1{keep}"),
                params![v.parse::<i64>().unwrap_or(0), key],
            )?;
        }
        ("item", "taken") => {
            if let Ok(t) = v.parse::<i64>() {
                tx.execute(
                    "UPDATE items SET taken=?1 WHERE hash=?2 AND taken IS NOT ?1",
                    params![t, key],
                )?;
            }
        }
        ("item", "deleted") => {
            if v == "1" {
                tx.execute(
                    "UPDATE items SET deleted=? WHERE hash=? AND deleted IS NULL",
                    params![crate::now(), key],
                )?;
            } else {
                tx.execute(
                    "UPDATE items SET deleted=NULL WHERE hash=? AND deleted IS NOT NULL",
                    [key],
                )?;
            }
        }
        ("album", "name") => {
            let gone: bool = tx
                .prepare("SELECT 1 FROM changes WHERE kind='album' AND key=? AND field='deleted' AND value='1'")?
                .exists([key])?;
            if !gone
                && tx.execute(
                    "UPDATE albums SET name=?1 WHERE uid=?2 AND name IS NOT ?1",
                    params![v, key],
                )? == 0
            {
                tx.execute(
                    "INSERT OR IGNORE INTO albums(name,created,uid) VALUES(?,?,?)",
                    params![v, crate::now(), key],
                )?;
            }
        }
        ("album", "deleted") if v == "1" => {
            tx.execute("DELETE FROM albums WHERE uid=?", [key])?;
        }
        ("member", "in") => {
            let Some((a, h)) = key.split_once('/') else {
                return Ok(());
            };
            if v == "1" {
                tx.execute(
                    "INSERT OR IGNORE INTO album_items(album,item,added)
                     SELECT a.id, i.id, ? FROM albums a, items i WHERE a.uid=? AND i.hash=?",
                    params![crate::now(), a, h],
                )?;
            } else {
                tx.execute(
                    "DELETE FROM album_items WHERE album=(SELECT id FROM albums WHERE uid=?)
                     AND item IN (SELECT id FROM items WHERE hash=?)",
                    params![a, h],
                )?;
            }
        }
        _ => {}
    }
    Ok(())
}
