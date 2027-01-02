# Nazzem Spatial Engine v3.2 — Release Candidate Verification Report

**Repository:** [`mykholy/fair-map-3d`](https://github.com/mykholy/fair-map-3d)  
**Pull Request:** [PR #2](https://github.com/mykholy/fair-map-3d/pull/2) (`feature/nazzem-spatial-engine-v3`)  
**Reviewed Baselines:** Round-1 `858d86a1d467fe6540957ebffd44c926bcff8acb` + Round-2 `785e99ab9ce08c38a34ee3f66971be0b5f10d024` + Round-3 `937bd613960bdba0dacc5925bd37694fc215d1b2`  
**Release Candidate Version:** `3.2.0`

---

## 1. Executive Release Summary

Nazzem Spatial Engine `v3.2.0` resolves **all 145 actionable CodeRabbit findings (`34 Major`, `107 Minor`, `4 Review-Body/Nitpick`)** across Round-1 (`#pullrequestreview-6583886830` + overflow batches), Round-2 (`#pullrequestreview-6586965142` + `6586970054`), and Round-3 (`#pullrequestreview-6587258619`) without rebuilding working features or expanding scope unnecessarily.

Every P0, P1, and P2 requirement has been implemented and verified with automated negative regressions, OS kernel-released `flock(2)` multi-process concurrency and `SIGKILL` recovery tests, clean-room + external C optical QR decoding (`/usr/bin/zbarimg`), live `/usr/sbin/nginx` + `deploy/forge-deploy.sh` private-backend & static automatic failure rollback, `requestAnimationFrame` vs. CPU render microbenchmarks, and cross-browser Playwright E2E testing across **Chromium, Firefox, and WebKit**.

---

## 2. P0 — Release Blockers Resolution & Negative Regression Evidence

### P0.1 — All 145 CodeRabbit Findings Verified & Resolved
- Full finding-by-finding resolution table: [`docs/v3.2/FINDINGS_RESOLUTION_MATRIX.md`](./FINDINGS_RESOLUTION_MATRIX.md) (`34 / 34 Major`, `107 / 107 Minor`, `4 / 4 Review-Body` resolved across Rounds 1, 2, and 3).

### P0.2 — Route Endpoint Connector Graph-Restriction Enforcement (`Findings #14, R2-24, R2-38, R3-7, R3-8, R3-OD1`)
- **Root Cause Fixed:** Off-graph doorway connector candidates in `src/navigation/WayfindingEngine.js` previously checked geometric obstacles only, allowing connectors on small or dense graphs (`A = (10,10) -> B = (20,10)`) to bypass `oneWay`, `closed`, `restricted`, or wheelchair-inaccessible graph edges with `edgesUsedIds: []` and `geometryValid: true`.
- **Fix:** Enforced authoritative `explicitNodeId` bindings, pre-filter nearest local node selection (`resolveLocalEntranceNode`), interval-projected edge-restriction checks (`connectorViolatesEdgeRestrictions` requiring merged permitted sibling intervals to cover the **entire** disputed span and capping short-edge tolerance relative to `eLen * 0.45` so short `<= 0.35 m` closed edges are never skipped), `chosenDoor` coordinate preservation on multi-entrance facilities (`getExactEntrancePoint`), asymmetric directed cost evaluation in `optimizeVisitOrder` across one-way corridors, and `Set` rehydration for `closedEdges`/`penalizedEdges` in `src/navigation/RouteWorker.js` (`fromWorker === true`).
- **Exact Negative Regression Proof (`tests/unit-v32-regressions.test.mjs` §1, §6C & §7D–F):**
  - `A = (10,10) -> B = (20,10)` normal: **Pass (`route !== null`, `edgesUsedIds: ['AB']`, `geometryValid: true`)**.
  - `B -> A` against `oneWay` `A -> B`: **Rejected (`route === null`, `errorReason === 'UNREACHABLE_DESTINATION'`)**.
  - `A -> B` with edge `AB` closed (sync & real `RouteWorker.js` path, plus short `0.3 m` closed edge): **Rejected (`route === null`, `fromWorker === true`)**.
  - `A -> B` closed (`20 m`) with partial `1 m` open sibling `AC`: **Rejected (`route === null`)**.
  - `A -> B` with edge `AB` `accessible: false` under `accessibleOnly: true`: **Rejected (`route === null`, `errorReason === 'NO_ACCESSIBLE_PATH'`)**.
  - `A -> B` through `restrictedAreas` zone: **Rejected (`route === null`)**.

### P0.3 — Genuinely Atomic Single- & Multi-Process Optimistic Concurrency (`Findings #71, #72, #85, R2-9, R2-12..14, R3-1, R3-2`)
- **Fix (`server.mjs`):**
  - Serializes the full `read -> validate -> If-Match / expectedRevision precondition check -> revision snapshot -> atomic temp-file rename` critical section per venue via `withVenueLock(venueId, fn)` combining in-process queueing and **operating-system kernel-released `flock(2)` (`LOCK_EX`) file-descriptor locks** (`storage/locks/<venueId>.lock`, never unlinked, zero pathname deletion races or reclaim markers, with the `LOCK_EX`-holding process executing the atomic `rename(2)` commit directly and releasing automatically on `SIGKILL` or pipe EOF).
  - Protects **both** `POST /api/studio/publish` (`/api/venues/:id/publish`) and `POST /api/venues/:id/rollback` equally (allowing initial publication of unpublished venues carrying imported revisions while enforcing preconditions once a store exists, honoring numeric `body.revision` rollback targets with `400`/`404` validation, and persisting bounded `actor` labels in `auditTrail`).
  - `readVenueStoreStrict` returns `null` **only** on `ENOENT`; corrupted JSON or unreadable store files return HTTP `500 STORAGE_CORRUPTED_OR_UNREADABLE` without overwriting or discarding retained history.
  - Embeds atomic `auditTrail` entries inside `<venueId>.json` and isolates external `.jsonl` append errors so committed publications return `200 OK` (`auditSynced: false, auditWarning`) instead of a false `500`.
- **Concurrent Race Proof (`tests/unit-v32-regressions.test.mjs` §3 & §6F):**
  - Single-process & multi-process concurrent publish/rollback (`Promise.all` across two Node server processes): **Exact `1× 200 OK` + `1× 409 REVISION_CONFLICT`**.
  - Live `flock` holder backdated `60s` old -> **`503 VENUE_LOCK_TIMEOUT`**, followed by `SIGKILL` crash + leftover empty `.reclaim.*` directory -> **immediate `200 OK` recovery**.

### P0.4 — Map Validation, Millimeter Spatial Grid Bounding & Floor Merges (`Findings #38, #44–#47, #80, #87, R2-16, R2-22..23, R3-3, R3-5, R3-6, R3-B1`)
- `validateVenueDataset` (`src/data/VenueSchema.js`) seeds BFS reachability from `defaultOrigin` plus all non-emergency public entrance gates (`R3-5`), projects booth doorway endpoints identically to `WayfindingEngine.getExactEntrancePoint` (`R3-3`), accepts orthogonal L-jog connectors around partial walls (`R2-16`), checks both architectural walls and booth interiors in `edgesCrossingObstacles`, and blocks invalid maps from publishing.
- `WayfindingEngine` bounds spatial grid allocation via scale-aware `gridCellSize = Math.max(1e-3, 12 / safeScale, maxVenueSpan / 96)`, `MAX_GRID_CELLS_PER_ITEM = 256` (`oversizedObstaclesByFloor`), and `MAX_GRID_QUERY_CELLS = 256` fallback scans—verified on a `120,000 × 80,000` mm dataset (`coordinateScale: 0.001`) in `tests/unit-v32-regressions.test.mjs` (§2A).
- `FloorPlanIngestionPipeline` spatially indexes obstacles + top-16 nearest node candidates in `buildCandidateNavGraph` (`R3-6`), retains all floor-gate-accessible walkable components (`R2-22`), rejects uncalibrated floor merges (`UNCALIBRATED_FLOOR_MERGE`), rescales imported coordinates/distances while preserving metric `aisleWidth` (`R2-23`), remaps merged gate `navNodeId`s (`R3-B1`), replaces target-floor `restrictedAreas`, and allocates collision-free IDs (`tests/unit-v32-regressions.test.mjs` §2E, §6D & §7A–B).

### P0.5 — Live Nginx & Forge Atomic Deployment + Automatic Rollback (`Findings #53, #57, #58, #83, #84, R2-1, R2-2, R2-37`)
- `deploy/forge-deploy.sh` reads `FORGE_SITE_BRANCH`, stages **both** public static bundles (`releases/<stamp>-<sha>` -> `public_dist`) and private versioned backend snapshots (`backend_releases/<stamp>-<sha>` -> `backend_current`), uses a unified `sync_backend` predicate across activation, compensation, and health verification, keeps `storage/` isolated outside `releases/`, and executes **`restore_previous_on_failure`** (restoring `public_dist`, `backend_current`, `.release-sha`, and restarting the supervised daemon on the restored backend code before verifying `BACKEND_HEALTHCHECK_URL`) whenever post-activation health verification fails.
- `deploy/nginx-forge.conf` documents mandatory `ngx_http_realip_module` (`set_real_ip_from` + `real_ip_header`) for CDN topologies before binding `X-Real-IP` and `X-Forwarded-For` to `$remote_addr` (`TRUSTED_PROXY_HOPS=1`), deduplicates upstream security headers via `proxy_hide_header`, and serves `/` and `/map/` identically.
- **Automated Live `/usr/sbin/nginx` + Live Supervised `backend_current/server.mjs` Proof:** `tests/unit-v32-nginx-forge.test.mjs` (verifying `releaseMarker: 'release-A-backend-v1'` returns on `/api/health` after Release B fails healthcheck).

---

## 3. P1 — Functional Correctness Verification

1. **Browser History Restoration (`P1.6`, `Findings #12, #39, #41, #79`):** Preserves `routeFromId`/`routeToId` across `popstate` cleanup, invalidates stale cross-venue fetches on rapid Back/Forward, compares post-load renderer floors (`mall F2 <-> hospital F2`), and protects explicit `options.venueId` from `lastLocalVenue` override (`tests/e2e-v31.spec.js` Test 5C).
2. **Bounded Permanent QR Contracts & Dual Independent Decoding (`P1.7`, `Findings #2, #17, #22, #34, #74`):** `allocatePermanentQrId` generates deterministic `<= 64`-char collision-free IDs across repeated normalizations and bulk export. Verified on `55 B`, `96 B`, **`382 B` (18-stop)**, and **`820 B` (Version 20-L)** payloads by **both** a zero-shared-code clean-room pixel decoder and the external C barcode scanner **`/usr/bin/zbarimg`** (`tests/unit-v32-regressions.test.mjs` §4).
3. **Visible 3D `.glb` Attachment & Floor/Exploded Offsets (`P1.8`, `Findings #20, #75`):** `UIController` passes parsed `glbScene` directly to `map3d.attachImportedGLB({ id, scene, floorId, x, y })` with independent GPU resource lifecycle (`trackResources: false` + `_disposeImportedGLBSpec`). Verified with binary `.glb` mesh upload on Floor `F2` (`y = 5.5 m`, exploded `y = 13.5 m`, `3` rendered mesh vertices surviving `rebuildScene()`) in `tests/e2e-v31.spec.js` (Test 5B).
4. **Map Studio Revision Isolation, Conflict UX & Offline Snapshots (`P1.9`, `Findings #19, #48, #49, #73`):** `_acknowledgedRevisions` stays isolated from `undoStack`, `rollbackServerVersion` guards mid-flight venue switches and never masks server errors with local drafts, `#studioConflictBanner` / `#stSyncServerHeadBtn` resolves HTTP 409 conflicts in UI (`tests/e2e-v31.spec.js` Test 5A), and `VenueLoader` restores cached `published:<venueId>` snapshots offline (`tests/unit-v32-regressions.test.mjs` §5A).
5. **OpenAPI YAML Validation (`P1.10`, `Findings #67–#69`):** Quoted YAML colon scalars, added `StudioAdminBearer` to `GET /revisions`, added `requestBody` schemas to all 5 `POST` operations in `docs/v3/openapi-standalone.yaml`, and verified both `openapi-standalone.yaml` and `openapi.yaml` via PyYAML `yaml.safe_load`.

---

## 4. P2 — Visitor Performance & Honest Hardware/Emulation Disclosures

- **UI `RouteWorker` Integration & Cancellation Settlement (`P2.11–12`):** Interactive booth clicks, alternative routes, and multi-stop plans execute off-thread in `RouteWorker.js` (`ui._lastAsyncRouteMeta.fromWorker === true` verified in `tests/e2e-v31.spec.js` Test 1), settling cancelled/terminated requests cleanly with `{ cancelled: true, usedFallback: false }`.
- **Progressive First-Load Startup (`P2.13`):** Deferred LOD 2/3 idle detail warmup + `#mapLoadingStatus` status pill reduced Default Production `loadMs` from **`11,109 ms` -> `1,293 ms`** while preserving instant 2D fallback (`/?nowebgl=1`).
- **True `rAF` Pacing vs. Synchronous CPU Microbenchmarks (`P2.14–15`):** `docs/performance/benchmark-v32-results.json` and [`docs/v3.1/PERFORMANCE_REPORT.md`](../v3.1/PERFORMANCE_REPORT.md) report `requestAnimationFrame`-paced orbit intervals (`532.48–1,257.45 ms` on SwiftShader CPU, `0` JS Long Tasks `> 50 ms`) separately from 60-call CPU `renderer.render()` durations (`1.89–4.26 ms` across `100`–`5,000` units, never called FPS), and report Studio incremental drag honestly (`0.09–1.37 ms`, `O(1)` matrix write + `O(N_floor)` snap scan).
- **Physical Device vs. Browser Emulation Disclosure (`P2.16`):** Mobile responsive layout, touch gestures, and closed-corridor unreachable states were validated under Playwright browser emulation (`Pixel 7` `412×915` and `iPhone 14` `390×844` across Chromium, Firefox, and WebKit, with first-person touch look tested via synthetic `PointerEvent` dispatch). Physical Android/iPhone hardware GPU frame rates and physical camera QR scans were not available inside this remote Linux VM and should be smoke-tested on staging after deploy.

---

## 5. Staging Rollout Instructions (`map-staging.nazzem.arrays.sa`)

See [`docs/v3.1/FORGE_DEPLOYMENT.md`](../v3.1/FORGE_DEPLOYMENT.md) (§3–§4) for full Nginx + Forge setup:

```bash
cd /home/forge/map-staging.nazzem.arrays.sa
sudo apt-get update && sudo apt-get install -y poppler-utils
sudo nginx -t && sudo service nginx reload

FORGE_SITE_BRANCH=feature/nazzem-spatial-engine-v3 \
PM2_APP_NAME=nazzem-spatial-api \
HEALTHCHECK_URL=https://map-staging.nazzem.arrays.sa/health.json \
BACKEND_HEALTHCHECK_URL=http://127.0.0.1:4173/api/health \
bash deploy/forge-deploy.sh
```
