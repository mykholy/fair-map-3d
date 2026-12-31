# Fair Map 3D v2.0 — 3D Asset Library & Licensing Registry

## 1. Asset Pipeline Overview

Fair Map 3D v2.0 combines **deterministic procedural 3D generation** (for near-instant load times, zero external binary bloat, and 2,000-booth instancing) with an extensible **`GLTFLoader` asset pipeline** (`src/data/AssetRegistry.js` + `vendor/GLTFLoader.js`) for custom architectural landmarks or sponsor models.

All textures, booth geometries, facility ensembles, and shaders in this repository are **100% original works** authored specifically for Fair Map 3D—zero proprietary models, textures, or logos were copied from any external reference site.

---

## 2. Shared Procedural Texture Atlases (`src/data/AssetRegistry.js`)

Instead of loading hundreds of PNGs or creating individual per-booth textures, `AssetRegistry` synthesizes and caches **4 shared GPU textures**:

| Asset ID | Resolution | Format | Description |
| :--- | :--- | :--- | :--- |
| `fascia-atlas` | `2048×2048` (up to `4096×2048` at 2,000 booths) | Packed `THREE.CanvasTexture` (SRGB, Anisotropy 4×) | Packs all booth fascia signboards (section accent badge, booth code `A-12`, and bilingual publisher title) into a single grid atlas (`8×32` up to `16×128` cells). Sampled on instanced vertical `PlaneGeometry` headers via custom `aAtlasUV` vertex/fragment shader injection (`onBeforeCompile`). |
| `bookshelf-atlas` | `512×512` | `THREE.CanvasTexture` (SRGB) | Deep-navy 5-tier wooden bookcase texture populated with multi-colored vertical and tilted book spines plus shelf contact shadows. Shared across all instanced bookshelves at `LOD 2` and `LOD 3`. |
| `manuscript-gallery` | `512×256` | `THREE.CanvasTexture` (SRGB) | Warm parchment display frame with calligraphic geometric lines and golden border accent for dark-gallery exhibitions (`المعرض المصاحب`). |
| `floor-lightmap` | `1024×1024` | `THREE.CanvasTexture` | Baked ambient occlusion under booth blocks/zones combined with soft warm circular overhead spotlight pools along aisles. Eliminates expensive real-time multi-light shadow passes. |

---

## 3. Reusable Booth Templates (`src/engine3d/BoothFactory.js`)

All 11 booth templates defined in `BOOTH_TEMPLATES` (`src/data/VenueSchema.js`) are assembled from shared unit geometries into `THREE.InstancedMesh` batches:

| Template ID | Default Footprint | Wall Height | Architectural & Interior Features |
| :--- | :---: | :---: | :--- |
| `small` | `3×3 m` | `2.65 m` | Compact shell, dark navy frieze rim, 1 rear bookshelf, 1 reception podium & chair, 2 spotlights. |
| `standard` | `3×3 m` | `2.75 m` | Standard book-fair booth, 3 walls (open aisle front), 2 bookshelves, reception podium, chair, fascia header, 2 spotlights. |
| `medium` | `6×3 m` | `2.85 m` | Double-width fascia span, 3 bookshelves, reception counter, round meeting table, 2 chairs, potted plant, 3 spotlights. |
| `large` | `6×6 m` | `3.10 m` | High-wall exhibition suite, 4 bookshelves, counter, 2 tables, 4 chairs, 2 plants, 4 spotlights. |
| `corner` | `3×3 m` | `2.80 m` | Dual-open aisle corner (`openSides.length === 2`) with dual vertical fascia signboards and corner support column. |
| `island` | `6×6 m` | `3.20 m` | 4-sided open island pavilion with 4 corner structural pillars, perimeter header frame, central cross-shelves, lounge seating, and plants. |
| `open-front` | `6×3 m` | `2.75 m` | Wide unobstructed front entrance with flanking accent columns and dual display counters. |
| `premium` | `6×6 m` | `3.40 m` | Tall architectural fascia frame, warm wood-accent floor pad, 4 tall bookcases, lounge cluster, and 3 decorative plants. |
| `custom-gallery` | `10×8 m` | `3.50 m` | Dark charcoal museum interior (`darkGallery: true`) at `LOD >= 1` (section-colored block at `LOD 0` for overview clarity) with illuminated manuscript panels. |
| `sponsor` | `6×6 m` | `3.60 m` | Extra-tall flagship pavilion (`3.6 m`) with signature reception desk, lounge seating, and corner greenery. |
| `interactive` | `6×4 m` | `3.00 m` | Open experiential layout emphasizing demo tables, visitor stations, and overhead spotlights. |

