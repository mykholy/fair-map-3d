# Visual QA & Independent Review Report

## 1. Visual QA Methodology

Visual quality assurance was conducted across two independent stages:
1. **Automated Multi-Viewport Visual Regression Capture (`tests/e2e.spec.js`):** Captured **18 deterministic screenshots** (`docs/qa/screenshots/01-*.png` through `18-*.png`) spanning Desktop (`1440×900`), Tablet (`768×1024`), and Mobile (`390×844`), covering `LOD 0`..`LOD 3`, all special 3D facilities, 2D & 3D active navigation, Light & Dark themes, Arabic RTL & English LTR, Map Studio, and the Performance HUD.
2. **Independent Live Browser Visual Inspection:** Audited the running application interactively against the live reference (`https://saudibookfairs.com/map/?q=جورس`) and the 5 reference screenshots, identifying and fixing subtle framing, typography, signage, and mobile clearance issues prior to final sign-off.

---

## 2. Visual Issues Identified & Fixed During QA Iteration

| # | Visual Finding | Root Cause | Resolution Verified |
| :---: | :--- | :--- | :--- |
| **1** | Default `1440×900` overview opened at `LOD 1` instead of clean `LOD 0` block overview | Screen-space `LOD 0 → 1` threshold (`22px`) was slightly below the `~25px` projected size of a `3m` booth at `900p` overview | Calibrated upward thresholds in `LODManager.js` to `[0, 29, 52, 88]` (`[0, 24.5, 44, 74]` downward hysteresis) so full-hall overview opens cleanly at `LOD 0` with circular `A`–`G` badges. |
| **2** | Overhead ceiling light discs partially occluded close-up stage/booth views | Solid emissive ceiling circles remained visible at `y = 7.35m` when camera zoomed close (`LOD 2` / `LOD 3`) | Replaced solid meshes with soft radial-gradient glow planes and hid overhead light planes automatically when `lod >= 2` (`ArchitectureBuilder.js`). |
| **3** | Stretched/inverted text visible on top face of booth fascias & special pavilion banners from steep angles | `BoxGeometry` mapped the fascia/banner texture onto all 6 faces including the horizontal top face | Replaced fascia & pavilion banner boxes with upright `PlaneGeometry` signs backed by solid structural header beams (`BoothFactory.js`, `FacilityFactory.js`). |
| **4** | Desktop 3D hall centered behind the `384px` floating sidebar rather than in the open viewport | `CameraController.fitAll()` targeted pure hall center `(width/2, depth/2)` | Added viewport-aware inline camera offset in `CameraController.fitAll()` on desktop (`> 760px`) in both RTL and LTR. |
| **5** | Dark `custom-gallery` booths (`E-17`, `E-18`) appeared as dark blocks inside purple Section `E` at `LOD 0` | `LOD 0` block color used `#262b36` when `darkGallery` was true | Unified `LOD 0` overview blocks to always display section colors while revealing the dark museum interior at `LOD >= 1`. |
| **6** | Mobile left floating toolbar overlapped top edge of active `44vh` navigation half-sheet | `.panel.nav-on` raised sheet height to `44vh` while mobile `.tools` stayed at `bottom: 150px` | Added `body:has(.panel.nav-on) .tools { bottom: calc(44vh + 14px); }` + compact gap in `styles.css`, verified clean in `16-mobile-routing-halfsheet.png` and `17-mobile-routing-en.png`. |
| **7** | Suggested search chips remained Arabic (`جورس`, `رياض`) after switching to English LTR | Static HTML chip labels were not localized on language toggle | Localized suggested search chips (`Jors`, `Riyadh`) dynamically inside `UIController.applyTranslations()`. |

---

## 3. Complete Visual Regression Catalog (`docs/qa/screenshots/`)

