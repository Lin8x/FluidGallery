# Architecture and stack decisions

FluidGallery is a local-first, private photo and video library, editor, player and converter.
The overriding goal is **very light on every platform**: small downloads, low memory, fast start, no
background service on desktop.

Platforms: Linux, Windows, Android, Web (PWA and a self-hosted web version), Docker and a headless
server. macOS and iOS are not targeted.

## Decisions

| Part | Choice | Why |
| --- | --- | --- |
| Shared core | **Rust** crate `fg-core`: catalog (SQLite, WAL), metadata read/write/strip, thumbnails, image ops, crypto, sync, backup engine | One audited-library code base for every platform and the server; small, fast, no GC. |
| Desktop (Linux, Windows) | **Tauri 2** shell + the shared web UI | Uses the system webview (WebKitGTK / WebView2): roughly 8–12 MB installers instead of 100 MB+ with Electron; core runs natively in Rust. Closing the window quits the app. |
| Web UI | **Svelte 5** (compiled, no runtime framework), plain CSS | Tiny bundles (target under 200 KB compressed first load), shared by desktop, the PWA and the server-hosted web app. |
| Android | **Kotlin + Jetpack Compose**, `fg-core` through **UniFFI** | A gallery needs native MediaStore access, smooth scrolling of tens of thousands of thumbnails, WorkManager and the system share sheet; a webview can't match that. Matches the other Lin8x Android apps. |
| Web (PWA) | Same Svelte UI, core compiled to **WebAssembly**, data in OPFS + IndexedDB | Works fully in the browser; only sync needs a server. |
| Server | **Rust** single binary `fluidgallery-server` (axum + tokio, SQLite), distroless/scratch image | Meets the lightweight targets (about 30 MB RAM idle, under 30 MB image, sub-second start). Serves the web app, sync, backups and the admin page from one process. |
| Images | `image` + `fast_image_resize` + libheif/libjxl/libavif bindings where needed | Proven decoders; HEIC/AVIF/JXL via the reference libraries. |
| Metadata | EXIF, XMP, IPTC, QuickTime atoms read and rewritten in Rust (`nom-exif`/`little_exif` class crates, `exiftool` compatibility tests) | Stripping must be lossless for pixels and must not break files. |
| Video | Android: **Media3 Transformer / ExoPlayer** (system codecs, adds nothing to the APK). Desktop: **FFmpeg** (system FFmpeg on Linux; a small LGPL build downloaded on first use on Windows). Web: **WebCodecs**, with ffmpeg.wasm loaded only for formats WebCodecs can't handle | Keeps installers small; cuts on keyframes are lossless, other cuts re-encode only around the cut. |
| On-device AI | **tract** (pure-Rust ONNX inference) in a separate `fluidgallery-ai` helper, with small open models downloaded on request and checked by SHA-256: YuNet face detection, SFace face prints, U²-Net-p subject masks (see [ai.md](ai.md)). Object tags and similar-photo search may follow | Nothing leaves the device; the engine stays out of the 6 MB server and runs only while there's work; models are optional. |
| Crypto | RustCrypto / libsodium-class audited crates: XChaCha20-Poly1305, Argon2id, X25519 + ML-KEM-768 hybrid, Ed25519 (+ ML-DSA when stable). Android Keystore / StrongBox, Windows DPAPI-NG / TPM, Linux Secret Service for the master key | Per the project standard; every blob carries an algorithm/version header. |
| Sync | Op-log with unique IDs and hybrid logical clocks, field-level last-writer-wins, tombstones, conflicts kept for the user; end-to-end encrypted, zstd-compressed deltas; server stores ciphertext only | Never loses data; works offline with a durable outbox. |
| Backups | Encrypted, zstd-compressed, content-addressed chunks to local folders, the FluidGallery server, S3-compatible stores, WebDAV, SFTP, SMB and more (via the `opendal` crate) | One engine, many targets; checksum-verified before any auto-delete. |
| Updates | Tauri updater (Windows installer, AppImage), package managers where installed through one, APK + system installer on Android, service worker on the web, `docker compose pull` or opt-in self-update on Docker; all checked against the signed `SHA256SUMS.asc` | Per the project standard. |

## Build phases

| Phase | What | State |
| --- | --- | --- |
| 1 | `fg-core` (catalog, scanning, metadata, thumbnails, albums, trash, hidden), `fluidgallery-server`, the Svelte web app (also the PWA), Docker image | Done |
| 2 | Tauri desktop shell for Linux and Windows around the same web app and `fg-core` | Done |
| 3 | Android and Android TV (Kotlin, Compose, `fg-core` through UniFFI) | Waiting on a build machine with the Android SDK |
| 4 | Encrypted backups (to folders and drives: done, see [backups.md](backups.md)), device linking and sync (done, see [sync.md](sync.md)), photo and video editors (done, see [editors.md](editors.md)), on-device AI: people and background removal (done, see [ai.md](ai.md)) | Done in 0.1.0 |

### How the desktop app works

The desktop app embeds `fluidgallery-server` as a library and serves the same web app to its
window from `127.0.0.1` on a random port. Three things keep that port private: a key made fresh
at every launch, which the window uses once to sign in (`/api/key`); a Host-header check, which
blocks DNS rebinding; and an `HttpOnly`, `SameSite=Strict` session cookie. The window may only ask
the app for a folder picker and "show in folder" (Tauri capabilities scoped to that origin), and
links to other sites open in the system browser. There's no tray icon or background service.

## Mockup first

The clickable mockup in `mockups/gallery/` must be approved before the real screens are built.
See `mockups/README.md`.
