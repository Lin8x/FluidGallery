//! On-device AI: finding faces, grouping them by person, and cutting out the subject of a
//! photo. Everything runs locally on the CPU with small open models that are downloaded
//! once, on request, and checked against a fixed SHA-256 before use. Nothing is sent
//! anywhere.
//!
//! * Faces are found with YuNet (MIT), aligned to a standard 112×112 crop and turned into
//!   a 128-number "face print" with SFace (Apache-2.0). Prints that are close belong to the
//!   same person.
//! * The subject mask for background removal comes from U²-Net-p (Apache-2.0).

#[cfg(feature = "infer")]
pub mod infer;

use crate::query::NOT_IN_HIDDEN_FOLDER;
use crate::{thumb, Error, Library, Result};
use image::{imageops, DynamicImage};
use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};

/// A model file the AI features need.
#[derive(Debug, Clone, Copy, Serialize)]
pub struct ModelFile {
    pub name: &'static str,
    pub purpose: &'static str,
    pub url: &'static str,
    pub sha256: &'static str,
    pub size: u64,
    pub license: &'static str,
}

pub const MODELS: [ModelFile; 3] = [
    ModelFile {
        name: "face_detection_yunet_2023mar.onnx",
        purpose: "faces",
        url: "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx",
        sha256: "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4",
        size: 232_589,
        license: "MIT",
    },
    ModelFile {
        name: "face_recognition_sface_2021dec.onnx",
        purpose: "faces",
        url: "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx",
        sha256: "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79",
        size: 38_696_353,
        license: "Apache-2.0",
    },
    ModelFile {
        name: "u2netp.onnx",
        purpose: "background",
        url: "https://huggingface.co/BritishWerewolf/U-2-Netp/resolve/7112208dbac3a3642496c8d54e2f0f9bb3dc1dc8/onnx/model.onnx",
        sha256: "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8",
        size: 4_574_861,
        license: "Apache-2.0",
    },
];

/// Total download size of all models, in bytes.
pub fn download_size() -> u64 {
    MODELS.iter().map(|m| m.size).sum()
}

pub fn models_dir(data: &Path) -> PathBuf {
    data.join("models")
}

/// Models that are not on disk yet (or whose file has the wrong size).
pub fn missing(dir: &Path) -> Vec<ModelFile> {
    MODELS
        .iter()
        .filter(|m| {
            std::fs::metadata(dir.join(m.name))
                .map(|md| md.len() != m.size)
                .unwrap_or(true)
        })
        .copied()
        .collect()
}

/// Checks downloaded bytes against the expected hash and stores them.
pub fn install(dir: &Path, m: &ModelFile, bytes: &[u8]) -> Result<()> {
    let got = hex(&Sha256::digest(bytes));
    if got != m.sha256 {
        return Err(Error::Invalid(format!(
            "{} did not match its expected checksum",
            m.name
        )));
    }
    std::fs::create_dir_all(dir)?;
    let tmp = dir.join(format!("{}.part", m.name));
    std::fs::write(&tmp, bytes)?;
    std::fs::rename(tmp, dir.join(m.name))?;
    Ok(())
}

/// Deletes the downloaded models.
pub fn remove_models(dir: &Path) -> Result<()> {
    for m in MODELS {
        let _ = std::fs::remove_file(dir.join(m.name));
    }
    Ok(())
}

pub(crate) fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// Two face prints at least this similar (cosine) are taken as the same person.
pub const SAME_PERSON: f32 = 0.42;

pub fn normalize(v: &mut [f32]) {
    let n = v.iter().map(|x| x * x).sum::<f32>().sqrt();
    if n > 0.0 {
        v.iter_mut().for_each(|x| *x /= n);
    }
}

pub fn cosine(a: &[f32], b: &[f32]) -> f32 {
    a.iter().zip(b).map(|(x, y)| x * y).sum()
}

