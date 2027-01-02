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
STORAGE_DIR="${NAZZEM_STORAGE_DIR:-$SITE_DIR/storage}"
KEEP_RELEASES="${KEEP_RELEASES:-5}"
HEALTHCHECK_RETRIES="${HEALTHCHECK_RETRIES:-10}"
HEALTHCHECK_INTERVAL_SEC="${HEALTHCHECK_INTERVAL_SEC:-0.5}"

cd "$SITE_DIR"
mkdir -p "$RELEASES_DIR" "$STORAGE_DIR/published" "$STORAGE_DIR/audit" "$STORAGE_DIR/locks"

validate_bundle() {
  local dir="$1"
  local expected_sha="${2:-}"
  test -f "$dir/index.html"
  test -f "$dir/styles.css"
  test -f "$dir/health.json"
  test -d "$dir/src"
  test -d "$dir/vendor"
  test -d "$dir/data"
  if [ -n "$expected_sha" ]; then
    grep -q "\"commit\": \"${expected_sha}\"" "$dir/health.json"
  fi
  # Ensure either v3 FairMapEngine.js or legacy v2 app.js entry exists
  if [ ! -f "$dir/src/FairMapEngine.js" ] && [ ! -f "$dir/src/app.js" ]; then
    echo "ERROR: Staged bundle in $dir is missing src/FairMapEngine.js and src/app.js" >&2
    return 1
  fi
  # Guarantee zero internal/private file or persistent storage exposure inside public bundle
  test ! -e "$dir/package.json"
  test ! -e "$dir/server.mjs"
  test ! -e "$dir/.env"
  test ! -e "$dir/.git"
  test ! -e "$dir/storage"
}

restart_supervised_backend() {
  local target_sha="$1"
  if [ -n "${BACKEND_RESTART_CMD:-}" ]; then
    echo "==> Activating supervised backend via BACKEND_RESTART_CMD (commit=${target_sha})..."
    COMMIT_SHA="$target_sha" eval "$BACKEND_RESTART_CMD"
  elif [ -n "${PM2_APP_NAME:-}" ] && command -v pm2 >/dev/null 2>&1; then
    echo "==> Reloading PM2 backend process '$PM2_APP_NAME' (commit=${target_sha})..."
    COMMIT_SHA="$target_sha" pm2 restart "$PM2_APP_NAME" --update-env
  elif [ -n "${FORGE_SUPERVISOR_PROG:-}" ] && command -v supervisorctl >/dev/null 2>&1; then
    echo "==> Restarting Forge Supervisor daemon '$FORGE_SUPERVISOR_PROG' (commit=${target_sha})..."
    supervisorctl restart "$FORGE_SUPERVISOR_PROG"
  fi
}

poll_health_endpoint() {
  local url="$1"
  local expected_sha="$2"
  local attempt=1
  local hc_body=""
  while [ "$attempt" -le "$HEALTHCHECK_RETRIES" ]; do
    if hc_body="$(curl -fsS --max-time 5 "$url" 2>/dev/null)" && echo "$hc_body" | grep -q "$expected_sha"; then
      return 0
    fi
    if [ "$attempt" -lt "$HEALTHCHECK_RETRIES" ]; then
      sleep "$HEALTHCHECK_INTERVAL_SEC"
    fi
    attempt=$((attempt + 1))
  done
  echo "ERROR: Health verification failed at $url (expected SHA: $expected_sha). Last response: ${hc_body:-<unreachable>}" >&2
  return 1
}

