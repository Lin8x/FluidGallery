//! Browsing the library by folder, and folders hidden from the gallery.
//!
//! A hidden folder is kept out of the library, search, albums, places, people, clean up and
//! the counts, and so is every folder inside it. Nothing on disk changes and the files are
//! still checked and backed up; opening the folder from Folders still shows what's in it.
//! This is not the PIN-locked Hidden view, which is per photo.

use crate::query::{DECOY_IDS, SEP};
use crate::{Error, Library, Result};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

/// One folder in the folder browser.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct FolderEntry {
    pub path: String,
    pub name: String,
    /// Photos and videos in this folder and every folder inside it.
    pub count: i64,
    /// Photos and videos right in this folder.
    pub here: i64,
    /// Folders right inside this one that hold photos or videos.
    pub folders: i64,
    /// The newest item inside, for the folder's picture.
    pub cover: Option<i64>,
    /// When the newest item inside was taken (unix seconds).
    pub latest: i64,
    /// Hidden from the gallery, by itself or because a folder it's in is hidden.
    pub hidden: bool,
    /// Which hidden folder hides it (itself, or a folder it's in).
    pub hidden_by: Option<String>,
}

/// A folder's page in the folder browser: the folders right inside it.
#[derive(Debug, Clone, Serialize)]
pub struct FolderPage {
    /// None for the top: the library's folders.
    pub folder: Option<FolderEntry>,
    /// The folder one level up, if it's in the library too.
    pub parent: Option<String>,
    pub folders: Vec<FolderEntry>,
}

#[derive(Default)]
struct Node {
    count: i64,
    here: i64,
    cover: Option<i64>,
    latest: i64,
}

fn name_of(path: &str) -> String {
    path.trim_end_matches(SEP)
        .rsplit(SEP)
        .next()
        .filter(|n| !n.is_empty())
        .unwrap_or(path)
        .to_string()
}

fn parent_of(path: &str) -> Option<&str> {
    let p = path.trim_end_matches(SEP);
    p.rfind(SEP).map(|i| if i == 0 { &p[..1] } else { &p[..i] })
}

/// `path` is `dir` or inside it.
fn within(path: &str, dir: &str) -> bool {
    let dir = dir.trim_end_matches(SEP);
    path == dir
        || path
            .strip_prefix(dir)
            .is_some_and(|r| r.starts_with(SEP) || dir.is_empty())
}

fn clean(path: &str) -> Result<String> {
    let p = path.trim();
    let t = p.trim_end_matches(SEP);
    let t = if t.is_empty() { p } else { t };
    if t.is_empty() {
        return Err(Error::Invalid("choose a folder".into()));
    }
    Ok(t.to_string())
}

