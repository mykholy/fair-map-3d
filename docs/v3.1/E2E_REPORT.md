# Nazzem Spatial Engine v3.2 — Comprehensive Cross-Browser E2E & Automated QA Report

## 1. Test Matrix Overview & Honest Input / Emulation Disclosure (`Finding #55`, `P2.16`)

All automated unit, negative-regression, atomic OCC, ZBar C QR decoding, live `/usr/sbin/nginx` + Forge auto-rollback, and Playwright browser E2E suites were executed end-to-end against real browser engines (**Chromium**, **Firefox**, and **WebKit**).

> **Honest Input & Device Coverage Disclosure (`Finding #55`, `P2.16`):**
> - Desktop pan, cursor-anchored wheel zoom, right-drag orbit, Shift+drag tilt, Mini-Map clicks, `.glb` file uploads, Studio publishing/conflict recovery, and cross-venue Browser Back/Forward (`popstate`) use **real Playwright browser mouse, keyboard, file-input, and navigation events**.
> - Mobile Android (`Pixel 7`, `412×915`) and iPhone (`iPhone 14`, `390×844`) checks run inside **Playwright mobile viewport & touch emulation (`isMobile: true, hasTouch: true`)**, not physical Android or iPhone handsets (no physical mobile devices are attached to this headless Linux VM).
> - In Test 4, the First-Person single-finger touch-look check dispatches **synthetic `PointerEvent` instances** (`pointerType: 'touch'`) inside `page.evaluate` on `#glCanvas` to verify `CameraController`'s touch-look event handler when WebGL is active, whereas `#mobileLangBtn` uses Playwright's `page.tap()`.

| Test Suite | Command | Browser / Runtime | Suites / Tests | Result |
| :--- | :--- | :--- | :---: | :---: |
| **v3 + v3.1 + v3.2 Unit, Negative Regressions, ZBar & Live Nginx/Forge** | `npm run test:unit` | Node.js 22 + Poppler + ZBar + `/usr/sbin/nginx` | **18 / 18** | **PASS (`0` failures)** |
| **v3.1 / v3.2 Cross-Browser Production Hardening** | `npm run test:e2e:cross` | **Chromium + Firefox + WebKit** | **15 / 15** (`5 × 3`) | **PASS (`0` failures)** |
| **v3.0 Full Acceptance & Security Suite** | `npx playwright test tests/e2e-v3.spec.js` | Chromium (`1440×900` & `390×844`) | **5 / 5** | **PASS (`0` failures)** |
| **v2.0 Regression & 18-Snapshot Visual Suite** | `npx playwright test tests/e2e.spec.js` | Chromium (`1440×900`, `768×1024`, `390×844`) | **6 / 6** | **PASS (`0` failures)** |

---

## 2. Cross-Browser (`Chromium` / `Firefox` / `WebKit`) Results Breakdown (`tests/e2e-v31.spec.js`)

