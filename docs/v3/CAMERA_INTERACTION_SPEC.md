# Nazzem Spatial Engine v3.0 — Camera & Unified Input Specification

## 1. Unified Desktop & Mobile Gesture Contract

### Desktop Mouse & Keyboard
| Input Gesture | Behavior | Implementation Detail (`CameraController.js` & `Map2DEngine.js`) |
| :--- | :--- | :--- |
| **Left Mouse Drag** | **Map Pan** across active floor plane | `OrbitControls.mouseButtons.LEFT = THREE.MOUSE.PAN` (`screenSpacePanning = false`). |
| **Right Mouse Drag** | **Orbit Rotation** (azimuth & polar) | `OrbitControls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE`; suppressed from entity click picking (`e.button === 0` guard in `Map3DEngine.bindPickingEvents`). |
| **Middle Mouse Drag** | **Configurable Pan or Dolly** (default `'pan'`, optional `'dolly'`) | `cameraCtrl.middleMouseMode` (`'pan'` default) and `cameraCtrl.setMiddleMouseMode('pan' \| 'dolly')`. |
| **Shift + Left Drag** | **Dedicated Camera Pitch / Tilt** | Custom capture-phase pointer listener maps vertical drag `dy` directly to spherical polar angle `[minPolarAngle, maxPolarAngle]`. |
| **Mouse Wheel** | **Zoom Toward Cursor** | Analytical ray-plane ground intersection before & after clamped dolly step (`[minDistance, maxDistance]`) shifts both `camera.position` and `controls.target` so the world point under the cursor remains anchored. |
| **Single Left Click (`<= 6px` move)** | **Select Entity & Auto-Route** | Deferred pointer capture in 2D and `6px` movement threshold in 2D/3D prevent accidental selection during pan/orbit drags. |
| **Double Left Click** | **Smooth Focus** | Smoothly flies to hit entity (`22m` 3D / `26m` 2D) or zooms `~0.6×` toward the clicked floor coordinate. |
| **Keyboard (`WASD` / Arrows / `+/-`)** | **Accessible Map Pan / Walk & Zoom** | Pans map target in overview modes; drives collision-protected movement in `first-person` mode. |

### Mobile & Tablet Touch
| Touch Gesture | Behavior | Implementation Detail |
| :--- | :--- | :--- |
| **1-Finger Drag** | **Smooth Floor Pan** with frame-rate-independent damping | `touches.ONE = THREE.TOUCH.PAN` in 3D; deferred pointer-capture viewBox pan in 2D. |
| **2-Finger Pinch** | **Midpoint-Anchored Zoom** | Scales camera distance / SVG `viewBox` anchored to the two-finger midpoint `(midX, midY)`. |
| **2-Finger Twist** | **Azimuth Rotation** (3D) | `Math.atan2` delta between touch pair rotates spherical `theta` smoothly. |
| **2-Finger Parallel Vertical Drag** | **Controlled Tilt** (3D) | Parallel vertical centroid delta adjusts polar pitch without conflicting with pinch scale. |

---

## 2. Eight Supported Camera Modes

1. `overview` — Full-venue framing derived dynamically from `venue.hall` dimensions and active floor elevation.
2. `top-down` (`top` alias) — Orthographic-like `0.01 rad` polar plan perspective aligned North.
3. `isometric` — Balanced architectural `45°` elevation (`polar ≈ 0.74 rad`) for spatial depth and clear aisle legibility.
4. `free-orbit` (`perspective` alias) — Unrestricted damped exploration within safe floor polar & pan bounds.
5. `destination-focus` (`closeup` alias) — Close-range framing (`22–30m`) offset for desktop sidebar / mobile sheet occlusion.
6. `route-overview` — Bounding-box framing across active-floor route polyline coordinates with comfortable margin.
7. `first-person` — Eye-level (`1.7m` above active floor elevation) corridor walkthrough with padded AABB obstacle & wall collision protection (`isBlocked(x, z)`).
8. `guided-tour` — Play/Pause/Speed (`0.5×`, `1×`, `2×`) spline traversal along the active route with look-ahead tangent orientation and instant user-input interruption.

---

## 3. Occlusion-Aware Framing, 2D↔3D Sync & Reduced Motion

- **UI Occlusion Compensation:** Desktop framing shifts the focal target horizontally when the `386px` sidebar is expanded (and zeroes the offset when collapsed via `#collapsePanelBtn`); mobile framing shifts vertically when the bottom sheet is in `nav-on` half-state.
- **2D↔3D Viewport Synchronization:** `getViewportState()` exports `{ cx, cy, span }` in calibrated venue meters and `applyViewportState()` restores the exact center and span when toggling between `2D` and `3D`.
- **Interruptibility & Reduced Motion:** Any `pointerdown`, `wheel`, `touchstart`, or `keydown` cancels active `flyTo` transitions on the exact frame. When `prefers-reduced-motion: reduce` is enabled, transitions snap cleanly without motion sickness.
