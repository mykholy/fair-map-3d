# Nazzem Spatial Engine v3.1 — Laravel Forge & Nginx Deployment Guide

## 1. Release Architecture & Atomic Symlink Switching (`Findings #18, #19, #20, #23, #24`)

`deploy/forge-deploy.sh` implements **zero-downtime atomic release staging** without ever deleting the live `public_dist` directory before integrity checks pass:

```text
/home/forge/map-staging.nazzem.arrays.sa/
├── releases/
│   ├── 20270101T120000Z-7cfdcac/
│   └── 20270101T123000Z-<v3.1-sha>/   <-- Staged & integrity-verified public assets + RELEASE_MANIFEST.json
├── public_dist -> releases/20270101T123000Z-<v3.1-sha>   <-- Atomic symlink (`ln -sfn` + `mv -Tf`)
├── storage/                           <-- Durable published maps & audit logs (survives deploys!)
│   ├── published/<venueId>.json
│   └── audit/studio-audit.jsonl
└── server.mjs                         <-- Optional Node 22 Spatial API daemon (`127.0.0.1:4173`)
```

---

## 2. Environment Separation (`development` vs `staging` vs `production`)

Configure environment variables in Forge's Environment / Daemon settings (never commit secrets to Git):

| Variable | Development | Staging (`map-staging.nazzem.arrays.sa`) | Production |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | `development` | `staging` | `production` |
| `HOST` / `PORT` | `127.0.0.1` / `4173` | `127.0.0.1` / `4173` | `127.0.0.1` / `4173` |
| `TRUST_PROXY` | `0` | `1` (behind Forge Nginx) | `1` (behind Forge Nginx) |
| `NAZZEM_STORAGE_DIR` | `./storage` | `/home/forge/map-staging.nazzem.arrays.sa/storage` | `/home/forge/<prod-domain>/storage` |
| `STUDIO_ADMIN_TOKEN` | Local test token | Strong random 32+ byte secret (`openssl rand -hex 32`) | Strong distinct production secret |
| `NAZZEM_AI_API_KEY` | Optional | Optional server-side OpenAI-compatible key | Optional server-side OpenAI-compatible key |
| `HEALTHCHECK_URL` | `http://127.0.0.1:4173/api/health` | `http://127.0.0.1:4173/api/health` | `http://127.0.0.1:4173/api/health` |

---

## 3. Exact Staging Deployment Instructions (Laravel Forge)

1. **Nginx Site Configuration:**
   - Copy `deploy/nginx-forge.conf` into the Forge Site Nginx Configuration (adjusting `server_name` and `/home/forge/map-staging.nazzem.arrays.sa` if your site path differs).
   - Notice `root /home/forge/map-staging.nazzem.arrays.sa/public_dist;` points to the atomic `public_dist` symlink.
   - Both root (`/`) and subpath (`/map/` and `/map?q=...` -> `301 /map/?q=...`) serve all relative ESM, vendor, data, and `/api/*` endpoints cleanly, and if the optional Node daemon is stopped, Nginx automatically intercepts `502/503/504` and returns clean `404 {"status":"static_mode"}` JSON so static-only hosting works out of the box (`Finding #18`).
   - Test & reload Nginx on Forge: `sudo nginx -t && sudo service nginx reload`.

2. **Optional Node 22 Spatial Backend Daemon (for Server Map Persistence, PDF Ingestion & Server LLM Proxy):**
   - In Forge -> **Daemons** (or PM2), configure:
     - **Command:** `node server.mjs`
     - **Directory:** `/home/forge/map-staging.nazzem.arrays.sa`
     - **Process Name (`PM2_APP_NAME`):** `nazzem-spatial-api` (optional if using PM2)

3. **Forge Deploy Script:**
   ```bash
   cd /home/forge/map-staging.nazzem.arrays.sa
   FORGE_DEPLOY_BRANCH=feature/nazzem-spatial-engine-v3 \
   HEALTHCHECK_URL=http://127.0.0.1:4173/api/health \
   bash deploy/forge-deploy.sh
   ```
   - `forge-deploy.sh` pulls the branch, stages only allowlisted public files (`index.html`, `styles.css`, `sw.js`, `src/`, `vendor/`, `data/`) into `releases/<timestamp>-<sha>`, stamps the release version into `sw.js` cache key for automatic client cache invalidation, verifies zero `.env`/`server.mjs`/`package.json` leakage, atomically swaps `public_dist`, restarts PM2 if configured, verifies `/api/health` matches the exact deployed `commitSha`, and prunes releases older than the 5 most recent builds.

---

## 4. Non-Destructive Rollback Procedure (`Finding #24`)

Unlike naive `git checkout <old-sha>` commands (which fail on commits prior to `forge-deploy.sh` such as `5308780` or get overwritten on the next `git pull`), v3.1 provides built-in **branch-safe atomic rollback**:

- **Instant Rollback to Previous Staged Release:**
  ```bash
  bash deploy/forge-deploy.sh --rollback
  ```
- **Rollback to Any Specific Release Folder or Historical Git Commit (including `5308780`):**
  ```bash
  bash deploy/forge-deploy.sh --rollback 5308780
  ```
  When given a commit SHA not already in `releases/`, `forge-deploy.sh` uses `git archive <sha>` to extract only the public runtime files into `releases/rollback-<timestamp>-<sha>`, validates the bundle, and atomically switches the `public_dist` symlink—leaving the working tree on the current branch untouched.

---

## 5. Live `/usr/sbin/nginx` Verification Results

`deploy/nginx-forge.conf` and `deploy/forge-deploy.sh` were executed and verified end-to-end against a real `/usr/sbin/nginx` worker process on Ubuntu 24.04:

- `nginx -t` syntax & directive check: **Pass (`0` warnings/errors)**
- `GET /`, `GET /sw.js`, `GET /vendor/three.module.min.js`, `GET /map/`: **HTTP `200` with full `Content-Security-Policy` and `X-Content-Type-Options: nosniff` headers (`Finding #20` verified)**
- `GET /map?q=A-12`: **HTTP `301` -> `/map/?q=A-12` preserving query string (`Finding #19` verified)**
- `GET /map/src/FairMapEngine.js`: **HTTP `200` `application/javascript` (never HTML SPA fallback)**
- `GET /.env`, `GET /package.json`, `GET /server.mjs`: **Blocked (`404`)**
- `GET /api/health` & `GET /map/api/health`: **HTTP `200` proxied to `server.mjs` with matching `commitSha`**
- Backend daemon stopped (Static-Only Mode): **`GET /api/venues/riyadh/published` returns `404 {"status":"static_mode"}` (`Finding #18` verified)**
- `bash deploy/forge-deploy.sh --rollback 5308780` followed by `bash deploy/forge-deploy.sh --rollback`: **Both atomic symlink switches verified clean (`Finding #24` verified)**