| # | Acceptance Scenario | Chromium | Firefox | WebKit | Key Verified Invariants |
| :-: | :--- | :---: | :---: | :---: | :--- |
| **1** | **Desktop RTL/LTR, Real Mouse Gestures, UI `RouteWorker`, 2D↔3D Camera Contract, Mini-Map Radar & Full 3D Exploded Cutaway** | **PASS** | **PASS** | **PASS** | Real DOM booth click routes off-thread via `RouteWorker` (`ui._lastAsyncRouteMeta.fromWorker === true`); real mouse left-drag pan without accidental selection; cursor-anchored wheel zoom; Mini-Map radar click-to-fly; unified `{cx, cy, span}` 2D↔3D sync; right-drag orbit & Shift+drag tilt; 3D `#explodeBtn` cutaway verifying **both** `archF2Y >= 7.5 m` and `boothDetailF2Y >= 7.5 m` (`Finding #21`) + exploded highlighter/labels; `0` uncaught `pageerror`s. |
| **2** | **Real Server-Persisted Map Studio Lifecycle (Edit -> UI Publish -> Backend Restart -> Fresh Visitor Browser -> Rollback)** | **PASS** | **PASS** | **PASS** | Admin enters Bearer token into `#stAdminTokenInput`, edits unit, clicks `#stPublishBtn` (`server-persisted`, `revision: 2`); stale `expectedRevision: 1` rejected with `409 REVISION_CONFLICT`; **backend `server.mjs` killed (`SIGTERM`) and restarted**; **unrelated fresh visitor browser (`localStorage` empty)** loads `/?venue=office` and receives `revision: 2`; Admin publishes `r3` then clicks `#stRollbackBtn` -> fresh visitor reload verifies `r4` restores `r2` content. |
| **3** | **Deployed `/map/` Base Path, Bounded Permanent Dynamic QR Survival, Cross-Venue `popstate` & Oversized QR Alert** | **PASS** | **PASS** | **PASS** | `/map/?venue=riyadh&qr=qr-riyadh-A-26` loads all relative assets & auto-routes to `A-26`; switching to `mall` + computing route + 2-step `page.goBack()` clears route on route-free `mall` entry and reloads `riyadh` dataset on cross-venue back; `page.goForward()` restores `mall`; `> 858`-byte URL displays `[data-qr-capacity-error]` alert while keeping Copy Link active. |
| **4** | **Emulated Android (`412×915`) & iPhone (`390×844`) Mobile Touch Viewports** | **PASS** | **PASS** | **PASS** | Zero header/bottom-sheet overlap; `#mobileLangBtn` RTL↔LTR tap toggle; closing all corridors renders `.unreachable-box` error alert with `route === null` (never fabricates a path); synthetic touch `PointerEvent` drag rotates `fp.yaw` in First-Person mode. |
| **5** | **v3.2 Release Candidate Gates: Studio 409 Conflict UX, Binary `.glb` 3D Mesh Attachment & Floor/Exploded Offsets, Rapid 3-Venue `popstate` Route Restoration & Gesture `rAF` Pacing** | **PASS** | **PASS** | **PASS** | Concurrent Admin A/B conflict displays `#studioConflictBanner` + `#stSyncServerHeadBtn` recovery to `r2`; binary glTF 2.0 `.glb` upload via `#impFileInput` attaches visible 3-vertex 3D mesh on `F2` (`y = 5.5 m`, exploded `y = 13.5 m`, retained across same-venue `rebuildScene()`); rapid `goBack()` across `hospital (F2) -> mall (F2) -> riyadh` restores `routeFromId`, `routeToId`, active floor, and route geometry without stale overwrites; real mouse pan gesture records live `requestAnimationFrame` intervals and input-to-render latency. |

---

## 3. Real Bugs Caught & Fixed by Automated Verification During v3.2 Hardening

1. **Duplicate Security Headers on Nginx-Proxied `/api/*` Responses (`deploy/nginx-forge.conf`):**
   - *Caught by:* `tests/unit-v32-nginx-forge.test.mjs` running live `/usr/sbin/nginx` in front of `node server.mjs` (`X-Content-Type-Options: nosniff, nosniff`).
   - *Fix:* Added `proxy_hide_header` for all 4 security headers inside `location /api/` so Nginx emits a single canonical header set across static, `/map/`, proxied `/api/*`, and `@api_static_fallback` responses.
2. **Unscaled `dist > 28` Doorway Connector Threshold on Millimeter CAD Datasets (`WayfindingEngine.js`):**
   - *Caught by:* `tests/unit-v32-regressions.test.mjs` (§2A) testing a `120,000 × 80,000` mm venue (`coordinateScale: 0.001`).
   - *Fix:* Scaled `buildSafeConnector` (`dist * safeScale > 28`) and `getExactEntrancePoint` margins (`0.4 / safeScale`) by `coordinateScale`.
3. **Parameterless `Map3DEngine.rebuildScene()` Call Guard (`Map3DEngine.js`):**
   - *Caught by:* `tests/e2e-v31.spec.js` Test 5B same-venue `.glb` retention verification across Chromium, Firefox, and WebKit.
   - *Fix:* Defaulted `rebuildScene(newData = this.data)` and guarded `this.data?.venue?.floors` in `getFloorElevation`.
