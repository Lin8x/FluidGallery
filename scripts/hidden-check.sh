#!/usr/bin/env bash
# Hidden check: starts a release server on a throwaway library, hides a photo and a video in the
# app, sets up encryption with a long PIN, and checks that the files are gone for other apps while
# FluidGallery still shows and plays them; then a password instead, and the recovery key.
# Usage: ./scripts/hidden-check.sh [screenshot folder]   (needs cargo, ffmpeg, node and Chrome)
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:+$(realpath -m "$1")}"
T="$(mktemp -d)"; PORT="${PORT:-8803}"; U="http://127.0.0.1:$PORT"
cleanup() { [[ -n "${PID:-}" ]] && kill "$PID" 2>/dev/null || true; rm -rf "$T"; }
trap cleanup EXIT
mkdir -p "$T/lib"
for i in 1 2 3; do ffmpeg -v error -y -f lavfi -i "testsrc2=size=1200x900:rate=1" -frames:v 1 -q:v 2 -vf "hue=h=$((i * 70))" "$T/lib/photo$i.jpg"; done
ffmpeg -v error -y -f lavfi -i "testsrc2=size=640x360:rate=30:duration=8" -c:v libvpx -b:v 2M "$T/lib/clip.webm"
[[ -f web/dist/index.html ]] || (cd web && npm run build)
cargo build --release -q -p fluidgallery-server
./target/release/fluidgallery-server --data "$T/data" --library "$T/lib" --bind "127.0.0.1:$PORT" --scan-minutes 0 >"$T/log" 2>&1 & PID=$!
for _ in $(seq 1 100); do curl -sf "$U/api/status" | grep -q '"scanning":false' && break; sleep 0.2; done
(cd web && FG_URL="$U" FG_LIB="$T/lib" node tests/hidden.mjs "$OUT")
