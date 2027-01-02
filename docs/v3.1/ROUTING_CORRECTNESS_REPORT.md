# Nazzem Spatial Engine v3.2 — Wayfinding & Routing Correctness Report

## 1. Executive Summary

`src/navigation/WayfindingEngine.js`, `src/navigation/RouteWorker.js`, and `src/data/VenueSchema.js` enforce strict topological and geometric routing guarantees so that **no route calculation can ever succeed with an invalid geometric path, an endpoint connector that bypasses a closed/one-way/restricted/inaccessible edge, an inaccessible entrance under wheelchair constraints, or an obstacle-crossing corridor**. Every route shared across 2D (`Map2DEngine`) and 3D (`RouteRenderer3D`) originates from one authoritative validated graph.

---

## 2. Core Wayfinding Invariants Implemented

### 2.1 Endpoint Connector Graph-Restriction Enforcement (`P0.2`, `Finding #14`)
- **Authoritative Entrance Node Bindings:** When an entrance or entity explicitly binds `navNodeId`, `resolveEntrances` uses that authoritative graph node directly rather than substituting off-graph neighbor nodes that could bypass corridor edges.
- **Pre-Filter Nearest Local Node (`resolveLocalEntranceNode`):** When no explicit `navNodeId` is authored, the engine resolves the single closest reachable graph node on that floor *before* applying `accessibleOnly` node filtering—never skipping over an inaccessible local node to attach directly to a distant node across a restricted edge.
- **Direct Edge Restriction Audit (`connectorViolatesEdgeRestrictions`):** Before accepting any doorway-to-node connector, the router verifies that the connector does not run parallel to or shortcut across a `closed`, `oneWay` (reverse-direction), `accessible === false` (when `accessibleOnly: true`), narrow-corridor, or `restrictedArea`-intersecting graph edge.
  - Verified against the exact negative reproduction fixture (`A = (10,10) -> B = (20,10)`):
    - `A -> B` normal: **Succeeds** (`edgesUsedIds: ['AB']`, `geometryValid: true`).
    - `B -> A` against `oneWay` `A -> B`: **Rejected (`null`, `UNREACHABLE_DESTINATION`)**.
    - `A -> B` with edge `AB` closed: **Rejected (`null`, `CLOSED_CORRIDOR`)**.
    - `A -> B` with edge `AB` `accessible: false` under `accessibleOnly: true`: **Rejected (`null`, `NO_ACCESSIBLE_PATH`)**.

### 2.2 Strict Wheelchair Entrance Filtering & Safe Doorway Connectors
- `resolveEntrances(target, floorId, { accessibleOnly })` returns `[]` when every entrance has `accessible: false` under `accessibleOnly: true`, returning `null` (`NO_ACCESSIBLE_PATH`).
- `getExactEntrancePoint` and `buildSafeConnector` scale doorway clearance margins (`0.4 / safeScale`) and maximum connector spans (`28 / safeScale`) by `coordinateScale`, supporting meter (`1.0`), centimeter (`0.01`), and millimeter (`0.001`) CAD coordinate systems identically (`tests/unit-v32-regressions.test.mjs` §2A).

### 2.3 Scale-Bounded Spatial Obstacle Grid (`P0.4`, `Finding #80`)
- Computes a scale-aware floor cell size `gridCellSize = Math.max(1e-3, 12 / safeScale, maxVenueSpan / 96)` and caps per-obstacle bucket insertion at **`MAX_GRID_CELLS_PER_ITEM = 256`** (routing oversized spans into `oversizedObstaclesByFloor`) and query traversal at **`MAX_GRID_QUERY_CELLS = 256`** (falling back to a full floor obstacle scan rather than dropping collision checks).
- A `120,000 × 80,000` millimeter venue (`coordinateScale: 0.001`) allocates `<= 64` grid buckets (`0 ms` initialization overhead) instead of millions of cells.

### 2.4 Off-Thread `RouteWorker` UI Integration, `Set` Rehydration & Cancellation Settlement (`P2.11–12`, `Findings #13, #15`)
- `RouteWorker.js` rehydrates serialized `closedEdges` and `penalizedEdges` arrays back into `Set` instances across `COMPUTE_ROUTE`, `COMPUTE_ALTERNATIVES`, and `COMPUTE_MULTI_STOP` (`Finding #13`).
- `UIController` delegates interactive single-destination, alternative-route, and multi-stop calculations to `computeRouteAsync`, `computeAlternativeRoutesAsync`, and `computeMultiStopRouteAsync` with monotonic `_uiRouteReqSeq` + `AbortController` cancellation so obsolete worker results never overwrite newer selections.
- `WayfindingEngine.terminateWorker()` and `AbortSignal` cancellations settle pending worker promises immediately with `{ cancelled: true, route: null, errorReason: 'CANCELLED', fromWorker: false, usedFallback: false }` without triggering synchronous main-thread fallback (`Finding #15`).

---

## 3. Independent Verification Evidence (`Finding #63`)

| Verification Suite | Exact Checked Scope | Result |
| :--- | :--- | :---: |
| Endpoint Connector Negative Regressions (`tests/unit-v32-regressions.test.mjs` §1) | Exact `A=(10,10) -> B=(20,10)` graph testing normal `A->B`, reverse one-way `B->A`, closed `AB`, restricted `AB`, wheelchair-inaccessible `AB`, and `RouteWorker` `Set` rehydration | **100% Pass (all invalid routes return `null`)** |
| Exhaustive Default-Origin Matrix (`tests/unit-v3.test.mjs` §2) | Default entrance -> **every** reachable entity across all 4 bundled venues (Riyadh Exhibition, Shopping Mall, Medical City, Tech HQ) | **100% Pass (`0` obstacle intersections)** |
| 220+ Arbitrary Pair Clean-Room Geometric Audit (`tests/unit-v31-regressions.test.mjs` §2, `Finding #63`) | **220+ arbitrary booth-to-booth, facility-to-booth, gate-to-room, and cross-floor pairs** verified by a **standalone clean-room geometric validator** (zero shared helper imports from `WayfindingEngine`) testing every route segment against **architectural wall thickness boxes, concave/convex polygon booth footprints, inset rectangular booths, and restricted areas** | **100% Pass (`0` wall, polygon, booth, or restricted crossings)** |
| Millimeter CAD Dataset Routing (`tests/unit-v32-regressions.test.mjs` §2A) | `120,000 × 80,000` mm dataset (`coordinateScale: 0.001`) verifying bounded spatial grid bucket count and calibrated metric distance (`distance` in meters) | **100% Pass** |
| Closed Corridor & Unreachable Honesty (`tests/e2e-v31.spec.js` Test 4) | All incident edges closed in mobile browser E2E (`Chromium`, `Firefox`, `WebKit`) | **Returns `null` + renders `.unreachable-box` alert** |
