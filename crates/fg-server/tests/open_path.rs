//! "Open with" in the desktop and Android apps: POST /api/open finds or adds a file by path,
//! only when the server is the app's own (signed in with the per-launch key).

use fluidgallery_server::{folders, open, serve, Config};
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::Path;

/// One HTTP/1.1 request; returns the status code, the headers and the body.
fn request(addr: SocketAddr, head: &str, body: &str) -> (u16, String, String) {
    let mut s = TcpStream::connect(addr).unwrap();
    write!(
        s,
        "{head}\r\nHost: {addr}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )
    .unwrap();
    let mut out = String::new();
    s.read_to_string(&mut out).unwrap();
    let (headers, body) = out.split_once("\r\n\r\n").unwrap_or((&out, ""));
    let code = headers.split(' ').nth(1).unwrap().parse().unwrap();
    (code, headers.to_string(), body.to_string())
}

fn post_open(addr: SocketAddr, cookie: &str, path: &Path) -> (u16, String) {
    let body = serde_json::json!({ "path": path }).to_string();
    let (code, _, body) = request(
        addr,
        &format!("POST /api/open HTTP/1.1\r\nContent-Type: application/json\r\nCookie: {cookie}"),
        &body,
    );
    (code, body)
}

async fn start(data: &Path, key_login: bool) -> SocketAddr {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let state = open(Config {
        data: data.to_path_buf(),
        libraries: Vec::new(),
        bind: addr,
        password: Some("launch-key".into()),
        scan_minutes: 0,
        read_only: false,
        allowed_host: Some(addr.to_string()),
        key_login,
        default_folders: Vec::new(),
        find_folders: folders::Finder::Home,
    })
    .unwrap();
    tokio::spawn(serve(state, listener, std::future::pending()));
    addr
}

fn cookie_of(headers: &str) -> String {
    headers
        .lines()
        .find_map(|l| {
            let (k, v) = l.split_once(": ")?;
            k.eq_ignore_ascii_case("set-cookie").then_some(v)
        })
        .and_then(|c| c.split(';').next())
        .unwrap()
        .to_string()
}

fn sign_in(addr: SocketAddr) -> String {
    let (code, headers, _) = request(addr, "GET /api/key?k=launch-key HTTP/1.1", "");
    assert_eq!(code, 303, "{headers}");
    cookie_of(&headers)
}

#[tokio::test(flavor = "multi_thread")]
async fn opens_a_file_from_outside_the_library() {
    let t = tempfile::tempdir().unwrap();
    let elsewhere = t.path().join("Download");
    std::fs::create_dir_all(&elsewhere).unwrap();
    let photo = elsewhere.join("sent.png");
    image::RgbImage::from_fn(32, 24, |x, y| image::Rgb([x as u8, y as u8, 7]))
        .save(&photo)
        .unwrap();
    std::fs::write(elsewhere.join("notes.txt"), "not a photo").unwrap();

    let addr = start(&t.path().join("data"), true).await;
    let cookie = tokio::task::spawn_blocking(move || sign_in(addr))
        .await
        .unwrap();

    let (c2, p2) = (cookie.clone(), photo.clone());
    let (code, body) = tokio::task::spawn_blocking(move || post_open(addr, &c2, &p2))
        .await
        .unwrap();
    assert_eq!(code, 200, "{body}");
    let v: serde_json::Value = serde_json::from_str(&body).unwrap();
    let id = v["item"]["id"].as_i64().unwrap();
    assert_eq!(v["item"]["name"], "sent.png");

    // Opening it again finds the same item.
    let (c2, p2) = (cookie.clone(), photo.clone());
    let (_, body) = tokio::task::spawn_blocking(move || post_open(addr, &c2, &p2))
        .await
        .unwrap();
    let again: serde_json::Value = serde_json::from_str(&body).unwrap();
    assert_eq!(again["item"]["id"].as_i64(), Some(id));

    // It's shown, not added: the library doesn't list it, and lets go of it when it's closed.
    let c2 = cookie.clone();
    let list = move || {
        let head = format!("GET /api/items HTTP/1.1\r\nCookie: {c2}");
        request(addr, &head, "").2
    };
    let body = tokio::task::spawn_blocking(list.clone()).await.unwrap();
    assert!(!body.contains("sent.png"), "{body}");
    let c2 = cookie.clone();
    let (code, _, body) = tokio::task::spawn_blocking(move || {
        let head = format!(
            "POST /api/open/done HTTP/1.1\r\nContent-Type: application/json\r\nCookie: {c2}"
        );
        request(addr, &head, &format!("{{\"ids\":[{id}]}}"))
    })
    .await
    .unwrap();
    assert_eq!(
        (code, body.contains("\"removed\":1")),
        (200, true),
        "{body}"
    );
    assert!(photo.exists());

    // Share adds it.
    let (c2, p2) = (cookie.clone(), photo.clone());
    tokio::task::spawn_blocking(move || {
        let head =
            format!("POST /api/open HTTP/1.1\r\nContent-Type: application/json\r\nCookie: {c2}");
        let body = serde_json::json!({ "path": p2, "add": true }).to_string();
        assert_eq!(request(addr, &head, &body).0, 200);
    })
    .await
    .unwrap();
    let body = tokio::task::spawn_blocking(list).await.unwrap();
    assert!(body.contains("sent.png"), "{body}");

    // Only photos and videos, by absolute path, and only when signed in.
    let c2 = cookie.clone();
    let txt = elsewhere.join("notes.txt");
    let (code, _) = tokio::task::spawn_blocking(move || post_open(addr, &c2, &txt))
        .await
        .unwrap();
    assert_eq!(code, 400);
    let c2 = cookie.clone();
    let (code, _) =
        tokio::task::spawn_blocking(move || post_open(addr, &c2, Path::new("Download/sent.png")))
            .await
            .unwrap();
    assert_eq!(code, 400);
    let p2 = photo.clone();
    let (code, _) = tokio::task::spawn_blocking(move || post_open(addr, "fg_s=nope", &p2))
        .await
        .unwrap();
    assert_eq!(code, 401);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_network_server_never_opens_paths() {
    let t = tempfile::tempdir().unwrap();
    let photo = t.path().join("a.png");
    image::RgbImage::new(8, 8).save(&photo).unwrap();
    let addr = start(&t.path().join("data"), false).await;
    let cookie = tokio::task::spawn_blocking(move || {
        let (code, headers, body) = request(
            addr,
            "POST /api/login HTTP/1.1\r\nContent-Type: application/json",
            r#"{"password":"launch-key"}"#,
        );
        assert_eq!(code, 200, "{body}");
        cookie_of(&headers)
    })
    .await
    .unwrap();
    let (code, _) = tokio::task::spawn_blocking(move || post_open(addr, &cookie, &photo))
        .await
        .unwrap();
    assert_eq!(code, 404);
}