atomic_activate_release() {
  local target_dir="$1"
  local expected_sha="$2"
  local mode="${3:-deploy}"

  echo "==> Validating staged bundle before live switch ($target_dir)..."
  validate_bundle "$target_dir" "$expected_sha"

  # Capture currently active release & backend SHA BEFORE switching so failure can roll back automatically
  local prev_target=""
  if [ -L "$PUBLIC_LINK" ]; then
    prev_target="$(readlink -f "$PUBLIC_LINK" 2>/dev/null || true)"
  fi
  local had_prev_sha_file=0
  local prev_backend_sha=""
  if [ -f "$SITE_DIR/.release-sha" ]; then
    had_prev_sha_file=1
    prev_backend_sha="$(cat "$SITE_DIR/.release-sha" 2>/dev/null || true)"
  fi

  # Migrate legacy non-symlink public_dist directory safely without deleting it first
  if [ -d "$PUBLIC_LINK" ] && [ ! -L "$PUBLIC_LINK" ]; then
    local legacy_backup="$RELEASES_DIR/legacy-$(date -u +%Y%m%d%H%M%S)"
    mv "$PUBLIC_LINK" "$legacy_backup"
    prev_target="$legacy_backup"
  fi

  restore_previous_on_failure() {
    echo "⚠️ Activation verification failed for ${expected_sha}; automatically restoring previous release..." >&2
    if [ -n "$prev_target" ] && [ -d "$prev_target" ]; then
      local rb_link="${PUBLIC_LINK}.rollback.$$"
      ln -sfn "$prev_target" "$rb_link"
      mv -Tf "$rb_link" "$PUBLIC_LINK"
      echo "↩️ Restored $PUBLIC_LINK -> $prev_target" >&2
      if [ "$mode" = "deploy" ] && [ "$target_dir" != "$prev_target" ] && [ -d "$target_dir" ]; then
        mv "$target_dir" "${target_dir}.failed" 2>/dev/null || true
      fi
    fi
    if [ "$mode" != "static-rollback" ]; then
      if [ "$had_prev_sha_file" -eq 1 ]; then
        printf '%s\n' "$prev_backend_sha" > "$SITE_DIR/.release-sha"
      else
        rm -f "$SITE_DIR/.release-sha"
      fi
      restart_supervised_backend "${prev_backend_sha:-unknown}" || true
    fi
  }

  local tmp_link="${PUBLIC_LINK}.next.$$"
  ln -sfn "$target_dir" "$tmp_link"
  mv -Tf "$tmp_link" "$PUBLIC_LINK"

  # Coordinate supervised backend activation BEFORE live backend health verification (Finding #83)
  if [ "$mode" != "static-rollback" ] || [ "${SYNC_BACKEND_ON_ROLLBACK:-0}" = "1" ]; then
    printf '%s\n' "$expected_sha" > "$SITE_DIR/.release-sha"
    if ! restart_supervised_backend "$expected_sha"; then
      restore_previous_on_failure
      return 1
    fi
  fi

  # Post-switch integrity & commit SHA verification (automatically restores previous release on failure, Finding #53)
  if [ ! -L "$PUBLIC_LINK" ] || ! grep -q "\"commit\": \"${expected_sha}\"" "$PUBLIC_LINK/health.json"; then
    restore_previous_on_failure
    return 1
  fi

  if [ -n "${HEALTHCHECK_URL:-}" ]; then
    echo "==> Verifying live HTTP health endpoint ($HEALTHCHECK_URL)..."
    if ! poll_health_endpoint "$HEALTHCHECK_URL" "$expected_sha"; then
      restore_previous_on_failure
      return 1
    fi
  fi

  if [ -n "${BACKEND_HEALTHCHECK_URL:-}" ] && [ "$mode" != "static-rollback" ]; then
    echo "==> Verifying coordinated backend health endpoint ($BACKEND_HEALTHCHECK_URL)..."
    if ! poll_health_endpoint "$BACKEND_HEALTHCHECK_URL" "$expected_sha"; then
      restore_previous_on_failure
      return 1
    fi
  fi
}

prune_old_releases() {
  local current_real
  current_real="$(readlink -f "$PUBLIC_LINK" || true)"
  rm -rf "$RELEASES_DIR"/*.failed 2>/dev/null || true
  local count=0
  while IFS= read -r rel; do
    [ -z "$rel" ] && continue
    case "$rel" in *.failed) continue ;; esac
    count=$((count + 1))
    if [ "$count" -gt "$KEEP_RELEASES" ] && [ "$rel" != "$current_real" ]; then
      rm -rf "$rel"
    fi
  done < <(ls -1dt "$RELEASES_DIR"/* 2>/dev/null || true)
}

# -----------------------------------------------------------------------------
# ROLLBACK MODE (`--rollback [release_or_git_sha]`)
# Never checks out or pulls $FORGE_SITE_BRANCH, and works even for legacy commits
# like 5308780 that predate deploy/forge-deploy.sh!
# -----------------------------------------------------------------------------
if [ "${1:-}" = "--rollback" ]; then
  TARGET_SPEC="${2:-}"
  CURRENT_REAL="$(readlink -f "$PUBLIC_LINK" 2>/dev/null || true)"
  SELECTED_DIR=""
  SELECTED_SHA=""

  if [ -z "$TARGET_SPEC" ]; then
    # Pick the most recent healthy retained release that is NOT the currently active one
    while IFS= read -r candidate; do
      [ -z "$candidate" ] && continue
      case "$candidate" in *.failed) continue ;; esac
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

  atomic_activate_release "$SELECTED_DIR" "$SELECTED_SHA" "static-rollback"
  echo "✅ Rolled back live symlink $PUBLIC_LINK -> $SELECTED_DIR (commit ${SELECTED_SHA})"
  exit 0
fi

# -----------------------------------------------------------------------------
# STANDARD ATOMIC RELEASE MODE
# -----------------------------------------------------------------------------
if [ "${SKIP_GIT_SYNC:-0}" != "1" ]; then
  BRANCH="${FORGE_SITE_BRANCH:-${FORGE_DEPLOY_BRANCH:-main}}"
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
  "version": "3.2.0",
  "commit": "${COMMIT_SHA}",
  "deployedAt": "$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
}
EOF

echo "==> [3/4] Validating bundle, coordinating backend & atomically switching $PUBLIC_LINK..."
atomic_activate_release "$RELEASE_DIR" "$COMMIT_SHA" "deploy"

echo "==> [4/4] Retaining last ${KEEP_RELEASES} releases for instant rollback..."
prune_old_releases

echo "✅ Nazzem Spatial Engine v3.2 (${COMMIT_SHA}) deployed atomically to $PUBLIC_LINK -> $RELEASE_DIR"
