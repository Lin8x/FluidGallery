//! The model-running half of [`crate::ai`]: face detection and face prints with YuNet and
//! SFace, and subject masks with U²-Net-p, all on tract (pure Rust, CPU only).
//!
//! It is behind the `infer` feature because the inference engine is big (about 12 MB of
//! code). The server stays small and runs this in the separate `fluidgallery-ai` helper.

use super::{hex, normalize, FaceScan, MODELS};
use crate::{thumb, Error, Library, Result};
use image::{imageops, GrayImage, RgbImage};
use rusqlite::params;
use sha2::{Digest, Sha256};
use std::path::Path;
use tract_onnx::prelude::*;

fn to_blob(v: &[f32]) -> Vec<u8> {
    v.iter().flat_map(|x| x.to_le_bytes()).collect()
}

fn ai_err(e: impl std::fmt::Display) -> Error {
    Error::Invalid(format!("ai: {e}"))
}

fn values(t: &TValue) -> Result<Vec<f32>> {
    Ok(t.to_plain_array_view::<f32>()
        .map_err(ai_err)?
        .iter()
        .copied()
        .collect())
}

type Plan = std::sync::Arc<TypedRunnableModel>;

fn load(dir: &Path, name: &str, shape: [usize; 4]) -> Result<Plan> {
    let m = MODELS
        .iter()
        .find(|m| m.name == name)
        .ok_or(Error::NotFound)?;
    let p = dir.join(m.name);
    let bytes = std::fs::read(&p)?;
    if hex(&Sha256::digest(&bytes)) != m.sha256 {
        return Err(Error::Invalid(format!(
            "{name} is damaged; download it again"
        )));
    }
    tract_onnx::onnx()
        .model_for_read(&mut &bytes[..])
        .and_then(|m| m.with_input_fact(0, f32::fact(shape).into()))
        .and_then(|m| m.into_optimized())
        .and_then(|m| m.into_runnable())
        .map_err(ai_err)
}

// ---------------------------------------------------------------------------------------
// Faces
// ---------------------------------------------------------------------------------------

const DET: usize = 640;
const SCORE_MIN: f32 = 0.9;
/// Faces smaller than this (in pixels of the 1440-pixel preview, or 2.5% of the long side
/// of a smaller photo) are too small to recognize well.
const MIN_FACE: f32 = 36.0;

#[derive(Debug, Clone)]
pub struct Face {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
    pub score: f32,
    /// Right eye, left eye, nose tip, right and left mouth corners.
    pub marks: [[f32; 2]; 5],
}

pub struct FaceModels {
    det: Plan,
    rec: Plan,
}

impl FaceModels {
    pub fn load(dir: &Path) -> Result<Self> {
        Ok(Self {
            det: load(dir, MODELS[0].name, [1, 3, DET, DET])?,
            rec: load(dir, MODELS[1].name, [1, 3, 112, 112])?,
        })
    }

