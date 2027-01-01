#!/usr/bin/env bash
# =============================================================================
# Laravel Forge Zero-Downtime Atomic Release & Rollback Script
# Project: Nazzem Spatial Engine v3.1 (mykholy/fair-map-3d)
#
# Usage:
#   Standard deploy (fetches $FORGE_SITE_BRANCH, stages release, validates, swaps symlink):
#     bash deploy/forge-deploy.sh
#   Local-tree deploy without git pull (e.g. CI / pre-checked-out revision):
#     SKIP_GIT_SYNC=1 bash deploy/forge-deploy.sh
#   Instant rollback (NEVER checks out or pulls $FORGE_SITE_BRANCH!):
#     bash deploy/forge-deploy.sh --rollback               # rolls back to previous retained release
#     bash deploy/forge-deploy.sh --rollback <sha_or_dir>  # rolls back to retained release or git commit (e.g. 5308780)
# =============================================================================
set -euo pipefail

SITE_DIR="${FORGE_SITE_PATH:-$(pwd)}"
RELEASES_DIR="${RELEASES_DIR:-$SITE_DIR/releases}"
PUBLIC_LINK="${PUBLIC_LINK:-$SITE_DIR/public_dist}"
KEEP_RELEASES="${KEEP_RELEASES:-5}"

cd "$SITE_DIR"
mkdir -p "$RELEASES_DIR"

validate_bundle() {
  local dir="$1"
  test -f "$dir/index.html"
  test -f "$dir/styles.css"
  test -f "$dir/health.json"
  test -d "$dir/src"
  test -d "$dir/vendor"
  test -d "$dir/data"
  # Ensure either v3 FairMapEngine.js or legacy v2 app.js entry exists
  if [ ! -f "$dir/src/FairMapEngine.js" ] && [ ! -f "$dir/src/app.js" ]; then
    echo "ERROR: Staged bundle in $dir is missing src/FairMapEngine.js and src/app.js" >&2
    return 1
  fi
  # Guarantee zero internal/private file exposure
  test ! -e "$dir/package.json"
  test ! -e "$dir/server.mjs"
  test ! -e "$dir/.env"
  test ! -e "$dir/.git"
}

atomic_activate_release() {
  local target_dir="$1"
  local expected_sha="$2"

  echo "==> Validating staged bundle before live switch ($target_dir)..."
  validate_bundle "$target_dir"

  # Migrate legacy non-symlink public_dist directory safely without deleting it first
  if [ -d "$PUBLIC_LINK" ] && [ ! -L "$PUBLIC_LINK" ]; then
    local legacy_backup="$RELEASES_DIR/legacy-$(date -u +%Y%m%d%H%M%S)"
    mv "$PUBLIC_LINK" "$legacy_backup"
  fi

  local tmp_link="${PUBLIC_LINK}.next.$$"
  ln -sfn "$target_dir" "$tmp_link"
  mv -Tf "$tmp_link" "$PUBLIC_LINK"

  # Post-switch integrity & commit SHA verification
  test -L "$PUBLIC_LINK"
  grep -q "\"commit\": \"${expected_sha}\"" "$PUBLIC_LINK/health.json"

  if [ -n "${HEALTHCHECK_URL:-}" ]; then
    echo "==> Verifying live HTTP health endpoint ($HEALTHCHECK_URL)..."
    local hc_body
    hc_body="$(curl -fsS --max-time 5 "$HEALTHCHECK_URL")"
    echo "$hc_body" | grep -q "$expected_sha"
  fi
}

