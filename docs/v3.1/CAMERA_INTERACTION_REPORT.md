# Nazzem Spatial Engine v3.1 — Camera & Premium Interaction Report

## 1. Unified 2D / 3D Camera State Contract (`Finding #43`)

Both `Map2DEngine` (`src/engine2d/Map2DEngine.js`) and `CameraController` / `Map3DEngine` (`src/engine3d/CameraController.js`, `src/engine3d/Map3DEngine.js`) now implement an identical viewport contract:

```ts
interface ViewportState {
  cx: number;       // Venue world X center in meters
  cy: number;       // Venue world Y (3D Z) center in meters
  span: number;     // Visible horizontal world span in meters
  azimuth?: number; // 3D yaw bearing in radians (0 = North)
}
```

- **Seamless Mode Switching (`2D <-> 3D`):** Clicking `#btn2d` or `#btn3d` (or calling `engine.setView('2d' | '3d')`) reads `getViewportState()` from the outgoing renderer and applies `applyViewportState(vp, false)` to the incoming renderer, preserving `{ cx, cy, span }`, active floor (`activeFloor`), selected entity (`selected`), and active route (`route`).
- **Backward Compatibility:** `CameraController.applyViewportState` continues to accept legacy `{ centerX, centerY, spanW }` payloads alongside canonical `{ cx, cy, span }`.
- **Deep-Link Camera Anchor:** `?cam=cx,cy,span` restores identically in both 2D and 3D after venue geometry loads.

---

## 2. Desktop & Mobile Gesture Matrix

| Input / Gesture | 2D Vector Map (`Map2DEngine`) | 3D WebGL Map (`CameraController`) | Verification |
| :--- | :--- | :--- | :--- |
| **Left Mouse Drag** | Smooth floor-plane pan with inertia | World-plane pan (`THREE.MOUSE.PAN`) with frame-rate-independent damping | `tests/e2e-v31.spec.js` (Test 1) |
| **Right Mouse Drag** | Context-menu suppressed; no accidental selection | Smooth azimuth/polar orbit (`THREE.MOUSE.ROTATE`) without accidental click selection | `tests/e2e-v3.spec.js` (Test 2) & `tests/e2e-v31.spec.js` (Test 1) |
| **Middle Mouse Drag** | Pan | Configurable `'pan'` (default) or `'dolly'` via `middleMouseMode` / `setMiddleMouseMode('dolly')` without double-firing wheel zoom (`Finding #79`) | `CameraController.js` |
| **Shift + Left Drag** | — | Dedicated polar tilt adjustment (`minPolarAngle` to `maxPolarAngle`) | `tests/e2e-v31.spec.js` (Test 1) |
| **Mouse Wheel** | Cursor-anchored zoom keeping pointer world point fixed | Custom cursor-anchored ray-plane zoom (`OrbitControls.enableZoom = false` to prevent double zoom) | `tests/e2e-v31.spec.js` (Test 1) |
| **Click vs Drag Guard** | `6 px` movement threshold (`movedPx > 6`) suppresses booth click after pan | `6 px` pointer delta & drag state suppresses raycast pick on release | `tests/e2e-v31.spec.js` (Test 1) |
| **Mobile Touch (Orbit/2D)** | 1-finger pan + 2-finger pinch-zoom around pinch midpoint | 1-finger pan + 2-finger pinch-zoom, twist-rotate, and parallel vertical tilt | `tests/e2e-v31.spec.js` (Test 4) |
| **Mobile First-Person Touch** | — | Single-finger touch drag directly rotates `fp.yaw` and `fp.pitch` with obstacle collision protection | `tests/e2e-v31.spec.js` (Test 4 — verified via synthetic `PointerEvent('pointerdown'/'pointermove', { pointerType: 'touch' })` dispatch on `#glCanvas` in emulated mobile viewports) |

---

## 3. Spatial Orientation, Exploded Cutaway & OS Reduced-Motion Support

1. **Interactive Mini-Map Radar (`#miniMapWrap` / `#miniMapSvg` — `Findings #18, #81`):**
   - Renders a live scaled overview of the active floor's hall perimeter, section footprints, contiguous per-floor active route polylines (split cleanly across floor transitions without drawing false lines across intermediate floor visits), selected destination pin, and the exact camera viewport bounds (`Map2DEngine.getCurrentViewBoxBounds()` intersected with the hall perimeter).
   - Clicking or tapping anywhere on `#miniMapSvg` flies the active 2D or 3D camera directly to the clicked world coordinates.
2. **3D Multi-Floor Exploded Cutaway View (`#explodeBtn` — `Findings #6, #7, #8, #9, #10`):**
   - Elevates upper-floor architecture (`f2Group`), all upper-floor booth detail batches (`BoothFactory.floorDetailGroups` across custom walls, LOD 1 walls/rims, LOD 2 fascias/shelves/counters, and LOD 3 spatial furniture chunks, while preserving the active `GraphicsQualityManager` `showDecor` preset), attached upper-floor `.glb` models, `SelectionHighlighter` pins/halos, and `SmartLabelManager` HTML overlays in lockstep (`+8.0 m` vertical cutaway separation per upper floor).
3. **Compass, Tour Floor Elevation & Perspective Modes (`#compassBtn`, `#rotl`, `#rotr`, `#topBtn`, `#resetBtn` — `Finding #86`):**
   - Live CSS compass needle rotation synced to camera azimuth, 30° yaw step buttons, instant top-down toggle (`polar = 0.01 rad`), guided-tour camera elevation resolved dynamically from `data.venue.floors` for any floor (`F1`, `F2`, `F3+`), and full-venue bounding-box fit accounting for desktop sidebar / mobile bottom-sheet occlusion.
4. **OS Reduced-Motion Accessibility (`Finding #54`):**
   - Reads the operating system / browser `prefers-reduced-motion: reduce` media query (`RenderScheduler` and `Map2DEngine`), converting animated `flyTo` / `animateTo` camera transitions into instant zero-latency jumps and suppressing continuous decorative pulse loops (controlled via OS media query rather than a separate in-app settings toggle).
