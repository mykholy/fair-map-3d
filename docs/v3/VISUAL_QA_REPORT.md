# Nazzem Spatial Engine v3.0 — Independent Visual QA Report (Phase 17)

## 1. Audit Scope & Methodology

An independent browser inspection was executed against the running v3 application across three viewport classes and both directionalities (`RTL` Arabic and `LTR` English), directly comparing layout hierarchy, visual realism, label legibility, route clarity, touch ergonomics, and occlusion against the primary reference (`saudibookfairs.com/map/?q=جورس`) and live Staging (`map-staging.nazzem.arrays.sa`):

- **Desktop Arabic RTL**: `1440 × 900` (Light & Dark themes, 3D Overview/Medium/Close-Up, 2D Vector Overview/Zoom, Multi-Venue Switcher, Layers Popover, Share/QR Modals, AI Spatial Guide)
- **Desktop English LTR**: `1280 × 800` (Map Studio Visual Editor, Floor-Plan Importer 1-Click Demo Fixtures, First-Person Walkthrough HUD, Multi-Floor Accessible Routing)
- **Mobile Arabic RTL**: `390 × 844` (3-State Draggable Bottom Sheet, `>= 44×44px` Touch Targets, Guided Tour HUD, Voice Navigation TTS Bar)
- **Tablet Layout**: `820 × 1180` (Verified in automated Playwright responsive suite)

---

## 2. Visual Regression Evidence (`docs/v3/screenshots/`)

| Screenshot Artifact | Scenario Verified | Status |
| :--- | :--- | :---: |
| [`v3-01-2d-click-autoroute-a26.png`](./screenshots/v3-01-2d-click-autoroute-a26.png) | 2D vector booth click (`A-26`) -> instant highlight, destination pin, automatic route from default Gate 1, rich metadata card | **PASS** |
| [`v3-02-shopping-mall-3d.png`](./screenshots/v3-02-shopping-mall-3d.png) | Multi-industry Shopping Mall (`?venue=mall`) 3D retail store layout, domain-adaptive interior displays, and localized branding | **PASS** |
| [`v3-03-hospital-accessible-multifloor.png`](./screenshots/v3-03-hospital-accessible-multifloor.png) | Medical City (`?venue=hospital`) multi-floor wheelchair-accessible route (`F1 → F2` via Medical Elevator / Ramp to `CL-202`) | **PASS** |
| [`v3-04-ai-spatial-assistant.png`](./screenshots/v3-04-ai-spatial-assistant.png) | Arabic AI Spatial Assistant (`عاوز أروح جناح A-26`) executing real `calculate_route` engine tool with honest local-deterministic badge | **PASS** |
| [`v3-05-floorplan-importer-preview.png`](./screenshots/v3-05-floorplan-importer-preview.png) | Floor-Plan Importer (`Tech Exhibition Hall SVG`) -> confidence badges -> 1-click handoff into Map Studio 2D/3D visual editor | **PASS** |
| [`v3-05-desktop-ltr-studio-3d.png`](./screenshots/v3-05-desktop-ltr-studio-3d.png) | Desktop English LTR (`1280×800`) 3D Close-Up + Map Studio 2-column inspector (`Name AR/EN`, `X/Y`) + open-top booths, VIP Lounge 2, Readers Café 1, blue route ribbon, Desktop QR card | **PASS** |
| [`v3-06-mobile-rtl-3d-tour.png`](./screenshots/v3-06-mobile-rtl-3d-tour.png) | Mobile Arabic RTL (`390×844`) 3D Guided Tour + Voice TTS controls + `44×44px` floating toolbar above `46vh` bottom sheet with zero overlap or clipping | **PASS** |

---

## 3. Defects Found by Independent Visual QA & Verified Resolutions

Every visual, responsive, and sandbox defect surfaced during the Phase 17 audit was fixed in code and re-verified with exact DOM bounding-box measurements in a follow-up browser pass:

| # | Defect Found in Initial Audit | Root Cause | Resolution Applied | Re-Verified Measurement |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Mobile (`390×844`) toolbar occlusion & `<44px` floor/view buttons** | `.controls` included desktop-only 3D orbit/fullscreen/layers buttons (`height: 578px`), extending behind the `46vh` (`y=455.77px`) bottom sheet; `.view-btn` was `38px` tall. | Hid `.only3d, #fsBtn, #layersBtn` under `@media (max-width: 760px)` and set `.controls .view-btn` to `44×44px`. | `.controls` spans `y = 68..416px` (**`39.77px` above `455.77px` sheet**); all 7 visible buttons (`F1, F2, locBtn, themeBtn, resetBtn, 2D, 3D`) measure **`44×44px`** (**PASS**). |
| **2** | **Mobile Guided Tour `.tour-bar` top collision & horizontal overflow** | Mobile `.tour-bar` at `top: 74px` collided with `#floorSwitch` and `#legendBtn`, and unwrapped `min-width: 180px` overflowed `390px` by `9.5px`. | Docked mobile `.tour-bar` above the bottom sheet (`bottom: calc(46vh + 8px)`) inside `inset-inline: 10px .. 68px` with 2-row flex wrap. | `.tour-bar` measures `x = 68..380px, y = 364.77..447.77px` (`6px` clear of `.controls`, `8px` above sheet, `"إنهاء الجولة"` 100% unclipped) (**PASS**). |
| **3** | **Desktop LTR First-Person HUD (`.fp-bar`) overlapped sidebar** | Physical `left: auto; right: auto;` appeared *after* `inset-inline-start: 416px; inset-inline-end: 210px;` in the same CSS rule, resetting logical insets to `x=0`. | Removed overriding physical `left/right` properties and linked `body[data-sidebar-collapsed="1"]`. | In `1280×800` LTR, `#sidePanel` ends at `x = 400px` and `.fp-bar` starts at **`x = 418px`** (`18px` clean gap, zero overlap) (**PASS**). |
| **4** | **Desktop `#layersPanel` overlapped `#desktopQrCard`** | `.layers-popover` at `bottom: 135px` overlapped the top `~25px` of `#desktopQrCard`. | Raised `.layers-popover` to `bottom: 176px; inset-inline-end: 66px`. | `#layersPanel` bottom = `724px`, `#desktopQrCard` top = `742px` (**`18px` clearance**, zero overlap) (**PASS**). |
| **5** | **Map Studio 2-column `.studio-grid` right-column input clipping** | `grid-template-columns: 1fr 1fr` without `minmax(0, 1fr)` or input `min-width: 0` allowed browser default `<input size="20">` intrinsic width to overflow `386px` sidebar. | Switched `.studio-grid` to `minmax(0, 1fr) minmax(0, 1fr)` with `min-width: 0; width: 100%` on labels and inputs. | Column 1 (`x=43, w=155.5`) + Column 2 (`x=205.5, w=155.5`) -> max right edge `361px <= 400px` (`39px` inner margin, zero clipping) (**PASS**). |
| **6** | **2D `"ردهة المطاعم"` icon/label collision & selected booth fill contrast** | Co-located `foodcourt` pin and `.zone-txt` shared exact `(23, 100)` center; `.hs-fill` at `0.86` opacity reduced contrast of dark booth code text. | Offset co-located `.zone-txt` (`0.32 * d`) and `.fac-pin` (`+2.1m`), lowered `.hs-fill` opacity to `0.22`, and lifted 2D destination pin by `-0.45m`. | `"ردهة المطاعم"` sits cleanly above the dining icon; selected booth codes remain crisp inside the pulsing orange border (**PASS**). |
| **7** | **Proxy-restricted sandbox XHR `403` on Venue Switcher & Demo Fixtures + minor copy polish** | Remote WebView proxy blocked secondary XHR subrequests to `/data/venues/*.json` & `/data/fixtures/*`; multi-entrance row showed raw `ent-north-1` IDs. | Added static ES module fallback (`src/data/BundledVenues.js`) into `VenueLoader.js` and `UIController.js`, localized `~1 د / ~1 min`, deduplicated identical alt-routes, and formatted directional entrance labels. | `mall` and `hospital` switch cleanly with zero errors; Importer 1-click fixtures hydrate immediately; entrances display `مدخل شمالي 1، مدخل جنوبي 2...` (**PASS**). |