// ---------------------------------------------------------------------------------------
// People in the catalog
// ---------------------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize)]
pub struct Person {
    pub id: i64,
    pub name: Option<String>,
    /// A face (in a visible photo) to show for this person.
    pub cover: Option<i64>,
    pub count: i64,
    /// Left out of People; their photos stay in the library.
    pub hidden: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct FaceRow {
    pub id: i64,
    pub item: i64,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub person: Option<i64>,
}

#[derive(Debug, Default, Clone, Serialize)]
pub struct FaceScan {
    pub photos: usize,
    pub faces: usize,
    pub left: usize,
}

pub(crate) fn from_blob(b: &[u8]) -> Vec<f32> {
    b.as_chunks::<4>()
        .0
        .iter()
        .map(|c| f32::from_le_bytes(*c))
        .collect()
}

const VISIBLE: &str = "i.hidden=0 AND i.deleted IS NULL AND i.opened=0";

impl Library {
    /// Photos that still need a face search.
    pub fn faces_pending(&self) -> Result<usize> {
        let n: i64 = self.db().query_row(
            "SELECT COUNT(*) FROM items i LEFT JOIN faces_done d ON d.item=i.id
             WHERE i.kind IN ('photo','live') AND i.opened=0 AND i.deleted IS NULL AND i.vault IS NULL AND i.hash IS NOT NULL
               AND (d.item IS NULL OR d.hash IS NOT i.hash)",
            [],
            |r| r.get(0),
        )?;
        Ok(n as usize)
    }

    /// Puts unassigned faces with the closest person, and makes new people from groups of
    /// two or more similar faces that match nobody yet.
    pub fn group_faces(&self) -> Result<()> {
        let db = self.db();
        let tx = db.unchecked_transaction()?;
        let mut centroids: Vec<(i64, Vec<f32>)> = Vec::new();
        {
            let mut st = tx.prepare(
                "SELECT person, print FROM faces WHERE person IS NOT NULL ORDER BY person",
            )?;
            let mut rows = st.query([])?;
            let mut cur: Option<(i64, Vec<f32>)> = None;
            while let Some(r) = rows.next()? {
                let (p, b): (i64, Vec<u8>) = (r.get(0)?, r.get(1)?);
                let v = from_blob(&b);
                match &mut cur {
                    Some((cp, acc)) if *cp == p => {
                        acc.iter_mut().zip(&v).for_each(|(a, x)| *a += x)
                    }
                    _ => {
                        if let Some(c) = cur.take() {
                            centroids.push(c);
                        }
                        cur = Some((p, v));
                    }
                }
            }
            if let Some(c) = cur {
                centroids.push(c);
            }
        }
        centroids.iter_mut().for_each(|(_, v)| normalize(v));

        let loose: Vec<(i64, Vec<f32>)> = {
            let mut st =
                tx.prepare("SELECT id, print FROM faces WHERE person IS NULL AND manual=0")?;
            let rows =
                st.query_map([], |r| Ok((r.get(0)?, from_blob(&r.get::<_, Vec<u8>>(1)?))))?;
            rows.collect::<rusqlite::Result<_>>()?
        };
        let mut left = Vec::new();
        for (fid, v) in loose {
            let best = centroids
                .iter()
                .map(|(p, c)| (*p, cosine(c, &v)))
                .max_by(|a, b| a.1.total_cmp(&b.1));
            match best {
                Some((p, s)) if s >= SAME_PERSON => {
                    tx.execute("UPDATE faces SET person=? WHERE id=?", [p, fid])?;
                }
                _ => left.push((fid, v)),
            }
        }

        // Group what's left: each face joins the first group whose leader it resembles.
        let mut groups: Vec<(Vec<f32>, Vec<i64>)> = Vec::new();
        for (fid, v) in left {
            match groups.iter_mut().find(|(c, _)| {
                let mut c = c.clone();
                normalize(&mut c);
                cosine(&c, &v) >= SAME_PERSON
            }) {
                Some((c, ids)) => {
                    c.iter_mut().zip(&v).for_each(|(a, x)| *a += x);
                    ids.push(fid);
                }
                None => groups.push((v, vec![fid])),
            }
        }
        let now = crate::db::now();
        for (_, ids) in groups.into_iter().filter(|(_, ids)| ids.len() >= 2) {
            tx.execute(
                "INSERT INTO people(created, cover) VALUES (?,?)",
                params![now, ids[0]],
            )?;
            let p = tx.last_insert_rowid();
            for f in ids {
                tx.execute("UPDATE faces SET person=? WHERE id=?", [p, f])?;
            }
        }
        // Remove people left with no faces, and fix covers that point at a gone face.
        tx.execute_batch(
            "DELETE FROM people WHERE NOT EXISTS (SELECT 1 FROM faces f WHERE f.person=people.id);
             UPDATE people SET cover=(SELECT f.id FROM faces f WHERE f.person=people.id ORDER BY f.w*f.h DESC LIMIT 1)
               WHERE cover IS NULL OR NOT EXISTS (SELECT 1 FROM faces f WHERE f.id=people.cover AND f.person=people.id);",
        )?;
        tx.commit()?;
        Ok(())
    }

