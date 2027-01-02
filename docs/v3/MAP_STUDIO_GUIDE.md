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
7. **Unreachable Destinations** (`unreachableDestinations`) — Booth/room IDs that lack a reachable doorway node from `defaultOriginId` after excluding closed and obstacle-crossing edges (blocks `valid` by default unless `options.allowUnreachableDestinations === true`).
8. **Invalid Floor Connections & Obstacle-Crossing Edges** (`invalidFloorConnections`, `edgesCrossingObstacles`) — Both checks block `valid` when non-empty (`edgesCrossingObstacles` inspects every same-floor walkable edge against both architectural walls and non-endpoint booth interior footprints unless `options.allowObstacleEdges === true`).
9. **Missing Scale Calibration** (`missingScaleCalibration`) — Flags uncalibrated imports or explicit `venue.scaleCalibrated === false` (`valid` requires `missingScaleCalibration === false`).

---

## 4. Draft → Publish → Conflict Recovery → Rollback & Bulk QR Export

- **Publish Version (`publishVersion`):** Saves a local browser draft (`browser-local-draft`) when no admin token is supplied, or commits an atomic revision (`server-persisted`) via `POST /api/studio/publish` using `Authorization: Bearer <token>` and `If-Match: <revision>` optimistic concurrency control.
- **409 Conflict Recovery & Rollback (`syncWithServerHead`, `rollbackServerVersion`):** Displays an explicit conflict resolution banner (`#studioConflictBanner`) on HTTP `409 REVISION_CONFLICT` and supports authenticated server revision rollback (`POST /api/venues/:id/rollback` with `If-Match`) distinct from local draft restoration (`rollbackVersion`).
- **Full-Venue Bulk Printable & PKZIP QR Export (`exportBulkPrintableQRCards`, `exportBulkQRZip`):** Exports paginated HTML print sheets (`48` cards/page) or a downloadable `.zip` archive (`svg/<code>.svg`, `manifest.csv`, `signage-sheet.html`) covering all venue checkpoints, units, and facilities with bounded `<= 64`-char permanent `qrId` tokens.
