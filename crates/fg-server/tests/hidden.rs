//! Hidden items over the API: PINs of any length, passwords, turning encryption on with a
//! recovery key, watching an encrypted video in parts, and getting back in without the PIN.

use fluidgallery_server::{folders, open, serve, App, Config};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

struct Answer {
    code: u16,
    head: String,
    body: Vec<u8>,
}

impl Answer {
    fn json(&self) -> Value {
        serde_json::from_slice(&self.body).unwrap_or(Value::Null)
    }
}

/// A server on its own data folder, and one browser with its cookies.
struct Browser {
    addr: SocketAddr,
    st: App,
    cookie: String,
}

impl Browser {
    async fn new(data: &Path, lib: &Path) -> Browser {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let st = open(Config {
            data: data.to_path_buf(),
            libraries: vec![lib.to_path_buf()],
            bind: addr,
            password: None,
            scan_minutes: 0,
            read_only: false,
            allowed_host: None,
            key_login: false,
            default_folders: Vec::new(),
            find_folders: folders::Finder::Home,
        })
        .unwrap();
        st.lib.scan_all(&|_| {}).unwrap();
        tokio::spawn(serve(st.clone(), listener, std::future::pending()));
        Browser {
            addr,
            st,
            cookie: String::new(),
        }
    }

    async fn send(&mut self, method: &str, path: &str, extra: &str, body: Value) -> Answer {
        let (addr, cookie) = (self.addr, self.cookie.clone());
        let head = format!(
            "{method} {path} HTTP/1.1\r\nHost: {addr}\r\nContent-Type: application/json\r\n\
             Cookie: {cookie}\r\nConnection: close\r\n{extra}"
        );
        let body = if body.is_null() {
            String::new()
        } else {
            body.to_string()
        };
        let a = tokio::task::spawn_blocking(move || {
            let mut s = TcpStream::connect(addr).unwrap();
            write!(s, "{head}Content-Length: {}\r\n\r\n{body}", body.len()).unwrap();
            let mut out = Vec::new();
            s.read_to_end(&mut out).unwrap();
            let at = out.windows(4).position(|w| w == b"\r\n\r\n").unwrap();
            let head = String::from_utf8_lossy(&out[..at]).to_lowercase();
            Answer {
                code: head.split(' ').nth(1).unwrap().parse().unwrap(),
                head,
                body: out[at + 4..].to_vec(),
            }
        })
        .await
        .unwrap();
        for l in a.head.lines() {
            if let Some(c) = l.strip_prefix("set-cookie: ") {
                self.cookie = c.split(';').next().unwrap().to_string();
            }
        }
        a
    }

    async fn get(&mut self, path: &str) -> Answer {
        self.send("GET", path, "", Value::Null).await
    }
    async fn put(&mut self, path: &str, b: Value) -> Answer {
        self.send("PUT", path, "", b).await
    }
    async fn post(&mut self, path: &str, b: Value) -> Answer {
        self.send("POST", path, "", b).await
    }

    async fn id(&mut self, view: &str, name: &str) -> i64 {
        let v = self.get(&format!("/api/items?view={view}")).await.json();
        let v = v.as_array().cloned().or(v["items"].as_array().cloned());
        v.unwrap()
            .iter()
            .find(|i| i["name"] == name)
            .unwrap_or_else(|| panic!("{name} isn't in {view}"))["id"]
            .as_i64()
            .unwrap()
    }

    /// Waits until everything hidden is encrypted.
    async fn encrypted(&mut self, n: i64) {
        let t = Instant::now();
        loop {
            let v = self.get("/api/vault").await.json();
            if v["encrypted"] == n && v["waiting"] == 0 && v["working"] == false {
                return;
            }
            assert!(t.elapsed() < Duration::from_secs(20), "{v}");
            tokio::time::sleep(Duration::from_millis(30)).await;
        }
    }

    async fn turn_on(&mut self, pin: &str) -> String {
        let a = self.post("/api/vault/setup", json!({ "pin": pin })).await;
        assert_eq!(a.code, 200, "{}", a.json());
        let key = a.json()["recoveryKey"].as_str().unwrap().to_string();
        assert_eq!(self.post("/api/vault/confirm", json!({})).await.code, 200);
        key
    }
}

fn library(t: &Path) -> PathBuf {
    let lib = t.join("Pictures");
    std::fs::create_dir_all(&lib).unwrap();
    for (i, n) in ["beach.png", "secret.png"].iter().enumerate() {
        image::RgbImage::from_fn(90, 60, |x, y| image::Rgb([x as u8, y as u8, 40 * i as u8]))
            .save(lib.join(n))
            .unwrap();
    }
    lib
}

