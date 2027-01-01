# Nazzem Spatial Engine v3.0 — Laravel Forge Deployment & Operations Runbook

> **Production Safety Note:** Live Forge server configuration was **not** altered automatically during development. Apply the configuration and deployment script below on Laravel Forge when ready to promote `feature/nazzem-spatial-engine-v3` / `main`.

---

## 1. Zero-Build Isolated Public Directory Architecture

Nazzem Spatial Engine v3.0 uses native ES Modules + `vendor/three.module.min.js` via `<script type="importmap">`, requiring **zero bundler build step** while still isolating public assets cleanly so internal repo files (`package.json`, `.git`, `docs/`, `tests/`, `server.mjs`) are never exposed on the web root:

- **Forge Web Directory:** `/public_dist`
- **Deploy Script:** [`deploy/forge-deploy.sh`](../../deploy/forge-deploy.sh)
- **Nginx Template:** [`deploy/nginx-forge.conf`](../../deploy/nginx-forge.conf)

---

## 2. Laravel Forge Deploy Script Configuration

In **Laravel Forge → Site (`map-staging.nazzem.arrays.sa`) → App → Deploy Script**, set:

```bash
cd $FORGE_SITE_PATH
bash deploy/forge-deploy.sh
```

What `deploy/forge-deploy.sh` performs atomically on each deploy:
1. Pulls the target branch (`$FORGE_SITE_BRANCH`) with `--ff-only` (unless `SKIP_GIT_SYNC=1`).
2. Stages **only** `index.html`, `styles.css`, `sw.js`, `src/`, `vendor/`, and `data/` into a versioned release directory `releases/<UTC_TIMESTAMP>-<SHORT_SHA>/`.
3. Writes `health.json` stamped with the deployed Git commit SHA and UTC timestamp, and validates bundle integrity (verifying `package.json`, `server.mjs`, and `.env` are absent) **before** touching the live symlink.
4. Atomically replaces the `public_dist` symlink (`ln -sfn` + `mv -Tf`) and retains the 5 most recent releases in `releases/`.

---

## 3. Nginx Configuration & Optional Node Daemon

1. Copy [`deploy/nginx-forge.conf`](../../deploy/nginx-forge.conf) into **Forge → Site → Files → Edit Nginx Configuration**:
   - Sets `root /home/forge/map-staging.nazzem.arrays.sa/public_dist;`.
   - Enforces `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, and `Referrer-Policy` across all locations (explicitly repeated on `/index.html`, `/sw.js`, `/src/`, `/vendor/`, `/data/`, and `/map/`).
   - Supports **both** `/` and `/map/` base paths cleanly (`/map` -> `301 /map/$is_args$args`, and `/map/<asset>` rewritten to `/<asset>`).
   - Explicitly denies dotfiles (`/.git`, `/.env`) and non-public paths (`/package.json`, `/docs`, `/tests`, `/server.mjs`, `/storage`).
   - Proxies `/api/*` to `http://127.0.0.1:4173` and automatically intercepts `502/503/504` into `@api_static_fallback` (`404` JSON) when no Node daemon is running.
2. **Optional Node Backend Daemon** (for server-persisted Studio publishing, `/api/books`, `/api/ingest/pdf`, or `/api/ai/guide` with `NAZZEM_AI_API_KEY`):
   - In **Forge → Server → Daemons**, add:
     - **Command:** `PORT=4173 node server.mjs`
     - **Directory:** `/home/forge/map-staging.nazzem.arrays.sa`

---

## 4. Environment Variables, Health Checks, Cache Invalidation & Instant Rollback

- **Environment Variables (Optional Node Daemon only):**
  - `PORT=4173`
  - `STUDIO_ADMIN_TOKEN=<high-entropy-secret>` (required for server-side Studio publish & rollback)
  - `NAZZEM_AI_API_KEY=<server-only-key>` (optional server LLM proxy)
  - `ALLOWED_FRAME_ANCESTORS="'self' https://*.nazzem.arrays.sa"`
- **Post-Deploy Health Checks:**
  - Static manifest: `curl -fsS https://map-staging.nazzem.arrays.sa/health.json`
  - Backend daemon (if active): `curl -fsS https://map-staging.nazzem.arrays.sa/api/health`
  - Security check: `curl -s -o /dev/null -w "%{http_code}" https://map-staging.nazzem.arrays.sa/package.json` (must return `404` or `403`).
- **Service Worker Cache Invalidation:**
  - `sw.js` is served with `Cache-Control: no-cache, no-store, must-revalidate` and calls `skipWaiting()` + purges older caches automatically on activation.
- **Instant Non-Destructive Rollback (No Branch Checkout or Pull):**
  - Never run `git checkout <old-sha> && bash deploy/forge-deploy.sh` without `--rollback`, because standard mode checks out and pulls `$FORGE_SITE_BRANCH` (and legacy v2 commits such as `5308780` predate `deploy/forge-deploy.sh`).
  - Instead, run the retained v3.1 script directly in rollback mode (which never checks out or pulls `$FORGE_SITE_BRANCH`):
    ```bash
    cd $FORGE_SITE_PATH
    # Option A: Instant (<10 ms) symlink flip to the immediate previous retained release in releases/
    bash deploy/forge-deploy.sh --rollback

    # Option B: Roll back to any historical commit (even v2 commit 5308780 without deploy/forge-deploy.sh)
    # Extracts public assets directly via `git archive 5308780`, validates, and atomically flips public_dist:
    bash deploy/forge-deploy.sh --rollback 5308780
    ```
