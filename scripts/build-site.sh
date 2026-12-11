#!/usr/bin/env bash
# Assemble the static site into _site/:
#   _site/index.html, _site/style/   <- the project landing page (repo root)
#   _site/checklist/                 <- the interactive checklist (Vite build of ./checklist)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$ROOT/_site"

rm -rf "$OUT"
mkdir -p "$OUT"
cp "$ROOT/index.html" "$OUT/"
cp -R "$ROOT/style" "$OUT/style"
touch "$OUT/.nojekyll"

cd "$ROOT/checklist"
if [ "${CI:-}" = "true" ] || [ ! -d node_modules ]; then
  npm ci --no-audit --no-fund
fi
npm run build
cp -R "$ROOT/checklist/dist" "$OUT/checklist"

echo "Site assembled in $OUT"