| Snapshot File | Viewport | Mode / Theme / Lang | Verified Visual Elements |
| :--- | :---: | :---: | :--- |
| [`01-overview-lod0-light-ar.png`](./screenshots/01-overview-lod0-light-ar.png) | `1440×900` | 3D `LOD 0` · Light · AR RTL | Centered glazed hall, section-colored blocks `A`–`G`, circular section badges, Gate 1 green plaza & flags, floating RTL sidebar & QR card. |
| [`02-section-overview-lod1.png`](./screenshots/02-section-overview-lod1.png) | `1440×900` | 3D `LOD 1` · Light · AR RTL | Booth walls & outlines appear, hanging 3D section cubes (`A`, `B`, `C`, `E`), architectural pavilions & aisle light pools. |
| [`03-closeup-booths-lod3.png`](./screenshots/03-closeup-booths-lod3.png) | `1440×900` | 3D `LOD 3` · Light · AR RTL | Close-up of `A-09`, `A-10`, `A-11`: dark navy frieze rim, crisp vertical Arabic fascia headers, 5-tier colorful bookshelves, spotlights, reception desks & plants. |
| [`04-vip-lounge-3d.png`](./screenshots/04-vip-lounge-3d.png) | `1440×900` | 3D Close-Up · Light · AR | Walnut/glass walls, dark slate carpet with concentric orange geometric ring, round coffee tables, cream club armchairs & corner plants. |
| [`05-cafe-3d.png`](./screenshots/05-cafe-3d.png) | `1440×900` | 3D Close-Up · Light · AR | Espresso service counter, seating clusters, warm lighting, nearby booths. |
| [`06-kids-area-3d.png`](./screenshots/06-kids-area-3d.png) | `1440×900` | 3D Close-Up · Light · AR | Purple entrance arch, playful pastel play zones, activity tables & storytelling stage. |
| [`07-theater-stage-3d.png`](./screenshots/07-theater-stage-3d.png) | `1440×900` | 3D Close-Up · Light · AR | Dark acoustic theater shell, glowing blue LED backdrop, podium, front gold VIP row & crimson auditorium seats. |
| [`08-companion-gallery-3d.png`](./screenshots/08-companion-gallery-3d.png) | `1440×900` | 3D Close-Up · Light · AR | Dark museum walls with illuminated historic manuscript panels (`المعرض المصاحب`). |
| [`09-dark-theme-3d-ar.png`](./screenshots/09-dark-theme-3d-ar.png) | `1440×900` | 3D · Dark · AR RTL | Deep slate hall (`#18222e`), warm spotlight pools on aisles, dark glass UI cards, zero glare. |
| [`10-english-ltr-dark-3d.png`](./screenshots/09-dark-theme-3d-ar.png) / [`10`](./screenshots/10-english-ltr-dark-3d.png) | `1440×900` | 3D · Dark · EN LTR | Full LTR mirror (sidebar left, toolbar & QR right, `Map Key` top-right), English 3D labels & localized English chips (`Jors`, `Riyadh`). |
| [`11-3d-navigation-selected-a26.png`](./screenshots/11-3d-navigation-selected-a26.png) | `1440×900` | 3D Route · Dark · AR | Glowing blue route ribbon with white border + flowing white dots/dashes, smooth rounded turns, orange footprint & glossy 3D orange teardrop pin on `A-26`. |
| [`12-2d-navigation-light.png`](./screenshots/12-2d-navigation-light.png) | `1440×900` | 2D Vector · Light · AR | Crisp vector booths with codes & `3×3 م` / `6×3 م` dimensions, `5 م` live scale bar, rounded blue animated route, orange `A-26` pin & `A-06` hover state. |
| [`13-2d-navigation-dark-c43.png`](./screenshots/13-2d-navigation-dark-c43.png) | `1440×900` | 2D Vector · Dark · AR | Dark 2D navigation to `C-43` preserving dark spotlight floor ambiance and high-contrast route legibility. |
| [`14-map-studio-authoring.png`](./screenshots/14-map-studio-authoring.png) | `1440×900` | 3D Studio · Dark · AR | Live Map Studio inspector editing newly placed booth `A-67` with Grid Snap, Undo/Redo, template picker & live route. |
| [`15-mobile-search-ar.png`](./screenshots/15-mobile-search-ar.png) | `390×844` | Mobile Sheet · Dark · AR | Expanded mobile search sheet with grouped tabs, highlighted results, and touch-friendly tap targets. |
| [`16-mobile-routing-halfsheet.png`](./screenshots/16-mobile-routing-halfsheet.png) | `390×844` | Mobile `nav-on` · Dark · AR | Compact `44vh` half-sheet showing route actions below clear 3D view of `G-12` route; floating left toolbar cleanly above sheet. |
| [`17-mobile-routing-en.png`](./screenshots/17-mobile-routing-en.png) | `390×844` | Mobile `nav-on` · Dark · EN | English LTR mobile navigation half-sheet with right-aligned toolbar above sheet. |
| [`18-tablet-perf-hud-route.png`](./screenshots/18-tablet-perf-hud-route.png) | `768×1024` | Tablet · Dark · AR + HUD | Tablet viewport with active route to `A-12` and LTR developer telemetry overlay. |
