#!/usr/bin/env bash
# Build the site and serve it locally (default: http://localhost:8000/).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PORT:-8000}"

"$ROOT/scripts/build-site.sh"
echo "Serving http://localhost:$PORT/  (Ctrl+C to stop)"
exec python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$ROOT/_site"