    /// People with at least one visible photo, named people first, then by photo count.
    /// Hidden people are left out (see `hidden_people`).
    pub fn people(&self) -> Result<Vec<Person>> {
        self.people_where("p.hidden=0")
    }

    /// People someone hid from People.
    pub fn hidden_people(&self) -> Result<Vec<Person>> {
        self.people_where("p.hidden=1")
    }

    fn people_where(&self, cond: &str) -> Result<Vec<Person>> {
        let db = self.db();
        let mut st = db.prepare(&format!(
            "SELECT p.id, p.name,
               (SELECT f2.id FROM faces f2 JOIN items i2 ON i2.id=f2.item
                 WHERE f2.person=p.id AND i2.hidden=0 AND i2.deleted IS NULL AND {hf2}
                 ORDER BY f2.id=p.cover DESC, f2.w*f2.h DESC LIMIT 1),
               COUNT(DISTINCT f.item) n, p.hidden FROM people p
             JOIN faces f ON f.person=p.id JOIN items i ON i.id=f.item
             WHERE {VISIBLE} AND {NOT_IN_HIDDEN_FOLDER} AND {cond} GROUP BY p.id
             ORDER BY p.name IS NULL, n DESC, p.id",
            hf2 = NOT_IN_HIDDEN_FOLDER.replace("i.", "i2.")
        ))?;
        let rows = st.query_map([], |r| {
            Ok(Person {
                id: r.get(0)?,
                name: r.get(1)?,
                cover: r.get(2)?,
                count: r.get(3)?,
                hidden: r.get::<_, i64>(4)? != 0,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn person(&self, id: i64) -> Result<Person> {
        self.people_where("1")?
            .into_iter()
            .find(|p| p.id == id)
            .ok_or(Error::NotFound)
    }

    /// Visible item ids that show this person, newest first.
    pub fn person_items(&self, id: i64) -> Result<Vec<i64>> {
        let db = self.db();
        let mut st = db.prepare(&format!(
            "SELECT DISTINCT i.id FROM faces f JOIN items i ON i.id=f.item
             WHERE f.person=? AND {VISIBLE} AND {NOT_IN_HIDDEN_FOLDER} ORDER BY i.taken DESC, i.id DESC"
        ))?;
        let rows = st.query_map([id], |r| r.get(0))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn rename_person(&self, id: i64, name: Option<&str>) -> Result<()> {
        let name = name.map(str::trim).filter(|s| !s.is_empty());
        let n = self
            .db()
            .execute("UPDATE people SET name=? WHERE id=?", params![name, id])?;
        if n == 0 {
            return Err(Error::NotFound);
        }
        Ok(())
    }

    /// Moves every face of `from` to `into` and removes the emptied people.
    pub fn merge_people(&self, into: i64, from: &[i64]) -> Result<()> {
        let db = self.db();
        let tx = db.unchecked_transaction()?;
        if tx
            .query_row("SELECT 1 FROM people WHERE id=?", [into], |_| Ok(()))
            .optional()?
            .is_none()
        {
            return Err(Error::NotFound);
        }
        for f in from.iter().filter(|f| **f != into) {
            tx.execute(
                "UPDATE faces SET person=?, manual=1 WHERE person=?",
                [into, *f],
            )?;
            tx.execute("DELETE FROM people WHERE id=?", [*f])?;
        }
        tx.execute("UPDATE faces SET manual=1 WHERE person=?", [into])?;
        tx.commit()?;
        Ok(())
    }

    /// Takes one face away from its person ("this isn't them"). It won't be put back.
    pub fn unassign_face(&self, face: i64) -> Result<()> {
        let n = self
            .db()
            .execute("UPDATE faces SET person=NULL, manual=1 WHERE id=?", [face])?;
        if n == 0 {
            return Err(Error::NotFound);
        }
        self.group_faces()
    }

    /// "Not this person" for several photos at once: their faces leave the person and are
    /// not grouped into anyone again by themselves.
    pub fn remove_from_person(&self, person: i64, items: &[i64]) -> Result<usize> {
        let mut n = 0;
        {
            let db = self.db();
            let mut st =
                db.prepare("UPDATE faces SET person=NULL, manual=1 WHERE person=? AND item=?")?;
            for it in items {
                n += st.execute(params![person, it])?;
            }
        }
        self.group_faces()?;
        Ok(n)
    }

    /// Hides or shows a person in People. Their photos stay in the library either way.
    pub fn hide_person(&self, id: i64, hidden: bool) -> Result<()> {
        let n = self.db().execute(
            "UPDATE people SET hidden=? WHERE id=?",
            params![hidden as i64, id],
        )?;
        if n == 0 {
            return Err(Error::NotFound);
        }
        Ok(())
    }

    /// Removes a person: their faces are let go and never grouped again. Photos stay.
    pub fn remove_person(&self, id: i64) -> Result<()> {
        let db = self.db();
        let tx = db.unchecked_transaction()?;
        tx.execute(
            "UPDATE faces SET person=NULL, manual=1 WHERE person=?",
            [id],
        )?;
        let n = tx.execute("DELETE FROM people WHERE id=?", [id])?;
        tx.commit()?;
        if n == 0 {
            return Err(Error::NotFound);
        }
        Ok(())
    }

    pub fn set_person_cover(&self, id: i64, face: i64) -> Result<()> {
        let n = self.db().execute(
            "UPDATE people SET cover=?1 WHERE id=?2 AND EXISTS (SELECT 1 FROM faces WHERE id=?1 AND person=?2)",
            [face, id],
        )?;
        if n == 0 {
            return Err(Error::NotFound);
        }
        Ok(())
    }

    pub fn faces_of(&self, item: i64) -> Result<Vec<FaceRow>> {
        let db = self.db();
        let mut st =
            db.prepare("SELECT id,item,x,y,w,h,person FROM faces WHERE item=? ORDER BY x")?;
        let rows = st.query_map([item], face_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn face(&self, id: i64) -> Result<FaceRow> {
        self.db()
            .query_row(
                "SELECT id,item,x,y,w,h,person FROM faces WHERE id=?",
                [id],
                face_row,
            )
            .optional()?
            .ok_or(Error::NotFound)
    }

    /// A square JPEG crop around a face, for the People page.
    pub fn face_thumb(&self, id: i64, size: u32) -> Result<Vec<u8>> {
        let f = self.face(id)?;
        let it = self.item(f.item)?;
        let img = image::load_from_memory(&thumb::bytes(self, &it, thumb::LARGE)?)?;
        let (w, h) = (img.width() as f64, img.height() as f64);
        let side = (f.w * w).max(f.h * h) * 1.5;
        let cx = (f.x + f.w / 2.0) * w;
        let cy = (f.y + f.h / 2.0) * h;
        let side = side.min(w).min(h).max(1.0);
        let x0 = (cx - side / 2.0).clamp(0.0, w - side);
        let y0 = (cy - side / 2.0).clamp(0.0, h - side);
        let crop = img
            .crop_imm(x0 as u32, y0 as u32, side as u32, side as u32)
            .resize_exact(size, size, imageops::FilterType::Triangle);
        let mut out = Vec::new();
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 82)
            .encode_image(&DynamicImage::ImageRgb8(crop.to_rgb8()))?;
        Ok(out)
    }

    /// Forgets every face and person (when AI is switched off).
    pub fn clear_faces(&self) -> Result<()> {
        self.db()
            .execute_batch("DELETE FROM faces; DELETE FROM people; DELETE FROM faces_done;")?;
        Ok(())
    }
}

fn face_row(r: &rusqlite::Row) -> rusqlite::Result<FaceRow> {
    Ok(FaceRow {
        id: r.get(0)?,
        item: r.get(1)?,
        x: r.get(2)?,
        y: r.get(3)?,
        w: r.get(4)?,
        h: r.get(5)?,
        person: r.get(6)?,
    })
}
