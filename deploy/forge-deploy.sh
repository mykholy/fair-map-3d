#!/usr/bin/env bash
# =============================================================================
# Laravel Forge Zero-Downtime Public Asset Deployment Script
# Project: Nazzem Spatial Engine v3.0 (mykholy/fair-map-3d)
# =============================================================================
set -euo pipefail

SITE_DIR="${FORGE_SITE_PATH:-$(pwd)}"
cd "$SITE_DIR"

echo "==> [1/4] Fetching latest code from origin/${FORGE_SITE_BRANCH:-main}..."
git fetch origin
git checkout "${FORGE_SITE_BRANCH:-main}"
git pull --ff-only origin "${FORGE_SITE_BRANCH:-main}"

echo "==> [2/4] Assembling isolated public_dist/ directory (zero internal file exposure)..."
STAGE_DIR="$SITE_DIR/.public_dist_next"
rm -rf "$STAGE_DIR"
mkdir -p "$STAGE_DIR"

cp -a index.html styles.css sw.js "$STAGE_DIR/"
cp -a src vendor data "$STAGE_DIR/"

# Stamp release commit into health manifest for instant post-deploy verification
COMMIT_SHA="$(git rev-parse --short HEAD)"
cat > "$STAGE_DIR/health.json" <<EOF
{
  "status": "ok",
  "engine": "nazzem-spatial-engine",
  "version": "3.0.0",
  "commit": "${COMMIT_SHA}",
  "deployedAt": "$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
}
EOF

echo "==> [3/4] Atomically swapping public_dist/..."
rm -rf "$SITE_DIR/public_dist_prev"
if [ -d "$SITE_DIR/public_dist" ]; then
  mv "$SITE_DIR/public_dist" "$SITE_DIR/public_dist_prev"
fi
mv "$STAGE_DIR" "$SITE_DIR/public_dist"
rm -rf "$SITE_DIR/public_dist_prev"

echo "==> [4/4] Verifying public bundle integrity..."
test -f "$SITE_DIR/public_dist/index.html"
test -f "$SITE_DIR/public_dist/src/FairMapEngine.js"
test ! -f "$SITE_DIR/public_dist/package.json"
echo "✅ Nazzem Spatial Engine v3.0 (${COMMIT_SHA}) deployed cleanly to $SITE_DIR/public_dist"