fn files_under(d: &Path) -> Vec<PathBuf> {
    let mut v = vec![];
    for e in std::fs::read_dir(d).unwrap().flatten() {
        if e.path().is_dir() {
            v.extend(files_under(&e.path()));
        } else {
            v.push(e.path());
        }
    }
    v
}

#[tokio::test(flavor = "multi_thread")]
async fn hides_encrypts_and_comes_back() {
    let t = tempfile::tempdir().unwrap();
    let lib = library(t.path());
    let plain = std::fs::read(lib.join("secret.png")).unwrap();
    let mut b = Browser::new(&t.path().join("data"), &lib).await;
    let id = b.id("photos", "secret.png").await;

    // Hidden before there was a PIN: still a readable file, and the check says so.
    let hide = json!({ "ids": [id], "patch": { "hidden": true } });
    assert_eq!(b.send("PATCH", "/api/items", "", hide).await.code, 200);
    assert!(lib.join("secret.png").exists());
    let long = "90817263549081726354908172635490";
    assert_eq!(b.put("/api/lock", json!({ "pin": long })).await.code, 200);
    // Whoever sets it is in right away.
    b.id("hidden", "secret.png").await;

    // Turning it on needs the PIN, and nothing changes before the recovery key was confirmed.
    let a = b.post("/api/vault/setup", json!({ "pin": "2468" })).await;
    assert_eq!(a.code, 401);
    let a = b.post("/api/vault/setup", json!({ "pin": long })).await;
    assert_eq!(a.code, 200);
    assert!(!b.st.lib.vault_on() && lib.join("secret.png").exists());
    let key = b.turn_on(long).await;
    b.encrypted(1).await;

    // Gone for every other app: no readable copy of it anywhere, under any name.
    assert!(!lib.join("secret.png").exists() && lib.join("beach.png").exists());
    for f in files_under(t.path()) {
        let c = std::fs::read(&f).unwrap();
        assert!(!c.windows(48).any(|w| w == &plain[60..108]), "{f:?}");
        assert!(!f.to_string_lossy().contains("secret"), "{f:?}");
    }

    // In FluidGallery it's as before while Hidden is open, and never kept in a cache.
    assert_eq!(b.id("hidden", "secret.png").await, id);
    let a = b.get(&format!("/api/items/{id}/file")).await;
    assert_eq!((a.code, &a.body), (200, &plain));
    assert!(a.head.contains("cache-control: no-store"), "{}", a.head);
    assert!(a.head.contains("content-type: image/png"), "{}", a.head);
    let a = b.get(&format!("/api/items/{id}/file?download=1")).await;
    assert!(a.head.contains("secret.png"), "{}", a.head);
    for (want, from, to) in [("0-99", 0, 100), ("50-", 50, plain.len())] {
        let r = format!("Range: bytes={want}\r\n");
        let url = format!("/api/items/{id}/file");
        let a = b.send("GET", &url, &r, Value::Null).await;
        assert_eq!((a.code, &a.body[..]), (206, &plain[from..to]));
        let head = format!("content-range: bytes {from}-{}/{}", to - 1, plain.len());
        assert!(a.head.contains(&head), "{}", a.head);
    }
    let a = b.get(&format!("/api/items/{id}/thumb?s=256")).await;
    assert_eq!(a.code, 200);
    assert!(image::load_from_memory(&a.body).is_ok());
    assert!(a.head.contains("cache-control: no-store"), "{}", a.head);
    let a = b.get(&format!("/api/items/{id}")).await;
    assert_eq!(a.code, 200);

    // Locked: nothing, and the key is out of memory.
    b.post("/api/lock", json!({})).await;
    assert!(!b.st.lib.vault_is_open());
    for p in ["file", "thumb"] {
        assert_eq!(b.get(&format!("/api/items/{id}/{p}")).await.code, 403);
    }

    // Changing to a password keeps them, and the old PIN stops working.
    let new = json!({ "pin": "möwen über der düne", "kind": "password", "current": long });
    let a = b.put("/api/lock", new).await;
    assert_eq!(a.code, 200, "{}", a.json());
    b.post("/api/lock", json!({})).await;
    assert_eq!(b.get("/api/lock").await.json()["kind"], "password");
    let a = b.post("/api/lock/unlock", json!({ "pin": long })).await;
    assert_eq!(a.code, 401);
    // The same password typed on a keyboard that sends letters and accents apart.
    let apart = "mo\u{308}wen u\u{308}ber der du\u{308}ne";
    let a = b.post("/api/lock/unlock", json!({ "pin": apart })).await;
    assert_eq!(a.code, 200);
    assert_eq!(b.get(&format!("/api/items/{id}/file")).await.body, plain);

    // Forgotten: the recovery key sets a new one. A wrong key doesn't.
    b.post("/api/lock", json!({})).await;
    let wrong = json!({ "key": "0000-0000-0000-0000-0000-0000-0000-0000", "pin": "7391" });
    assert_eq!(b.post("/api/vault/recover", wrong).await.code, 401);
    let weak = json!({ "key": key, "pin": "1234" });
    assert_eq!(b.post("/api/vault/recover", weak).await.code, 400);
    assert!(!b.st.lib.vault_is_open());
    let a = b
        .post("/api/vault/recover", json!({ "key": key, "pin": "739182" }))
        .await;
    assert_eq!(a.code, 200, "{}", a.json());
    assert_eq!(b.get("/api/lock").await.json()["kind"], "pin");
    assert_eq!(b.get(&format!("/api/items/{id}/file")).await.body, plain);

    // Shown again: the same file, back where it was.
    let show = json!({ "ids": [id], "patch": { "hidden": false } });
    assert_eq!(b.send("PATCH", "/api/items", "", show).await.code, 200);
    assert_eq!(std::fs::read(lib.join("secret.png")).unwrap(), plain);
    b.id("photos", "secret.png").await;

    // Hiding with encryption on takes the file away by itself.
    let hide = json!({ "ids": [id], "patch": { "hidden": true } });
    let a = b.send("PATCH", "/api/items", "", hide).await;
    assert!(a.head.contains("clear-site-data: \"cache\""), "{}", a.head);
    b.encrypted(1).await;
    assert!(!lib.join("secret.png").exists());
}

