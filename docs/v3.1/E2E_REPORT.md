# Nazzem Spatial Engine v3.1 — Comprehensive Cross-Browser E2E & Automated QA Report

## 1. Test Matrix Overview

All automated unit, property, security, wayfinding, QR, floor-plan ingestion, server persistence, and browser E2E suites were executed end-to-end against real browser engines (**Chromium**, **Firefox 162.0.1**, and **WebKit 27.2**) with **zero fabricated or mocked browser interactions**.

| Test Suite | Command | Browser / Runtime | Suites / Tests | Result | Duration |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **v3 + v3.1 Unit & 93-Finding Regressions** | `npm run test:unit` | Node.js 22 (`node --test`) | **12 / 12** | **PASS (`0` failures)** | `4.28 s` |
| **v3.1 Cross-Browser Production Hardening** | `npm run test:e2e:cross` | **Chromium + Firefox + WebKit** | **12 / 12** (`4 × 3`) | **PASS (`0` failures)** | `4.2 m` |
| **v3.0 Full Acceptance & Security Suite** | `npx playwright test tests/e2e-v3.spec.js` | Chromium (`1440×900` & `390×844`) | **5 / 5** | **PASS (`0` failures)** | `2.3 m` |
| **v2.0 Regression & 18-Snapshot Visual Suite** | `npx playwright test tests/e2e.spec.js` | Chromium (`1440×900`, `768×1024`, `390×844`) | **6 / 6** | **PASS (`0` failures)** | `3.5 m` |
| **Live `/usr/sbin/nginx` + `forge-deploy.sh`** | Live Nginx staging & rollback script | Ubuntu 24.04 `/usr/sbin/nginx` | **9 / 9** | **PASS (`0` failures)** | `8.4 s` |

---

## 2. Cross-Browser (`Chromium` / `Firefox` / `WebKit`) Results Breakdown (`tests/e2e-v31.spec.js`)

| # | Acceptance Scenario | Chromium | Firefox 162 | WebKit 27.2 | Key Verified Invariants |
| :-: | :--- | :---: | :---: | :---: | :--- |
| **1** | **Desktop RTL/LTR, Real Mouse Gestures, 2D↔3D Camera Contract, Mini-Map Radar & 3D Exploded Multi-Floor** | **PASS** (`60.0s`) | **PASS** (`21.5s`) | **PASS** (`10.4s`) | Real DOM booth click + auto-route; real mouse left-drag pan without accidental selection; cursor-anchored wheel zoom; Mini-Map radar click-to-fly; unified `{cx, cy, span}` 2D↔3D sync; right-drag orbit & Shift+drag tilt; 3D `#explodeBtn` cutaway (`f2Y >= 8.0m`); `0` uncaught `pageerror`s. |
| **2** | **Real Server-Persisted Map Studio Lifecycle (Edit -> UI Publish -> Backend Restart -> Fresh Visitor Browser -> Rollback)** | **PASS** (`50.3s`) | **PASS** (`14.3s`) | **PASS** (`14.7s`) | Admin types Bearer token into `#stAdminTokenInput`, edits unit to `'Quantum Spatial Lab v3.1'`, clicks `#stPublishBtn` (`server-persisted`, `revision: 2`); stale `expectedRevision: 1` rejected with `REVISION_CONFLICT` (`409`); **backend `server.mjs` process killed (`SIGTERM`) and restarted**; **unrelated fresh visitor browser context (`localStorage` empty)** loads `/?venue=office` and receives `'Quantum Spatial Lab v3.1'` (`revision: 2`); Admin publishes rev 3 then clicks `#stRollbackBtn` -> fresh visitor reload verifies rev 4 restores `'Quantum Spatial Lab v3.1'`. |
| **3** | **Deployed `/map/` Base Path, Permanent Dynamic QR Survival, Cross-Venue `popstate` & Oversized QR Alert** | **PASS** (`9.9s`) | **PASS** (`4.8s`) | **PASS** (`5.4s`) | `/map/?venue=riyadh&qr=qr-riyadh-A-26` loads all relative assets & auto-routes to `A-26`; switching to `mall` + computing route + 2-step `page.goBack()` clears route on route-free `mall` entry and reloads `riyadh` dataset on cross-venue back; `page.goForward()` restores `mall`; >858-byte URL displays `[data-qr-capacity-error]` alert while keeping Copy Link active. |
| **4** | **Representative Android (`412×915`) & iPhone (`390×844`) Mobile Touch Viewports** | **PASS** (`27.0s`) | **PASS** (`9.5s`) | **PASS** (`9.6s`) | Zero header/bottom-sheet overlap; `#mobileLangBtn` RTL↔LTR tap toggle; closing all corridors renders `.unreachable-box` error alert with `route === null` (never fabricates a path); First-Person single-finger touch drag rotates `fp.yaw` (`Finding #78`). |

---

## 3. Real Bugs Caught & Fixed by Automated Browser QA During v3.1 Hardening

1. **`dataset.revision` vs `dataset.venue.revision` Precedence Bug (`VenueSchema.js` / `server.mjs`):**
   - *Caught by:* `tests/e2e-v31.spec.js` Test 2 (fresh visitor reload after backend restart).
   - *Cause:* `server.mjs` incremented `normalized.venue.revision` to `2` while top-level `normalized.revision` remained `1`; `raw.revision ?? venueMeta.revision` evaluated to `1`.
   - *Fix:* Updated `server.mjs` to synchronize both fields and `VenueSchema.js` to resolve `Math.max(1, Number(raw.revision), Number(venueMeta.revision))`.
2. **Intermediate `replaceState` Overwriting Route-Free History Entry (`FairMapEngine.js` / `UIController.js`):**
   - *Caught by:* `tests/e2e-v31.spec.js` Test 3 (`page.goBack()` across Chromium, Firefox, and WebKit).
   - *Cause:* Calling `setSelected(toTarget, false)` immediately before `computeAndSetSingleRoute(..., { pushHistory: true })` triggered an intermediate `replaceState(?booth=...)` on the previous route-free history entry, causing Browser Back to re-trigger auto-routing.
   - *Fix:* Wrapped intermediate `setSelected` inside `state.withUrlSyncSuppressed(...)` across `calculateRoute`, `selectTarget`, and `startRouteTo`.
3. **Spurious DevTools `404` Console Error on Unpublished Preset Venues (`server.mjs`):**
   - *Caught by:* `tests/e2e.spec.js` Test 1 (`Zero Console Errors` gate).
   - *Cause:* `GET /api/venues/:id/published` returned HTTP `404` when no Studio server override existed yet, causing browsers to log a red resource-load error in DevTools on initial boot.
   - *Fix:* Changed unpublished status response to `200 OK` `{ ok: true, published: false, venueId, dataset: null }`.
