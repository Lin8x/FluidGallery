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

/// Removes an item's previews.
pub(crate) fn remove_cached(lib: &Library, id: i64) {
    remove_plain(lib, id);
    crate::vault::remove_thumbs(lib, id);
}

pub(crate) fn remove_plain(lib: &Library, id: i64) {
    for s in [SMALL, LARGE] {
        let _ = std::fs::remove_file(path(lib, id, s));
    }
}

/// The preview's JPEG, making it first if needed; also for encrypted items, when unlocked.
pub fn bytes(lib: &Library, it: &Item, size: u32) -> Result<Vec<u8>> {
    if it.encrypted {
        return lib.vault_thumb(it, size_for(size));
    }
    match std::fs::read(get(lib, it, size)?) {
        // Hidden and encrypted a moment ago.
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            let it = lib.item(it.id)?;
            if it.encrypted {
                lib.vault_thumb(&it, size_for(size))
            } else {
                Err(e.into())
            }
        }
        r => Ok(r?),
    }
}

/// Returns the cached thumbnail, making it first if needed.
/// For a video without FFmpeg this fails with [`Error::Invalid`]`("needs-client")`: the
/// client can then grab a frame itself and send it with [`put`].
pub fn get(lib: &Library, it: &Item, size: u32) -> Result<PathBuf> {
    if it.encrypted {
        return Err(Error::Invalid("encrypted".into()));
    }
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
    } else if let Some(i) = (size == SMALL).then(|| camera_preview(lib, it)).flatten() {
        i
    } else {
        match decode_at_least(Path::new(&it.path), size) {
            Ok(i) => i,
            Err(e) => {
                // HEIC, RAW and others the decoder doesn't know: try FFmpeg, then give up.
                video_frame(Path::new(&it.path)).map_err(|_| e)?
            }
        }
    };
    save(&img, &p, size)?;
    not_since_hidden(lib, it.id)?;
    Ok(p)
}

/// Making a preview takes a moment: if the item was encrypted meanwhile, no readable one stays.
fn not_since_hidden(lib: &Library, id: i64) -> Result<()> {
    if lib.item(id).is_ok_and(|it| it.encrypted) {
        remove_plain(lib, id);
        return Err(Error::NotFound);
    }
    Ok(())
}

/// Whether this item's preview has to come from the app rather than from this library: a
/// video without FFmpeg, or a photo format the decoder here doesn't read (HEIC, AVIF, RAW…).
/// The Android app makes those with Android's own decoders.
pub fn needs_client(it: &Item) -> bool {
    client_only(&it.path, &it.kind)
}

/// [`needs_client`] from the path and kind alone.
pub fn client_only(path: &str, kind: &str) -> bool {
    if kind == "video" {
        return !ffmpeg_available();
    }
    let ext = Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    !matches!(
        ext.as_str(),
        "jpg" | "jpeg" | "jpe" | "jfif" | "png" | "webp" | "gif" | "bmp" | "tif" | "tiff" | "icns"
    ) && !ffmpeg_available()
}

/// Stores a client-made thumbnail (any decodable image) for an item.
pub fn put(lib: &Library, id: i64, data: &[u8]) -> Result<()> {
    let img = image::load_from_memory(data)?;
    if lib.item(id)?.encrypted {
        return lib.vault_put_thumbs(id, &img);
    }
    for s in [SMALL, LARGE] {
        let p = path(lib, id, s);
        if !p.exists() {
            save(&img, &p, s)?;
        }
    }
    let _ = not_since_hidden(lib, id);
    Ok(())
}

/// The small preview cameras and phones store inside a JPEG, when it's big enough for a grid
/// tile: read from the start of the file in a millisecond or two, instead of decoding the
/// whole photo. Not for photos edited here, whose stored preview may show the old version,
/// nor when its shape differs from the photo's (some cameras add black bars).
fn camera_preview(lib: &Library, it: &Item) -> Option<DynamicImage> {
    if it.mime != "image/jpeg" || lib.edit_info(it.id).ok()?.is_some() {
        return None;
    }
    embedded_preview(Path::new(&it.path))
}

pub fn embedded_preview(p: &Path) -> Option<DynamicImage> {
    use exif::{In, Tag};
    let mut f = std::io::BufReader::new(std::fs::File::open(p).ok()?);
    let ex = exif::Reader::new().read_from_container(&mut f).ok()?;
    let num = |t, i| ex.get_field(t, i)?.value.get_uint(0);
    let at = num(Tag::JPEGInterchangeFormat, In::THUMBNAIL)? as usize;
    let len = num(Tag::JPEGInterchangeFormatLength, In::THUMBNAIL)? as usize;
    let data = ex.buf().get(at..at.checked_add(len)?)?;
    let size = |r: ImageReader<std::io::Cursor<&[u8]>>| r.into_dimensions().ok();
    let (tw, th) = size(ImageReader::with_format(
        std::io::Cursor::new(data),
        image::ImageFormat::Jpeg,
    ))?;
    if tw.max(th) < SMALL {
        return None;
    }
    let (w, h) = ImageReader::open(p)
        .ok()?
        .with_guessed_format()
        .ok()?
        .into_dimensions()
        .ok()?;
    let (a, b) = (tw as f64 / th as f64, w as f64 / h as f64);
    if (a / b - 1.0).abs() > 0.02 {
        return None;
    }
    let mut img = image::load_from_memory_with_format(data, image::ImageFormat::Jpeg).ok()?;
    let o = num(Tag::Orientation, In::PRIMARY)
        .and_then(|o| image::metadata::Orientation::from_exif(o as u8))
        .unwrap_or(image::metadata::Orientation::NoTransforms);
    img.apply_orientation(o);
    Some(img)
}

