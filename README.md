<p align="center"><img src="docs/images/logo.png" width="128" height="128" alt=""></p>

# FluidGallery

A private photo and video library that stays on your devices. Light on every platform: the
whole server, web app included, is one ~6 MB binary that idles at about 14 MB of memory.

**Status:** version 0.2.0: the server, the web app, the desktop app for Linux and Windows and
the Android app, with encrypted backups, linked devices, the photo and video editors and
optional on-device AI. Android TV comes next. See [CHANGELOG.md](CHANGELOG.md). The approved design is the
clickable mockup in [`mockups/gallery/`](mockups/gallery/).

## What works today

- **Library** from your own folders, grouped by years, months or days, hold and
  drag to select, everything between two photos (hold both, or Shift-click), pinch or Ctrl+scroll to resize the grid, and search by file name, camera,
  lens or folder. New photos show up within a second of landing in a library folder.
- **Folders** to browse folders and the folders inside them, and to hide a folder, with
  everything inside it, from the rest of the gallery without touching the files.
- **Viewer** with zoom, swipe, full details and every metadata field, and a video player
  with frame-by-frame stepping and playback speed. Videos loop unless you turn that off in
  Settings. Double-tap zooms photos and
  videos, and holding the side of a video speeds it up. **Save this view** turns what you zoomed in on,
  or a video frame, into a new photo at full resolution.
- **Albums**: create, rename, combine, separate by month, year, type, camera or folder, add to and
  remove from; deleting an album keeps its photos. **Share links** from the server: view or
  download, expiry, optional password, location removed, hidden photos never shown.
- **Offline mode**: one switch stops every connection the app makes by itself (backups to
  services, sync, share links, model downloads, update checks).
- **Guest view**: show only the photos you picked; leaving needs your PIN.
- **App lock** with a **decoy PIN** (opens only photos you choose) and a **panic PIN** (erases the
  library on the device), enforced by the server, plus a hidden-photos leak check.
- **Command palette** (Ctrl+K), shortcuts list (?), text size and reduce motion, and settings
  export, import and reset.
- **Places** from photo locations, drawn offline. Nothing is looked up online.
- **Favorites, Videos, Clean up** (exact duplicates, screenshots, large videos).
- **Hidden** with encryption at rest, so other gallery apps can't see what's in it
  ([how it works](docs/hidden.md)), and an optional PIN of any length or a password, enforced by the server, with a growing wait after wrong tries
  that you can tune.
- **Recently deleted** with restore, and deletion for good after 7–90 days or never.
- **Share without details**: location, camera and dates are removed from JPEG, PNG and WebP
  (and from videos when FFmpeg is installed) without touching the pixels.
- **Saved previews**: thumbnails are kept after an original is moved off the device, so you can
  still see what it was. Moved or renamed files keep their albums and favorites.
- **Encrypted backups** to a folder or drive, S3 (Amazon, B2, R2, Wasabi, MinIO), Nextcloud or
  WebDAV, or through rclone Google Drive, OneDrive, Dropbox, SFTP, SMB and FTP, on a schedule, copying only what changed, with
  checking and restore that brings back albums, favorites and hidden items.
  See [docs/backups.md](docs/backups.md).
- **Photo editor**: adjust, filters, crop and straighten, resize, text, nine brushes and
  shapes, hiding parts, select tools (lasso, magic wand, sky, subject), effects and layers.
  Removes watermarks, logos and date stamps, found by itself or marked by you.
  Save as JPEG, WebP, PNG, TIFF or AVIF with your own size, details and watermark. The
  original is always kept, and every edit can be changed or reverted later.
- **Video editor**: trim, cut parts out and split, losslessly or frame-exact; speed, filters,
  crop, stabilize, slow zoom, watermark removal, captions and a music track; save as MP4, MOV, WebM or GIF
  (needs FFmpeg).
  See [docs/editors.md](docs/editors.md).
- **Linked devices**: link with a one-time code. Favorites, hidden items, albums, date fixes and
  Recently deleted stay the same on every device. Photos and videos can be copied between
  them too, encrypted end to end. See [docs/sync.md](docs/sync.md).
