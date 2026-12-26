#!/usr/bin/env bash
# Starts a release server on a throwaway library of generated images and checks the main API calls.
# Usage: ./scripts/smoke-server.sh   (needs cargo, ffmpeg and curl)
set -euo pipefail
cd "$(dirname "$0")/.."
T="$(mktemp -d)"; PORT="${PORT:-8797}"; U="http://127.0.0.1:$PORT"
cleanup() { [[ -n "${PID:-}" ]] && kill "$PID" 2>/dev/null || true; rm -rf "$T"; }
trap cleanup EXIT
mkdir -p "$T/lib/2024"
command -v ffmpeg >/dev/null || { echo "smoke-server: needs ffmpeg to make test images" >&2; exit 2; }
for i in 1 2 3; do ffmpeg -v error -y -f lavfi -i "testsrc2=size=$((320+i*40))x240:rate=1" -frames:v 1 "$T/lib/2024/IMG_$i.jpg"; done
cp "$T/lib/2024/IMG_1.jpg" "$T/lib/2024/IMG_1_copy.jpg"
cargo build --release -q -p fluidgallery-server
./target/release/fluidgallery-server --data "$T/data" --library "$T/lib" --bind "127.0.0.1:$PORT" --scan-minutes 0 >"$T/log" 2>&1 & PID=$!
for _ in $(seq 1 50); do curl -sf "$U/api/status" | grep -q '"scanning":false' && break; sleep 0.2; done
J='-H content-type:application/json'
check() { local name="$1" want="$2" got="$3"; if [[ "$got" == *"$want"* ]]; then echo "ok   $name"; else echo "FAIL $name: wanted '$want' in: ${got:0:200}"; diagnose; exit 1; fi; }
# On a failure, what the servers logged and hold, to see why without rerunning.
diagnose() {
  for l in "$T"/log*; do echo "--- $(basename "$l")"; tail -n 20 "$l"; done
  if [[ -n "${U2:-}" ]]; then
    echo "--- second server"; curl -s "$U2/api/status"; echo; curl -s "$U2/api/items"; echo; curl -s "$U2/api/links"; echo
  fi
}
check status '"items":4' "$(curl -s "$U/api/status")"
check list '"total":4' "$(curl -s "$U/api/items")"
# Only the desktop and Android apps open files by path; a server on the network never does.
check open-path-refused 404 "$(curl -s -o /dev/null -w '%{http_code}' $J -d '{"path":"/etc/hostname"}' "$U/api/open")"
check written-refused 404 "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$U/api/written")"
check shown-refused 404 "$(curl -s -o /dev/null -w '%{http_code}' "$U/api/shown")"
check thumb 200 "$(curl -s -o /dev/null -w '%{http_code}' "$U/api/items/1/thumb")"
check range 206 "$(curl -s -o /dev/null -w '%{http_code}' -r 0-9 "$U/api/items/1/file")"
check duplicates '"duplicates":1' "$(curl -s "$U/api/cleanup")"
check album '"id":1' "$(curl -s $J -d '{"name":"Test","ids":[1,2]}' "$U/api/albums")"
check album-count '"count":2' "$(curl -s "$U/api/albums")"
check trash '"changed":1' "$(curl -s $J -d '{"ids":[3]}' "$U/api/items/trash")"
check trash-view '"total":1' "$(curl -s "$U/api/items?view=trash")"
check restore '"changed":1' "$(curl -s $J -d '{"ids":[3]}' "$U/api/items/restore")"
check set-pin '"ok":true' "$(curl -s -X PUT $J -d '{"pin":"2468"}' "$U/api/lock")"
# Item ids follow the order the folder was read in, which differs between file systems:
# look IMG_2 up by name, as the linked-device checks below expect that file to be hidden.
ID2=$(curl -s "$U/api/items" | python3 -c 'import json,sys; print(next(i["id"] for i in json.load(sys.stdin)["items"] if i["name"] == "IMG_2.jpg"))')
check hide '"changed":1' "$(curl -s -X PATCH $J -d "{\"ids\":[$ID2],\"hidden\":true}" "$U/api/items")"
check hidden-locked 403 "$(curl -s -o /dev/null -w '%{http_code}' "$U/api/items?view=hidden")"
check hidden-thumb-locked 403 "$(curl -s -o /dev/null -w '%{http_code}' "$U/api/items/$ID2/thumb")"
check unlock '"ok":true' "$(curl -s -c "$T/jar" $J -d '{"pin":"2468"}' "$U/api/lock/unlock")"
check hidden-open '"total":1' "$(curl -s -b "$T/jar" "$U/api/items?view=hidden")"
BK=$(curl -s -b "$T/jar" $J -d "{\"path\":\"$T/bk\",\"passphrase\":\"smoke test phrase\"}" "$U/api/backups")
check backup-add '"keySaved":true' "$BK"
BID=$(echo "$BK" | sed 's/.*"id":"\([0-9a-f]*\)".*/\1/')
check backup-key-hidden '{}' "$(curl -s "$U/api/settings" | grep -o 'backup_' || echo '{}')"
check backup-run '"started":true' "$(curl -s -X POST "$U/api/backups/$BID/run")"
for _ in $(seq 1 50); do curl -s "$U/api/backups" | grep -q '"running":false' && break; sleep 0.2; done
check backup-done '"items":4' "$(curl -s "$U/api/backups")"
check backup-encrypted 'none' "$(grep -rl IMG_ "$T/bk" || echo none)"
check snapshots '"items":4' "$(curl -s "$U/api/backups/$BID/snapshots")"
# A second server linked to the first: changes and files move both ways.
PORT2=$((PORT + 1)); U2="http://127.0.0.1:$PORT2"
mkdir -p "$T/lib2"; cp "$T/lib/2024/IMG_2.jpg" "$T/lib2/same.jpg"
./target/release/fluidgallery-server --data "$T/data2" --library "$T/lib2" --bind "127.0.0.1:$PORT2" --scan-minutes 0 >"$T/log2" 2>&1 & PID2=$!
trap 'kill $PID2 2>/dev/null; cleanup' EXIT
for _ in $(seq 1 50); do curl -sf "$U2/api/status" | grep -q '"scanning":false' && break; sleep 0.2; done
CODE=$(curl -s -b "$T/jar" -X POST "$U/api/links/invite" | sed 's/.*"code":"\([A-Z0-9-]*\)".*/\1/')
check link-join '"dials":true' "$(curl -s $J -d "{\"url\":\"$U\",\"code\":\"$CODE\"}" "$U2/api/links/join")"
check link-code-once 404 "$(curl -s -o /dev/null -w '%{http_code}' $J -d '{"id":"ab","name":"x","box":"00"}' "$U/api/link/pair")"
PEER=$(curl -s "$U2/api/links" | sed 's/.*"peers":\[{[^]]*"id":"\([0-9a-f]*\)".*/\1/')
P1=$(curl -s "$U/api/links" | sed 's/.*"peers":\[{[^]]*"id":"\([0-9a-f]*\)".*/\1/')
check fav-before '"changed":1' "$(curl -s -X PATCH $J -d '{"ids":[1],"fav":true}' "$U/api/items")"
curl -s -b "$T/jar" -X PATCH $J -d '{"send":true}' "$U/api/links/$P1" >/dev/null
curl -s -X PATCH $J -d '{"save":true}' "$U2/api/links/$PEER" >/dev/null
check link-sync '"filesSaved":' "$(curl -s -X POST "$U2/api/links/$PEER/sync")"
for _ in $(seq 1 50); do curl -sf "$U2/api/status" | grep -q '"scanning":false' && break; sleep 0.2; done
sleep 1
# IMG_1 and IMG_3 arrive (the copy of IMG_1 once); same.jpg is IMG_2, which is hidden on the first.
check link-files '"items":2' "$(curl -s "$U2/api/status" | grep -o '"items":[0-9]*')"
# The hidden flag is applied when the copied file is matched after its scan; give a slow
# machine a moment.
for _ in $(seq 1 50); do curl -s "$U2/api/items?view=hidden" | grep -q '"total":1' && break; sleep 0.2; done
check link-hidden '"total":1' "$(curl -s "$U2/api/items?view=hidden")"
check link-fav '"total":1' "$(curl -s "$U2/api/items?view=favorites")"
check link-forged 403 "$(curl -s -o /dev/null -w '%{http_code}' $J -d "{\"id\":\"$PEER\",\"box\":\"00\"}" "$U/api/link/sync")"
check csp "content-security-policy" "$(curl -sI "$U/" | tr 'A-Z' 'a-z')"
check spa-fallback '<!doctype html>' "$(curl -s "$U/albums/1" | tr 'A-Z' 'a-z')"
echo "all good"