/// Decodes an image for a preview of `size`, with its EXIF rotation applied. A JPEG is decoded
/// at 1/2, 1/4 or 1/8 of its size when that's still at least `size` on both sides: a 12 to 50
/// megapixel camera photo then takes a fraction of the time and memory of a full decode, which
/// is what made previews slow to appear on phones.
pub fn decode_at_least(p: &Path, size: u32) -> Result<DynamicImage> {
    let jpeg = p.extension().and_then(|e| e.to_str()).is_some_and(|e| {
        matches!(
            e.to_ascii_lowercase().as_str(),
            "jpg" | "jpeg" | "jpe" | "jfif"
        )
    });
    if jpeg {
        if let Ok(img) = decode_jpeg_scaled(p, size) {
            return Ok(img);
        }
    }
    decode(p)
}

fn decode_jpeg_scaled(p: &Path, size: u32) -> Result<DynamicImage> {
    use jpeg_decoder::{Decoder, PixelFormat};
    let file = std::io::BufReader::new(std::fs::File::open(p)?);
    let mut dec = Decoder::new(file);
    let side = size.min(u16::MAX as u32) as u16;
    let (w, h) = dec
        .scale(side, side)
        .map_err(|e| Error::Invalid(e.to_string()))?;
    let px = dec.decode().map_err(|e| Error::Invalid(e.to_string()))?;
    let info = dec
        .info()
        .ok_or_else(|| Error::Invalid("no JPEG header".into()))?;
    let (w, h) = (w as u32, h as u32);
    let bad = || Error::Invalid("unexpected JPEG pixel data".into());
    let mut img = match info.pixel_format {
        PixelFormat::RGB24 => {
            DynamicImage::ImageRgb8(image::RgbImage::from_raw(w, h, px).ok_or_else(bad)?)
        }
        PixelFormat::L8 => {
            DynamicImage::ImageLuma8(image::GrayImage::from_raw(w, h, px).ok_or_else(bad)?)
        }
        // Rare (CMYK, 16-bit): the regular decoder handles those.
        _ => return Err(bad()),
    };
    // The rotation from EXIF; reading it parses the headers only.
    let o = ImageReader::open(p)?
        .with_guessed_format()?
        .into_decoder()
        .ok()
        .and_then(|mut d| d.orientation().ok())
        .unwrap_or(image::metadata::Orientation::NoTransforms);
    img.apply_orientation(o);
    Ok(img)
}

/// Decodes an image with its EXIF rotation applied.
pub fn decode(p: &Path) -> Result<DynamicImage> {
    decode_from(ImageReader::open(p)?)
}

pub(crate) fn decode_bytes(b: &[u8]) -> Result<DynamicImage> {
    decode_from(ImageReader::new(std::io::Cursor::new(b)))
}

/// The biggest picture in a macOS icon file, on white: icons are mostly see-through around the
/// edges, and previews are JPEGs.
fn decode_icns<R: std::io::Read>(r: R) -> Result<DynamicImage> {
    let unknown = || Error::Invalid("unknown image format".into());
    let icon = icns::IconFamily::read(r).map_err(|_| unknown())?;
    let mut types = icon.available_icons();
    types.sort_by_key(|t| std::cmp::Reverse(t.pixel_width()));
    // Old files can have sizes stored as JPEG 2000, which isn't read here: the next one then.
    let img = types
        .into_iter()
        .find_map(|t| icon.get_icon_with_type(t).ok())
        .ok_or_else(unknown)?
        .convert_to(icns::PixelFormat::RGBA);
    let (w, h) = (img.width(), img.height());
    let mut out = image::RgbImage::new(w, h);
    for (to, from) in out.pixels_mut().zip(img.data().as_chunks::<4>().0) {
        let a = from[3] as u32;
        for c in 0..3 {
            to[c] = ((from[c] as u32 * a + 255 * (255 - a)) / 255) as u8;
        }
    }
    Ok(DynamicImage::ImageRgb8(out))
}

fn decode_from<R: std::io::BufRead + std::io::Seek>(r: ImageReader<R>) -> Result<DynamicImage> {
    let r = r.with_guessed_format()?;
    if r.format().is_none() {
        let mut inner = r.into_inner();
        inner.rewind()?;
        return decode_icns(inner);
    }
    let mut dec = r.into_decoder()?;
    let o = dec
        .orientation()
        .unwrap_or(image::metadata::Orientation::NoTransforms);
    let mut img = DynamicImage::from_decoder(dec)?;
    img.apply_orientation(o);
    Ok(img)
}

/// A preview of `size` as a JPEG.
pub(crate) fn jpeg(img: &DynamicImage, size: u32) -> Result<Vec<u8>> {
    let t = if img.width() > size || img.height() > size {
        img.thumbnail(size, size)
    } else {
        img.clone()
    };
    let t = DynamicImage::ImageRgb8(t.to_rgb8());
    let mut out = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(
        &mut out,
        if size == SMALL { 78 } else { 84 },
    )
    .encode_image(&t)?;
    Ok(out)
}

fn save(img: &DynamicImage, p: &Path, size: u32) -> Result<()> {
    let data = jpeg(img, size)?;
    if let Some(d) = p.parent() {
        std::fs::create_dir_all(d)?;
    }
    // Its own name each time: the same preview can be made for the screen and in the background.
    static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = N.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let tmp = p.with_extension(format!("{n}.tmp"));
    std::fs::write(&tmp, data)?;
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

pub(crate) fn video_frame(p: &Path) -> Result<DynamicImage> {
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
