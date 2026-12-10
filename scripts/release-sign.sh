#!/usr/bin/env bash
# Signs and publishes a draft release made by the Release workflow.
#
#   scripts/release-sign.sh v0.1.0
#
# 1. Makes the FluidGallery release signing key the first time (GnuPG, Ed25519), backs it
#    up to ~/Lin8x-signing-backup/fluidgallery/ and writes the public half to
#    docs/release-signing-key.asc. If that file is new or changed, the script stops so you
#    can commit and push it first; run it again afterwards.
# 2. Downloads the draft's files, writes SHA256SUMS, signs it (SHA256SUMS.asc) and uploads
#    both plus the public key.
# 3. Publishes the release, which starts the Docker image build.
#
# The key's passphrase comes from LIN8X_SIGNING_PASSPHRASE or
# ~/.config/lin8x/signing-passphrase and is only ever handed to gpg on a file descriptor.
# Needs gpg, gh (signed in), sha256sum.
set -euo pipefail

tag=${1:?usage: scripts/release-sign.sh vX.Y.Z}
repo=${FG_REPO:-Lin8x/FluidGallery}
uid="FluidGallery release signing <lin8x.github@gmail.com>"
pass_file="$HOME/.config/lin8x/signing-passphrase"
backup="$HOME/Lin8x-signing-backup/fluidgallery"
root=$(cd "$(dirname "$0")/.." && pwd)
pub="$root/docs/release-signing-key.asc"

for t in gpg gh sha256sum; do
  command -v "$t" > /dev/null || { echo "Please install $t first." >&2; exit 1; }
done
if [[ -z "${LIN8X_SIGNING_PASSPHRASE:-}" && ! -r "$pass_file" ]]; then
  echo "No signing passphrase found. Put it in $pass_file (chmod 600) or set LIN8X_SIGNING_PASSPHRASE." >&2
  exit 1
fi

# gpg with the passphrase on fd 3. printf is a shell builtin, so the passphrase never
# appears in a process list.
pass() {
  if [[ -n "${LIN8X_SIGNING_PASSPHRASE:-}" ]]; then printf '%s\n' "$LIN8X_SIGNING_PASSPHRASE"; else cat "$pass_file"; fi
}
gpgp() { gpg --batch --pinentry-mode loopback --passphrase-fd 3 "$@" 3< <(pass); }

# 1. The key.
if ! gpg --list-secret-keys "=$uid" > /dev/null 2>&1; then
  echo "Making the FluidGallery release signing key…"
  gpgp --quick-gen-key "$uid" ed25519 sign never
  mkdir -p "$backup"
  chmod 700 "$backup"
  # The secret key stays encrypted with the passphrase in this export.
  gpgp --armor --export-secret-keys "=$uid" > "$backup/release-signing-secret.asc"
  gpg --armor --export "=$uid" > "$backup/release-signing-public.asc"
  chmod 600 "$backup"/*.asc
  echo "Backed up to $backup"
fi
fpr=$(gpg --with-colons --list-secret-keys "=$uid" | awk -F: '/^fpr:/{print $10; exit}')
new_pub=$(gpg --armor --export "$fpr")
if [[ ! -f "$pub" ]] || ! diff -q <(printf '%s\n' "$new_pub") "$pub" > /dev/null; then
  printf '%s\n' "$new_pub" > "$pub"
  echo
  echo "Wrote the public key to docs/release-signing-key.asc (fingerprint $fpr)."
  echo "Commit and push it, then run this script again to sign and publish $tag."
  exit 0
fi

# 2. Checksums and signature.
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
echo "Downloading the files of $tag…"
gh release download "$tag" -R "$repo" -D "$work"
cd "$work"
rm -f SHA256SUMS SHA256SUMS.asc fluidgallery-release-key.asc
sha256sum -- * > SHA256SUMS
gpgp --armor --local-user "$fpr" --detach-sign --output SHA256SUMS.asc SHA256SUMS
gpg --batch --verify SHA256SUMS.asc SHA256SUMS 2> /dev/null
cp "$pub" fluidgallery-release-key.asc
cat SHA256SUMS
gh release upload "$tag" -R "$repo" --clobber SHA256SUMS SHA256SUMS.asc fluidgallery-release-key.asc

# 3. Publish.
gh release edit "$tag" -R "$repo" --draft=false
echo
echo "Published $tag: https://github.com/$repo/releases/tag/$tag"
echo "The Docker image is being built: https://github.com/$repo/actions/workflows/docker.yml"
