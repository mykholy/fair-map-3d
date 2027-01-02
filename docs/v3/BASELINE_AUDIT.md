# Nazzem Spatial Engine v3.0 — Phase 0 Baseline Product & Technical Audit

- **Audited Repository:** `https://github.com/mykholy/fair-map-3d`
- **Verified `main` HEAD Commit:** `5308780f8859c7bc2817da6da06e13ea86a2768b` (clean working tree)
- **Integration Branch Created:** `feature/nazzem-spatial-engine-v3`
- **Live Staging Audited:** `https://map-staging.nazzem.arrays.sa/` (`HTTP 200 OK`, real Chromium desktop `1280×712` & mobile `390×844`)
- **Primary Reference Audited:** `https://saudibookfairs.com/map/?q=جورس` (`HTTP 200 OK`, real Chromium desktop & mobile)

---

## 1. Executive Summary of Evidence-Backed Findings

Live browser testing on `map-staging.nazzem.arrays.sa` paired with a 25-module line-by-line inspection of commit `5308780` confirmed that Fair Map 3D v2.0 has a fast, leak-free WebGL instancing foundation (`~57–156` overview draw calls, `0` idle RAF, `0` 10-cycle GPU buffer leaks), **but exhibits critical interaction, deep-linking, geometry, domain-coupling, and deployment-security gaps** that prevent it from serving as a multi-industry indoor spatial platform:

### Top 10 Verified Baseline Issues

1. **Broken 2D Booth Selection on Staging (`src/engine2d/Map2DEngine.js:462`):**
   - Calling `this.svg.setPointerCapture(e.pointerId)` unconditionally inside `pointerdown` retargets `pointerup` and the browser's synthesized `click` event to `<svg id="map2d">` instead of `<rect class="booth" data-booth-id="...">`. Consequently, clicking or double-clicking booths directly on the 2D map fails to select them or start navigation.
2. **Inverted Desktop 3D Mouse Buttons vs. Map Convention & Reference (`src/engine3d/CameraController.js:20-31`):**
   - Staging leaves `OrbitControls` at its 3D-CAD defaults (`Left-drag = Orbit Rotate`, `Right-drag = Pan`). Both the live reference site and map conventions (Google/Apple Maps) use **`Left-drag = Map Pan`**, **`Right-drag = Orbit Rotate`**, and **`Shift + Drag = Tilt`**.
   - Additionally, `Map3DEngine.js:390` does not check `e.button === 0`, so right-clicking a booth without dragging accidentally selects it.
3. **Wheel Zoom Drift & Missing 2D ↔ 3D Viewport Continuity (`CameraController.js:140-158`, `UIController.js:412-433`):**
   - Custom wheel ground-plane lerp only nudges target on zoom-in (`shift > 0`) while `OrbitControls` dollies simultaneously, causing lateral target drift instead of anchoring the world point under the cursor.
   - Switching `3D ↔ 2D` when no route/selection is active resets or leaves stale camera bounds rather than synchronizing `(centerX, centerY, spanMeters, azimuth)`.
4. **Two-Click Routing Friction vs. 1-Click Automatic Routing (`UIController.js:780-802`):**
   - On the live reference, clicking any booth on the map immediately highlights the booth, opens its details, **and automatically computes and displays the walking route** from the active/default entrance. Staging requires a second click on `"وجّهني إلى الجناح"`.
5. **Missing Rich Entity Metadata & Exhibition-Only Lock-In (`VenueSchema.js`, `DiscoveryEngine.js:39-51`, `BoothFactory.js`):**
   - Hardcoded around `booths`, `publisherAr/En`, `books`, and section regex `[A-G]`. Missing `venueType`, buildings, generic entity types (`shop`, `room`, `clinic`, `department`, `office`), multiple entrances (`entrances[]`), descriptions, images, logos, opening hours, websites, contact info, availability statuses, and related entities.
