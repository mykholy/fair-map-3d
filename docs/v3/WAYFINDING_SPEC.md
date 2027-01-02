# Nazzem Spatial Engine v3.0 — Production Wayfinding Specification

## 1. Authoritative Graph & Multi-Entrance Architecture

`WayfindingEngine` (`src/navigation/WayfindingEngine.js`) operates on a single calibrated metric graph (`coordinateScale` meters/unit) shared identically between `Map2DEngine` and `Map3DEngine`.

- **Multi-Entrance Candidate Evaluation:** Entities (`booths`, `facilities`, `zones`, `gates`) can define multiple physical doorways (`entrances: [{ id, x, y, floorId, navNodeId, accessible }]`). A* evaluates candidate origin-doorway × destination-doorway pairs to select the lowest-cost valid path.
- **Vertical Multi-Floor Connectors:** Supports `elevator`, `ramp`, `escalator`, and `stairs`.
  - When `accessibleOnly: true` (wheelchair / step-free mode), `stairs` and `escalator` edges and non-accessible doorways are strictly pruned; only `elevator` and `ramp` connectors are traversed.
- **Directed & Dynamic Corridors:**
  - `oneWay: true` edges add a single directed adjacency arc (`from → to`, or `to → from` when `direction: 'reverse'`).
  - `closed: true` (or runtime `state.closedEdges`) and `restricted: true` edges are excluded dynamically, triggering instant rerouting.

---

## 2. Geometry-Aware Obstacle Collision Prevention

To guarantee routes never cut across booth walls, rooms, architectural walls, or restricted zones:

1. **Exact Segment-vs-AABB Intersection (`segmentIntersectsAABB`):** Uses Liang-Barsky parametric clipping against padded bounding boxes of all booths, non-walkable zones, restricted areas, and `venue.walls` on each floor.
2. **Orthogonal Aisle L-Jog Connectors:** Terminal connectors from a corridor node `(nx, ny)` to an entity doorway `(ex, ey)` test direct line-of-sight first; if an adjacent booth corner blocks the diagonal, the router automatically tests orthogonal L-jogs `(nx, ey)` and `(ex, ny)` and picks the collision-free path.
3. **Collision-Checked Quadratic Bézier Corner Fillets:** `90°` corridor turns are smoothed with `5`-sample quadratic Bézier arcs (`radius ≤ 1.1m`). Every chord of the fillet is checked against `segmentHitsObstacle`; if a tight corner borders a wall, the fillet automatically tightens or preserves the exact safe vertex so corners never clip obstacles.
4. **End-to-End Verification (`route.geometryValid`):** Every computed route runs `validateRouteGeometry(points)` and exposes `geometryValid: true`, verified exhaustively across **all 180+ entities in all 4 multi-industry venues** in `tests/unit-v3.test.mjs`.

---

## 3. Alternative Routes, Turn-by-Turn Landmarks & Unreachable Diagnostics

- **Alternative Routes (`computeAlternativeRoutes`):** Penalizes interior edges of the primary shortest path by `1.45×` to discover genuinely distinct secondary paths (`Jaccard edge overlap < 0.78`), surfaced as interactive route tabs in the UI.
- **Semantic Turn-by-Turn Instructions:** Computed directly from segment vectors (`cross` product turn angle `> 25°`), corridor widths, floor transitions (`useElevatorToFloor`, `useRampToFloor`, `useEscalatorToFloor`, `useStairsToFloor`), nearby named booth/POI landmarks, and arrival side (`on your right` / `on your left`).
- **Explicit Unreachable Error Codes (`computeRouteDetailed`):**
  - `NO_ACCESSIBLE_PATH` — Reachable via stairs/escalator, but no step-free elevator/ramp path exists.
  - `CORRIDOR_CLOSED` — Blocked by temporary corridor closures (`closedEdges`).
  - `UNREACHABLE_DESTINATION` — Disconnected graph component or restricted destination.

---

## 4. Multi-Floor 2D & 3D Route Visualization

- **3D (`RouteRenderer3D.js`):** Splits multi-floor routes into per-floor elevated ribbons (`floorElevation + 0.09m`) so routes never draw diagonal floating ramps through the ceiling, adding glowing vertical portal shafts at elevator/stair/ramp coordinates, 3D turn chevrons, animated flow pulses, and an accessible emerald/teal (`#0d9488`) palette when `accessibleOnly` is active.
- **2D (`Map2DEngine.js`):** Renders 3-layer high-contrast polylines (`.rc` casing, `.rl` core, `.flow` animated dashes), directional turn chevrons, and clickable floor-transition pills (`F1 → F2`) that switch the active floor on click.
