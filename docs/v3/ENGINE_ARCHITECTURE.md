# Nazzem Spatial Engine v3.0 — Core Engine Architecture

## 1. Architectural Vision & Multi-Industry Separation

**Nazzem Spatial Engine v3.0** (`FairMapEngine` / `NazzemSpatialEngine`) transforms the indoor map codebase into a domain-agnostic spatial visualization, wayfinding, and digital-twin platform supporting 10 indoor domains (`exhibition`, `mall`, `hospital`, `airport`, `university`, `museum`, `hotel`, `office`, `convention`, `warehouse`).

All exhibition-specific assumptions are decoupled from the core rendering, wayfinding, state, and authoring modules and replaced with configurable `VenueSchema` v3.0.0 entities, templates, and domain terminology tables (`VENUE_DOMAIN_LABELS`).

---

## 2. Layered Module Topology

```mermaid
flowchart TB
    Host["Host Platform (Standalone Browser / Nazzem SDK / Laravel Iframe Bridge)"] --> SDK["NazzemSpatialEngine (src/FairMapEngine.js)"]

    SDK --> Loader["VenueLoader & VenueSchema v3.0.0 (Normalization, XSS Sanitizer, 9-Rule Validator)"]
    SDK --> State["AppState v3.0 (Versioned Deep Links, History Popstate, Favorites, Layers)"]
    SDK --> Router["WayfindingEngine v3.0 (Multi-Entrance A*, Accessible Ramps/Elevators, Collision Checks)"]
    SDK --> Search["DiscoveryEngine v3.0 (12-Dimension Fuzzy Arabic/English + Synonym Index)"]
    SDK --> AI["SpatialAssistant + VoiceController (16 Validated Read-Only Tools + STT/TTS)"]
    SDK --> Studio["MapStudio v3.0 + FloorPlanIngestionPipeline (SVG/GeoJSON/DXF/PNG/GLB -> Publish/Rollback)"]
    SDK --> Ext["SpatialExtensions (BLE/UWB/Wi-Fi Positioning, Occupancy, Sensors, AR Waypoints)"]

    State --> Map3D["Map3DEngine (Three.js r170, InstancedMesh, 4-Tier LOD, 32-Col Atlas, On-Demand RAF)"]
    State --> Map2D["Map2DEngine (Zoom-Adaptive Inline SVG, Deferred Pointer Capture, Viewport Code Pool)"]
    State --> UI["UIController v3.0 (Adaptive Desktop Sidebar / Mobile Bottom Sheet, QR & Print Sheets)"]
```

---

## 3. Module Ownership & Responsibilities

