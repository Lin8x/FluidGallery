use rusqlite::Connection;
use std::path::Path;

const SCHEMA_VERSION: i64 = 5;

/// Faces and people (see `ai`). Kept even when built without AI, so the catalog is the same.
const FACES_SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS people (
  id      INTEGER PRIMARY KEY,
  name    TEXT,
  cover   INTEGER,             -- a face id
  created INTEGER NOT NULL,
  hidden  INTEGER NOT NULL DEFAULT 0 -- left out of People (their photos stay)
);
CREATE TABLE IF NOT EXISTS faces (
  id     INTEGER PRIMARY KEY,
  item   INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  x REAL NOT NULL, y REAL NOT NULL, w REAL NOT NULL, h REAL NOT NULL, -- 0..1 of the upright image
  score  REAL NOT NULL,
  print  BLOB NOT NULL,
  person INTEGER REFERENCES people(id) ON DELETE SET NULL,
  manual INTEGER NOT NULL DEFAULT 0  -- placed by hand; never moved automatically
);
CREATE INDEX IF NOT EXISTS faces_item ON faces(item);
CREATE INDEX IF NOT EXISTS faces_person ON faces(person);
CREATE TABLE IF NOT EXISTS faces_done (
  item INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  hash TEXT
);
"#;

const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS items (
  id        INTEGER PRIMARY KEY,
  path      TEXT NOT NULL UNIQUE,
  name      TEXT NOT NULL,
  kind      TEXT NOT NULL,            -- photo | video | gif | live
  mime      TEXT NOT NULL,
  size      INTEGER NOT NULL,
  mtime     INTEGER NOT NULL,
  hash      TEXT,
  width     INTEGER,
  height    INTEGER,
  taken     INTEGER NOT NULL,         -- unix seconds, from metadata or the file time
  duration  REAL,
  lat       REAL,
  lon       REAL,
  make      TEXT,
  model     TEXT,
  lens      TEXT,
  iso       INTEGER,
  fnumber   REAL,
  exposure  TEXT,
  focal     REAL,
  orient    INTEGER,
  fav       INTEGER NOT NULL DEFAULT 0,
  hidden    INTEGER NOT NULL DEFAULT 0,
  deleted   INTEGER,                  -- unix seconds when moved to the trash
  missing   INTEGER NOT NULL DEFAULT 0,-- original no longer on disk; the thumbnail is kept
  added     INTEGER NOT NULL,
  vault     BLOB,                     -- encrypted: what it was before, sealed (see `vault`)
  opened    INTEGER NOT NULL DEFAULT 0 -- only being looked at for another app (see `opened`)
);
CREATE INDEX IF NOT EXISTS items_taken ON items(taken DESC);
CREATE INDEX IF NOT EXISTS items_unhashed ON items(id) WHERE hash IS NULL;
CREATE INDEX IF NOT EXISTS items_hash ON items(hash);
CREATE TABLE IF NOT EXISTS albums (
  id      INTEGER PRIMARY KEY,
  name    TEXT NOT NULL,
  cover   INTEGER REFERENCES items(id) ON DELETE SET NULL,
  created INTEGER NOT NULL,
  uid     TEXT                      -- random id, matches the album across linked devices
);
CREATE TABLE IF NOT EXISTS album_items (
  album INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
  item  INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  added INTEGER NOT NULL,
  PRIMARY KEY (album, item)
);
CREATE TABLE IF NOT EXISTS folders (
  path TEXT PRIMARY KEY
);
-- Folders kept out of the gallery, with everything inside them (see `folders`).
CREATE TABLE IF NOT EXISTS hidden_folders (
  path TEXT PRIMARY KEY
);
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
"#;

fn init(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;",
    )?;
    conn.execute_batch(SCHEMA)?;
    conn.execute_batch(crate::edit::SCHEMA)?;
    conn.execute_batch(FACES_SCHEMA)?;
    // Version 4: hidden items are encrypted.
    add_column(conn, "items", "vault", "BLOB")?;
    conn.execute_batch(crate::vault::SCHEMA)?;
    crate::sync::init(conn)?;
    let v: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    // Version 3: people can be hidden.
    add_column(conn, "people", "hidden", "INTEGER NOT NULL DEFAULT 0")?;
    // Version 5: files opened from another app stay out of the library.
    add_column(conn, "items", "opened", "INTEGER NOT NULL DEFAULT 0")?;
    if v < 5 {
        hide_private_captures(conn)?;
    }
    if v < SCHEMA_VERSION {
        conn.execute_batch(&format!("PRAGMA user_version={SCHEMA_VERSION}"))?;
    }
    Ok(())
}

/// Up to 0.10.0, opening one of FluidCamera's private captures put a copy of it in the library.
/// Those move to Hidden, where they can be looked at and deleted: the copy may be the only one
/// left. FluidCamera's own file names tell them from other files. Left alone is what was
/// edited, a favorite or in an album, and what's in the library from another place too.
fn hide_private_captures(conn: &Connection) -> rusqlite::Result<()> {
    let digits = |n: usize| "[0-9]".repeat(n);
    let name = format!("_{}_{}_{}.*", digits(8), digits(6), digits(3));
    conn.execute(
        "UPDATE items SET hidden=1
         WHERE hidden=0 AND deleted IS NULL AND fav=0 AND instr(path,?1)>0
           AND (name GLOB 'IMG'||?2 OR name GLOB 'VID'||?2)
           AND id NOT IN (SELECT item FROM edits)
           AND id NOT IN (SELECT item FROM album_items)
           AND NOT EXISTS (SELECT 1 FROM items o WHERE o.hash=items.hash AND o.hidden=0
                           AND o.missing=0 AND instr(o.path,?1)=0)",
        [crate::opened::COPIES, &name],
    )?;
    Ok(())
}

/// Adds a column to a table made by an older version, if it isn't there yet.
fn add_column(conn: &Connection, table: &str, col: &str, def: &str) -> rusqlite::Result<()> {
    let has: bool = conn
        .prepare(&format!("PRAGMA table_info({table})"))?
        .query_map([], |r| r.get::<_, String>(1))?
        .filter_map(|c| c.ok())
        .any(|c| c == col);
    if !has {
        conn.execute_batch(&format!("ALTER TABLE {table} ADD COLUMN {col} {def}"))?;
    }
    Ok(())
}

pub fn open(path: &Path) -> rusqlite::Result<Connection> {
    let conn = Connection::open(path)?;
    init(&conn)?;
    Ok(conn)
}

pub fn open_memory() -> rusqlite::Result<Connection> {
    let conn = Connection::open_in_memory()?;
    init(&conn)?;
    Ok(conn)
}

pub fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}
