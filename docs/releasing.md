# Releasing

**Once:** run `bash scripts/release-setup.sh`. It makes the release signing key (backed up
to `~/Lin8x-signing-backup/fluidgallery/`), commits its public half as
`docs/release-signing-key.asc`, and stores the key and its passphrase as the
repository's `RELEASE_SIGNING_KEY` and `RELEASE_SIGNING_PASSPHRASE` Actions secrets. The
passphrase is read from `~/.config/lin8x/signing-passphrase` (or
`LIN8X_SIGNING_PASSPHRASE`) and only handed to gpg and gh on stdin or a file descriptor.

**Each release:**

1. Update `VERSION`, `version` in the root `Cargo.toml`, and add the version's section to
   `CHANGELOG.md` (its text becomes the release notes). Commit and push.
2. Tag and push: `git tag -s v0.2.0 -m "FluidGallery 0.2.0" && git push origin v0.2.0`.

That's all. The **Release** workflow builds the server downloads (Linux x86_64 and arm64 as
static binaries, Windows x86_64) and the desktop apps (`.deb`, AppImage, Windows installer,
each with the AI helper), writes and signs `SHA256SUMS`, publishes the release, and builds
and pushes `ghcr.io/lin8x/fluidgallery` (amd64 and arm64) from the release's own files.
To redo a release, run the workflow by hand with its tag.

The first time an image is pushed, make the package public in GitHub's package settings so
`docker pull` works without signing in.

The server and the AI helper are always built with separate `cargo build -p` commands: built
together, Cargo would merge their features and put the inference engine in the server.