impl Library {
    /// Folders hidden from the gallery, in order.
    pub fn hidden_folders(&self) -> Result<Vec<String>> {
        let db = self.db();
        let mut st = db.prepare("SELECT path FROM hidden_folders ORDER BY path")?;
        let v = st
            .query_map([], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(v)
    }

    /// Keeps a folder, and every folder inside it, out of the gallery.
    pub fn hide_folder(&self, path: &str) -> Result<()> {
        let p = clean(path)?;
        self.db()
            .execute("INSERT OR IGNORE INTO hidden_folders(path) VALUES(?)", [p])?;
        Ok(())
    }

    /// Shows a hidden folder in the gallery again. Folders inside it that were hidden on
    /// their own stay hidden.
    pub fn show_folder(&self, path: &str) -> Result<()> {
        let p = clean(path)?;
        self.db()
            .execute("DELETE FROM hidden_folders WHERE path=?", [p])?;
        Ok(())
    }

    /// The folders right inside `path` (or the library's folders when None), with how many
    /// photos and videos each holds. Hidden folders are listed too, marked as hidden.
    /// Items hidden behind the PIN and deleted items are not counted. With `decoy`, only the
    /// decoy library is.
    pub fn browse_folders(&self, path: Option<&str>, decoy: bool) -> Result<FolderPage> {
        let roots: Vec<String> = self
            .folders()?
            .into_iter()
            .map(|r| r.trim_end_matches(SEP).to_string())
            .map(|r| if r.is_empty() { SEP.to_string() } else { r })
            .collect();
        let hidden = self.hidden_folders()?;
        // Each folder that directly holds items: how many, and the newest. `rtrim` with every
        // character but the separator leaves the path up to its last separator.
        let rows: Vec<(String, i64, i64, i64)> = {
            let db = self.db();
            let mut st = db.prepare(&format!(
                "SELECT rtrim(path, replace(path, ?1, '')) d, COUNT(*), id, MAX(taken) FROM items
                 WHERE deleted IS NULL AND hidden=0 AND opened=0 {} GROUP BY d",
                if decoy {
                    format!("AND id IN {DECOY_IDS}")
                } else {
                    String::new()
                }
            ))?;
            let v = st
                .query_map([SEP], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
                .collect::<rusqlite::Result<_>>()?;
            v
        };

        let mut nodes: BTreeMap<String, Node> = BTreeMap::new();
        let mut kids: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
        for (dir, n, id, taken) in rows {
            let mut dir = dir.trim_end_matches(SEP).to_string();
            if dir.is_empty() {
                dir = SEP.to_string();
            }
            // The innermost library folder it's in; items outside every library folder
            // (there shouldn't be any) are left out.
            let Some(root) = roots
                .iter()
                .filter(|r| within(&dir, r))
                .max_by_key(|r| r.len())
            else {
                continue;
            };
            nodes.entry(dir.clone()).or_default().here += n;
            let mut cur = dir;
            loop {
                let node = nodes.entry(cur.clone()).or_default();
                node.count += n;
                if node.cover.is_none() || taken > node.latest {
                    node.cover = Some(id);
                    node.latest = taken;
                }
                if cur == *root {
                    break;
                }
                let Some(up) = parent_of(&cur).map(str::to_string) else {
                    break;
                };
                kids.entry(up.clone()).or_default().insert(cur);
                cur = up;
            }
        }

        let entry = |p: &str| -> FolderEntry {
            let node = nodes.get(p);
            let hidden_by = hidden
                .iter()
                .filter(|h| within(p, h))
                .min_by_key(|h| h.len())
                .cloned();
            FolderEntry {
                path: p.to_string(),
                name: name_of(p),
                count: node.map_or(0, |n| n.count),
                here: node.map_or(0, |n| n.here),
                folders: kids.get(p).map_or(0, |k| k.len() as i64),
                cover: node.and_then(|n| n.cover),
                latest: node.map_or(0, |n| n.latest),
                hidden: hidden_by.is_some(),
                hidden_by,
            }
        };

        match path {
            None => Ok(FolderPage {
                folder: None,
                parent: None,
                folders: roots.iter().map(|r| entry(r)).collect(),
            }),
            Some(p) => {
                let p = clean(p)?;
                if !roots.iter().any(|r| within(&p, r)) {
                    return Err(Error::NotFound);
                }
                let parent = if roots.contains(&p) {
                    None
                } else {
                    parent_of(&p).map(str::to_string)
                };
                let mut folders: Vec<FolderEntry> = kids
                    .get(&p)
                    .into_iter()
                    .flatten()
                    .map(|k| entry(k))
                    .collect();
                folders.sort_by(|a, b| {
                    a.name
                        .to_lowercase()
                        .cmp(&b.name.to_lowercase())
                        .then_with(|| a.name.cmp(&b.name))
                });
                Ok(FolderPage {
                    folder: Some(entry(&p)),
                    parent,
                    folders,
                })
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paths() {
        let s = SEP;
        let a = format!("{s}photos{s}2024");
        assert_eq!(name_of(&a), "2024");
        assert_eq!(parent_of(&a), Some(format!("{s}photos").as_str()));
        assert!(within(&a, &format!("{s}photos")));
        assert!(within(&a, &a));
        assert!(!within(&format!("{s}photos2"), &format!("{s}photos")));
    }
}
