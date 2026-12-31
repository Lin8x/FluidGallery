//! Reading and stripping metadata. Stripping never re-encodes pixels.

use img_parts::{Bytes, ImageEXIF};
use serde::Serialize;
use std::io::{BufReader, Read, Seek, SeekFrom};
use std::path::Path;

/// Media kind and MIME type from the file extension, or `None` if it isn't a photo or video.
/// The apps register for these types with the system, in crates/fg-desktop/linux and
/// crates/fg-desktop/windows: a type added here goes there too (a test there checks).
pub fn kind_of(path: &Path) -> Option<(&'static str, &'static str)> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    Some(match ext.as_str() {
        "jpg" | "jpeg" | "jpe" | "jfif" => ("photo", "image/jpeg"),
        "png" => ("photo", "image/png"),
        "webp" => ("photo", "image/webp"),
        "gif" => ("gif", "image/gif"),
        "bmp" => ("photo", "image/bmp"),
        "tif" | "tiff" => ("photo", "image/tiff"),
        "heic" | "heif" | "hif" => ("photo", "image/heic"),
        "avif" => ("photo", "image/avif"),
        "jxl" => ("photo", "image/jxl"),
        "icns" => ("photo", "image/x-icns"),
        "dng" => ("photo", "image/x-adobe-dng"),
        "cr2" | "cr3" | "nef" | "arw" | "orf" | "rw2" | "raf" => ("photo", "image/x-raw"),
        "mp4" | "m4v" => ("video", "video/mp4"),
        "mov" | "qt" => ("video", "video/quicktime"),
        "webm" => ("video", "video/webm"),
        "mkv" => ("video", "video/x-matroska"),
        "avi" => ("video", "video/x-msvideo"),
        "3gp" | "3gpp" => ("video", "video/3gpp"),
        _ => return None,
    })
}

/// The fields the catalog keeps. `taken` is the local wall-clock time the photo was taken,
/// stored as if it were UTC, so it shows the same time on every device.
#[derive(Debug, Default, Clone, PartialEq)]
pub struct Basic {
    pub taken: Option<i64>,
    pub width: Option<i64>,
    pub height: Option<i64>,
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
}

/// One metadata field for the details panel.
#[derive(Debug, Clone, Serialize)]
pub struct Tag {
    pub group: String,
    pub name: String,
    pub value: String,
}

/// Reads what the catalog needs from a photo or video. Never fails: unknown fields stay `None`.
pub fn read_basic(path: &Path, kind: &str) -> Basic {
    let mut b = if kind == "video" {
        read_mp4(path).unwrap_or_default()
    } else {
        read_exif(path).unwrap_or_default()
    };
    if kind != "video" && (b.width.is_none() || b.height.is_none()) {
        if path
            .extension()
            .is_some_and(|e| e.eq_ignore_ascii_case("icns"))
        {
            if let Ok(img) = crate::thumb::decode(path) {
                b.width = Some(img.width() as i64);
                b.height = Some(img.height() as i64);
            }
        } else if let Ok((w, h)) = image::image_dimensions(path) {
            b.width = Some(w as i64);
            b.height = Some(h as i64);
        }
    }
    // Rotated 90 or 270 degrees: report the size as shown.
    if matches!(b.orient, Some(5..=8)) {
        std::mem::swap(&mut b.width, &mut b.height);
    }
    b
}

