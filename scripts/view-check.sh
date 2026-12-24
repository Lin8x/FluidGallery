#!/usr/bin/env bash
# "Save this view" check: starts a release server on a throwaway library (a large photo, the same
# one stored sideways, a small one, a hidden one and a video), zooms in by wheel and by pinch, saves the
# view and compares the new photo with what was on screen.
# Usage: ./scripts/view-check.sh [screenshot folder]   (needs cargo, ffmpeg, node, python3 and Chrome)
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:+$(realpath -m "$1")}"
T="$(mktemp -d)"; PORT="${PORT:-8801}"; U="http://127.0.0.1:$PORT"
cleanup() { [[ -n "${PID:-}" ]] && kill "$PID" 2>/dev/null || true; rm -rf "$T"; }
trap cleanup EXIT
mkdir -p "$T/lib"
pic() { ffmpeg -v error -y -f lavfi -i "testsrc2=size=$1:rate=1" -frames:v 1 -q:v 2 "${@:3}" "$2"; }
pic 6000x4000 "$T/lib/big.jpg"
pic 800x600 "$T/lib/small.jpg" -vf hue=h=90
pic 1200x900 "$T/lib/secret.jpg" -vf hue=h=200
pic 4000x3000 "$T/turned.jpg" -vf hue=h=45
ffmpeg -v error -y -f lavfi -i "testsrc2=size=640x360:rate=30:duration=3" -c:v libvpx -b:v 2M "$T/lib/clip.webm"
# Stored sideways with a note to turn it (EXIF orientation 6), as phones do.
python3 - "$T/turned.jpg" "$T/lib/turned.jpg" <<'PY'
import struct, sys
d = open(sys.argv[1], "rb").read()
tiff = b"II*\0" + struct.pack("<IHHHIHHI", 8, 1, 0x0112, 3, 1, 6, 0, 0)
app1 = b"Exif\0\0" + tiff
open(sys.argv[2], "wb").write(d[:2] + b"\xff\xe1" + struct.pack(">H", len(app1) + 2) + app1 + d[2:])
PY
[[ -f web/dist/index.html ]] || (cd web && npm run build)
cargo build --release -q -p fluidgallery-server
./target/release/fluidgallery-server --data "$T/data" --library "$T/lib" --bind "127.0.0.1:$PORT" --scan-minutes 0 >"$T/log" 2>&1 & PID=$!
for _ in $(seq 1 100); do curl -sf "$U/api/status" | grep -q '"scanning":false' && break; sleep 0.2; done
(cd web && FG_URL="$U" node tests/view.mjs "$OUT")
