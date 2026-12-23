#!/usr/bin/env bash
# Exports the app icon in every size, format and variant for every platform from the layered
# SVGs in design/icons/, so nothing is resized by hand. See design/icons/README.md.
# Usage: ./scripts/icons.sh <icon.svg> [output folder]   (needs node and Chrome; run `npm ci` in web/ first)
set -euo pipefail
[[ $# -ge 1 ]] || { sed -n '4p' "$0" | cut -c3-; exit 2; }
SRC="$(realpath "$1")"; OUT="$(realpath -m "${2:-icons-out}")"
cd "$(dirname "$0")/.."
[[ -d web/node_modules/playwright-core ]] || { echo "icons: run 'npm ci' in web/ first" >&2; exit 2; }
exec node scripts/icons.mjs "$SRC" "$OUT"