fn read_exif(path: &Path) -> Option<Basic> {
    use exif::{In, Tag as T, Value};
    let f = std::fs::File::open(path).ok()?;
    let ex = exif::Reader::new()
        .read_from_container(&mut BufReader::new(f))
        .ok()?;
    let s = |t: T| {
        ex.get_field(t, In::PRIMARY)
            .map(|f| match &f.value {
                Value::Ascii(v) => v
                    .iter()
                    .map(|x| String::from_utf8_lossy(x).trim().to_string())
                    .collect::<Vec<_>>()
                    .join(" "),
                _ => f.display_value().to_string(),
            })
            .filter(|v| !v.is_empty())
    };
    let u = |t: T| {
        ex.get_field(t, In::PRIMARY)
            .and_then(|f| f.value.get_uint(0))
            .map(|v| v as i64)
    };
    let r = |t: T| {
        ex.get_field(t, In::PRIMARY).and_then(|f| match &f.value {
            Value::Rational(v) if !v.is_empty() && v[0].denom != 0 => Some(v[0].to_f64()),
            _ => None,
        })
    };
    let taken = s(T::DateTimeOriginal)
        .or_else(|| s(T::DateTimeDigitized))
        .or_else(|| s(T::DateTime))
        .and_then(|v| parse_exif_date(&v));
    let gps = |t: T, rf: T, neg: &str| -> Option<f64> {
        let f = ex.get_field(t, In::PRIMARY)?;
        let Value::Rational(v) = &f.value else {
            return None;
        };
        if v.len() < 3 || v.iter().any(|x| x.denom == 0) {
            return None;
        }
        let d = v[0].to_f64() + v[1].to_f64() / 60.0 + v[2].to_f64() / 3600.0;
        let sign = if s(rf).map(|x| x.starts_with(neg)).unwrap_or(false) {
            -1.0
        } else {
            1.0
        };
        Some(d * sign)
    };
    let (lat, lon) = (
        gps(T::GPSLatitude, T::GPSLatitudeRef, "S"),
        gps(T::GPSLongitude, T::GPSLongitudeRef, "W"),
    );
    let (lat, lon) = match (lat, lon) {
        (Some(a), Some(o)) if (a != 0.0 || o != 0.0) && a.abs() <= 90.0 && o.abs() <= 180.0 => {
            (Some(a), Some(o))
        }
        _ => (None, None),
    };
    let exposure = ex
        .get_field(T::ExposureTime, In::PRIMARY)
        .and_then(|f| match &f.value {
            Value::Rational(v) if !v.is_empty() && v[0].denom != 0 && v[0].num != 0 => {
                let x = v[0].to_f64();
                Some(if x >= 1.0 {
                    format!("{}s", (x * 10.0).round() / 10.0)
                } else {
                    format!("1/{}s", (1.0 / x).round())
                })
            }
            _ => None,
        });
    Some(Basic {
        taken,
        width: u(T::PixelXDimension),
        height: u(T::PixelYDimension),
        duration: None,
        lat,
        lon,
        make: s(T::Make),
        model: s(T::Model).map(|m| {
            // "Canon Canon EOS R6" -> "Canon EOS R6" is handled by the caller showing make+model;
            // drop a repeated make prefix here.
            match s(T::Make) {
                Some(mk) if m.to_lowercase().starts_with(&mk.to_lowercase()) => {
                    m[mk.len()..].trim().to_string()
                }
                _ => m,
            }
        }),
        lens: s(T::LensModel),
        iso: u(T::PhotographicSensitivity),
        fnumber: r(T::FNumber),
        exposure,
        focal: r(T::FocalLength),
        orient: u(T::Orientation),
    })
}

/// "2024:06:21 18:04:11" -> seconds, treating the wall-clock time as UTC.
pub fn parse_exif_date(s: &str) -> Option<i64> {
    let s = s.trim();
    if s.len() < 19 {
        return None;
    }
    let n = |a: usize, b: usize| s.get(a..b)?.parse::<i64>().ok();
    let (y, mo, d, h, mi, se) = (
        n(0, 4)?,
        n(5, 7)?,
        n(8, 10)?,
        n(11, 13)?,
        n(14, 16)?,
        n(17, 19)?,
    );
    if !(1800..=2200).contains(&y)
        || !(1..=12).contains(&mo)
        || !(1..=31).contains(&d)
        || h > 23
        || mi > 59
        || se > 60
    {
        return None;
    }
    Some(days_from_civil(y, mo, d) * 86_400 + h * 3600 + mi * 60 + se)
}

/// Days since 1970-01-01 for a proleptic Gregorian date (Howard Hinnant's algorithm).
pub fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// Every EXIF field, for the details panel.
pub fn all_tags(path: &Path) -> Vec<Tag> {
    std::fs::File::open(path).map_or_else(|_| vec![], all_tags_in)
}

/// [`all_tags`] of a file that's already open.
pub fn all_tags_in(f: impl std::io::Read + std::io::Seek) -> Vec<Tag> {
    let Ok(ex) = exif::Reader::new().read_from_container(&mut BufReader::new(f)) else {
        return vec![];
    };
    ex.fields()
        .filter(|f| {
            !matches!(f.tag, exif::Tag::MakerNote)
                && !matches!(&f.value, exif::Value::Undefined(v, _) if v.len() > 512)
        })
        .map(|f| Tag {
            group: match f.ifd_num {
                exif::In::PRIMARY => "Photo".into(),
                exif::In::THUMBNAIL => "Embedded preview".into(),
                _ => "Other".into(),
            },
            name: f.tag.to_string(),
            value: f.display_value().with_unit(&ex).to_string(),
        })
        .collect()
}

