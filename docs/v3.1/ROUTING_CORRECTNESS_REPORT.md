# Nazzem Spatial Engine v3.1 — Wayfinding & Routing Correctness Report

## 1. Executive Summary

Phase 1 hardened `src/navigation/WayfindingEngine.js`, `src/navigation/RouteWorker.js`, and `src/data/VenueSchema.js` so that **no route calculation can ever succeed with an invalid geometric path, an inaccessible entrance under wheelchair constraints, or a blocked origin/destination doorway connector**. Every route shared across 2D (`Map2DEngine`) and 3D (`RouteRenderer3D`) originates from one authoritative validated graph.

---

## 2. Core Wayfinding Invariants Implemented

### 2.1 Strict Wheelchair Entrance Filtering (`Finding #7`)
- `resolveEntrances(target, floorId, { accessibleOnly })` filters entrance candidates by `e.accessible !== false` whenever `options.accessibleOnly === true` (or `target.item?.accessible === false`).
- Unlike v3.0—which fell back to `item.entrances` when the filtered list was empty—v3.1 returns an **empty entrance candidate list (`[]`)** when every entrance is non-accessible, causing `computeRoute` to deterministically return `null` with `lastError = 'NO_ACCESSIBLE_PATH'`.
- `findNearestByType` (`Finding #55`) likewise evaluates full constraint-checked routes (`computeRoute(originTarget, facTarget, lang, options)`) rather than an accessibility-agnostic node lookup, so a closer stairs-only facility never shadows a farther wheelchair-accessible facility.

### 2.2 Safe Origin & Destination Connector Verification (`Finding #8`)
- `buildSafeConnector(ax, ay, bx, by, floorId, skipEntityId)` returns `{ points, ok }`:
  - Coincident endpoints (`hypot(bx - ax, by - ay) < 0.05m`): `{ points: [], ok: true }`.
  - Orthogonal L-jog (`(ax,by)` or `(bx,ay)`) or direct doorway connector free of walls/booths/restricted zones: `{ points: [...], ok: true }`.
  - All candidate connector shapes blocked by walls, booths, or restricted zones: `{ points: [], ok: false }`.
- When a doorway candidate fails connector validation (`!startConn.ok || !endConn.ok`), `computeRoute` rejects that candidate and evaluates remaining entrance candidates; if all candidates are blocked, it returns `null` (`UNREACHABLE_DESTINATION`) rather than emitting a broken arrival segment.

### 2.3 Spatial-Hash Obstacle Grid & Graph Edge Wall Exclusion (`Finding #9`)
- Constructed a `12 m × 12 m` uniform spatial obstacle hash (`_obstacleGrid` per floor) indexing:
  1. Booth/room bounding boxes and arbitrary convex/concave `polygon` footprints (point-in-polygon + segment-edge intersection).
  2. Architectural wall segments (`venue.walls`) inflated by wall half-thickness + corridor clearance.
  3. Restricted zones (`venue.restrictedAreas` and zones with `restricted: true`).
- During A* neighbor expansion, `_isGraphEdgeClear(edge, uNode, vNode)` checks and caches whether segment `(uNode -> vNode)` intersects any wall, restricted zone, or non-endpoint booth obstacle, pruning invalid graph edges before path reconstruction.
- Before returning any route, `validateRoutePoints(smoothedPoints, floorId, excludeIds)` performs an independent dense segment-sweep verification. Any path with `geometryValid === false` is rejected (`return null`, `lastError = 'INVALID_ROUTE_GEOMETRY'`).

### 2.4 Dynamic Entrance Repair on Studio Geometry Edits (`Finding #4`)
- `VenueSchema.js` tags synthesized entrances with `generated: true`. Whenever a unit's `(x, y, w, d, rotation, polygon, openSides, entry, navNodeId)` changes in `MapStudio`, stale generated entrances are automatically recomputed against the updated doorway face and nearest walkable floor node, while explicitly authored custom multi-door entrances (`generated: false`) are translated by `(dx, dy)` and preserved.

### 2.5 Multi-Stop Accessibility & Synchronized Alternatives (`Findings #10, #11, #12, #13`)
- `SpatialAssistant` propagates wheelchair intent into `calculate_multi_stop_route` (`accessibleOnly: Boolean(args.accessibleOnly || this.state.accessibleOnly)`), ensuring multi-stop itineraries strictly use elevators and ramps across floors.
- `FairMapEngine.calculateRoute(from, to, options)` normalizes and forwards caller `options.closedEdges` arrays/Sets into `UIController.computeAndSetSingleRoute`.
- `UIController` recomputes `this.alternativeRoutes` on every `routechange` event (keyed by endpoints + constraint signature), and `FairMapEngine` synchronizes `VoiceController` step arrays on every `routechange`.

### 2.6 Off-Thread Web Worker Routing (`src/navigation/RouteWorker.js`)
- `WayfindingEngine.computeRouteAsync(...)` dispatches large-graph route queries to a dedicated ES Module `Worker` (`RouteWorker.js`) synced with dataset revisions, keeping the main UI thread responsive on 2,000–5,000 unit venues while falling back seamlessly to synchronous execution in workerless environments.

---

## 3. Independent Verification Evidence

| Verification Suite | Scope | Result |
| :--- | :--- | :---: |
| Exhaustive Default-Origin Matrix (`tests/unit-v3.test.mjs` §2) | Default entrance -> **every** reachable entity across all 4 venues (Riyadh Exhibition, Shopping Mall, Medical City, Tech HQ) | **100% Pass (`0` obstacle intersections)** |
| Arbitrary Pair Matrix (`tests/unit-v31-regressions.test.mjs` §2) | **220+ arbitrary booth-to-booth, facility-to-booth, gate-to-room, and cross-floor pairs** across all 4 venues verified by an independent geometric segment-vs-wall/polygon validator | **100% Pass (`0` invalid routes)** |
| Wheelchair Accessible Multi-Floor Routing | Hospital `gate-1 -> CL-202 (F2)` & Mall `gate-1 -> F2 stores` with `accessibleOnly: true` | **100% Elevator/Ramp only (`0` stairs/escalators)** |
| All-Inaccessible Entrances (`Finding #7`) | Unit whose entrances all have `accessible: false` queried with `accessibleOnly: true` | **Returns `null` (`NO_ACCESSIBLE_PATH`)** |
| Blocked Connector Rejection (`Finding #8`) | Unit enclosed by perimeter wall blocking L-jog & direct connectors to aisle node | **Returns `null` (never fabricates path)** |
| Wall-Crossing Graph Edge Rejection (`Finding #9`) | Synthetic graph edge passing straight through an architectural partition wall | **Pruned by A*; takes valid corridor detour or returns `null`** |
| Closed Corridor & One-Way Enforcement | All incident edges added to `closedEdges` in desktop & mobile E2E (`tests/e2e-v31.spec.js` Test 4) | **Returns `null` + renders `.unreachable-box` alert** |