    /// Finds faces in an upright image.
    pub fn detect(&self, img: &RgbImage) -> Result<Vec<Face>> {
        let (w, h) = img.dimensions();
        let scale = DET as f32 / w.max(h) as f32;
        let (sw, sh) = (
            ((w as f32 * scale).round() as u32).clamp(1, DET as u32),
            ((h as f32 * scale).round() as u32).clamp(1, DET as u32),
        );
        let small = imageops::resize(img, sw, sh, imageops::FilterType::Triangle);
        // BGR, 0–255, padded with black at the right and bottom.
        let mut t = tract_ndarray::Array4::<f32>::zeros((1, 3, DET, DET));
        for (x, y, p) in small.enumerate_pixels() {
            let (x, y) = (x as usize, y as usize);
            t[[0, 0, y, x]] = p[2] as f32;
            t[[0, 1, y, x]] = p[1] as f32;
            t[[0, 2, y, x]] = p[0] as f32;
        }
        let out = self
            .det
            .run(tvec!(Tensor::from(t).into()))
            .map_err(ai_err)?;
        if out.len() < 12 {
            return Err(ai_err("unexpected face detector outputs"));
        }
        let out = out.iter().map(values).collect::<Result<Vec<_>>>()?;
        let view = |i: usize| -> Result<&[f32]> { Ok(&out[i][..]) };
        let mut faces = Vec::new();
        for (si, stride) in [8usize, 16, 32].into_iter().enumerate() {
            let (cls, obj, bb, kp) = (view(si)?, view(3 + si)?, view(6 + si)?, view(9 + si)?);
            let cols = DET / stride;
            let s = stride as f32;
            for idx in 0..cols * cols {
                let score = (cls[idx].clamp(0.0, 1.0) * obj[idx].clamp(0.0, 1.0)).sqrt();
                if score < SCORE_MIN {
                    continue;
                }
                let (r, c) = ((idx / cols) as f32, (idx % cols) as f32);
                let b = &bb[idx * 4..idx * 4 + 4];
                let cx = (c + b[0]) * s;
                let cy = (r + b[1]) * s;
                let bw = b[2].exp() * s;
                let bh = b[3].exp() * s;
                let k = &kp[idx * 10..idx * 10 + 10];
                let mut marks = [[0f32; 2]; 5];
                for (n, m) in marks.iter_mut().enumerate() {
                    *m = [(k[2 * n] + c) * s / scale, (k[2 * n + 1] + r) * s / scale];
                }
                faces.push(Face {
                    x: (cx - bw / 2.0) / scale,
                    y: (cy - bh / 2.0) / scale,
                    w: bw / scale,
                    h: bh / scale,
                    score,
                    marks,
                });
            }
        }
        Ok(nms(faces, 0.3))
    }

    /// The face print (a unit-length 128-number vector) of one face.
    pub fn print(&self, img: &RgbImage, f: &Face) -> Result<Vec<f32>> {
        let crop = align(img, &f.marks);
        let mut t = tract_ndarray::Array4::<f32>::zeros((1, 3, 112, 112));
        for (x, y, p) in crop.enumerate_pixels() {
            let (x, y) = (x as usize, y as usize);
            for ch in 0..3 {
                t[[0, ch, y, x]] = p[ch] as f32;
            }
        }
        let out = self
            .rec
            .run(tvec!(Tensor::from(t).into()))
            .map_err(ai_err)?;
        let mut v = values(&out[0])?;
        normalize(&mut v);
        Ok(v)
    }
}

fn iou(a: &Face, b: &Face) -> f32 {
    let x1 = a.x.max(b.x);
    let y1 = a.y.max(b.y);
    let x2 = (a.x + a.w).min(b.x + b.w);
    let y2 = (a.y + a.h).min(b.y + b.h);
    let inter = (x2 - x1).max(0.0) * (y2 - y1).max(0.0);
    inter / (a.w * a.h + b.w * b.h - inter).max(1e-6)
}

fn nms(mut v: Vec<Face>, thr: f32) -> Vec<Face> {
    v.sort_by(|a, b| b.score.total_cmp(&a.score));
    let mut keep: Vec<Face> = Vec::new();
    for f in v {
        if keep.iter().all(|k| iou(k, &f) < thr) {
            keep.push(f);
        }
    }
    keep
}

/// Where the five landmarks sit in a 112×112 face crop.
const TEMPLATE: [[f32; 2]; 5] = [
    [38.2946, 51.6963],
    [73.5318, 51.5014],
    [56.0252, 71.7366],
    [41.5493, 92.3655],
    [70.7299, 92.2041],
];

