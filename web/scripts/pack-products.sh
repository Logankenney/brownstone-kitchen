#!/usr/bin/env bash
# Packs the PNGs written by product-render.py into web/src/assets/products/<slug>.webp (what the site loads).
# Run: scripts/pack-products.sh RENDER_DIR
set -euo pipefail
src="${1:?render folder}"; out="$(dirname "$0")/../src/assets/products"; mkdir -p "$out"
for f in "$src"/*.png; do
  ffmpeg -loglevel error -y -i "$f" -c:v libwebp -quality 80 "$out/$(basename "${f%.png}").webp"
done
ls -la "$out"