// ---------- MP4 / QuickTime ----------

fn read_mp4(path: &Path) -> Option<Basic> {
    let mut f = std::fs::File::open(path).ok()?;
    let len = f.metadata().ok()?.len();
    let moov = find_box(&mut f, 0, len, b"moov")?;
    let mut b = Basic::default();
    if let Some((s, e)) = find_box(&mut f, moov.0, moov.1, b"mvhd") {
        let mut h = [0u8; 32];
        f.seek(SeekFrom::Start(s)).ok()?;
        f.read_exact(&mut h[..(e - s).min(32) as usize]).ok()?;
        let (created, scale, dur) = if h[0] == 1 {
            (be(&h[4..12]), be(&h[20..24]), be(&h[24..32]))
        } else {
            (be(&h[4..8]), be(&h[12..16]), be(&h[16..20]))
        };
        // QuickTime counts from 1904; 0 means unknown. Phones write UTC here.
        if created > 2_082_844_800 {
            b.taken = Some(created as i64 - 2_082_844_800);
        }
        if scale > 0 {
            b.duration = Some(dur as f64 / scale as f64);
        }
    }
    // First track with a size is the video track.
    let mut pos = moov.0;
    while let Some((s, e)) = find_box(&mut f, pos, moov.1, b"trak") {
        if let Some((ts, te)) = find_box(&mut f, s, e, b"tkhd") {
            if te - ts >= 84 {
                let mut t = vec![0u8; (te - ts) as usize];
                f.seek(SeekFrom::Start(ts)).ok()?;
                f.read_exact(&mut t).ok()?;
                let n = t.len();
                let (w, h) = (be(&t[n - 8..n - 4]) >> 16, be(&t[n - 4..n]) >> 16);
                if w > 0 && h > 0 {
                    b.width = Some(w as i64);
                    b.height = Some(h as i64);
                    // Rotation matrix: a=0, b=1 or -1 means 90 or 270 degrees.
                    let m = &t[n - 44..n - 8];
                    if be(&m[0..4]) == 0 && be(&m[4..8]) != 0 {
                        b.orient = Some(6);
                    }
                    break;
                }
            }
        }
        pos = e;
    }
    // Location: udta/©xyz "+37.3349-122.0090+010.000/"
    if let Some((us, ue)) = find_box(&mut f, moov.0, moov.1, b"udta") {
        if let Some((xs, xe)) = find_box(&mut f, us, ue, b"\xa9xyz") {
            let mut t = vec![0u8; (xe - xs).min(64) as usize];
            f.seek(SeekFrom::Start(xs)).ok()?;
            f.read_exact(&mut t).ok()?;
            if let Some((a, o)) = parse_iso6709(&String::from_utf8_lossy(&t[4.min(t.len())..])) {
                b.lat = Some(a);
                b.lon = Some(o);
            }
        }
    }
    Some(b)
}

fn be(b: &[u8]) -> u64 {
    b.iter().fold(0u64, |a, x| (a << 8) | *x as u64)
}

/// Finds a child box by type between `start` and `end`; returns its payload range.
fn find_box(f: &mut std::fs::File, start: u64, end: u64, kind: &[u8; 4]) -> Option<(u64, u64)> {
    let mut pos = start;
    let mut h = [0u8; 16];
    while pos + 8 <= end {
        f.seek(SeekFrom::Start(pos)).ok()?;
        f.read_exact(&mut h[..8]).ok()?;
        let mut size = be(&h[0..4]);
        let mut hdr = 8;
        if size == 1 {
            f.read_exact(&mut h[8..16]).ok()?;
            size = be(&h[8..16]);
            hdr = 16;
        } else if size == 0 {
            size = end - pos;
        }
        if size < hdr || pos + size > end {
            return None;
        }
        if &h[4..8] == kind {
            return Some((pos + hdr, pos + size));
        }
        pos += size;
    }
    None
}

