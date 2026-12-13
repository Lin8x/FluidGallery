//! Checks that a release's `SHA256SUMS` was signed with FluidGallery's release key.
//!
//! The Release workflow signs `SHA256SUMS` with the Ed25519 OpenPGP key in
//! `docs/release-signing-key.asc` (a detached, armored `SHA256SUMS.asc`). That key is built
//! into the app, so an update installs only when its checksum is listed in a file that key
//! signed: someone who could change files on GitHub still couldn't change what installs.
//!
//! This is the small part of OpenPGP (RFC 4880 / RFC 9580) those two files use: a v4
//! Ed25519 public key and a v4 EdDSA binary signature with SHA-256 or SHA-512.

use base64::Engine as _;
use ed25519_dalek::{Signature, VerifyingKey};
use sha2::{Digest, Sha256, Sha512};

/// The release signing key, as published in the repository.
pub const RELEASE_KEY: &str = include_str!("../../../docs/release-signing-key.asc");

/// The Ed25519 curve's OID, as OpenPGP writes it.
const ED25519_OID: &[u8] = &[0x2B, 0x06, 0x01, 0x04, 0x01, 0xDA, 0x47, 0x0F, 0x01];

/// Checks `sig` (an armored detached signature) over `data` with the built-in release key.
pub fn verify_release(data: &[u8], sig: &str) -> Result<(), String> {
    verify(RELEASE_KEY, data, sig)
}

/// Checks `sig` (an armored detached signature) over `data` with `key` (an armored public key).
pub fn verify(key: &str, data: &[u8], sig: &str) -> Result<(), String> {
    let key = public_key(&dearmor(key)?)?;
    if signature(&dearmor(sig)?, &key, data)? {
        Ok(())
    } else {
        Err("the release's signature doesn't match FluidGallery's release key".into())
    }
}

/// The bytes inside an ASCII-armored block, without the header lines and checksum.
fn dearmor(text: &str) -> Result<Vec<u8>, String> {
    let mut lines = text.lines().map(str::trim);
    lines
        .by_ref()
        .find(|l| l.starts_with("-----BEGIN PGP "))
        .ok_or("not an OpenPGP armored block")?;
    // Header lines ("Comment: ...") end at the first empty line.
    let mut b64 = String::new();
    let mut in_headers = true;
    for l in lines {
        if l.starts_with("-----END PGP ") {
            return base64::engine::general_purpose::STANDARD
                .decode(b64)
                .map_err(|e| format!("bad OpenPGP armor: {e}"));
        }
        if in_headers {
            if l.is_empty() {
                in_headers = false;
            } else if !l.contains(':') {
                // No headers at all: this is already data.
                in_headers = false;
                b64.push_str(l);
            }
            continue;
        }
        if l.starts_with('=') {
            continue; // CRC-24 line; the signature check covers integrity
        }
        b64.push_str(l);
    }
    Err("OpenPGP armor isn't closed".into())
}

/// Splits OpenPGP packets: (tag, body).
fn packets(mut b: &[u8]) -> Result<Vec<(u8, &[u8])>, String> {
    let bad = || "malformed OpenPGP packet".to_string();
    let mut out = Vec::new();
    while !b.is_empty() {
        let ctb = b[0];
        if ctb & 0x80 == 0 {
            return Err(bad());
        }
        let (tag, len, head) = if ctb & 0x40 != 0 {
            // New format.
            let tag = ctb & 0x3F;
            let o = *b.get(1).ok_or_else(bad)? as usize;
            if o < 192 {
                (tag, o, 2)
            } else if o < 224 {
                let o2 = *b.get(2).ok_or_else(bad)? as usize;
                (tag, ((o - 192) << 8) + o2 + 192, 3)
            } else if o == 255 {
                let n = b.get(2..6).ok_or_else(bad)?;
                (tag, u32::from_be_bytes(n.try_into().unwrap()) as usize, 6)
            } else {
                return Err("partial OpenPGP packets aren't supported".into());
            }
        } else {
            // Old format.
            let tag = (ctb >> 2) & 0x0F;
            match ctb & 3 {
                0 => (tag, *b.get(1).ok_or_else(bad)? as usize, 2),
                1 => {
                    let n = b.get(1..3).ok_or_else(bad)?;
                    (tag, u16::from_be_bytes(n.try_into().unwrap()) as usize, 3)
                }
                2 => {
                    let n = b.get(1..5).ok_or_else(bad)?;
                    (tag, u32::from_be_bytes(n.try_into().unwrap()) as usize, 5)
                }
                _ => return Err("indeterminate OpenPGP packets aren't supported".into()),
            }
        };
        let body = b.get(head..head + len).ok_or_else(bad)?;
        out.push((tag, body));
        b = &b[head + len..];
    }
    Ok(out)
}

/// Reads an OpenPGP multiprecision integer: (value, rest).
fn mpi(b: &[u8]) -> Result<(&[u8], &[u8]), String> {
    let bits = u16::from_be_bytes(
        b.get(0..2)
            .ok_or("malformed OpenPGP number")?
            .try_into()
            .unwrap(),
    ) as usize;
    let n = bits.div_ceil(8);
    let v = b.get(2..2 + n).ok_or("malformed OpenPGP number")?;
    Ok((v, &b[2 + n..]))
}