| Subsystem | Module Path | Core Responsibility |
| :--- | :--- | :--- |
| **Public SDK Facade** | `src/FairMapEngine.js` | Lifecycle (`initialize`, `destroy`), automatic WebGL→2D graceful fallback, `popstate` sync, origin-checked `postMessage` iframe bridge, and 10 structured events (`map.ready`, `entity.selected`, `route.calculated`, etc.). |
| **State & URL Contract** | `src/state.js` | Central reactive `EventTarget` store, SSR/Node-safe guards, bounds-clamped URL query hydration, `pushState`/`replaceState` loop prevention, itinerary & favorites storage. |
| **Schema & Multi-Venue Loader** | `src/data/VenueSchema.js`, `src/data/VenueLoader.js` | `v3.0.0` schema normalizer, recursive `__proto__` pollution stripping, CSS/URL XSS sanitization, 19 multi-industry 3D unit templates, 4 real multi-floor venue bundles (`riyadh`, `mall`, `hospital`, `office`), and O(N) `5,000`-entity synthetic generator. |
| **3D WebGL Renderer** | `src/engine3d/Map3DEngine.js`, `BoothFactory.js`, `FacilityFactory.js`, `ArchitectureBuilder.js`, `RouteRenderer3D.js`, `SmartLabelManager.js` | Single-scheduler on-demand rendering (`0` idle RAF), cached static directional shadows, `InstancedMesh` architecture & domain-adaptive interior fixture atlases (`bookshelf`, `retail`, `clinical-office`), per-floor segmented 3D route ribbons, and screen-space collision-culled HTML labels. |
| **Unified Camera Controller** | `src/engine3d/CameraController.js` | Map-first input (`Left = Pan`, `Right = Orbit`, `Shift+Left = Tilt`, cursor-anchored wheel zoom, 2-finger pinch/twist/tilt), 8 camera modes, interruptible transitions, first-person AABB collision, and 2D↔3D viewport state synchronization. |
| **2D Vector Map Renderer** | `src/engine2d/Map2DEngine.js` | Crisp inline SVG plan with `--u` zoom-adaptive strokes, deferred pointer capture (`> 6px` threshold), clickable 2D facility pins, custom Studio walls/walkable corridors/polygon booths, accessible teal route ribbons, and clickable floor-transition badges (`F1 → F2`). |
| **Geometry-Validated Wayfinding** | `src/navigation/WayfindingEngine.js` | Multi-entrance A* search, directed `oneWay` & closed corridors, step-free `elevator`/`ramp` vs `escalator`/`stairs` filtering, Liang-Barsky 2D segment-vs-AABB obstacle collision validation, safe L-jog doorway connectors, collision-checked Bézier corner fillets, k-shortest alternative routes, and 2-Opt multi-stop TSP optimizer. |
| **Universal QR Engine** | `src/qr.js` | Dependency-free ISO/IEC 18004 encoder (`Versions 1..20`, up to `858` UTF-8 bytes with BCH `(18,6)` version blocks) + round-trip `decodeQRMatrix` / `decodeQRSvg` verifier, PNG/SVG export, `"You Are Here"` checkpoint cards, and bulk printable HTML sheets. |
| **Voice & AI Spatial Guide** | `src/ai/SpatialAssistant.js`, `src/ai/VoiceController.js` | Provider-independent server proxy adapter + zero-latency deterministic multilingual intent resolver (Egyptian, Saudi, MSA, English), 16 frozen read-only visitor tools, prompt-injection stripping, and Web Speech STT/TTS step guidance. |
| **Visual Authoring & Ingestion** | `src/studio/MapStudio.js`, `src/ingestion/FloorPlanIngestionPipeline.js` | XSS-sanitized SVG, GeoJSON, Venue JSON, ASCII DXF, GLB, and raster PNG/JPEG CV extraction with confidence scoring, 2D drag with edge snapping & alignment guides, multi-select, 50-step Undo/Redo, 9-rule validator, and versioned Draft → Publish → Rollback workflow. |
| **Hardware & Twin Extensions** | `src/extensions/SpatialExtensions.js` | Explicit provider registries for BLE/UWB/Wi-Fi indoor positioning, live occupancy, digital-twin sensors, live schedules, and WebXR/AR metric waypoints (`status: 'awaiting_provider'` until real providers attach). |

---

## 4. Resilience & Resource Lifecycle Guarantees

1. **Deterministic Disposal (`ResourceTracker`):** Every Three.js geometry, material, texture, DOM listener, and RAF timer is tracked and disposed on `rebuildScene()` and `destroy()`, preventing GPU buffer leaks across venue switches and 2D/3D toggles.
2. **Automatic WebGL→2D Fallback:** When WebGL context creation is unavailable or blocked (`?nowebgl=1` or restricted hardware), `FairMapEngine.initialize()` catches initialization cleanly, disables 3D controls, activates full-featured 2D vector mode, and surfaces an honest notification banner without uncaught exceptions.
3. **WebGL Context Loss Recovery:** `RenderScheduler` intercepts `webglcontextlost` and `webglcontextrestored`, suspending RAF ticks while lost and re-uploading theme/shadow states upon restoration.