fn parse_iso6709(s: &str) -> Option<(f64, f64)> {
    let s = s.trim_matches(|c: char| c == '\0' || c.is_whitespace());
    let start = s.find(['+', '-'])?;
    let s = &s[start..];
    let second = s[1..].find(['+', '-'])? + 1;
    let lat: f64 = s[..second].parse().ok()?;
    let rest = &s[second..];
    let third = rest[1..]
        .find(['+', '-', '/'])
        .map(|i| i + 1)
        .unwrap_or(rest.len());
    let lon: f64 = rest[..third].parse().ok()?;
    (lat.abs() <= 90.0 && lon.abs() <= 180.0 && (lat != 0.0 || lon != 0.0)).then_some((lat, lon))
}

// ---------- stripping ----------

/// What to keep when stripping.
#[derive(Debug, Clone, Copy, Default)]
pub struct StripOptions {
    /// Keep the rotation so the photo still shows the right way up.
    pub keep_orientation: bool,
    /// Keep the color profile so colors don't shift.
    pub keep_color_profile: bool,
}

impl StripOptions {
    pub const SAFE: Self = Self {
        keep_orientation: true,
        keep_color_profile: true,
    };
}

/// Removes EXIF (camera, location, dates), XMP and IPTC from a JPEG, PNG or WebP without
/// touching the pixels. Returns `None` for formats it can't strip.
pub fn strip(data: &[u8], mime: &str, opt: StripOptions) -> Option<Vec<u8>> {
    let orient = if opt.keep_orientation {
        orientation_of(data)
    } else {
        None
    };
    let bytes = Bytes::copy_from_slice(data);
    match mime {
        "image/jpeg" => {
            let mut j = img_parts::jpeg::Jpeg::from_bytes(bytes).ok()?;
            j.segments_mut().retain(|s| {
                let m = s.marker();
                // APP1 (EXIF, XMP), APP13 (IPTC/Photoshop), COM; APP2 is the ICC profile.
                !(m == 0xE1
                    || m == 0xED
                    || m == 0xFE
                    || (m == 0xE2
                        && !opt.keep_color_profile
                        && s.contents().starts_with(b"ICC_PROFILE")))
            });
            if let Some(o) = orient.filter(|o| *o != 1) {
                j.set_exif(Some(Bytes::from(orientation_exif(o))));
            }
            Some(j.encoder().bytes().to_vec())
        }
        "image/png" => {
            let mut p = img_parts::png::Png::from_bytes(bytes).ok()?;
            p.chunks_mut().retain(|c| {
                let k = &c.kind();
                !(k == b"eXIf"
                    || k == b"tEXt"
                    || k == b"zTXt"
                    || k == b"iTXt"
                    || k == b"tIME"
                    || (!opt.keep_color_profile && k == b"iCCP"))
            });
            Some(p.encoder().bytes().to_vec())
        }
        "image/webp" => {
            let mut w = img_parts::webp::WebP::from_bytes(bytes).ok()?;
            w.remove_chunks_by_id(*b"XMP ");
            if !opt.keep_color_profile {
                w.remove_chunks_by_id(*b"ICCP");
            }
            w.set_exif(None);
            Some(w.encoder().bytes().to_vec())
        }
        "video/mp4" | "video/quicktime" | "video/3gpp" => strip_mp4(data),
        _ => None,
    }
}

/// Removes location, camera, dates and other tags from an MP4, MOV or 3GP video without
/// FFmpeg and without touching the audio or picture. Metadata boxes are turned into empty
/// `free` boxes of the same size, so every offset in the file stays valid; the creation and
/// change times in the movie, track and media headers are set to "unknown"; anything after
/// the last box (such as a phone's own trailer) is dropped. Returns `None` if the file
/// doesn't look like one of these videos.
pub fn strip_mp4(data: &[u8]) -> Option<Vec<u8>> {
    let mut out = data.to_vec();
    let end = scrub_boxes(&mut out, 0, data.len(), 0)?;
    out.truncate(end);
    // A movie needs its `moov`; if there's none this wasn't a video we understood.
    let mut pos = 0;
    let mut moov = false;
    while let Some((kind, _, next)) = box_at(&out, pos, end) {
        moov |= &kind == b"moov";
        pos = next;
    }
    moov.then_some(out)
}