/// Rotates, scales and moves the face so its landmarks match [`TEMPLATE`]
/// (a least-squares similarity transform), then samples a 112×112 crop.
pub fn align(img: &RgbImage, marks: &[[f32; 2]; 5]) -> RgbImage {
    let n = 5.0;
    let (mut sx, mut sy, mut dx, mut dy) = (0.0, 0.0, 0.0, 0.0);
    for i in 0..5 {
        sx += marks[i][0];
        sy += marks[i][1];
        dx += TEMPLATE[i][0];
        dy += TEMPLATE[i][1];
    }
    let (sx, sy, dx, dy) = (sx / n, sy / n, dx / n, dy / n);
    let (mut num_a, mut num_b, mut den) = (0.0f32, 0.0f32, 0.0f32);
    for i in 0..5 {
        let (x, y) = (marks[i][0] - sx, marks[i][1] - sy);
        let (u, v) = (TEMPLATE[i][0] - dx, TEMPLATE[i][1] - dy);
        num_a += x * u + y * v;
        num_b += x * v - y * u;
        den += x * x + y * y;
    }
    let den = den.max(1e-6);
    let (a, b) = (num_a / den, num_b / den);
    // dst = [[a,-b],[b,a]]·(src - s̄) + d̄, so src = M⁻¹·(dst - d̄) + s̄.
    let k = 1.0 / (a * a + b * b).max(1e-12);
    let (w, h) = img.dimensions();
    let mut out = RgbImage::new(112, 112);
    for (u, v, px) in out.enumerate_pixels_mut() {
        let (du, dv) = (u as f32 + 0.5 - dx, v as f32 + 0.5 - dy);
        let x = k * (a * du + b * dv) + sx - 0.5;
        let y = k * (-b * du + a * dv) + sy - 0.5;
        *px = bilinear(img, x, y, w, h);
    }
    out
}

fn bilinear(img: &RgbImage, x: f32, y: f32, w: u32, h: u32) -> image::Rgb<u8> {
    let x = x.clamp(0.0, (w - 1) as f32);
    let y = y.clamp(0.0, (h - 1) as f32);
    let (x0, y0) = (x.floor() as u32, y.floor() as u32);
    let (x1, y1) = ((x0 + 1).min(w - 1), (y0 + 1).min(h - 1));
    let (fx, fy) = (x - x0 as f32, y - y0 as f32);
    let p = |xx, yy| img.get_pixel(xx, yy).0;
    let (p00, p10, p01, p11) = (p(x0, y0), p(x1, y0), p(x0, y1), p(x1, y1));
    let mut o = [0u8; 3];
    for c in 0..3 {
        let top = p00[c] as f32 * (1.0 - fx) + p10[c] as f32 * fx;
        let bot = p01[c] as f32 * (1.0 - fx) + p11[c] as f32 * fx;
        o[c] = (top * (1.0 - fy) + bot * fy).round() as u8;
    }
    image::Rgb(o)
}

impl Library {
    /// Searches up to `limit` photos for faces and groups the new faces into people.
    /// Call it again until `left` is 0. `stop` is checked between photos.
    pub fn scan_faces(
        &self,
        m: &FaceModels,
        limit: usize,
        stop: &dyn Fn() -> bool,
    ) -> Result<FaceScan> {
        let todo: Vec<(i64, Option<String>)> = {
            let db = self.db();
            let mut st = db.prepare(
                "SELECT i.id, i.hash FROM items i LEFT JOIN faces_done d ON d.item=i.id
                 WHERE i.kind IN ('photo','live') AND i.opened=0 AND i.deleted IS NULL AND i.vault IS NULL AND i.hash IS NOT NULL
                   AND (d.item IS NULL OR d.hash IS NOT i.hash)
                 ORDER BY i.taken DESC LIMIT ?",
            )?;
            let rows = st.query_map([limit as i64], |r| Ok((r.get(0)?, r.get(1)?)))?;
            rows.collect::<rusqlite::Result<_>>()?
        };
        let mut rep = FaceScan::default();
        for (id, hash) in todo {
            if stop() {
                break;
            }
            let found = self.item(id).and_then(|it| {
                let p = thumb::get(self, &it, thumb::LARGE)?;
                let img = image::open(p)?.to_rgb8();
                let mut v = Vec::new();
                let min = MIN_FACE.min(img.width().max(img.height()) as f32 * 0.025);
                for f in m.detect(&img)? {
                    if f.w < min || f.h < min {
                        continue;
                    }
                    let print = m.print(&img, &f)?;
                    v.push((f, print, img.width() as f32, img.height() as f32));
                }
                Ok(v)
            });
            let db = self.db();
            let tx = db.unchecked_transaction()?;
            tx.execute("DELETE FROM faces WHERE item=? AND manual=0", [id])?;
            // A photo that can't be read is marked done so it isn't retried every time.
            for (f, print, w, h) in found.unwrap_or_default() {
                tx.execute(
                    "INSERT INTO faces(item,x,y,w,h,score,print) VALUES (?,?,?,?,?,?,?)",
                    params![
                        id,
                        (f.x / w).clamp(0.0, 1.0),
                        (f.y / h).clamp(0.0, 1.0),
                        (f.w / w).min(1.0),
                        (f.h / h).min(1.0),
                        f.score,
                        to_blob(&print)
                    ],
                )?;
                rep.faces += 1;
            }
            tx.execute(
                "INSERT OR REPLACE INTO faces_done(item,hash) VALUES (?,?)",
                params![id, hash],
            )?;
            tx.commit()?;
            rep.photos += 1;
        }
        self.group_faces()?;
        rep.left = self.faces_pending()?;
        Ok(rep)
    }
}