---

## 4. Special 3D Facility Ensembles (`src/engine3d/FacilityFactory.js`)

| Facility / Zone Category | Recognizable 3D Architectural Elements |
| :--- | :--- |
| **Main Stage & Theater (`stage`)** | Dark acoustic enclosure, raised timber stage deck, glowing cyan/blue LED backdrop screen, podium, front golden VIP armchair row, and tiered crimson auditorium seating rows. |
| **VIP Lounges (`vip`)** | Warm walnut wood & frosted glass perimeter partitions, signature dark slate carpet with concentric orange geometric ring motif, round coffee tables, cream club armchairs, and corner planters. |
| **Companion Exhibition (`companion`)** | Dark museum-grade gallery walls with internally lit vertical manuscript vitrines and warm spotlight accents. |
| **Children's Area (`kids`)** | Playful pastel floor zones, purple welcome archways, colorful activity tables, and mini storytelling stage. |
| **Guest of Honour / Sponsor / Saudi Author (`honour`, `sponsor`, `author`)** | Elevated ceremonial canopy supported by corner columns, upright `PlaneGeometry` bilingual title fascia backed by solid structural beams, display pedestals, and greenery. |
| **Workshops & Conference Suites (`workshop`, `conference`)** | Speaker podium, projection board, and structured `5×6` visitor seating grid (located on both `F1` and Mezzanine `F2`). |
| **Book Signing Stage (`signing`)** | Terracotta carpet platform, long author signing desk, backdrop panel, and visitor queue stanchions. |
| **Cafés & Food Court (`cafe`, `foodcourt`)** | Espresso/service bar counter, menu fascia, and clustered café tables with chairs. |
| **Service Kiosks (`info`, `medical`, `security`, `accessibility`, `registration`)** | Color-coded cylindrical/modular service desks (Blue Info, Red-Cross Medical, Navy Security, Teal Accessibility, Indigo Registration). |
| **Vertical Circulation (`elevator`, `stairs`)** | Translucent glass elevator shaft (`ELV-1`) connecting `F1` (`0 m`) to Mezzanine `F2` (`5.5 m`) alongside stepped staircase geometry (`STR-1`). |
| **Main & Emergency Gates (`gates`)** | Exterior green ceremonial entrance plaza with flagpole array at Gate 1, secondary green portals, and red emergency exit doors. |

---

## 5. External glTF / GLB Extension Hook & Licensing Records

Custom `.glb` models can be registered and lazy-loaded at runtime via `AssetRegistry.loadGLTF(id, url, licenseInfo)`:

```js
await engine.map3d.assets.loadGLTF(
  'sponsor-arch-2026',
  '/assets/models/sponsor-arch.glb',
  { author: 'Nazzem 3D Studio', license: 'Proprietary / Venue-Licensed', source: 'First-Party' }
);
```

### Current Registered Asset Licenses (`ASSET_LICENSES`)

| Asset / Dependency | Version | License | Attribution / Notes |
| :--- | :--- | :--- | :--- |
| **Three.js Core + OrbitControls + BufferGeometryUtils + GLTFLoader** | `r170` (`0.170.0`) | **MIT License** | Copyright © 2010–2024 Three.js Authors (`vendor/three.module.js`, `vendor/OrbitControls.js`, `vendor/BufferGeometryUtils.js`, `vendor/GLTFLoader.js`). |
| **IBM Plex Sans Arabic** | Google Fonts / v1 | **SIL Open Font License 1.1 (OFL-1.1)** | Loaded non-blockingly with system Arabic UI fallback. |
| **Procedural Atlases, Shaders, Booth & Facility Geometries** | `2.0.0` | **First-Party MIT / Project License** | 100% original procedural Canvas2D & Three.js code authored in `src/data/AssetRegistry.js` and `src/engine3d/*`. |
