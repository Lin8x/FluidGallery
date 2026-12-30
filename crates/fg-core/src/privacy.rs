//! The decoy library and the panic wipe behind the app lock's extra PINs.

use crate::query::SCREENSHOT;
use crate::{Library, Result};
use rusqlite::types::Value;
use serde::{Deserialize, Serialize};

/// What the decoy library is made of. Saved by the server as the setting `lock_decoy_cfg`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct DecoyCfg {
    /// "random", "hand" or "both".
    pub mode: String,
    /// Picked by hand.
    pub picked: Vec<i64>,
    /// How many random ones.
    pub count: i64,
    /// Unix seconds; None for any time.
    pub from: Option<i64>,
    pub to: Option<i64>,
    /// Leave out photos with faces in them (needs People to have looked at them).
    pub no_faces: bool,
    /// Leave out screenshots.
    pub no_docs: bool,
    /// Pick new random ones each time the decoy opens.
    pub shuffle: bool,
}

impl Default for DecoyCfg {
    fn default() -> Self {
        Self {
            mode: "random".into(),
            picked: Vec::new(),
            count: 48,
            from: None,
            to: None,
            no_faces: true,
            no_docs: true,
            shuffle: false,
        }
    }
}

impl Library {
    /// Photos that could go into the decoy library: never hidden, deleted, missing or videos.
    pub fn decoy_pool(&self, c: &DecoyCfg, limit: Option<i64>) -> Result<Vec<i64>> {
        let mut w = vec![
            "hidden=0 AND opened=0 AND deleted IS NULL AND missing=0 AND kind<>'video'".to_string(),
        ];
        let mut args: Vec<Value> = Vec::new();
        if let Some(f) = c.from {
            w.push("taken>=?".into());
            args.push(Value::Integer(f));
        }
        if let Some(t) = c.to {
            w.push("taken<?".into());
            args.push(Value::Integer(t));
        }
        if c.no_docs {
            w.push(format!("NOT {SCREENSHOT}"));
        }
        if c.no_faces {
            w.push("id NOT IN (SELECT item FROM faces)".into());
        }
        let sql = format!(
            "SELECT id FROM items WHERE {} ORDER BY random() LIMIT ?",
            w.join(" AND ")
        );
        args.push(Value::Integer(limit.unwrap_or(-1)));
        let db = self.db();
        let mut st = db.prepare(&sql)?;
        let v = st
            .query_map(rusqlite::params_from_iter(args), |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }

    /// Picks the decoy library from its settings: the hand-picked ones (if still safe to show)
    /// plus random ones up to the count.
    pub fn roll_decoy(&self, c: &DecoyCfg) -> Result<Vec<i64>> {
        let mut out: Vec<i64> = Vec::new();
        if c.mode != "random" {
            let db = self.db();
            let mut st = db.prepare(
                "SELECT 1 FROM items WHERE id=? AND hidden=0 AND opened=0 AND deleted IS NULL AND missing=0",
            )?;
            for id in &c.picked {
                if st.exists([id])? && !out.contains(id) {
                    out.push(*id);
                }
            }
        }
        if c.mode != "hand" {
            let want = c.count.clamp(0, 2000) as usize;
            for id in self.decoy_pool(c, Some(want as i64 + out.len() as i64))? {
                if out.len() >= want + if c.mode == "both" { c.picked.len() } else { 0 } {
                    break;
                }
                if !out.contains(&id) {
                    out.push(id);
                }
            }
        }
        Ok(out)
    }

    /// The panic PIN: forgets the whole library on this device. The catalog (items, albums,
    /// people, edits history), every setting, backup and device link, the previews and the
    /// copies kept for undoing edits are erased. With `delete_hidden`, the files of hidden
    /// photos and videos are deleted from disk too. Other originals in your folders are left
    /// alone, but FluidGallery stops watching those folders. Encrypted hidden files that are left
    /// can only be opened with the recovery key.
    pub fn panic_wipe(&self, delete_hidden: bool) -> Result<usize> {
        let mut deleted = 0;
        self.vault_lock();
        if delete_hidden {
            let paths: Vec<String> = {
                let db = self.db();
                let mut st = db.prepare("SELECT path FROM items WHERE hidden=1")?;
                let v = st
                    .query_map([], |r| r.get(0))?
                    .collect::<rusqlite::Result<_>>()?;
                v
            };
            for p in paths {
                if std::fs::remove_file(&p).is_ok() {
                    deleted += 1;
                }
            }
        }
        {
            let db = self.db();
            let tables: Vec<String> = {
                let mut st = db.prepare(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
                )?;
                let v = st
                    .query_map([], |r| r.get(0))?
                    .collect::<rusqlite::Result<_>>()?;
                v
            };
            let tx = db.unchecked_transaction()?;
            tx.execute_batch("PRAGMA defer_foreign_keys=ON")?;
            for t in &tables {
                if t == "settings" {
                    // Keep only what makes this look like a fresh install that was set up once.
                    tx.execute("DELETE FROM settings WHERE key NOT IN ('salt')", [])?;
                    tx.execute(
                        "INSERT INTO settings(key,value) VALUES('default_folders','1')",
                        [],
                    )?;
                    // Every logged change names the device; a new one, unrelated to the old.
                    tx.execute(
                        "INSERT INTO settings(key,value) VALUES('device_id', lower(hex(randomblob(16))))",
                        [],
                    )?;
                } else {
                    tx.execute(&format!("DELETE FROM \"{}\"", t.replace('"', "")), [])?;
                }
            }
            tx.commit()?;
            let _ = db.execute_batch("VACUUM");
        }
        for d in ["thumbs", "originals"] {
            let p = self.data_dir().join(d);
            let _ = std::fs::remove_dir_all(&p);
            let _ = std::fs::create_dir_all(&p);
        }
        Ok(deleted)
    }
}

impl Library {
    /// Library counts as the decoy library shows them: only its photos, nothing hidden,
    /// deleted, favorited or in albums.
    pub fn decoy_stats(&self) -> Result<crate::Stats> {
        let db = self.db();
        let (n, bytes): (i64, i64) = db.query_row(
            &format!(
                "SELECT COUNT(*), COALESCE(SUM(size),0) FROM items i WHERE i.hidden=0 AND i.deleted IS NULL AND i.id IN {}",
                crate::query::DECOY_IDS
            ),
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        Ok(crate::Stats {
            items: n,
            photos: n,
            videos: 0,
            bytes,
            hidden: 0,
            trash: 0,
            favorites: 0,
            albums: 0,
            missing: 0,
        })
    }

    /// Whether the decoy library shows this item.
    pub fn in_decoy(&self, id: i64) -> Result<bool> {
        let db = self.db();
        let mut st = db.prepare(&format!(
            "SELECT 1 FROM items i WHERE i.id=? AND i.id IN {}",
            crate::query::DECOY_IDS
        ))?;
        let yes = st.exists([id])?;
        Ok(yes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Filter, ItemPatch};

    fn lib(t: &std::path::Path) -> Library {
        let photos = t.join("Photos");
        std::fs::create_dir_all(&photos).unwrap();
        for i in 0..6u8 {
            image::RgbImage::from_pixel(20 + i as u32, 10, image::Rgb([i * 40, 0, 0]))
                .save(photos.join(format!("p{i}.png")))
                .unwrap();
        }
        image::RgbImage::from_pixel(9, 9, image::Rgb([0, 0, 0]))
            .save(photos.join("Screenshot_1.png"))
            .unwrap();
        let l = Library::open(t.join("data")).unwrap();
        l.add_folder(photos.to_str().unwrap()).unwrap();
        l.scan_all(&|_| {}).unwrap();
        l
    }

    #[test]
    fn decoy_shows_only_its_safe_photos() {
        let t = tempfile::tempdir().unwrap();
        let l = lib(t.path());
        let all = l.list(&Filter::default()).unwrap();
        assert_eq!(all.len(), 7);
        let hidden = all
            .iter()
            .find(|i| !i.name.starts_with("Screenshot"))
            .unwrap()
            .id;
        l.patch(
            &[hidden],
            &ItemPatch {
                fav: None,
                hidden: Some(true),
                taken: None,
            },
        )
        .unwrap();
        let c = DecoyCfg {
            count: 100,
            no_faces: false,
            ..Default::default()
        };
        let ids = l.roll_decoy(&c).unwrap();
        assert_eq!(ids.len(), 5, "no hidden photo, no screenshot");
        assert!(!ids.contains(&hidden));
        l.set_setting(
            "lock_decoy_items",
            &serde_json::to_string(&ids[..2]).unwrap(),
        )
        .unwrap();
        let f = Filter {
            decoy: true,
            ..Default::default()
        };
        assert_eq!(l.list(&f).unwrap().len(), 2);
        assert_eq!(l.decoy_stats().unwrap().items, 2);
        assert!(l.in_decoy(ids[0]).unwrap());
        assert!(!l.in_decoy(hidden).unwrap());
    }

    #[test]
    fn panic_wipe_forgets_everything_but_keeps_files() {
        let t = tempfile::tempdir().unwrap();
        let l = lib(t.path());
        let first = l.list(&Filter::default()).unwrap()[0].clone();
        l.patch(
            &[first.id],
            &ItemPatch {
                fav: None,
                hidden: Some(true),
                taken: None,
            },
        )
        .unwrap();
        l.set_setting("lock_hash", "x").unwrap();
        assert_eq!(l.panic_wipe(false).unwrap(), 0);
        assert_eq!(l.stats().unwrap().items, 0);
        assert!(l.folders().unwrap().is_empty());
        assert!(l.setting("lock_hash").unwrap().is_none());
        assert!(std::path::Path::new(&first.path).exists());
        assert_eq!(l.setting("default_folders").unwrap().as_deref(), Some("1"));
    }

    #[test]
    fn panic_wipe_can_delete_hidden_files() {
        let t = tempfile::tempdir().unwrap();
        let l = lib(t.path());
        let first = l.list(&Filter::default()).unwrap()[0].clone();
        l.patch(
            &[first.id],
            &ItemPatch {
                fav: None,
                hidden: Some(true),
                taken: None,
            },
        )
        .unwrap();
        assert_eq!(l.panic_wipe(true).unwrap(), 1);
        assert!(!std::path::Path::new(&first.path).exists());
    }
}
