# Nazzem Spatial Engine v3.2 — Map Studio Persistence, Atomic OCC & Audit Report

## 1. Architecture Overview

Nazzem Spatial Engine v3.2 provides **serialized, multi-process-safe atomic server persistence** while strictly separating **author-local browser drafts (`browser-local-draft`)** from **globally published visitor maps (`server-persisted`)**.

```mermaid
flowchart LR
    Studio["Map Studio v3.2 (Admin Browser)"] -->|"POST /api/studio/publish or /rollback (Bearer + If-Match)"| Auth["Constant-Time Auth & Trusted-Hop Rate Limiter"]
    Auth --> Lock["Per-Venue Mutex (inProcessVenueLocks + OS wx Lockfile)"]
    Lock --> StoreRead["Strict Store Read (500 on Corrupted JSON; null only on ENOENT)"]
    StoreRead --> Validator["VenueSchema Validator (422 on overlaps, obstacles, unreachable, uncalibrated)"]
    Validator --> OCC["Required Revision Precondition Check (409 REVISION_CONFLICT)"]
    OCC --> AtomicFS["Atomic Write: <venueId>.json (Dataset + Revisions + Embedded auditTrail)"]
    AtomicFS --> Audit["Best-Effort External Append: studio-audit.jsonl (auditWarning if degraded)"]
```

---

## 2. Key Engineering Guarantees

### 2.1 Genuine Atomic Optimistic Concurrency Control (`P0.3`, `Findings #71, #72, #85`)
- **Serialized Per-Venue Critical Section:** Both `handlePublishVenue` (`POST /api/studio/publish` and `POST /api/venues/:id/publish`) and `handleRollbackVenue` (`POST /api/venues/:id/rollback`) execute their entire `read -> validate -> revision check -> history append -> atomic temp-file rename` critical section inside `withVenueWriteLock(venueId, fn)`, which combines an in-process promise queue (`inProcessVenueLocks`) with an exclusive OS lockfile (`storage/locks/<venueId>.lock` opened with `'wx'`).
- **Mandatory Preconditions:** Once a published revision exists on disk (or baseline `revision: 1` for first rollback), mutating requests **must** supply a valid positive-integer `If-Match` header or `expectedRevision` field matching `currentRevision`. Two concurrent publish or rollback requests carrying the same revision result in **exactly one `200 OK` and one `409 REVISION_CONFLICT`** across both single-process `Promise.all` bursts and separate multi-process Node workers (`tests/unit-v32-regressions.test.mjs` §3).
- **Corrupted Store Protection (`Finding #85`):** `readVenueStoreStrict` returns `null` **only** when `err.code === 'ENOENT'`. Any corrupted JSON or I/O read failure throws HTTP `500 STORAGE_CORRUPTED_OR_UNREADABLE`, refusing to overwrite or discard retained revision history.
- **Consistent Commit & Audit Outcome (`Finding #72`):** Every committed revision atomically embeds a bounded `auditTrail` entry inside `storage/published/<venueId>.json` itself before appending to external `storage/audit/studio-audit.jsonl`. If the external `.jsonl` append fails (e.g., read-only audit directory), the server still returns **`200 OK`** with the committed `revision` plus `auditSynced: false, auditWarning: 'AUDIT_LOG_APPEND_FAILED'`, keeping client revision state consistent with committed disk state.

### 2.2 Studio Revision Isolation, Rollback Safety & Conflict Resolution UX (`P1.9`, `Findings #19, #48, #49`)
- **Server Revision Outside Undo History (`Finding #48`):** `MapStudio._acknowledgedRevisions` tracks the latest server-acknowledged revision per `venueId` independently of `data.venue.revision` snapshots in `undoStack`/`redoStack`. Publishing `r2`, editing, clicking Undo, and publishing again sends `If-Match: 2` instead of regressing to `If-Match: 1`.
- **Venue-Guarded Async Server Rollback (`Findings #19, #49`):** `rollbackServerVersion()` sends `If-Match` and checks whether the active editor venue changed while the HTTP request was in flight (`appliedLocally: false` if the operator switched venues). When an admin token is configured, server rollback errors are surfaced directly in `#toast` and **never** masked by silently falling back to browser-local draft restoration (`#stLocalDraftRestoreBtn` is rendered as a separate explicit button).
- **409 Conflict Resolution Banner (`#studioConflictBanner`):** When another administrator publishes a newer revision first, Studio displays an actionable conflict alert offering **Reload Server Head (`#stSyncServerHeadBtn` / `syncWithServerHead()`)** (preserving the author's previous draft in `undoStack`) or explicit **Overwrite Server Head (`#stForceOverwriteBtn`)** (`tests/e2e-v31.spec.js` Test 5A).

### 2.3 Geometry Preservation, Incremental Drag & Enforced Publish Blockers (`Findings #33, #38`)
- **Incremental Live Drag (`Finding #33`):** `MapStudio.previewDragMove` updates the dragged booth's 3D `InstancedMesh` matrix (`O(1)` GPU matrix write) and 2D SVG attributes directly while scanning active-floor booths (`O(N_floor)`) for alignment snap guides, avoiding full `normalizeVenueDataset()` and 2D/3D scene rebuilds during pointer movement without claiming `O(1)` total time for the snap-guide scan.
- **Enforced Obstacle-Crossing & Unreachable Blockers (`P0.4`, `Finding #38`):** `validateVenueDataset` inspects **both** architectural walls and booth interior footprints in `edgesCrossingObstacles`, excludes obstacle-crossing edges from walkability reachability, checks doorway wall blockages in `unreachableDestinations`, and enforces `edgesCrossingObstacles.length === 0` and `unreachableDestinations.length === 0` in `report.valid` across both client Studio publish and server `POST /api/studio/publish`.

---

## 3. Acceptance Gate Verification

| Acceptance Scenario | Test Location | Verified Result |
| :--- | :--- | :---: |
| Admin publishes via `#stPublishBtn` -> **Backend `server.mjs` killed & restarted** -> **Unrelated fresh browser (empty `localStorage`)** loads `/?venue=office` | `tests/e2e-v31.spec.js` (Test 2 — Chromium, Firefox, WebKit) | **Pass (`revision: 2` loaded automatically)** |
| Concurrent single-process (`Promise.all`) AND multi-process (2 Node servers sharing `NAZZEM_STORAGE_DIR`) publish & rollback races with identical `If-Match` | `tests/unit-v32-regressions.test.mjs` (§3) | **Pass (exact `1× 200 OK` + `1× 409 REVISION_CONFLICT`)** |
| Corrupted `storage/published/<venueId>.json` read/publish attempt & read-only `audit/` directory post-commit resilience | `tests/unit-v32-regressions.test.mjs` (§3) | **Pass (`500 STORAGE_CORRUPTED_OR_UNREADABLE` without history loss; `200 OK` + `auditSynced: false`)** |
| Two concurrent Admin browsers trigger `409 REVISION_CONFLICT` -> Admin B clicks `#stSyncServerHeadBtn` | `tests/e2e-v31.spec.js` (Test 5A — Chromium, Firefox, WebKit) | **Pass (`#studioConflictBanner` displayed & synced cleanly to `r2`)** |
| Publish -> Edit -> Undo -> Publish preserves acknowledged `If-Match` revision; mid-flight venue switch during rollback does not clobber active venue | `tests/unit-v32-regressions.test.mjs` (§5A) | **Pass (`If-Match: '3'` preserved; `appliedLocally: false`)** |
