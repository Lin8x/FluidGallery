# Releasing

**Once:** run `bash scripts/release-setup.sh`. It makes the release signing key (backed up
to `~/Lin8x-signing-backup/fluidgallery/`), commits its public half as
`docs/release-signing-key.asc`, and stores the key and its passphrase as the
repository's `RELEASE_SIGNING_KEY` and `RELEASE_SIGNING_PASSPHRASE` Actions secrets. The
passphrase is read from `~/.config/lin8x/signing-passphrase` (or
`LIN8X_SIGNING_PASSPHRASE`) and only handed to gpg and gh on stdin or a file descriptor.

Then run `bash scripts/android-setup.sh`. It makes the Android signing key
(`~/Lin8x-signing-backup/fluidgallery/android.keystore`, locked with the same passphrase)
and stores it as the `ANDROID_KEYSTORE` and `ANDROID_KEYSTORE_PASSWORD` secrets. Keep that
file safe: phones only install an update signed with the same key as the app they have.

**Each release:**

1. Update `VERSION`, `version` in the root `Cargo.toml`, and add the version's section to
   `CHANGELOG.md` (its text becomes the release notes). Commit and push.
2. Tag and push: `git tag -s v0.2.0 -m "FluidGallery 0.2.0" && git push origin v0.2.0`.

That's all. The **Release** workflow builds the server downloads (Linux x86_64 and arm64 as
static binaries, Windows x86_64), the desktop apps (`.deb`, AppImage, Windows installer,
each with the AI helper) and the Android app (`.apk`, see below), writes and signs `SHA256SUMS`, publishes the release, and builds
and pushes `ghcr.io/lin8x/fluidgallery` (amd64 and arm64) from the release's own files.
To redo a release, run the workflow by hand with its tag.

The first time an image is pushed, make the package public in GitHub's package settings so
`docker pull` works without signing in.

## The Android app

It's the desktop app's Tauri project built for Android (`.github/workflows/android.yml`),
one APK for 64-bit ARM (walkdir 3 does not build for 32-bit Android yet). The Android Studio project in
`crates/fg-desktop/gen/android` isn't kept in git: the workflow makes it with
`tauri android init`, then `scripts/android-prepare.py` adds media access, plain HTTP to
the app's own server on `127.0.0.1` only, room for the system bars, and the "Open with",
"Edit with" and Share intent filters for photos and videos (the files it copies
are in `crates/fg-desktop/android/`). Pull requests build a test APK signed with a
throwaway key, attached to the workflow run.

To build one yourself, with the Android SDK and NDK installed (`ANDROID_HOME`, `NDK_HOME`)
and Java 17:

```sh
rustup target add aarch64-linux-android
cd web && npm ci && npm run build && cd ../crates/fg-desktop
npm install --no-save @tauri-apps/cli@2
npm run tauri -- android init --ci && npm run tauri -- icon icons/icon.png
python3 ../../scripts/android-prepare.py
npm run tauri -- android build --apk --target aarch64
```

The server and the AI helper are always built with separate `cargo build -p` commands: built
together, Cargo would merge their features and put the inference engine in the server.
