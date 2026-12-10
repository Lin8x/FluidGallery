# Releasing

1. Update `VERSION`, `version` in the root `Cargo.toml`, and add the version's section to
   `CHANGELOG.md` (its text becomes the release notes). Commit.
2. Tag and push: `git tag -s v0.1.0 -m "FluidGallery 0.1.0" && git push origin main v0.1.0`.
3. The **Release** workflow builds the server downloads (Linux x86_64 and arm64 as static
   binaries, Windows x86_64), the desktop apps (`.deb`, AppImage, Windows installer, each
   with the AI helper) and puts them all on a **draft** release.
4. When it's done, run `scripts/release-sign.sh v0.1.0`. It writes `SHA256SUMS`, signs it
   with the release signing key (`SHA256SUMS.asc`), uploads both and publishes the release.
   - The first time, it makes the key, backs it up to `~/Lin8x-signing-backup/fluidgallery/`,
     writes the public half to `docs/release-signing-key.asc` and stops: commit and push that
     file, then run the script again.
   - The key's passphrase is read from `~/.config/lin8x/signing-passphrase` (or
     `LIN8X_SIGNING_PASSPHRASE`) and only handed to gpg on a file descriptor.
5. Publishing starts the **Docker** workflow: it checks the release's Linux files against
   the signed `SHA256SUMS` (with the key from the default branch) and pushes
   `ghcr.io/lin8x/fluidgallery` with the version, `major.minor` and `latest` tags. The first
   time, make the package public in GitHub's package settings so `docker pull` works without
   signing in.

The server and the AI helper are always built with separate `cargo build -p` commands: built
together, Cargo would merge their features and put the inference engine in the server.
