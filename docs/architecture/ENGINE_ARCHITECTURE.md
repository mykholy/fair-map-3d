# Fair Map 3D v2.0 — Engine Architecture

## 1. Architectural Principles

Fair Map 3D v2.0 is designed as a **zero-framework, modular indoor mapping and wayfinding engine** optimized for both standalone exhibition deployments (kiosks, desktop browsers, mobile web) and host platform embedding inside **Nazzem** and Laravel backends.

Core design invariants:

1. **Zero Idle GPU Cost:** `RenderScheduler` runs **zero** `requestAnimationFrame` callbacks when the scene is stationary, offscreen, or in a background tab.
2. **O(1) Draw-Call Scaling:** All repeated booth shells, structural frames, shelves, counters, chairs, tables, plants, spotlights, columns, and ceiling fixtures are batched via `THREE.InstancedMesh` and a single packed Fascia Signboard `CanvasTexture` Atlas (`aAtlasUV` custom shader attribute), keeping overview draw calls constant (`57` on scale venues; `156` with 22 bespoke 3D pavilions/facilities) from 100 to 2,000 booths.
3. **Deterministic GPU Memory Lifecycle:** Dynamic route meshes, selection highlights, and scene rebuilds are tracked through `ResourceTracker` so geometries, materials, and textures are explicitly disposed (`0` net buffer/geometry/texture growth across repeated churn cycles).
4. **Single Authoritative State:** Both `Map3DEngine` (Three.js `r170`) and `Map2DEngine` (Vector Inline SVG) observe the same `AppState` `EventTarget`, ensuring instant context-preserving 2D ↔ 3D and Floor (`F1` ↔ `F2`) transitions.

---

## 2. High-Level System Topology

```mermaid
flowchart TB
    Host["Standalone index.html OR Nazzem Host App"] --> SDK["FairMapEngine (Public SDK)"]
    SDK --> Loader["VenueLoader + VenueSchema v2.0.0 (JSON / API / Offline Cache)"]
    Loader --> State["AppState (URL Sync, Floor, View, Theme, Lang, Route, VisitList)"]

    SDK --> Search["DiscoveryEngine (Arabic Norm + Levenshtein Fuzzy + Async Books API)"]
    SDK --> Router["WayfindingEngine (Validated A* + Accessible Elevators + 2-Opt TSP)"]
    SDK --> Studio["MapStudio (Live Authoring, Undo/Redo, BFS & Overlap Validator)"]
    SDK --> Analytics["AnalyticsInterface (Pluggable Host Telemetry)"]

    State --> Map3D["Map3DEngine (Three.js r170 Facade)"]
    State --> Map2D["Map2DEngine (Vector SVG + --u Zoom LOD + Viewport Culling)"]
    State --> UI["UIController (Desktop Sidebar / 3-State Mobile Sheet / Dialogs)"]

    subgraph Engine3D["3D Subsystem (src/engine3d/ & src/core/)"]
        Sched["RenderScheduler (Single RAF + Shadow Cache + Context Recovery)"]
        Qual["GraphicsQualityManager (Auto / Low / Medium / High / Ultra)"]
        LOD["LODManager (Screen-Space 4-Tier Hysteresis: LOD 0..3)"]
        Assets["AssetRegistry (Packed Fascia Atlas + Baked Floor AO/Lightmap + GLTF)"]
        Arch["ArchitectureBuilder (Glazed Curtain Walls + Columns + Light Pools + F2)"]
        Booths["BoothFactory (11 Templates via InstancedMesh + O(1) Picking)"]
        Facs["FacilityFactory (Theater, VIP, Companion Gallery, Kids, Cafes, Elevator)"]
        Cam["CameraController (6 Modes + Cursor Zoom + Input Interruption + FP Collision)"]
        Sel["SelectionHighlighter (Zero-Alloc Hover + Orange Footprint + 3D Teardrop Pin)"]
        Route3D["RouteRenderer3D (Elevated Glowing Ribbon + Flowing White Dots/Dashes)"]
        Labels["SmartLabelManager (Matrix Dirty Check + Spatial Collision Grid + Clustering)"]
    end

    Map3D --> Sched
    Map3D --> Qual
    Map3D --> LOD
    Map3D --> Assets
    Map3D --> Arch
    Map3D --> Booths
    Map3D --> Facs
    Map3D --> Cam
    Map3D --> Sel
    Map3D --> Route3D
    Map3D --> Labels
```

