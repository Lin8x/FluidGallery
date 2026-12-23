//! Notices new, changed and deleted photos as they happen, the way phone gallery apps do, so a
//! new photo shows up within a second instead of at the next full scan.
//!
//! On Linux and Windows the library folders are watched (inotify, ReadDirectoryChangesW). The
//! changed paths are gathered until things go quiet for a moment (a copy of many photos is
//! one batch), then only those paths are brought up to date (`Library::index_paths`) and open
//! pages are told (`/api/changes`). On Android the app hears the same from Android's media
//! index instead (GalleryActivity.kt, `/api/scan/paths`). The full scan every `scan_minutes`
//! stays, for folders that can't be watched, such as network shares.

#[cfg(not(target_os = "android"))]
pub use imp::spawn;

/// Android: GalleryActivity listens to Android's media index instead.
#[cfg(target_os = "android")]
pub fn spawn(_st: &crate::App) {}

#[cfg(not(target_os = "android"))]
mod imp {
    use crate::App;
    use notify::{event::AccessKind, EventKind, RecursiveMode, Watcher};
    use std::collections::BTreeSet;
    use std::path::PathBuf;
    use std::sync::mpsc::{self, RecvTimeoutError};
    use std::time::{Duration, Instant};

    /// How long things must stay quiet before a batch is handled, and the longest a change
    /// waits while files keep arriving.
    const QUIET: Duration = Duration::from_millis(300);
    const MAX_WAIT: Duration = Duration::from_secs(2);
    /// How often the list of library folders is checked for folders added or removed.
    const FOLDERS_EVERY: Duration = Duration::from_secs(5);

    enum Msg {
        Paths(Vec<PathBuf>),
        /// Events were lost (the system's queue overflowed): scan everything.
        Rescan,
    }

    pub fn spawn(st: &App) {
        let st = st.clone();
        let rt = tokio::runtime::Handle::current();
        let _ = std::thread::Builder::new()
            .name("fg-watch".into())
            .spawn(move || {
                let _rt = rt.enter();
                run(&st);
            });
    }

    fn run(st: &App) {
        let (tx, rx) = mpsc::channel::<Msg>();
        let mut watcher = match notify::recommended_watcher(
            move |res: notify::Result<notify::Event>| {
                let msg = match res {
                    Ok(ev) if ev.need_rescan() => Msg::Rescan,
                    Ok(ev) if wanted(&ev.kind) && !ev.paths.is_empty() => Msg::Paths(ev.paths),
                    Ok(_) => return,
                    Err(_) => Msg::Rescan,
                };
                let _ = tx.send(msg);
            },
        ) {
            Ok(w) => w,
            Err(e) => {
                eprintln!("fluidgallery: can't watch the library folders, new photos show up at the next scan: {e}");
                return;
            }
        };
        let mut watched: Vec<PathBuf> = Vec::new();
        let mut pending: BTreeSet<PathBuf> = BTreeSet::new();
        let mut first = Instant::now();
        let mut last = Instant::now();
        let mut folders_at = Instant::now() - FOLDERS_EVERY;
        loop {
            if folders_at.elapsed() >= FOLDERS_EVERY {
                folders_at = Instant::now();
                sync_folders(st, &mut watcher, &mut watched);
            }
            let wait = if pending.is_empty() {
                FOLDERS_EVERY
            } else {
                QUIET
            };
            match rx.recv_timeout(wait) {
                Ok(Msg::Paths(p)) => {
                    if pending.is_empty() {
                        first = Instant::now();
                    }
                    last = Instant::now();
                    pending.extend(p);
                }
                Ok(Msg::Rescan) => {
                    crate::api::start_scan(st);
                }
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => return,
            }
            if !pending.is_empty() && (last.elapsed() >= QUIET || first.elapsed() >= MAX_WAIT) {
                let batch: Vec<PathBuf> = std::mem::take(&mut pending).into_iter().collect();
                crate::api::apply_changes(st, &batch, false);
            }
        }
    }

    /// Creations, writes, renames and removals; not files being opened or read.
    fn wanted(k: &EventKind) -> bool {
        match k {
            EventKind::Access(AccessKind::Close(notify::event::AccessMode::Write)) => true,
            EventKind::Access(_) => false,
            _ => true,
        }
    }

    /// Watches each library folder (a folder inside another is covered by that one) and stops
    /// watching the ones that were removed.
    fn sync_folders(st: &App, w: &mut notify::RecommendedWatcher, watched: &mut Vec<PathBuf>) {
        let Ok(all) = st.lib.folders() else { return };
        let all: Vec<PathBuf> = all.into_iter().map(PathBuf::from).collect();
        let want: Vec<PathBuf> = all
            .iter()
            .filter(|f| !all.iter().any(|o| o != *f && f.starts_with(o)))
            .cloned()
            .collect();
        watched.retain(|f| {
            if want.contains(f) {
                return true;
            }
            let _ = w.unwatch(f);
            false
        });
        for f in want {
            if watched.contains(&f) {
                continue;
            }
            match w.watch(&f, RecursiveMode::Recursive) {
                Ok(()) => watched.push(f),
                // Not there right now (an SD card or a drive that's out): try again later.
                Err(_) if !f.is_dir() => {}
                Err(e) => {
                    eprintln!(
                        "fluidgallery: can't watch {}, its new photos show up at the next scan: {e}",
                        f.display()
                    );
                    // Don't try again every few seconds.
                    watched.push(f);
                }
            }
        }
    }
}
