# Nazzem Spatial Engine v3.2 — Laravel Forge & Nginx Deployment Guide

## 1. Release Architecture, Coordinated Backend & Automatic Rollback (`P0.5`, `Findings #53, #57, #58, #83, #84`)

`deploy/forge-deploy.sh` implements **zero-downtime atomic release staging with automatic post-switch rollback** while keeping durable map storage isolated outside `releases/`:

```text
/home/forge/map-staging.nazzem.arrays.sa/
├── releases/
│   ├── 20270101120000-858d86a/
│   └── 20270101173000-<v3.2-sha>/   <-- Validated public bundle + health.json (zero private files)
├── public_dist -> releases/20270101173000-<v3.2-sha>   <-- Atomic symlink (`ln -sfn` + `mv -Tf`)
├── .release-sha                     <-- Coordinated active release SHA
├── storage/                         <-- Durable published maps, OCC lockfiles & audit logs (survives deploys!)
│   ├── published/<venueId>.json
│   ├── locks/<venueId>.lock
│   └── audit/studio-audit.jsonl
└── server.mjs                       <-- Optional Node 22 Spatial API daemon (`127.0.0.1:4173`)
```

---

## 2. Environment Separation (`development` vs `staging` vs `production`)

Configure environment variables in Forge's Environment / Daemon settings (never commit secrets to Git):

| Variable | Development | Staging (`map-staging.nazzem.arrays.sa`) | Production |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | `development` | `staging` | `production` |
| `HOST` / `PORT` | `127.0.0.1` / `4173` | `127.0.0.1` / `4173` | `127.0.0.1` / `4173` |
| `TRUST_PROXY` / `TRUSTED_PROXY_HOPS` | `0` / `1` | `1` / `1` (behind Forge Nginx) | `1` / `1` (or `2` behind CDN + Nginx) |
| `NAZZEM_STORAGE_DIR` | `./storage` | `/home/forge/map-staging.nazzem.arrays.sa/storage` | `/home/forge/<prod-domain>/storage` |
| `STUDIO_ADMIN_TOKEN` | Local test token | Strong random 32+ byte secret (`openssl rand -hex 32`) | Strong distinct production secret |
| `NAZZEM_AI_API_KEY` | Optional | Optional server-side OpenAI-compatible key | Optional server-side OpenAI-compatible key |
| `HEALTHCHECK_URL` *(static release check)* | `http://127.0.0.1:4173/health.json` | `https://map-staging.nazzem.arrays.sa/health.json` | `https://<prod-domain>/health.json` |
| `BACKEND_HEALTHCHECK_URL` *(optional Node daemon check)* | `http://127.0.0.1:4173/api/health` | `http://127.0.0.1:4173/api/health` *(only when daemon enabled)* | `http://127.0.0.1:4173/api/health` *(only when daemon enabled)* |

> **Health Endpoint Selection (`Finding #57`):**
> - Always point `HEALTHCHECK_URL` at the static release manifest **`/health.json`** (or `/map/health.json`), which works identically on static-only hosts and during `--rollback` without requiring an active Node daemon.
> - Only set `BACKEND_HEALTHCHECK_URL=http://127.0.0.1:4173/api/health` when running a supervised Node daemon (`PM2_APP_NAME`, `FORGE_SUPERVISOR_PROG`, or `BACKEND_RESTART_CMD`). `forge-deploy.sh` restarts the supervised backend **before** polling `BACKEND_HEALTHCHECK_URL` (`Finding #83`), and skips `BACKEND_HEALTHCHECK_URL` during static-only `--rollback` unless `SYNC_BACKEND_ON_ROLLBACK=1` is set.

---

## 3. Exact Staging Deployment Instructions (Laravel Forge)

