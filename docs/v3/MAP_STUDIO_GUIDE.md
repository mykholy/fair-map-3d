# Nazzem Spatial Engine v3.0 — Map Studio v3 Visual Authoring Guide

## 1. Launching & Authorization Model

- Open **Settings (⚙️) → Open Map Studio v3** (or append `?studio=1` in authorized authoring sessions).
- **Persistence Honesty:** In standalone browser mode, Map Studio clearly displays **`Browser Local Draft Storage`** (`localStorage` key `nazzem_studio_v3_<venueId>`). Server-side publishing (`/api/studio/publish`) requires a valid `Authorization: Bearer <STUDIO_ADMIN_TOKEN>` verified on the server via `crypto.timingSafeEqual`—never relying on hidden UI buttons for security.

---

## 2. Authoring Capabilities (`src/studio/MapStudio.js`)

### Venue, Building, Floor & Scale Calibration
- **Create Blank Venue (`createNewVenue`):** Initializes a clean calibrated venue for any of the 10 supported domains (`exhibition`, `mall`, `hospital`, `office`, etc.).
- **Multi-Building & Multi-Floor (`addBuilding`, `addFloor`):** Adds upper floors (`F2`, `F3`, ...) with automatic elevation offsets (`5.5m/floor`) and seeded walkable spine nodes.
- **Scale & North Calibration (`calibrateVenue`, `setFloorBackgroundPlan`):** Configures `coordinateScale` (meters/unit), `northBearingDeg`, coordinate `origin`, and semi-transparent calibrated floor-plan overlays.
- **Vertical Connectors (`addVerticalTransition`):** Places linked multi-floor `elevator`, `ramp`, `escalator`, or `stairs` portals connecting floor graphs automatically.

### Geometry & Graph Editing (Synchronized 2D & 3D)
- **Interactive 2D Drag-and-Drop:** Drag any booth, room, store, facility, or zone directly on the 2D canvas with **Grid Snapping (`0.5m` / `1.0m`)**, **Edge-to-Edge Snapping**, and live **Magenta Alignment Guides**.
- **Draw Tools:** Draw architectural walls (`+ Wall`), add units/rooms (`+ Unit/Booth` across 19 3D templates), add facilities (`+ Facility`), add walkable corridors, and place/connect navigation nodes (`+ Nav Node`) or toggle temporary corridor closures (`studioedgeclick`).
- **Multi-Select, Group & Clipboard:** `Shift + Click` multi-selection (`toggleMultiSelect`), `Group` / `Ungroup`, `Duplicate` (`Ctrl/Cmd+D`), `Copy` (`Ctrl/Cmd+C`), `Paste` (`Ctrl/Cmd+V`), `Delete` (`Del`/`Backspace`), and **50-step Undo/Redo** (`Ctrl/Cmd+Z` / `Ctrl/Cmd+Y`).

---

## 3. Nine-Rule Topological & Spatial Validator (`validateVenueDataset`)

Before publishing, Map Studio runs 9 deterministic checks:
1. **Overlapping Entities** (`overlaps`) — Same-floor AABB intersection test.
2. **Out-of-Bounds Geometry** (`outOfBounds`) — Entities outside `venue.hall` perimeter.
3. **Invalid Polygons** (`invalidPolygons`) — `< 3` vertices or degenerate zero-area footprints.
4. **Missing Entrances** (`missingEntrances`) — Units lacking valid doorway coordinates.
5. **Duplicate IDs** (`duplicateIds`) — Colliding IDs across booths, facilities, gates, and zones.
6. **Disconnected Navigation Graph** (`disconnectedNodes`) — BFS reachability from primary entrance node.
7. **Unreachable Destinations** (`unreachableDestinations`, aliased as `unreachableEntities`) — Entities whose `navNodeId` cannot be reached from `defaultOriginId` (reported as an advisory warning without flipping `valid` to `false` when the core walkable graph is connected, so intentionally restricted/staff rooms remain publishable).
8. **Invalid Floor Connections & Obstacle-Crossing Edges** (`invalidFloorConnections`, `edgesCrossingObstacles`) — Both checks block `valid` when non-empty (`edgesCrossingObstacles` verifies every walkable edge against booth footprints and architectural walls).
9. **Missing Scale Calibration** (`missingScaleCalibration`) — Flags uncalibrated imports or explicit `venue.scaleCalibrated === false` (`valid` requires `missingScaleCalibration === false`).

---

## 4. Draft → Publish → Rollback & Bulk QR Export

- **Publish Version (`publishVersion`):** Saves a timestamped immutable version snapshot (`up to 8 versions` per venue locally, or `server-persisted` when authenticated backend responds `200 OK`).
- **1-Click Rollback (`rollbackVersion`):** Reverts immediately to the previous published snapshot.
- **Bulk Printable QR Export (`exportBulkPrintableQRCards`):** Downloads a print-ready HTML directory containing `"You Are Here"` checkpoint QR plaques for all gates + destination QR cards for venue units.
