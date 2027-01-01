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
| **Mobile First-Person Touch** | — | Single-finger touch drag directly rotates `fpYaw` and `fpPitch` (`Finding #78`) with obstacle collision protection | `tests/e2e-v31.spec.js` (Test 4) |

---

## 3. New v3.1 Spatial Orientation & Presentation Controls

1. **Interactive Mini-Map Radar (`#miniMapWrap` / `#miniMapSvg`):**
   - Renders a live scaled overview of the active floor's hall perimeter, section footprints, active route polyline, selected destination pin, and a real-time camera viewport frustum rectangle (`updateMiniMapViewport`).
   - Clicking or tapping anywhere on `#miniMapSvg` flies the active 2D or 3D camera directly to the clicked world coordinates.
2. **3D Multi-Floor Exploded Cutaway View (`#explodeBtn`):**
   - Smoothly elevates upper floor groups (`floorIdx * 14 m` vertical separation) and reveals all floors simultaneously so visitors and operators can inspect multi-floor vertical elevator/ramp/escalator routes in full 3D context.
3. **Compass & Perspective Modes (`#compassBtn`, `#rotl`, `#rotr`, `#topBtn`, `#resetBtn`):**
   - Live CSS compass needle rotation synced to camera azimuth, 30° yaw step buttons, instant top-down toggle (`polar = 0.01 rad`), and full-venue bounding-box fit accounting for desktop sidebar / mobile bottom-sheet occlusion.
4. **Reduced Motion Accessibility:**
   - Honors both OS `prefers-reduced-motion: reduce` and the in-app Reduced Motion toggle (`state.reducedMotion`), converting animated `flyTo` transitions into instant zero-latency jumps and pausing continuous decorative pulse loops.