// ---------------------------------------------------------------------------------------
// Background removal
// ---------------------------------------------------------------------------------------

const SEG: usize = 320;

pub struct SubjectModel {
    seg: Plan,
}

impl SubjectModel {
    pub fn load(dir: &Path) -> Result<Self> {
        Ok(Self {
            seg: load(dir, MODELS[2].name, [1, 3, SEG, SEG])?,
        })
    }

    /// A mask the size of `img`: white where the main subject is, black for background.
    pub fn mask(&self, img: &RgbImage) -> Result<GrayImage> {
        let small = imageops::resize(img, SEG as u32, SEG as u32, imageops::FilterType::Triangle);
        const MEAN: [f32; 3] = [0.485, 0.456, 0.406];
        const STD: [f32; 3] = [0.229, 0.224, 0.225];
        let mut t = tract_ndarray::Array4::<f32>::zeros((1, 3, SEG, SEG));
        for (x, y, p) in small.enumerate_pixels() {
            for c in 0..3 {
                t[[0, c, y as usize, x as usize]] = (p[c] as f32 / 255.0 - MEAN[c]) / STD[c];
            }
        }
        let out = self
            .seg
            .run(tvec!(Tensor::from(t).into()))
            .map_err(ai_err)?;
        let d = values(&out[0])?;
        let (lo, hi) = d
            .iter()
            .fold((f32::MAX, f32::MIN), |(l, h), v| (l.min(*v), h.max(*v)));
        let range = (hi - lo).max(1e-6);
        let m = GrayImage::from_fn(SEG as u32, SEG as u32, |x, y| {
            image::Luma([(((d[y as usize * SEG + x as usize] - lo) / range) * 255.0).round() as u8])
        });
        Ok(imageops::resize(
            &m,
            img.width(),
            img.height(),
            imageops::FilterType::Triangle,
        ))
    }
}

impl Library {
    /// The subject mask of an item, as a PNG the size of the upright image (at most 2048
    /// pixels on the long side; the editor scales it to fit).
    /// `file` is a readable copy of an encrypted item, which this process has no key for.
    pub fn subject_mask(&self, m: &SubjectModel, id: i64, file: Option<&Path>) -> Result<Vec<u8>> {
        let it = self.item(id)?;
        // The editor always starts from the untouched original, so the mask must too.
        let img = if let Some(f) = file {
            thumb::decode(f)?
        } else if let Some(orig) = self.original_path(id)?.filter(|p| p.exists()) {
            thumb::decode(&orig)?
        } else if it.missing {
            image::open(thumb::get(self, &it, thumb::LARGE)?)?
        } else {
            thumb::decode(Path::new(&it.path))?
        };
        let img = if img.width().max(img.height()) > 2048 {
            img.thumbnail(2048, 2048)
        } else {
            img
        };
        let mask = m.mask(&img.to_rgb8())?;
        let mut out = std::io::Cursor::new(Vec::new());
        mask.write_to(&mut out, image::ImageFormat::Png)?;
        Ok(out.into_inner())
    }
}
