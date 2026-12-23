#!/usr/bin/env bash
# Layout check: starts a release server on a throwaway library of generated photos and opens the
# app at every window shape (narrow-tall, medium, wide, very wide, short-wide, very short, and a
# desktop window dragged narrow), then drags it from full size to phone size and back. Then checks
# the app icon picker and takes pictures of every icon at its real sizes.
# Screenshots land in layout-shots/ (or the folder given).
# Usage: ./scripts/layout-check.sh [screenshot folder]   (needs cargo, ffmpeg, node and Chrome)
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="$(realpath -m "${1:-layout-shots}")"
T="$(mktemp -d)"; PORT="${PORT:-8797}"; U="http://127.0.0.1:$PORT"
cleanup() { [[ -n "${PID:-}" ]] && kill "$PID" 2>/dev/null || true; rm -rf "$T"; }
trap cleanup EXIT
mkdir -p "$T/lib"
for i in $(seq 1 48); do
  ffmpeg -v error -y -f lavfi -i "testsrc2=size=$((400 + (i % 5) * 60))x$((300 + (i % 3) * 80)):rate=1" -frames:v 1 -vf "hue=h=$((i * 23))" "$T/lib/IMG_$i.jpg"
  touch -d "$((2016 + i % 9))-$(printf %02d $(((i % 12) + 1)))-$(((i % 27) + 1)) 12:00" "$T/lib/IMG_$i.jpg"
done
[[ -f web/dist/index.html ]] || (cd web && npm run build)
cargo build --release -q -p fluidgallery-server
./target/release/fluidgallery-server --data "$T/data" --library "$T/lib" --bind "127.0.0.1:$PORT" --scan-minutes 0 >"$T/log" 2>&1 & PID=$!
for _ in $(seq 1 100); do curl -sf "$U/api/status" | grep -q '"scanning":false' && break; sleep 0.2; done
(cd web && FG_URL="$U" node tests/layout.mjs "$OUT" && FG_URL="$U" node tests/icons.mjs "$OUT")