1. **System Packages on Forge VM (Optional Backend PDF Ingestion):**
   ```bash
   sudo apt-get update && sudo apt-get install -y poppler-utils
   ```
   *(Required for server-side compressed PDF rasterization via `POST /api/ingest/pdf`; without `poppler-utils`, a running Node daemon returns `501 PDF_RASTERIZER_UNAVAILABLE`, whereas a static-only host without the Node daemon returns Nginx's `404 {"status":"static_mode"}`.)*

2. **Nginx Site Configuration (`deploy/nginx-forge.conf`):**
   - Copy `deploy/nginx-forge.conf` into the Forge Site Nginx Configuration.
   - `root /home/forge/map-staging.nazzem.arrays.sa/public_dist;` serves the atomic release symlink.
   - `location /api/` binds `X-Real-IP` and `X-Forwarded-For` strictly to `$remote_addr` (`Finding #84`, preventing client `X-Forwarded-For` spoofing against API rate limits) and uses `proxy_hide_header` so all 4 security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy`) appear once without duplication across `/`, `/map/`, `/api/*`, and `@api_static_fallback`.
   - Validate & reload: `sudo nginx -t && sudo service nginx reload`.

3. **Forge Deploy Script (`Finding #58` — uses `FORGE_SITE_BRANCH`):**
   ```bash
   cd /home/forge/map-staging.nazzem.arrays.sa
   FORGE_SITE_BRANCH=feature/nazzem-spatial-engine-v3 \
   PM2_APP_NAME=nazzem-spatial-api \
   HEALTHCHECK_URL=https://map-staging.nazzem.arrays.sa/health.json \
   BACKEND_HEALTHCHECK_URL=http://127.0.0.1:4173/api/health \
   bash deploy/forge-deploy.sh
   ```
   *(For static-only Forge sites without a Node daemon, omit `PM2_APP_NAME` and `BACKEND_HEALTHCHECK_URL`.)*

---

## 4. Automatic Failure Rollback & Manual Non-Destructive Rollback (`Findings #53, #83`)

1. **Automatic Post-Switch Failure Rollback (`restore_previous_on_failure`):**
   - Before switching `public_dist`, `forge-deploy.sh` validates `validate_bundle` (verifying `index.html`, `styles.css`, `src/FairMapEngine.js`, `vendor/`, `data/`, matching `health.json` SHA, and zero `package.json`/`server.mjs`/`.env`/`storage` exposure) and records the previously active symlink target and `.release-sha`.
   - If supervised backend restart, post-switch symlink/SHA verification, `HEALTHCHECK_URL`, or `BACKEND_HEALTHCHECK_URL` fails, `forge-deploy.sh` **automatically restores `public_dist` and `.release-sha` to the previous healthy release**, restarts the backend on the previous SHA, quarantines the failed directory as `*.failed` so future rollbacks skip it, and exits non-zero.
2. **Manual Instant Rollback (`--rollback`):**
   ```bash
   bash deploy/forge-deploy.sh --rollback               # restores previous healthy retained release
   bash deploy/forge-deploy.sh --rollback 858d86a       # restores specific retained or git-archived commit
   ```

---

## 5. Automated Live `/usr/sbin/nginx` & Auto-Rollback Verification (`tests/unit-v32-nginx-forge.test.mjs`)

Executed automatically on every `npm run test:unit` and GitHub Actions CI run against real `/usr/sbin/nginx`:
- Release A atomic staging, `health.json` SHA match, zero private file exposure, and `storage/` isolation outside `releases/`: **Pass**
- Release B simulated post-activation healthcheck failure -> **automatic restoration of `public_dist`, `.release-sha`, and backend restart back to Release A + `*.failed` quarantine**: **Pass**
- Live `/usr/sbin/nginx -t` & HTTP checks across `/`, `/map` (`301` query-preserving redirect), `/map/`, `/src/*`, `/map/src/*`, `/data/*`, `/map/data/*`, `/api/health`, `/map/api/health` with single canonical security headers: **Pass**
- Non-public path blocking (`/.env`, `/.git/config`, `/package.json`, `/map/package.json`, `/server.mjs`, `/storage/...`, `/docs/...` -> `404`): **Pass**
- Spoofed rotating `X-Forwarded-For` headers through live Nginx -> overwritten by `$remote_addr`, enforcing `429 RATE_LIMITED`: **Pass**
- Upstream Node daemon stopped -> `@api_static_fallback` returns `404 {"status":"static_mode"}` with all 4 security headers: **Pass**
