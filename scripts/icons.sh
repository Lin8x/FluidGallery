#!/usr/bin/env bash
# Exports the app icon and its alternates in every size, format and variant for every platform from
# the layered SVGs in design/icons/, so nothing is resized by hand. What the apps use is written
# where they use it; the rest (iOS, macOS, Windows tiles, stores) goes to the output folder.
# Usage: ./scripts/icons.sh [output folder]   (needs node and Chrome; run `npm ci` in web/ first)
set -euo pipefail
OUT="$(realpath -m "${1:-icons-out}")"
cd "$(dirname "$0")/.."
[[ -d web/node_modules/playwright-core ]] || { echo "icons: run 'npm ci' in web/ first" >&2; exit 2; }
exec node scripts/icons.mjs "$OUT"
