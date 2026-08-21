#!/usr/bin/env bash
set -euo pipefail

MODEL_PATH="${CHESS_MODEL_PATH:-/opt/models/best_model.pth}"
mkdir -p "$(dirname "$MODEL_PATH")"

if [ ! -f "$MODEL_PATH" ] && [ -n "${MODEL_URL:-}" ]; then
  echo "Downloading chess recognition model..."
  curl --fail --location --retry 3 "$MODEL_URL" --output "$MODEL_PATH"
fi

./node_modules/.bin/prisma db push --skip-generate
exec node dist/index.js
