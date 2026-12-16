#!/usr/bin/env bash
set -euo pipefail

MODEL_PATH="${CHESS_MODEL_PATH:-/opt/models/best_model.onnx}"
mkdir -p "$(dirname "$MODEL_PATH")"

DOWNLOAD_URL="${MODEL_URL:-}"
case "$DOWNLOAD_URL" in
  *.pth|*.pth\?*)
    echo "ERROR: MODEL_URL points to a .pth file, but production uses ONNX Runtime (no PyTorch)." >&2
    echo "Run scripts/export_onnx.py locally, upload best_model.onnx and set MODEL_URL to it." >&2
    echo "Skipping model download: board recognition is unavailable, the rest of the API still runs." >&2
    DOWNLOAD_URL=""
    ;;
esac

if [ ! -f "$MODEL_PATH" ] && [ -n "$DOWNLOAD_URL" ]; then
  echo "Downloading chess recognition model..."
  curl --fail --location --retry 3 "$DOWNLOAD_URL" --output "$MODEL_PATH"
fi

./node_modules/.bin/prisma db execute --file prisma/pre-push.sql --schema prisma/schema.prisma
./node_modules/.bin/prisma db push --skip-generate
exec node dist/index.js