#[tokio::test(flavor = "multi_thread")]
async fn a_new_install_opens_the_files_with_the_recovery_key() {
    let t = tempfile::tempdir().unwrap();
    let lib = library(t.path());
    let plain = std::fs::read(lib.join("secret.png")).unwrap();
    let mut b = Browser::new(&t.path().join("phone"), &lib).await;
    let id = b.id("photos", "secret.png").await;
    b.put("/api/lock", json!({ "pin": "2468" })).await;
    let key = b.turn_on("2468").await;
    let hide = json!({ "ids": [id], "patch": { "hidden": true } });
    b.send("PATCH", "/api/items", "", hide).await;
    b.encrypted(1).await;

    // The app was removed with its data; the folder of photos stayed.
    let mut b = Browser::new(&t.path().join("reinstalled"), &lib).await;
    assert_eq!(b.get("/api/vault").await.json()["elsewhere"], true);
    b.put("/api/lock", json!({ "pin": "860213" })).await;
    let a = b
        .post("/api/vault/recover", json!({ "key": key, "pin": "860213" }))
        .await;
    assert_eq!(a.code, 200, "{}", a.json());
    assert_eq!(a.json()["found"], 1);
    let id = b.id("hidden", "secret.png").await;
    assert_eq!(b.get(&format!("/api/items/{id}/file")).await.body, plain);
}

#[tokio::test(flavor = "multi_thread")]
async fn old_pins_keep_working_and_wrong_tries_survive_a_restart() {
    let t = tempfile::tempdir().unwrap();
    let lib = library(t.path());
    let data = t.path().join("data");
    let mut b = Browser::new(&data, &lib).await;
    // As 0.9 stored it.
    let old = fluidgallery_server::auth::hash_secret(&b.st.salt, "1234");
    b.st.lib.set_setting("lock_hash", &old).unwrap();
    let a = b.post("/api/lock/unlock", json!({ "pin": "1234" })).await;
    assert_eq!(a.code, 200);
    let now = b.st.lib.setting("lock_hash").unwrap().unwrap();
    assert!(now != old && now.starts_with("v2:"));
    b.post("/api/lock", json!({})).await;
    let a = b.post("/api/lock/unlock", json!({ "pin": "1234" })).await;
    assert_eq!(a.code, 200);

    // Nothing about the lock or the key can be read or changed as a setting.
    let s = b.get("/api/settings").await.json();
    assert!(!s
        .as_object()
        .unwrap()
        .keys()
        .any(|k| k.starts_with("lock_") || k.starts_with("vault") || k == "salt"));
    for k in ["lock_kdf", "lock_fails", "vault_key"] {
        assert_eq!(b.put("/api/settings", json!({ k: "x" })).await.code, 400);
    }

    let mut wait = 0;
    for _ in 0..20 {
        let a = b.post("/api/lock/unlock", json!({ "pin": "9999" })).await;
        wait = a.json()["wait"].as_u64().unwrap_or(0);
        if wait > 0 {
            break;
        }
    }
    assert!(wait > 0);
    let mut b = Browser::new(&data, &lib).await;
    let a = b.post("/api/lock/unlock", json!({ "pin": "1234" })).await;
    assert_eq!(a.code, 429, "a restart doesn't give new tries");
}
