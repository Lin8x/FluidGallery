//! Thumbnail cache. Thumbnails are small JPEGs in `<data>/thumbs/<id % 256>/<id>-<size>.jpg`.
//! They are kept after the original disappears, so the library still shows what it was.

use crate::{Error, Item, Library, Result};
use image::{DynamicImage, ImageDecoder, ImageReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// Grid tiles.
pub const SMALL: u32 = 320;
/// The saved preview shown when the original isn't reachable.
pub const LARGE: u32 = 1440;

pub fn size_for(req: u32) -> u32 {
    if req <= SMALL {
        SMALL
    } else {
        LARGE
    }
}

pub fn path(lib: &Library, id: i64, size: u32) -> PathBuf {
    lib.data_dir()
        .join("thumbs")
        .join(format!("{:02x}", id & 0xff))
        .join(format!("{id}-{size}.jpg"))
}

pub(crate) fn remove_cached(lib: &Library, id: i64) {
    for s in [SMALL, LARGE] {
        let _ = std::fs::remove_file(path(lib, id, s));
    }
}

/// Returns the cached thumbnail, making it first if needed.
/// For a video without FFmpeg this fails with [`Error::Invalid`]`("needs-client")`: the
/// client can then grab a frame itself and send it with [`put`].
pub fn get(lib: &Library, it: &Item, size: u32) -> Result<PathBuf> {
    let size = size_for(size);
    let p = path(lib, it.id, size);
    if p.exists() {
        return Ok(p);
    }
    // A small one can be made from the large one (or vice versa as a last resort).
    let other = path(lib, it.id, if size == SMALL { LARGE } else { SMALL });
    if it.missing {
        return if other.exists() {
            Ok(other)
        } else {
            Err(Error::NotFound)
        };
    }
    let img = if it.kind == "video" {
        video_frame(Path::new(&it.path))?
    } else {
        match decode(Path::new(&it.path)) {
            Ok(i) => i,
            Err(e) => {
                // HEIC, RAW and others the decoder doesn't know: try FFmpeg, then give up.
                video_frame(Path::new(&it.path)).map_err(|_| e)?
            }
        }
    };
    save(&img, &p, size)?;
    Ok(p)
}

/// Stores a client-made thumbnail (any decodable image) for an item.
pub fn put(lib: &Library, id: i64, data: &[u8]) -> Result<()> {
    let img = image::load_from_memory(data)?;
    for s in [SMALL, LARGE] {
        let p = path(lib, id, s);
        if !p.exists() {
            save(&img, &p, s)?;
        }
    }
    Ok(())
}

/// Decodes an image with its EXIF rotation applied.
pub fn decode(p: &Path) -> Result<DynamicImage> {
    let mut dec = ImageReader::open(p)?
        .with_guessed_format()?
        .into_decoder()?;
    let o = dec
        .orientation()
        .unwrap_or(image::metadata::Orientation::NoTransforms);
    let mut img = DynamicImage::from_decoder(dec)?;
    img.apply_orientation(o);
    Ok(img)
}

fn save(img: &DynamicImage, p: &Path, size: u32) -> Result<()> {
    let t = if img.width() > size || img.height() > size {
        img.thumbnail(size, size)
    } else {
        img.clone()
    };
    let t = DynamicImage::ImageRgb8(t.to_rgb8());
    if let Some(d) = p.parent() {
        std::fs::create_dir_all(d)?;
    }
    let tmp = p.with_extension("tmp");
    let mut out = std::io::BufWriter::new(std::fs::File::create(&tmp)?);
    image::codecs::jpeg::JpegEncoder::new_with_quality(
        &mut out,
        if size == SMALL { 78 } else { 84 },
    )
    .encode_image(&t)?;
    drop(out);
    std::fs::rename(&tmp, p)?;
    Ok(())
}

pub fn ffmpeg_available() -> bool {
    static OK: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *OK.get_or_init(|| {
        Command::new(ffmpeg_bin())
            .arg("-version")
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
    })
}

pub fn ffmpeg_bin() -> String {
    std::env::var("FG_FFMPEG").unwrap_or_else(|_| "ffmpeg".into())
}

fn video_frame(p: &Path) -> Result<DynamicImage> {
    if !ffmpeg_available() {
        return Err(Error::Invalid("needs-client".into()));
    }
    // A frame one second in (or the first, for very short clips), scaled down, as PNG on stdout.
    for ss in ["1", "0"] {
        let out = Command::new(ffmpeg_bin())
            .args(["-v", "error", "-nostdin", "-ss", ss, "-i"])
            .arg(p)
            .args([
                "-frames:v",
                "1",
                "-vf",
                "scale='min(1440,iw)':-2",
                "-f",
                "image2pipe",
                "-vcodec",
                "png",
                "-",
            ])
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .output()?;
        if out.status.success() && !out.stdout.is_empty() {
            return Ok(image::load_from_memory(&out.stdout)?);
        }
    }
    Err(Error::Invalid("needs-client".into()))
}
