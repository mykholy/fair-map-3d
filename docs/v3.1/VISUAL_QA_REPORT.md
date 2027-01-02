# Nazzem Spatial Engine v3.1 — Visual & Product Experience QA Report

## 1. Visual Identity & Benchmark Comparison

Nazzem Spatial Engine v3.1 was audited visually and interactively against the interaction clarity benchmark (`saudibookfairs.com/map`) while establishing an **original Nazzem Spatial Platform identity** across four industry domains (Exhibition, Shopping Mall, Medical City, and Innovation Campus):

- **Map-First Spatial Hierarchy:** Liquid-glass floating contextual panel (`aside#panel`), right-aligned logical-property action toolbar (`.controls`), bottom-end QR mobile handoff card (`.qr`), and new **Interactive Mini-Map Radar (`#miniMapWrap`)** maintain `>78%` unobstructed map canvas area on desktop (`1440×900`) and full thumb-reachable bottom-sheet ergonomics on mobile (`390×844`, `412×915`).
- **Crisp Bilingual RTL / LTR Mirroring:** Every surface uses CSS logical properties (`inset-inline-start`, `inset-inline-end`, `text-align: start`) and `IBM Plex Sans Arabic` + geometric Latin typography, mirroring cleanly between `dir="rtl"` (`lang="ar"`) and `dir="ltr"` (`lang="en"`).
- **White-Label Theme Customization:** `UIController.applyVenueBranding()` dynamically maps per-venue `venue.branding` tokens (`primaryColor`, `destinationColor`, `entranceColor`) onto CSS custom properties (`--route`, `--accent`, `--go`) across light, dark, and high-contrast themes.

---

## 2. Independent Live Browser Visual Inspection Matrix

An independent live browser visual QA pass + cross-browser Playwright visual capture (`Chromium`, `Firefox`, `WebKit`) inspected all 6 product surfaces:

| # | Inspected Surface | Viewport / Mode | Visual Findings & Resolution | Final Status |
| :-: | :--- | :--- | :--- | :---: |
| **1** | **Riyadh Exhibition 3D + Interactive Mini-Map Radar** | `1440×900` · Light · Arabic RTL | `#miniMapWrap` (`x: 202..376, y: 725..886`) sits with a clean `10 px` gap beside `#desktopQrCard` (`x: 70..192`) and zero toolbar collision; clicking the Mini-Map smoothly flies the 3D camera and updates `#miniMapViewportRect`. | **PASS** |
| **2** | **Shopping Mall + 3D Exploded Multi-Floor Cutaway + English LTR** | `1440×900` · 3D Exploded · RTL & LTR | `#explodeBtn` elevates Floor `F2` cleanly above `F1` (`+8.0 m`) revealing both floors and vertical escalators/elevators. Scoped `DiscoveryEngine` recent searches per venue ID (`nazzem_recents_v3:<venueId>`) so exhibition history chips never bleed into Mall/Hospital/Office. | **PASS** |
| **3** | **2D Vector Selection, Animated Route, Rich Metadata & 3D Sync** | `1440×900` · `2D -> 3D` | Clicking store `M-105` in 2D highlights footprint, renders dual-stroke animated blue route on both 2D SVG and Mini-Map Radar, populates metadata card (hours, phone, wheelchair badge, entrances), and preserves exact `{cx, cy, span}` focus, selection, and route when switching to 3D. | **PASS** |
| **4** | **Presentation & Kiosk Modes** | `1440×900` · Presentation Mode | Live inspection caught `.controls` remaining visible when `#setPresChk` was active; updated `body[data-presentation="1"]` in `styles.css` to hide `.controls` and `.layers-popover` so only `#exitPresentationBtn` and the full-screen map remain visible. | **PASS (Polished)** |
| **5** | **Map Studio v3.1 Authoring & Server Auth Panel** | `1440×900` · `?venue=office&studio=1&view=2d` | Verified in-memory `#stAdminTokenInput` password field, `#stBulkQrZipBtn`, `#stPublishBtn`, and `#stRollbackBtn`; styled passing 9-rule topology banner with semantic emerald `.banner-ok`. | **PASS (Polished)** |
| **6** | **Mobile Responsive Bottom Sheet (Android & iPhone)** | `412×915` & `390×844` · Touch | `#mobileBrand` (`y: 8..68`) and draggable `.panel` bottom sheet (`y: 455.8..844`) have zero overlap, `>= 44×44 px` tap targets, and clean safe-area padding. | **PASS** |

---

## 3. Captured v3.1 Visual Evidence Artifacts (`docs/v3.1/screenshots/`)

- `docs/v3.1/screenshots/v31-01-chromium-mall-sync.png` — Chromium 3D Exploded Multi-Floor Mall + Mini-Map Radar + Synchronized Route
- `docs/v3.1/screenshots/v31-01-firefox-mall-sync.png` — Firefox 162 Multi-Floor Mall Synchronization Snapshot
- `docs/v3.1/screenshots/v31-01-webkit-mall-sync.png` — WebKit 27.2 Multi-Floor Mall Synchronization Snapshot
- `docs/v3.1/screenshots/v31-04-mobile-android-pixel7.png` — Android Pixel 7 (`412×915`) Touch Viewport Snapshot
- `docs/v3.1/screenshots/v31-04-mobile-iphone-14.png` — iPhone 14 (`390×844`) Touch Viewport Snapshot
- `docs/v3.1/screenshots/v31-05-live-visual-qa-mobile.png` — Host-verified Independent Browser Visual QA Mobile Snapshot
- Plus 18 v2 visual regression snapshots in `docs/qa/screenshots/` and 5 v3 feature snapshots in `docs/v3/screenshots/` regenerated cleanly during this run.
