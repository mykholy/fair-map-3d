# Fair Map 3D v2.0 — UI/UX Design System

## 1. Design Philosophy

Fair Map 3D v2.0 follows a **map-first spatial UI hierarchy** inspired by Apple Maps, Google Maps Indoor, and architectural wayfinding kiosks:
- **Map Primacy:** Over 78% of desktop viewport area and 56%–84% of mobile viewport area remain unobstructed interactive map canvas at all times.
- **Controlled Translucent Surfaces:** Floating panels use subtle translucent surfaces (`backdrop-filter: blur(22px) saturate(175%)`) with crisp `1px` borders, avoiding heavy gradients, full-screen blurs, or visual clutter.
- **True Bidirectional RTL / LTR Architecture:** Built exclusively with CSS Logical Properties (`inset-inline-start`, `inset-inline-end`, `padding-inline`, `border-inline-start`), allowing instant layout mirroring between Arabic (`dir="rtl"`) and English (`dir="ltr"`).

---

## 2. Typography

- **Primary Typeface:** `IBM Plex Sans Arabic` (`400`, `500`, `600`, `700`) with non-blocking stylesheet loading and instant fallback to native Arabic/Latin system UI stacks (`system-ui`, `-apple-system`, `Segoe UI`, `Tahoma`).
- **Type Scale:**
  - App Title: `15px` / `700` (`line-height: 1.25`, single-line ellipsis safety)
  - Card Heading / Selected Title: `15px–16px` / `700`
  - Body / Search Input / Steps: `13px–13.5px` / `500`
  - Metadata / Dimensions / Distance Pills: `11.5px–12px` / `600`
  - Map Badges & 3D Projected Pills: `11px–12.5px` / `700` (`white-space: nowrap`)
- **Telemetry & Coordinate Isolation:** Developer HUD (`.perf-hud`) and booth codes enforce `direction: ltr; font-variant-numeric: tabular-nums` so numbers and coordinates never invert in RTL mode.

---

## 3. Color Tokens

Defined on `:root`, `[data-theme="dark"]`, and `body.high-contrast` in `styles.css`:

### 3.1 Core Surfaces & Semantic Tokens

| Token | Light Mode | Dark Mode | Purpose |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#dfe4ea` | `#0b121b` | Outer map viewport & sky horizon background |
| `--hall-floor` | `#f8f8f5` | `#18222e` | Exhibition hall floor base color |
| `--surface-glass` | `rgba(255, 255, 255, 0.88)` | `rgba(17, 25, 36, 0.88)` | Floating sidebar, sheet, toolbar, legend, QR card |
| `--surface-card` | `rgba(244, 247, 250, 0.92)` | `rgba(26, 37, 52, 0.92)` | Nested cards, inputs, quick-action tiles |
| `--text-main` | `#14212e` | `#eef2f6` | Primary readable text |
| `--text-muted` | `#566575` | `#9aa8b8` | Secondary captions & distance subtitles |
| `--route` | `#1565d8` | `#4d9aff` | Active navigation route ribbon, route card border, CTAs |
| `--accent` | `#ff5a1f` | `#ff6d38` | Selected booth highlight, pulsing ring, 3D teardrop pin |
| `--go` | `#0b7a43` | `#2fbf71` | Main gates, accessible entrances, valid status badges |
| `--danger` | `#d93025` | `#ff5c5c` | Emergency exits & destructive actions |

### 3.2 Exhibition Section Palette (`A`–`G`)

| Section | Hex | Color Identity |
| :---: | :--- | :--- |
| **A** | `#d9825b` | Terracotta / Brick |
| **B** | `#d4a648` | Warm Ochre / Mustard |
| **C** | `#6ca880` | Sage Green |
| **D** | `#6495c4` | Steel Blue |
| **E** | `#9a7cc4` | Soft Lavender |
| **F** | `#db8ca4` | Dusty Rose |
| **G** | `#52a898` | Seafoam Teal |

---

## 4. Elevation, Radius & Motion Tokens

- **Border Radius:** `--r-xl: 20px` (Sidebar / Mobile Sheet / Dialogs), `--r-lg: 14px` (Route & Selection Cards), `--r-md: 11px` (Buttons & Inputs), `--r-pill: 999px` (Filter chips & 3D projected labels).
- **Elevation:** Multi-layered ambient + key shadows (`0 12px 34px rgba(10, 20, 32, 0.14)` in Light; `0 16px 40px rgba(0, 0, 0, 0.46)` in Dark).
- **Motion Durations:**
  - Label opacity fade: `180ms ease`
  - Bottom-sheet snap transition: `280ms cubic-bezier(0.22, 1, 0.36, 1)`
  - 2D route dash flow (`@keyframes routeflow`): `1.6s linear infinite`
  - Reduced Motion: `@media (prefers-reduced-motion: reduce)` and `body.reduced-motion` disable pulsing animations and snap camera transitions cleanly.

---

## 5. Responsive Breakpoints & Kiosk Mode

1. **Desktop (`>= 761px`):**
   - Floating sidebar (`384px` width) anchored to `inset-inline-start: 16px` (Right in Arabic RTL, Left in English LTR).
   - `CameraController.fitAll()` shifts the 3D framing target laterally so the hall centers inside the unobstructed viewport beside the sidebar.
   - Compact tool clusters (Floor `F1/F2`, Zoom `+/-`, 3D Orbit/Top, Locate/Graphics/Fullscreen/Studio, `2D/3D`, Compass) + Desktop QR Handoff Card anchored to `inset-inline-end: 16px`.
2. **Mobile (`<= 760px`):**
   - Top floating header bar with venue branding and compact `EN`/`ع` language toggle.
   - **3-State Touch-Draggable Bottom Sheet (`aside#panel`):**
     - `collapsed` (`136px` peek height — search bar & quick chips accessible).
     - `half` / `nav-on` (`44vh` — automatically activated during active navigation so both the route card and 3D/2D map path are visible simultaneously; floating side controls shift above `calc(44vh + 14px)` to guarantee zero overlap).
     - `expanded` (`84vh` — full search results, step-by-step list, or visit planner).
   - Honors `env(safe-area-inset-bottom)` for notched mobile browsers.
3. **Kiosk Mode (`?kiosk=1` or Settings toggle):**
   - Enlarges tap targets (`>= 48px`), hides mobile-unfriendly controls, locks default origin to the configured kiosk anchor, emphasizes QR Route Handoff, and automatically resets to overview after `90s` of inactivity.
