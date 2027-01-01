# Nazzem Spatial Engine v3.1 — Map Studio Persistence, OCC & Audit Report

## 1. Architecture Overview

Phase 5 replaced v3.0's volatile RAM-only metadata stub (`Finding #21`) with a **true, atomic, multi-revision server persistence engine** while strictly separating **author-local browser drafts (`browser-local-draft`)** from **globally published visitor maps (`server-persisted`)**.

```mermaid
flowchart LR
    Studio["Map Studio v3.1 (Admin Browser)"] -->|"POST /api/studio/publish (Bearer Token + If-Match)"| Auth["Constant-Time Auth & Rate Limiter"]
    Auth --> Validator["Server-Side 9-Rule VenueSchema Validator (422 on invalid/uncalibrated)"]
    Validator --> OCC["Optimistic Concurrency Check (409 on revision mismatch)"]
    OCC --> AtomicFS["Atomic Write: storage/published/<venueId>.json.tmp -> rename()"]
    AtomicFS --> Audit["Append JSONL Audit Record: storage/audit/studio-audit.jsonl"]
    AtomicFS --> Visitor["Unrelated Fresh Browser: GET /api/venues/<venueId>/published"]
```

---

## 2. Key Engineering Guarantees

### 2.1 Honest Persistence Outcomes (`Finding #38`)
- `MapStudio.publishVersion()` never returns `ok: true` unless persistence genuinely succeeded:
  - **Authenticated Server Publish:** Sends `Authorization: Bearer <token>` and `If-Match: <expectedRevision>` to `./api/studio/publish`. Only when the server validates, persists the full dataset to disk, and returns `200 OK` does `versionMeta.persistenceMode` become `'server-persisted'`.
  - **Unauthenticated / Static-Host Local Draft:** Saves to `localStorage` under immutable venue key `nazzem_studio_v3_<venueId>` (`Finding #36`) with `persistenceMode: 'browser-local-draft'`. If `localStorage.setItem` throws (quota/private mode) and server persistence did not occur, returns `{ ok: false, error: 'PERSISTENCE_FAILED' }`.
  - **Error Propagation:** Server `401/403` returns `{ ok: false, error: 'UNAUTHORIZED_PUBLISH' }`; `409` returns `{ ok: false, error: 'REVISION_CONFLICT', currentRevision }`; `422` returns `{ ok: false, error: 'VALIDATION_FAILED', report }`.

### 2.2 Complete Dataset Storage & Atomic Crash Safety (`Finding #21`)
- `server.mjs` stores the complete normalized venue dataset (`venue`, `booths`, `facilities`, `navgraph`, `books`, `coordinateScale`, `schemaVersion`) plus bounded revision snapshots (`MAX_STORED_REVISIONS = 20`) inside `storage/published/<venueId>.json` (configurable via `NAZZEM_STORAGE_DIR`).
- Writes serialize to `<venueId>.<pid>.<ts>.tmp` and atomically swap via POSIX `fs.rename`, preventing half-written JSON corruption across process crashes or restarts.

### 2.3 Separation of Local Drafts vs. Global Published Maps
- Unrelated visitor browsers have no `localStorage` draft keys and query `GET ./api/venues/<venueId>/published` (`cache: 'no-store'`) inside `VenueLoader.load()`.
- Local drafts saved without an admin token remain confined to the authoring browser profile (`browser-local-draft`) and never leak to other visitors; once a server-published version exists (`fromPublishedServer === true`), the server's authoritative revision takes precedence.

### 2.4 Optimistic Concurrency Control (OCC), Revision History, Rollback & Audit Logs
- Every published venue carries a monotonically increasing integer `venue.revision` (starting at `1` for base presets, incrementing to `2, 3, ...` on each publish or rollback).
- Concurrent edits submitting a stale `expectedRevision` / `If-Match` header receive HTTP `409 Conflict` (`REVISION_CONFLICT`) with `currentRevision` so an admin never silently overwrites another admin's published map.
- `POST /api/venues/:id/rollback` (wired to `#stRollbackBtn` in Studio UI) restores the target or previous revision as a new authoritative revision and records the rollback in `storage/audit/studio-audit.jsonl` (capturing timestamp, action, venueId, versionId, revision, client IP, and SHA-256 token fingerprint—never raw secrets).

### 2.5 Geometry & Topology Preservation During Authoring (`Findings #4, #35, #37, #39–#42, #85, #87–#89`)
- **Polygons & Entrances:** Moving, preview-dragging (`O(1)` incremental drag), duplicating, and pasting polygonal rooms translates all `polygon` vertices and authored `entrances` in lockstep and refreshes auto-generated doorway nodes.
- **Gate Allocation:** `addFacility('gate')` checks all existing gate and facility IDs to prevent `gate-N` collisions after deletions.
- **Layer Locks & Floor Undo:** `deleteEntity` respects locked layers prior to snapshotting, and `undo()`/`redo()` reconciles `state.activeFloor` when a floor addition is undone.
- **Pre-Publish Validation:** Both client and server reject uncalibrated maps (`scaleCalibrated === false`), overlapping units, invalid polygons, disconnected graph nodes, duplicate IDs, and graph edges crossing walls/booths (`edgesCrossingObstacles`).

---

## 3. Acceptance Gate Verification

| Acceptance Scenario | Test Location | Verified Result |
| :--- | :--- | :---: |
| Admin enters token in `#stAdminTokenInput`, renames unit to `'Quantum Spatial Lab v3.1'`, clicks `#stPublishBtn` -> **Backend `server.mjs` process killed & restarted** -> **Unrelated fresh browser context (empty `localStorage`)** loads `/?venue=office` | `tests/e2e-v31.spec.js` (Test 2 — Chromium, Firefox, WebKit) | **Pass (`revision: 2`, `'Quantum Spatial Lab v3.1'` loaded automatically)** |
| Stale admin session submits `expectedRevision: 1` after revision `2` is live | `tests/unit-v31-regressions.test.mjs` (§6) & `tests/e2e-v31.spec.js` (Test 2) | **Pass (`409 REVISION_CONFLICT`)** |
| Admin publishes revision `3`, then clicks `#stRollbackBtn` -> Fresh visitor browser reloads | `tests/e2e-v31.spec.js` (Test 2) | **Pass (`revision: 4` restores `'Quantum Spatial Lab v3.1'`)** |
| Uncalibrated or invalid dataset submitted directly to `POST /api/studio/publish` | `tests/unit-v31-regressions.test.mjs` (§6) | **Pass (`422 VALIDATION_FAILED`)** |
| Local draft publish without server token + `page.reload()` in same author browser (`Finding #1`) | `tests/e2e-v3.spec.js` (Test 4) | **Pass (`browser-local-draft` survives reload)** |
