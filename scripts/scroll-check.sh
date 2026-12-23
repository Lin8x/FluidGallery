#!/usr/bin/env bash
# Scrolling check: starts a release server on a throwaway library of 6,000 small photos and
# checks that the app scrolls it smoothly, right to the oldest photo, keeping only what's on
# screen in the page, and that every photo gets its preview.
# Usage: ./scripts/scroll-check.sh   (needs cargo, ffmpeg, curl, node, python3 and Chrome)
set -euo pipefail
cd "$(dirname "$0")/.."
N=6000
T="$(mktemp -d)"; PORT="${PORT:-8799}"; U="http://127.0.0.1:$PORT"
cleanup() { [[ -n "${PID:-}" ]] && kill "$PID" 2>/dev/null || true; rm -rf "$T"; }
trap cleanup EXIT
mkdir -p "$T/lib"
ffmpeg -v error -y -f lavfi -i "testsrc2=size=640x480:rate=1" -frames:v 1 "$T/one.jpg"
python3 - "$T" "$N" <<'EOF'
import os, sys
t, n = sys.argv[1], int(sys.argv[2])
seed = open(f"{t}/one.jpg", "rb").read()
for i in range(n):
    p = f"{t}/lib/IMG_{i:05d}.jpg"
    with open(p, "wb") as f:
        f.write(seed + i.to_bytes(4, "little"))  # its own content, so none are duplicates
    at = 1_760_000_000 - i * 40_000
    os.utime(p, (at, at))
EOF
[[ -f web/dist/index.html ]] || (cd web && npm run build)
cargo build --release -q -p fluidgallery-server
./target/release/fluidgallery-server --data "$T/data" --library "$T/lib" --bind "127.0.0.1:$PORT" --scan-minutes 0 >"$T/log" 2>&1 & PID=$!
for _ in $(seq 1 600); do curl -sf "$U/api/status" | grep -q '"scanning":false' && break; sleep 0.2; done
made=$(find "$T/data/thumbs" -name '*-320.jpg' | wc -l)
[[ "$made" == "$N" ]] || { echo "FAIL $made of $N photos have a preview"; exit 1; }
echo "ok   every photo has a preview"
(cd web && FG_URL="$U" node tests/scroll.mjs)
