# Updates

FluidGallery updates itself from the **About and updates** page (in the menu, and in Settings), the same way FluidMessages does:

- **Check automatically** (on by default) asks GitHub for the newest release once a day while
  the app is open, and offers a new version once. Turn it off and nothing is checked unless you
  press **Check for updates**. Nothing but a plain request for the latest release is sent.
- **Update to x.y.z** downloads the new version, checks it, and installs it.

## How each copy updates

| Installed from | What happens |
| --- | --- |
| Windows installer (`_x64-setup.exe`) | Downloads the new installer, which closes the app, installs quietly with a progress bar, and opens the new version. |
| AppImage | Replaces the AppImage file and restarts. |
| `.deb` | Installs the new package with `apt-get`; your system asks for your password. Without `pkexec`, the one command that updates it is shown instead. |
| Android app | Downloads the new APK and opens Android's installer, which asks you to confirm. The first time, Android asks you to allow FluidGallery to install apps. A copy from an app store (Google Play, F-Droid, Obtainium and others) says that the store updates it. |
| Linux server (`.tar.gz`) | Replaces `fluidgallery-server` and `fluidgallery-ai` in their folder and restarts on the same address. Needs write access to that folder; otherwise the release page is linked. |
| Windows server (`.zip`) | Links to the new zip. |
| Docker | Shows `docker compose pull && docker compose up -d`. |
| Anything else (a build from source) | Links to the release page. |

Your library, settings, albums and backups are never touched by an update.

## What is checked before anything changes

1. The release's `SHA256SUMS` must carry a valid signature (`SHA256SUMS.asc`) by the release
   key in [release-signing-key.asc](release-signing-key.asc). That key is built into the app
   (`crates/fg-server/src/release_sig.rs`), so changing files on GitHub isn't enough to change
   what installs.
2. The downloaded file's SHA-256 must be the one that list gives for it.
3. On Android, the APK must be FluidGallery with a higher version, and Android only installs it
   over the app when it's signed with the same key.

If any check fails, nothing is changed and Settings says why.

The code is in `crates/fg-server/src/updates.rs` (checking, downloading, installing),
`web/src/lib/updates.svelte.js` and `web/src/lib/Updates.svelte` (About and updates), and
`crates/fg-desktop/android/GalleryActivity.kt` (handing the APK to Android's installer).
