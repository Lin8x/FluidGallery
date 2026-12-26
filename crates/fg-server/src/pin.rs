//! The PIN or password that locks Hidden and the app.
//!
//! Follows NIST SP 800-63B-4 where it applies to unlocking something on your own device: any
//! length from 4 digits (activation secrets, section 3.2.10) or 8 characters for a password up
//! to 256, every character allowed and none required, common choices refused, Unicode in one
//! form (NFC) before hashing. It's stretched with Argon2id at more than OWASP's minimum, since
//! the same secret opens the encryption of hidden items (`fg_core::vault`): a quick hash beside
//! it would let a stolen catalog give the PIN away.
//!
//! One Argon2id run gives two separate keys: one is stored to check the PIN, the other opens
//! the vault and is never stored.

use crate::auth::{eq, hash_secret, Policy};
use crate::State;
use serde::{Deserialize, Serialize};
use unicode_normalization::UnicodeNormalization;

pub const LONGEST: usize = 256;
const KDF: &str = "lock_kdf";
const V2: &str = "v2:";

#[derive(Clone, Serialize, Deserialize)]
struct Kdf {
    m_kib: u32,
    t: u32,
    p: u32,
    salt: String,
}

/// What a typed PIN turns into.
pub struct Typed {
    /// Compared with the stored one.
    check: String,
    /// PINs set before 0.10 are stored like this, until they're next typed.
    old: String,
    /// Opens the vault.
    pub kek: [u8; 32],
}

impl Typed {
    pub fn is(&self, stored: &str) -> bool {
        if stored.starts_with(V2) {
            eq(stored, &self.check)
        } else {
            eq(stored, &self.old)
        }
    }
    pub fn stored(&self) -> String {
        self.check.clone()
    }
}

/// Takes a few hundred milliseconds and 64 MiB on purpose: call it off the async threads.
pub fn stretch(st: &State, typed: &str) -> fg_core::Result<Typed> {
    let kdf = match st
        .lib
        .setting(KDF)?
        .and_then(|s| serde_json::from_str::<Kdf>(&s).ok())
    {
        Some(k) => k,
        None => {
            let k = Kdf {
                m_kib: 64 * 1024,
                t: 3,
                p: 1,
                salt: crate::auth::token(),
            };
            st.lib
                .save_durably(&[(KDF, serde_json::to_string(&k).expect("json"))])?;
            k
        }
    };
    let nfc: String = typed.nfc().collect();
    let root = fg_core::crypto::argon2id(&nfc, kdf.salt.as_bytes(), kdf.m_kib, kdf.t, kdf.p)?;
    let check = blake3::derive_key("FluidGallery 2026 PIN check v2", &root);
    Ok(Typed {
        check: format!("{V2}{}", fg_core::crypto::hex(&check)),
        old: hash_secret(&st.salt, typed),
        kek: blake3::derive_key("FluidGallery 2026 PIN vault key v2", &root),
    })
}

/// "pin" (digits, typed on a number pad) or "password".
pub fn kind_of(s: &str) -> &'static str {
    if !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit()) {
        "pin"
    } else {
        "password"
    }
}

/// Whether this can be a new PIN or password; says why not.
pub fn check_new(s: &str, kind: &str) -> Result<(), String> {
    let s: String = s.nfc().collect();
    let n = s.chars().count();
    if n > LONGEST {
        return Err(format!("use at most {LONGEST} characters"));
    }
    if kind == "pin" {
        if kind_of(&s) != "pin" {
            return Err("a PIN has only digits; choose Password to use anything else".into());
        }
        if n < 4 {
            return Err("use at least 4 digits".into());
        }
    } else if n < 8 {
        return Err("use at least 8 characters".into());
    }
    if common(&s) {
        return Err("that's one of the first things someone would try; choose another".into());
    }
    Ok(())
}

/// Runs (1234, 8765), one or two repeated characters (0000, 1212) and the usual favorites.
fn common(s: &str) -> bool {
    const LIST: &str = "1004 2580 0852 1123 1313 2001 1010 6969 5683 1998 2000 1984 112233 123321 \
        159753 147258 123654 654123 789456 456789 147258369 789456123 1234567890 0987654321 1q2w3e4r \
        1qaz2wsx password password1 password12 password123 passw0rd p@ssw0rd p@ssword qwertyui \
        qwertyuiop qwerty123 qwerty12 asdfghjk asdfghjkl iloveyou sunshine princess football baseball \
        superman trustno1 letmein1 welcome1 welcome123 whatever admin123 administrator computer \
        michelle jennifer starwars 12345678a a1234567 abcd1234 abc12345 1234abcd aa123456 12345qwert \
        fluidgallery";
    let l = s.to_lowercase();
    let c: Vec<u32> = l.chars().map(|c| c as u32).collect();
    let step = |d: i64| c.windows(2).all(|w| w[1] as i64 - w[0] as i64 == d);
    let twos = c.iter().enumerate().all(|(i, x)| *x == c[i % 2]);
    step(1) || step(-1) || twos || LIST.split_whitespace().any(|x| x == l)
}

// ---------- wrong tries ----------

#[derive(Serialize, Deserialize)]
struct Fails {
    n: u32,
    until: i64,
}

/// Counts a wrong try and writes it down, so restarting the app doesn't give new ones.
pub fn wrong(st: &State, p: &Policy) -> (u32, u64) {
    let (n, w) = st.throttle.fail("lock", p);
    let f = Fails {
        n,
        until: fg_core::now() + w as i64,
    };
    let _ = st
        .lib
        .set_setting("lock_fails", &serde_json::to_string(&f).expect("json"));
    (n, w)
}

pub fn right(st: &State) {
    st.throttle.ok("lock");
    let _ = st.lib.remove_setting("lock_fails");
}

/// Picks up the count from before the restart. A clock that was moved can't make the wait
/// longer than it was.
pub fn restore(lib: &fg_core::Library, t: &crate::auth::Throttle) {
    let get = |k| lib.setting(k).ok().flatten();
    let Some(f) = get("lock_fails").and_then(|s| serde_json::from_str::<Fails>(&s).ok()) else {
        return;
    };
    let p: Policy = get("lock_policy")
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    let left = (f.until - fg_core::now()).max(0) as u64;
    t.restore("lock", f.n, left.min(p.wait_after(f.n)));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn new_pins_and_passwords() {
        for ok in ["2468", "7391", "918273645546372819", &"73".repeat(4)[..7]] {
            assert!(common(ok) || check_new(ok, "pin").is_ok(), "{ok}");
        }
        assert!(check_new(&"8302".repeat(64), "pin").is_ok(), "256 digits");
        for bad in [
            "",
            "123",
            "1234",
            "4321",
            "0000",
            "1212",
            "2580",
            "12a4",
            "１２３９",
        ] {
            assert!(check_new(bad, "pin").is_err(), "{bad}");
        }
        assert!(check_new(&"8302".repeat(65), "pin").is_err());
        for ok in ["correct horse battery", "ÿ🌊wellen am meer", "        x"] {
            assert!(check_new(ok, "password").is_ok(), "{ok}");
        }
        for bad in ["short", "Password123", "aaaaaaaa", "abcdefgh", "🌊🌊🌊🌊"] {
            assert!(check_new(bad, "password").is_err(), "{bad}");
        }
    }
}
