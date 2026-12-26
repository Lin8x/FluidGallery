//! Sign-in for remote access, and the lock that guards hidden items.
//!
//! Sessions and unlocks live in memory only: restarting the server signs everyone out
//! and locks hidden items again.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use subtle::ConstantTimeEq;

const SESSION_TTL: Duration = Duration::from_secs(30 * 24 * 3600);
pub const UNLOCK_TTL: Duration = Duration::from_secs(10 * 60);

pub fn token() -> String {
    let mut b = [0u8; 32];
    getrandom::fill(&mut b).expect("system random source");
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// Keyed hash of a secret with a per-install salt, for the server's sign-in password, which is
/// only kept in memory. PINs are stored stretched (see `pin`).
pub fn hash_secret(salt: &str, secret: &str) -> String {
    let key = blake3::derive_key("FluidGallery 2026 lock secret v1", salt.as_bytes());
    blake3::keyed_hash(&key, secret.as_bytes())
        .to_hex()
        .to_string()
}

pub fn eq(a: &str, b: &str) -> bool {
    a.len() == b.len() && bool::from(a.as_bytes().ct_eq(b.as_bytes()))
}

pub struct Sessions {
    map: Mutex<HashMap<String, Instant>>,
}

impl Default for Sessions {
    fn default() -> Self {
        Self::new()
    }
}

impl Sessions {
    pub fn new() -> Self {
        Self {
            map: Mutex::new(HashMap::new()),
        }
    }
    pub fn create(&self) -> String {
        let t = token();
        let mut m = self.map.lock().unwrap();
        m.retain(|_, exp| *exp > Instant::now());
        m.insert(t.clone(), Instant::now() + SESSION_TTL);
        t
    }
    pub fn valid(&self, t: &str) -> bool {
        self.map
            .lock()
            .unwrap()
            .get(t)
            .map(|e| *e > Instant::now())
            .unwrap_or(false)
    }
    pub fn remove(&self, t: &str) {
        self.map.lock().unwrap().remove(t);
    }
}

/// Wrong-try policy, matching the app's "Wrong tries" settings.
#[derive(Clone, Copy, Debug, serde::Serialize, serde::Deserialize)]
pub struct Policy {
    /// Tries allowed before the first wait.
    pub free: u32,
    /// First wait in seconds.
    pub base: u64,
    /// Each later wait is this many times longer.
    pub mult: u64,
    /// Longest wait in seconds (0 = no limit).
    pub max: u64,
}

impl Default for Policy {
    fn default() -> Self {
        Self {
            free: 3,
            base: 30,
            mult: 2,
            max: 3600,
        }
    }
}

impl Policy {
    pub fn wait_after(&self, fails: u32) -> u64 {
        if fails < self.free {
            return 0;
        }
        let n = fails - self.free;
        let w = self
            .base
            .saturating_mul(self.mult.max(1).saturating_pow(n.min(40)));
        if self.max > 0 {
            w.min(self.max)
        } else {
            w
        }
    }
}

/// Counts wrong tries per purpose ("login", "lock") and refuses tries during the wait.
pub struct Throttle {
    state: Mutex<HashMap<&'static str, (u32, Instant)>>,
}

impl Default for Throttle {
    fn default() -> Self {
        Self::new()
    }
}

impl Throttle {
    pub fn new() -> Self {
        Self {
            state: Mutex::new(HashMap::new()),
        }
    }
    /// Seconds left to wait before another try is allowed.
    pub fn wait_left(&self, what: &'static str) -> u64 {
        let m = self.state.lock().unwrap();
        m.get(what)
            .map(|(_, until)| until.saturating_duration_since(Instant::now()).as_secs())
            .unwrap_or(0)
    }
    pub fn fail(&self, what: &'static str, p: &Policy) -> (u32, u64) {
        let mut m = self.state.lock().unwrap();
        let e = m.entry(what).or_insert((0, Instant::now()));
        e.0 += 1;
        let w = p.wait_after(e.0);
        e.1 = Instant::now() + Duration::from_secs(w);
        (e.0, w)
    }
    /// Starts from an earlier count, with `wait` seconds left.
    pub fn restore(&self, what: &'static str, n: u32, wait: u64) {
        let until = Instant::now() + Duration::from_secs(wait);
        self.state.lock().unwrap().insert(what, (n, until));
    }
    pub fn ok(&self, what: &'static str) {
        self.state.lock().unwrap().remove(what);
    }
}

/// Unlock tokens for hidden items.
pub struct Unlocks {
    map: Mutex<HashMap<String, Instant>>,
}

impl Default for Unlocks {
    fn default() -> Self {
        Self::new()
    }
}

impl Unlocks {
    pub fn new() -> Self {
        Self {
            map: Mutex::new(HashMap::new()),
        }
    }
    pub fn grant(&self) -> String {
        let t = token();
        let mut m = self.map.lock().unwrap();
        m.retain(|_, e| *e > Instant::now());
        m.insert(t.clone(), Instant::now() + UNLOCK_TTL);
        t
    }
    pub fn valid(&self, t: &str) -> bool {
        let mut m = self.map.lock().unwrap();
        match m.get_mut(t) {
            Some(e) if *e > Instant::now() => {
                // Sliding window while in use.
                *e = Instant::now() + UNLOCK_TTL;
                true
            }
            _ => false,
        }
    }
    /// Whether anybody has hidden items unlocked right now.
    pub fn any(&self) -> bool {
        let mut m = self.map.lock().unwrap();
        m.retain(|_, e| *e > Instant::now());
        !m.is_empty()
    }
    pub fn revoke_all(&self) {
        self.map.lock().unwrap().clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn waits_grow_and_cap() {
        let p = Policy::default();
        assert_eq!((p.wait_after(1), p.wait_after(2)), (0, 0));
        assert_eq!(p.wait_after(3), 30);
        assert_eq!(p.wait_after(4), 60);
        assert_eq!(p.wait_after(30), 3600);
        let p = Policy {
            free: 1,
            base: 10,
            mult: 3,
            max: 0,
        };
        assert_eq!(p.wait_after(3), 90);
    }
    #[test]
    fn hashing() {
        let a = hash_secret("salt", "1234");
        assert!(eq(&a, &hash_secret("salt", "1234")));
        assert!(!eq(&a, &hash_secret("salt2", "1234")));
        assert!(!eq(&a, &hash_secret("salt", "1235")));
    }
}