/// A box's type, payload start and end, or `None` if there's no valid box at `pos`.
fn box_at(d: &[u8], pos: usize, end: usize) -> Option<([u8; 4], usize, usize)> {
    if pos + 8 > end {
        return None;
    }
    let mut size = be(&d[pos..pos + 4]) as usize;
    let mut hdr = 8;
    if size == 1 {
        if pos + 16 > end {
            return None;
        }
        size = usize::try_from(be(&d[pos + 8..pos + 16])).ok()?;
        hdr = 16;
    } else if size == 0 {
        size = end - pos;
    }
    if size < hdr || size > end - pos {
        return None;
    }
    let kind: [u8; 4] = d[pos + 4..pos + 8].try_into().ok()?;
    Some((kind, pos + hdr, pos + size))
}

/// Scrubs the boxes between `start` and `end`; returns where the last valid box ends.
fn scrub_boxes(d: &mut [u8], start: usize, end: usize, depth: u8) -> Option<usize> {
    let mut pos = start;
    while let Some((kind, body, next)) = box_at(d, pos, end) {
        if depth == 0
            && pos == 0
            && !matches!(
                &kind,
                b"ftyp" | b"moov" | b"mdat" | b"wide" | b"free" | b"skip"
            )
        {
            return None;
        }
        match &kind {
            // Tags, location, camera, XMP, Windows tags.
            b"udta" | b"meta" | b"uuid" | b"Xtra" | b"XMP_" => {
                d[pos + 4..pos + 8].copy_from_slice(b"free");
                d[body..next].fill(0);
            }
            // Containers that can hold more of the above.
            b"moov" | b"trak" | b"mdia" if depth < 4 => {
                scrub_boxes(d, body, next, depth + 1)?;
            }
            // Movie, track and media headers: version, flags, then created and changed.
            b"mvhd" | b"tkhd" | b"mdhd" => {
                let times = if d.get(body) == Some(&1) { 16 } else { 8 };
                if next - body >= 4 + times {
                    d[body + 4..body + 4 + times].fill(0);
                }
            }
            _ => {}
        }
        pos = next;
    }
    Some(pos)
}

fn orientation_of(data: &[u8]) -> Option<i64> {
    let ex = exif::Reader::new()
        .read_from_container(&mut std::io::Cursor::new(data))
        .ok()?;
    ex.get_field(exif::Tag::Orientation, exif::In::PRIMARY)?
        .value
        .get_uint(0)
        .map(|v| v as i64)
}

/// A minimal big-endian TIFF block holding only the Orientation tag.
fn orientation_exif(o: i64) -> Vec<u8> {
    let mut v = b"MM\0\x2a\0\0\0\x08".to_vec();
    v.extend_from_slice(&1u16.to_be_bytes()); // one entry
    v.extend_from_slice(&0x0112u16.to_be_bytes()); // Orientation
    v.extend_from_slice(&3u16.to_be_bytes()); // SHORT
    v.extend_from_slice(&1u32.to_be_bytes()); // count
    v.extend_from_slice(&(o as u16).to_be_bytes());
    v.extend_from_slice(&[0, 0]);
    v.extend_from_slice(&0u32.to_be_bytes()); // no next IFD
    v
}

/// Does this file still carry location or camera details?
pub fn has_private_metadata(data: &[u8]) -> bool {
    let Ok(ex) = exif::Reader::new().read_from_container(&mut std::io::Cursor::new(data)) else {
        return false;
    };
    let any = ex
        .fields()
        .any(|f| f.tag != exif::Tag::Orientation && f.ifd_num == exif::In::PRIMARY);
    any
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates() {
        assert_eq!(parse_exif_date("1970:01:01 00:00:00"), Some(0));
        assert_eq!(parse_exif_date("2024:06:21 18:04:11"), Some(1_718_993_051));
        assert_eq!(parse_exif_date("0000:00:00 00:00:00"), None);
        assert_eq!(parse_exif_date("garbage"), None);
    }

    #[test]
    fn iso6709() {
        assert_eq!(
            parse_iso6709("+37.3349-122.0090+010.000/"),
            Some((37.3349, -122.009))
        );
        assert_eq!(
            parse_iso6709("-33.8688+151.2093/"),
            Some((-33.8688, 151.2093))
        );
        assert_eq!(parse_iso6709("nothing"), None);
    }

    #[test]
    fn kinds() {
        assert_eq!(
            kind_of(Path::new("a/IMG_1.JPG")),
            Some(("photo", "image/jpeg"))
        );
        assert_eq!(kind_of(Path::new("clip.mov")).unwrap().0, "video");
        assert_eq!(kind_of(Path::new("notes.txt")), None);
    }
}
