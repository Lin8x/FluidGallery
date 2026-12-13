//! Backups to S3, WebDAV, SFTP and an rclone remote, end to end. rclone stands in for the
//! services (`rclone serve s3`, `serve webdav`, `serve sftp`), so these tests are skipped
//! when rclone isn't installed.

use fg_core::backup::{Include, Repo};
use fg_core::Library;
use fluidgallery_server::stores::{rclone_bin, Target};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::time::Duration;

const M: u32 = 256;
const T: u32 = 1;

struct Server(Child);
impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn free_port() -> u16 {
    std::net::TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap()
        .port()
}

#[allow(clippy::zombie_processes)] // Server waits for it when dropped.
fn serve(args: &[&str], port: u16) -> Server {
    let child = Command::new(rclone_bin().unwrap())
        .arg("serve")
        .args(args)
        .args(["--addr", &format!("127.0.0.1:{port}")])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    for _ in 0..100 {
        if std::net::TcpStream::connect(("127.0.0.1", port)).is_ok() {
            return Server(child);
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    panic!("rclone serve {args:?} didn't start");
}

fn library(t: &Path) -> Library {
    let photos = t.join("Photos");
    std::fs::create_dir_all(photos.join("trip")).unwrap();
    for (i, name) in ["a.png", "trip/b.png"].iter().enumerate() {
        let w = 40 + i as u32 * 7;
        let img =
            image::RgbImage::from_fn(w, 30, |x, y| image::Rgb([x as u8, y as u8, i as u8 * 90]));
        img.save(photos.join(name)).unwrap();
    }
    let lib = Library::open(t.join("data")).unwrap();
    lib.add_folder(photos.to_str().unwrap()).unwrap();
    lib.scan_all(&|_| {}).unwrap();
    lib
}

/// Backs up, opens again with the passphrase and with the key, restores, checks and deletes.
fn round_trip(target: &Target, served: &Path) {
    let t = tempfile::tempdir().unwrap();
    let lib = library(t.path());
    let repo = Repo::init_in_with(target.open().unwrap(), "test passphrase", M, T).unwrap();
    let key = repo.key_hex();
    let first = repo.backup(&lib, &Include::default(), &|_| {}).unwrap();
    assert_eq!(first.items.len(), 2);
    drop(repo);

    assert!(Repo::exists_in(target.open().unwrap().as_ref()).unwrap());
    assert!(Repo::init_in_with(target.open().unwrap(), "test passphrase", M, T).is_err());
    assert!(Repo::open_in(target.open().unwrap(), "wrong passphrase").is_err());
    let repo = Repo::open_with_key_in(target.open().unwrap(), &key).unwrap();
    // Nothing changed: no new data.
    let fresh = std::cell::Cell::new(u64::MAX);
    std::thread::sleep(Duration::from_millis(1100));
    let second = repo
        .backup(&lib, &Include::default(), &|p| fresh.set(p.new_bytes))
        .unwrap();
    assert_eq!(fresh.get(), 0);
    assert_eq!(repo.snapshot_ids().unwrap().len(), 2);

    let out = t.path().join("restored");
    let got = repo.restore(&second, &out, None, &|_| {}).unwrap();
    assert_eq!(got.len(), 2);
    assert_eq!(
        std::fs::read(out.join("Photos/trip/b.png")).unwrap(),
        std::fs::read(t.path().join("Photos/trip/b.png")).unwrap()
    );
    let v = repo.verify().unwrap();
    assert!(v.damaged.is_empty() && v.missing.is_empty() && v.chunks >= 2);

    // The service only holds sealed pieces with meaningless names.
    let mut names = vec![];
    for e in walkdir::WalkDir::new(served).into_iter().flatten() {
        names.push(e.path().to_string_lossy().to_string());
        if e.file_type().is_file() && !e.path().ends_with("fluidgallery-backup.json") {
            assert_eq!(&std::fs::read(e.path()).unwrap()[..2], b"FG");
        }
    }
    assert!(!names
        .iter()
        .any(|n| n.contains("trip") || n.contains(".png")));

    repo.forget(&first.id).unwrap();
    // Deleting the last one frees everything.
    let freed = repo.forget(&second.id).unwrap();
    assert!(freed > 0);
    assert!(repo.snapshot_ids().unwrap().is_empty());
    assert!(repo.verify().unwrap().chunks == 0);
}

fn have_rclone() -> bool {
    if rclone_bin().is_none() {
        eprintln!("rclone isn't installed: skipping");
        return false;
    }
    true
}

#[test]
fn s3() {
    if !have_rclone() {
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    std::fs::create_dir(dir.path().join("photos")).unwrap();
    let port = free_port();
    let _s = serve(
        &[
            "s3",
            dir.path().to_str().unwrap(),
            "--auth-key",
            "AKEXAMPLE,secret-example-key",
        ],
        port,
    );
    let mut t = Target {
        kind: "s3".into(),
        url: format!("http://127.0.0.1:{port}"),
        region: "us-east-1".into(),
        bucket: "photos".into(),
        path: "Family backup".into(),
        user: "AKEXAMPLE".into(),
        secret: "secret-example-key".into(),
        path_style: true,
        ..Default::default()
    };
    t.check().unwrap();
    round_trip(&t, dir.path());

    let wrong = Target {
        secret: "not the key".into(),
        ..t.clone()
    };
    let e = Repo::exists_in(wrong.open().unwrap().as_ref())
        .unwrap_err()
        .to_string();
    assert!(e.contains("refused"), "{e}");
}

#[test]
fn webdav() {
    if !have_rclone() {
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    std::fs::create_dir(dir.path().join("dav")).unwrap();
    let port = free_port();
    let _s = serve(
        &[
            "webdav",
            dir.path().join("dav").to_str().unwrap(),
            "--user",
            "me",
            "--pass",
            "app password",
        ],
        port,
    );
    let mut t = Target {
        kind: "webdav".into(),
        url: format!("http://127.0.0.1:{port}/Photo Backups"),
        user: "me".into(),
        secret: "app password".into(),
        ..Default::default()
    };
    t.check().unwrap();
    round_trip(&t, dir.path());

    let wrong = Target {
        secret: "nope".into(),
        ..t
    };
    let e = Repo::exists_in(wrong.open().unwrap().as_ref())
        .unwrap_err()
        .to_string();
    assert!(e.contains("refused"), "{e}");
}

#[test]
fn sftp_through_rclone() {
    if !have_rclone() {
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    let port = free_port();
    let _s = serve(
        &[
            "sftp",
            dir.path().to_str().unwrap(),
            "--user",
            "nas",
            "--pass",
            "sftp pass",
        ],
        port,
    );
    let mut t = Target {
        kind: "sftp".into(),
        url: "127.0.0.1".into(),
        port,
        user: "nas".into(),
        secret: "sftp pass".into(),
        path: "backups/gallery".into(),
        ..Default::default()
    };
    t.check().unwrap();
    round_trip(&t, dir.path());
}

#[test]
fn named_rclone_remote() {
    if !have_rclone() {
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    // A remote defined the way `rclone config` would, here through the environment.
    std::env::set_var("RCLONE_CONFIG_TESTDISK_TYPE", "local");
    let mut t = Target {
        kind: "rclone".into(),
        remote: "testdisk:".into(),
        path: dir.path().join("cloud").to_string_lossy().into(),
        ..Default::default()
    };
    t.check().unwrap();
    assert_eq!(t.remote, "testdisk");
    round_trip(&t, dir.path());

    let missing = Target {
        remote: "nosuchremote".into(),
        ..t
    };
    let e = missing.open().err().unwrap().to_string();
    assert!(e.contains("rclone"), "{e}");
}