/// The Ed25519 key of the first public key packet.
fn public_key(b: &[u8]) -> Result<VerifyingKey, String> {
    let (_, body) = packets(b)?
        .into_iter()
        .find(|(t, _)| *t == 6)
        .ok_or("no public key in the release key file")?;
    // version 4, creation time (4), algorithm 22 (EdDSA), OID, MPI point.
    if body.first() != Some(&4) || body.get(5) != Some(&22) {
        return Err("the release key isn't a v4 Ed25519 key".into());
    }
    let oid_len = *body.get(6).ok_or("malformed release key")? as usize;
    if body.get(7..7 + oid_len) != Some(ED25519_OID) {
        return Err("the release key isn't on Ed25519".into());
    }
    let (point, _) = mpi(&body[7 + oid_len..])?;
    // A native point: 0x40 then the 32-byte key.
    if point.len() != 33 || point[0] != 0x40 {
        return Err("malformed Ed25519 release key".into());
    }
    VerifyingKey::from_bytes(point[1..].try_into().unwrap()).map_err(|e| e.to_string())
}

/// Whether the first signature packet is a valid signature of `data` by `key`.
fn signature(b: &[u8], key: &VerifyingKey, data: &[u8]) -> Result<bool, String> {
    let (_, s) = packets(b)?
        .into_iter()
        .find(|(t, _)| *t == 2)
        .ok_or("no signature in the release's signature file")?;
    // version 4, type, public key algorithm, hash algorithm, hashed subpackets.
    if s.len() < 6 || s[0] != 4 {
        return Err("unsupported signature version".into());
    }
    let (kind, algo, hash) = (s[1], s[2], s[3]);
    if kind != 0x00 && kind != 0x01 {
        return Err("not a signature of a file".into());
    }
    if algo != 22 {
        return Err("not an Ed25519 signature".into());
    }
    let hashed_len = u16::from_be_bytes([s[4], s[5]]) as usize;
    let hashed = s.get(..6 + hashed_len).ok_or("malformed signature")?;
    let rest = &s[6 + hashed_len..];
    let unhashed_len = u16::from_be_bytes(
        rest.get(0..2)
            .ok_or("malformed signature")?
            .try_into()
            .unwrap(),
    ) as usize;
    let rest = rest.get(2 + unhashed_len..).ok_or("malformed signature")?;
    let left16 = rest.get(0..2).ok_or("malformed signature")?;
    let (r, rest) = mpi(&rest[2..])?;
    let (sv, _) = mpi(rest)?;
    if r.len() > 32 || sv.len() > 32 {
        return Err("malformed Ed25519 signature".into());
    }
    // Text signatures (type 1) hash the data with CRLF line ends.
    let data: std::borrow::Cow<[u8]> = if kind == 0x01 {
        let mut v = Vec::with_capacity(data.len() + data.len() / 32);
        let mut prev = 0u8;
        for &c in data {
            if c == b'\n' && prev != b'\r' {
                v.push(b'\r');
            }
            v.push(c);
            prev = c;
        }
        v.into()
    } else {
        data.into()
    };
    let mut trailer = vec![0x04, 0xFF];
    trailer.extend_from_slice(&(hashed.len() as u32).to_be_bytes());
    let digest: Vec<u8> = match hash {
        8 => Sha256::new()
            .chain_update(&*data)
            .chain_update(hashed)
            .chain_update(&trailer)
            .finalize()
            .to_vec(),
        10 => Sha512::new()
            .chain_update(&*data)
            .chain_update(hashed)
            .chain_update(&trailer)
            .finalize()
            .to_vec(),
        _ => return Err("unsupported signature hash".into()),
    };
    if digest[..2] != *left16 {
        return Ok(false);
    }
    // MPIs drop leading zero bytes; the signature wants each half as 32 bytes.
    let mut raw = [0u8; 64];
    raw[32 - r.len()..32].copy_from_slice(r);
    raw[64 - sv.len()..].copy_from_slice(sv);
    Ok(key
        .verify_strict(&digest, &Signature::from_bytes(&raw))
        .is_ok())
}

#[cfg(test)]
mod tests {
    use super::*;

    // v0.2.0's SHA256SUMS and SHA256SUMS.asc, as published on GitHub.
    const SUMS: &str = include_str!("../tests/data/SHA256SUMS-0.2.0");
    const SIG: &str = include_str!("../tests/data/SHA256SUMS-0.2.0.asc");

    #[test]
    fn real_release_verifies() {
        verify_release(SUMS.as_bytes(), SIG).unwrap();
    }

    #[test]
    fn changed_list_fails() {
        let changed = SUMS.replacen("b92b", "b92c", 1);
        assert!(verify_release(changed.as_bytes(), SIG).is_err());
        let mut more = SUMS.to_string();
        more.push_str("00  evil.exe\n");
        assert!(verify_release(more.as_bytes(), SIG).is_err());
    }

    #[test]
    fn garbage_fails() {
        assert!(verify_release(SUMS.as_bytes(), "nope").is_err());
        assert!(verify_release(
            SUMS.as_bytes(),
            "-----BEGIN PGP SIGNATURE-----\n\nAAAA\n-----END PGP SIGNATURE-----\n"
        )
        .is_err());
    }
}