prune_old_releases() {
  local current_real
  current_real="$(readlink -f "$PUBLIC_LINK" || true)"
  local count=0
  while IFS= read -r rel; do
    [ -z "$rel" ] && continue
    count=$((count + 1))
    if [ "$count" -gt "$KEEP_RELEASES" ] && [ "$rel" != "$current_real" ]; then
      rm -rf "$rel"
    fi
  done < <(ls -1dt "$RELEASES_DIR"/* 2>/dev/null || true)
}

# -----------------------------------------------------------------------------
# ROLLBACK MODE (`--rollback [release_or_git_sha]`) — Finding #24
# Never checks out or pulls $FORGE_SITE_BRANCH, and works even for legacy commits
# like 5308780 that predate deploy/forge-deploy.sh!
# -----------------------------------------------------------------------------
if [ "${1:-}" = "--rollback" ]; then
  TARGET_SPEC="${2:-}"
  CURRENT_REAL="$(readlink -f "$PUBLIC_LINK" 2>/dev/null || true)"
  SELECTED_DIR=""
  SELECTED_SHA=""

  if [ -z "$TARGET_SPEC" ]; then
    # Pick the most recent retained release that is NOT the currently active one
    while IFS= read -r candidate; do
      [ -z "$candidate" ] && continue
      if [ "$candidate" != "$CURRENT_REAL" ] && [ -f "$candidate/health.json" ]; then
        SELECTED_DIR="$candidate"
        break
      fi
    done < <(ls -1dt "$RELEASES_DIR"/* 2>/dev/null || true)
    if [ -z "$SELECTED_DIR" ]; then
      echo "ERROR: No previous retained release found in $RELEASES_DIR" >&2
      exit 1
    fi
    SELECTED_SHA="$(sed -n 's/.*"commit": "\([^"]*\)".*/\1/p' "$SELECTED_DIR/health.json" | head -n 1)"
  elif [ -d "$RELEASES_DIR/$TARGET_SPEC" ]; then
    SELECTED_DIR="$RELEASES_DIR/$TARGET_SPEC"
    SELECTED_SHA="$(sed -n 's/.*"commit": "\([^"]*\)".*/\1/p' "$SELECTED_DIR/health.json" | head -n 1)"
  else
    # Check if a retained release matches the requested SHA suffix
    MATCHED_REL="$(ls -1dt "$RELEASES_DIR"/*-"$TARGET_SPEC"* 2>/dev/null | head -n 1 || true)"
    if [ -n "$MATCHED_REL" ] && [ -f "$MATCHED_REL/health.json" ]; then
      SELECTED_DIR="$MATCHED_REL"
      SELECTED_SHA="$(sed -n 's/.*"commit": "\([^"]*\)".*/\1/p' "$SELECTED_DIR/health.json" | head -n 1)"
    else
      # Extract public assets directly from Git object store via `git archive` without branch checkout/pull!
      RESOLVED_FULL="$(git rev-parse --verify "${TARGET_SPEC}^{commit}")"
      SELECTED_SHA="$(git rev-parse --short "$RESOLVED_FULL")"
      STAMP="$(date -u +%Y%m%d%H%M%S)"
      SELECTED_DIR="$RELEASES_DIR/${STAMP}-rollback-${SELECTED_SHA}"
      mkdir -p "$SELECTED_DIR"

      EXISTING_PATHS=()
      for p in index.html styles.css sw.js src vendor data; do
        if git cat-file -e "${RESOLVED_FULL}:${p}" 2>/dev/null; then
          EXISTING_PATHS+=("$p")
        fi
      done
      git archive "$RESOLVED_FULL" "${EXISTING_PATHS[@]}" | tar -x -C "$SELECTED_DIR"

      cat > "$SELECTED_DIR/health.json" <<EOF
{
  "status": "ok",
  "engine": "nazzem-spatial-engine",
  "version": "rollback",
  "commit": "${SELECTED_SHA}",
  "deployedAt": "$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
}
EOF
    fi
  fi

  atomic_activate_release "$SELECTED_DIR" "$SELECTED_SHA"
  echo "✅ Rolled back live symlink $PUBLIC_LINK -> $SELECTED_DIR (commit ${SELECTED_SHA})"
  exit 0
fi

# -----------------------------------------------------------------------------
# STANDARD ATOMIC RELEASE MODE — Finding #23
# -----------------------------------------------------------------------------
if [ "${SKIP_GIT_SYNC:-0}" != "1" ]; then
  BRANCH="${FORGE_SITE_BRANCH:-main}"
  echo "==> [1/4] Fetching latest code from origin/${BRANCH}..."
  git fetch origin
  git checkout "$BRANCH"
  git pull --ff-only origin "$BRANCH"
else
  echo "==> [1/4] Using current working tree (SKIP_GIT_SYNC=1)..."
fi

COMMIT_SHA="$(git rev-parse --short HEAD)"
STAMP="$(date -u +%Y%m%d%H%M%S)"
RELEASE_DIR="$RELEASES_DIR/${STAMP}-${COMMIT_SHA}"

echo "==> [2/4] Staging isolated release $RELEASE_DIR..."
mkdir -p "$RELEASE_DIR"
cp -a index.html styles.css sw.js "$RELEASE_DIR/"
cp -a src vendor data "$RELEASE_DIR/"

cat > "$RELEASE_DIR/health.json" <<EOF
{
  "status": "ok",
  "engine": "nazzem-spatial-engine",
  "version": "3.1.0",
  "commit": "${COMMIT_SHA}",
  "deployedAt": "$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
}
EOF

echo "==> [3/4] Validating bundle & atomically switching $PUBLIC_LINK..."
atomic_activate_release "$RELEASE_DIR" "$COMMIT_SHA"

echo "==> [4/4] Retaining last ${KEEP_RELEASES} releases for instant rollback..."
prune_old_releases

echo "✅ Nazzem Spatial Engine v3.1 (${COMMIT_SHA}) deployed atomically to $PUBLIC_LINK -> $RELEASE_DIR"
