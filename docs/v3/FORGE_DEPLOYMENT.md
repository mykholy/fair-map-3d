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
1. Pulls the target branch (`$FORGE_SITE_BRANCH`) with `--ff-only`.
2. Stages **only** `index.html`, `styles.css`, `sw.js`, `src/`, `vendor/`, and `data/` into `.public_dist_next/`.
3. Writes `public_dist/health.json` stamped with the deployed Git commit SHA and UTC timestamp.
4. Atomically swaps `.public_dist_next` into `public_dist/` and verifies `package.json` is absent from `public_dist/`.

---

## 3. Nginx Configuration & Optional Node Daemon

1. Copy [`deploy/nginx-forge.conf`](../../deploy/nginx-forge.conf) into **Forge → Site → Files → Edit Nginx Configuration**:
   - Sets `root /home/forge/map-staging.nazzem.arrays.sa/public_dist;`.
   - Enforces `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy`.
   - Explicitly denies dotfiles (`/.git`, `/.env`) and non-public paths (`/package.json`, `/docs`, `/tests`, `/server.mjs`).
   - Returns clean JSON `404` on `/api/*` in static-only mode so `DiscoveryEngine` and `SpatialAssistant` fall back cleanly without HTML 404 responses.
2. **Optional Node Backend Daemon** (only needed if enabling server-side `/api/books`, `/api/ai/guide` with `NAZZEM_AI_API_KEY`, or `/api/studio/publish` with `STUDIO_ADMIN_TOKEN`):
   - In **Forge → Server → Daemons**, add:
     - **Command:** `PORT=4173 node server.mjs`
     - **Directory:** `/home/forge/map-staging.nazzem.arrays.sa`
   - Uncomment `proxy_pass http://127.0.0.1:4173;` under `location /api/` in Nginx.

---

## 4. Environment Variables, Health Checks, Cache Invalidation & Rollback

- **Environment Variables (Optional Node Daemon only):**
  - `PORT=4173`
  - `STUDIO_ADMIN_TOKEN=<high-entropy-secret>` (required for server-side Studio publish)
  - `NAZZEM_AI_API_KEY=<server-only-key>` (optional server LLM proxy)
  - `ALLOWED_FRAME_ANCESTORS="'self' https://*.nazzem.arrays.sa"`
- **Post-Deploy Health Checks:**
  - Static mode: `curl -fsS https://map-staging.nazzem.arrays.sa/health.json`
  - Security check: `curl -s -o /dev/null -w "%{http_code}" https://map-staging.nazzem.arrays.sa/package.json` (must return `404` or `403`).
- **Service Worker Cache Invalidation:**
  - `sw.js` (`CACHE_NAME = 'nazzem-spatial-v3'`) is served with `Cache-Control: no-cache, no-store, must-revalidate` and calls `skipWaiting()` + deletes older caches (`fair-map-3d-v2`) automatically on activation.
- **Instant Rollback:**
  - Check out the previous known-good commit (`5308780` for v2.0) and re-run `bash deploy/forge-deploy.sh`.