---

## 3. Module Responsibilities & Ownership

| Layer | Module Path | Responsibility |
| :--- | :--- | :--- |
| **Public SDK** | `src/FairMapEngine.js` | Entry-point facade (`FairMapEngine.create(options)`). Orchestrates initialization, deep-link restoration, live venue reloads (`loadVenue`), programmatic selection (`selectBooth`), routing (`navigate`), quality control, event subscription, and clean teardown (`destroy`). |
| **Core Scheduling** | `src/core/RenderScheduler.js` | Owns the **single** `requestAnimationFrame` loop. Separates one-shot invalidations (`invalidate()`) from named continuous channels (`startContinuous('camera' \| 'route' \| 'tour')`). Freezes `renderer.shadowMap.autoUpdate = false` and triggers shadow rendering only on `invalidateShadows()`. Suspends on `visibilitychange` and `IntersectionObserver`, and handles `webglcontextlost` / `webglcontextrestored`. |
| **Adaptive Quality** | `src/core/GraphicsQualityManager.js` | Manages `Auto`, `Low`, `Medium`, `High`, and `Ultra` presets. Detects software rasterizers (e.g., SwiftShader) and device concurrency, monitors rolling frame times with a `4.5s` hysteresis cooldown, and scales DPR, shadow map resolution, floor lightmap usage, decorative props, and label budgets. |
| **Resource Lifecycle** | `src/core/ResourceTracker.js` | Tracks geometries, materials, textures, and DOM event listeners; provides `disposeGroupChildren(group)` so transient meshes never leak WebGL buffers. |
| **Perf Debugger** | `src/core/PerformanceOverlay.js` | Optional developer HUD (`?debug=1` or Settings toggle) reporting FPS, Avg/P95 render ms, draw calls, triangles, active LOD, textures, geometries, DPR, quality preset, and active animation channels. |
| **Analytics Hook** | `src/core/AnalyticsInterface.js` | Dispatches structured interaction telemetry (`engine_ready`, `booth_selected`, `route_created`, `search_performed`, `studio_export`) to `CustomEvent('fairmap:analytics')` and optional host callbacks. |
| **Schema & Loader** | `src/data/VenueSchema.js`<br>`src/data/VenueLoader.js` | Normalizes legacy split v1 JSON or unified v2 Nazzem payloads into schema `2.0.0`, validates AABB overlaps and BFS nav-graph connectivity, caches last-known-good snapshots for offline recovery, and generates deterministic `100`–`2,000` booth test venues (`?booths=N`). |
| **Asset Pipeline** | `src/data/AssetRegistry.js` | Generates and caches the packed `CanvasTexture` Fascia Atlas (up to 2,048 booths in 1 texture), dark-navy bookshelf spine atlas, illuminated manuscript texture, baked floor contact-AO + spotlight pool lightmap, shared unit geometries, and lazy-loaded `GLTFLoader` models with license records. |
| **Dynamic LOD** | `src/engine3d/LODManager.js` | Projects a reference `3m` booth extent into screen pixels (`projectedBoothPx`) and evaluates upward (`[0, 29, 52, 88]`) vs. downward (`[0, 24.5, 44, 74]`) hysteresis bands across **LOD 0** (Overview) through **LOD 3** (Close-Up). |
| **3D Scene Builders** | `src/engine3d/ArchitectureBuilder.js`<br>`src/engine3d/BoothFactory.js`<br>`src/engine3d/FacilityFactory.js` | Construct the glazed exhibition perimeter, columns, baked lightmap floor, mezzanine `F2`, 11 data-driven instanced booth templates, custom `onBeforeCompile` `aAtlasUV` vertical fascia planes, and recognizable 3D special facilities (Theater, VIP Lounges, Companion Gallery, Kids Area, Pavilions, Cafés, Kiosks, Glass Elevator). |
| **3D Camera** | `src/engine3d/CameraController.js` | Snappy map controller (`0.14` damping) supporting cursor-centered zoom, instant user-input transition cancellation, desktop sidebar framing offset, keyboard navigation, Fullscreen API, AABB collision-protected First-Person Walkthrough, and Guided Route Tour. |
| **Selection & Route 3D** | `src/engine3d/SelectionHighlighter.js`<br>`src/engine3d/RouteRenderer3D.js` | Pooled zero-allocation hover pad, orange footprint glow, concentric target ring, glossy 3D orange teardrop pin, and elevated rounded blue route ribbon with high-contrast border and animated white dots/dashes across `F1` and `F2`. |
| **Smart 3D Labels** | `src/engine3d/SmartLabelManager.js` | Projects 3D anchors into `.label-layer` HTML pills only when the camera matrix or state signature changes. Enforces priority ordering (`Route Endpoints > Selected > Gates > Sections > Facilities > Booths`), dynamic text-width collision avoidance, `+N` cluster pills, and safe-area viewport culling. |
| **2D Vector Engine** | `src/engine2d/Map2DEngine.js` | Preserves crisp inline SVG vector rendering enhanced with dark/light spotlight ambiance, hover states, rounded 3-layer animated routes, dynamic `--u` stroke/font scaling (`far`/`mid`/`near`), viewport label culling for 2,000-booth venues, and Map Studio nav-graph overlay. |
| **Wayfinding** | `src/navigation/WayfindingEngine.js` | Validates and traverses the multi-floor aisle graph via A* with main-aisle preference, `accessibleOnly` wheelchair elevator routing, restricted/closed edge filtering, exact booth entrance snapping, corner fillets, bilingual landmark turn-by-turn steps, and Nearest-Neighbor + `2-Opt` multi-stop visit optimization. |
| **Search & Discovery** | `src/search/DiscoveryEngine.js` | Performs Arabic/English normalization, booth code canonicalization (`a12` → `A-12`), bounded Levenshtein fuzzy typo matching, `<mark>` text highlighting, recent/suggested queries, conditional async Books API integration with `AbortController` and offline fallback, and navigable route-distance nearby facility ranking. |
| **Authoring Studio** | `src/studio/MapStudio.js` | Live visual authoring layer (`?studio=1` or toolbar button) supporting object creation, grid-snapped move/resize/rotate, template/metadata editing, temporary aisle edge closures, 50-step Undo/Redo stack, schema validation, and JSON import/export. |
| **UI & State** | `src/ui/UIController.js`<br>`src/state.js`<br>`src/i18n.js`<br>`src/qr.js` | Manages the desktop floating sidebar, 3-state touch-draggable mobile bottom sheet (`collapsed`, `half/nav-on`, `expanded`), bilingual RTL/LTR dictionary, high-contrast/kiosk/theme controls, and zero-dependency client-side QR SVG generation. |

---

## 4. Backwards Compatibility Shims

To preserve compatibility with existing scripts and external imports from v1 (`b92afaf`), legacy module paths remain intact as lightweight ES module re-exports:

- `src/engine-3d.js` → re-exports `Map3DEngine`
- `src/engine-2d.js` → re-exports `Map2DEngine`
- `src/routing.js` → re-exports `WayfindingEngine as RoutingEngine`
- `src/search.js` → re-exports `DiscoveryEngine as HybridSearchEngine`, `normalizeArabic`, `normalizeBoothCode`
- `src/ui.js` → re-exports `UIController`