6. **Route Geometry Obstacle-Crossing Risks (`WayfindingEngine.js:170-218, 347-362`, `RouteRenderer3D.js:119-136`):**
   - `pointHitsBooth()` checks only a single midpoint of Bézier corner fillets against `booths` (ignoring solid `zones` and `restrictedAreas`), and straight endpoint connectors (`up to 12m`) perform zero segment-vs-obstacle collision checks.
   - Missing `ramp` vs. `escalator` accessibility distinction, one-way corridors, configurable walking speed, alternative routes, turn chevrons, and per-floor 3D route splitting (cross-floor 3D ribbon currently draws a diagonal mid-air ramp between `y=0.22` and `y=5.88`).
7. **Incomplete Deep-Link Contract & Silent QR Truncation (`state.js:40-99`, `qr.js:73-85`):**
   - Staging ignores `?venue=riyadh&booth=A-26` (`?booth=`, `?venue=`, `?room=`, `?facility=`, `?poi=`, `?checkpoint=`, and `?accessible=1` are unimplemented; `popstate` browser Back/Forward is unhandled).
   - `src/qr.js` only defines QR Versions `1..10` (`271` bytes max) and **silently slices** longer UTF-8/multi-stop URLs (`bytes.slice(0, maxPayload)`), producing scannable QR codes with truncated broken URLs. QR modals also lack PNG/SVG download, print-ready signage cards, WhatsApp/Web Share API, and bulk admin export.
8. **Confirmed Staging Static File Exposure & XSS Vectors (`https://map-staging.nazzem.arrays.sa/package.json`, `UIController.js`):**
   - Live check confirmed `GET /package.json` returns `200 OK` on staging (exposing internal scripts and package metadata because Nginx serves repository root `/` without file/directory deny rules). `server.mjs` also lacks a static directory allowlist and trailing `path.sep` traversal check.
   - Imported JSON `color` and `id` fields are interpolated unescaped into `style="--zc:${z.color}"` and `data-*` attributes in `UIController.js:870, 878, 996, 1142, 1767`.
9. **Mobile Ergonomics & Default Night Theme (`styles.css`, `state.js:192-198`):**
   - `themeMode = 'auto'` switches staging to Dark Mode every evening (`>= 18:00`), whereas the reference opens in crisp architectural daylight (`light`) by default and avoids thick native white scrollbars on RTL panels.
   - On `390×844` mobile, header buttons (`32×32px`) and chips (`26–30px`) are under the `44×44px` accessibility target, and the collapsed sheet (`164px`) clips active search tabs.
10. **Missing WebGL-Unavailable 2D Fallback & v3 Platform Capabilities:**
    - If `new THREE.WebGLRenderer()` throws on restricted devices, `FairMapEngine.init()` aborts before `Map2DEngine` and `UIController` finish booting.
    - Missing Phase 8 Voice/AI Assistant, Phase 9 Full Polygon/Wall/Layer Map Studio with Draft→Publish→Rollback, Phase 10 Multi-Format Floor Plan Ingestion, Phase 12 Digital Twin Extension Adapters, and Phase 13 v3 SDK + TypeScript/OpenAPI contracts.

---

## 2. Must-Preserve v2.0 Functionality (Zero-Regression Contract)

All upgrades in `feature/nazzem-spatial-engine-v3` must preserve:
- **O(1) Instanced 3D Performance:** `THREE.InstancedMesh` batching + packed `CanvasTexture` fascia atlas (`aAtlasUV` shader), `shadowMap.autoUpdate = false`, single `RenderScheduler` (`0` RAF when idle), `GraphicsQualityManager` (`Auto / Low / Medium / High / Ultra`), and deterministic `ResourceTracker` disposal (`0` net GPU leaks).
- **Backwards-Compatible v1/v2 APIs & URLs:** Legacy URLs (`?q=`, `?from=&to=`, `?visit=`, `?a11y=1`, `?view=2d|3d`), legacy `FairMapEngine` methods (`create`, `loadVenue`, `selectBooth`, `navigate`, `setView`, `setFloor`, `setLanguage`, `setQuality`, `getTelemetry`, `on`, `off`, `destroy`), legacy re-export shims (`src/engine-3d.js`, `src/engine-2d.js`, `src/routing.js`, `src/search.js`, `src/ui.js`), and `/api/books?q=...` (including `?fail=1` `503` resilience banner).