- **People and background removal** (optional, off until you turn it on): faces are found and
  grouped by person, and the editor can remove, recolor or blur a photo's background. It all
  runs on your device after a one-time 42 MB model download. See [docs/ai.md](docs/ai.md).
- **Updates from the app**: the About and updates page (in the menu and in Settings) checks GitHub once a day (or when you ask) and
  installs the new version after checking its signature. See [docs/updates.md](docs/updates.md).
- Light and dark themes, accent colour, phone and desktop layouts, installable as a PWA.

## Run it

### Desktop (Linux, Windows)

Install the `.deb`, the AppImage, or the Windows installer from the
[latest release](https://github.com/Lin8x/FluidGallery/releases/latest). On first start it
includes your Pictures and Videos folders.
The library runs inside the app on a private local port that only the app's own window can
use, and closing the window quits the app.

Build it yourself on Linux:

```sh
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libxdo-dev
cd web && npm ci && npm run build && cd ..
cd crates/fg-desktop && npx @tauri-apps/cli@2 build --bundles deb
```

### Android

Install `FluidGallery_<version>_android.apk` from the
[latest release](https://github.com/Lin8x/FluidGallery/releases/latest) (allow installing
apps from your browser or file manager when Android asks). It needs Android 7 or newer. On
first start it asks for access to your photos and videos, then lists every folder with photos
or videos in it (Camera, Screenshots, Download, WhatsApp…) to tick or untick. Allow *All files
access* when it asks, so it can read every folder you choose. Like the desktop app, the library runs privately inside the app.
FluidGallery also shows up in other apps' "Open with", "Edit with" and share menus for photos
and videos, opening them in its viewer or editors.
Building it is described in [docs/releasing.md](docs/releasing.md#the-android-app).

### Docker

```sh
echo 'a long password' > fg-password.txt
# edit docker-compose.yml: point /path/to/your/photos at your photo folder
docker compose up -d
```

Then open `http://<this machine>:8787`. The image (`ghcr.io/lin8x/fluidgallery`, amd64 and
arm64) is about 9 MB to download (22 MB unpacked, 15 MB of it the optional AI helper), runs as a non-root user on an
empty base, and mounts your photos read-only by default.

### Server download (Linux, Windows, headless)

Unpack `fluidgallery-server-<version>-<system>` from the
[latest release](https://github.com/Lin8x/FluidGallery/releases/latest) and run
`./fluidgallery-server --library ~/Pictures`. Run it without `--library` and it starts with
your Pictures and Videos folders. Keep `fluidgallery-ai` next to it for People
and background removal, or delete it if you don't want those.

### Check a download

Every release has `SHA256SUMS`, signed in `SHA256SUMS.asc` with the key in
[docs/release-signing-key.asc](docs/release-signing-key.asc):

```sh
gpg --import docs/release-signing-key.asc
gpg --verify SHA256SUMS.asc SHA256SUMS
sha256sum --check --ignore-missing SHA256SUMS
```

### From source

```sh
cd web && npm ci && npm run build && cd ..
cargo build --release -p fluidgallery-server
cargo build --release -p fluidgallery-ai      # optional: People and background removal
./target/release/fluidgallery-server --library ~/Pictures
```

Build the two with separate commands, as above; see [docs/ai.md](docs/ai.md) for why.

Open http://127.0.0.1:8787. Run `fluidgallery-server --help` for every option. Listening on
anything other than loopback requires `--password-file`. See [docs/server.md](docs/server.md).

## Develop

```sh
./target/debug/fluidgallery-server --library ~/Pictures &   # API on :8787
cd web && npm run dev                                         # web app with hot reload
cargo test && bash scripts/smoke-server.sh                    # core tests and an API smoke test
```

Layout: `crates/fg-core` (catalog, scanning, metadata, thumbnails), `crates/fg-server` (HTTP
API and the embedded web app, as a binary and a library), `crates/fg-ai` (the optional AI
helper), `crates/fg-desktop` (Tauri shell),
`web/` (Svelte 5). Decisions are in
[docs/architecture.md](docs/architecture.md). Releases are made by pushing a `v*` tag; see
[docs/releasing.md](docs/releasing.md).

## License

Apache-2.0. See [LICENSE](LICENSE).
