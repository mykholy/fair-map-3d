# Nazzem Spatial Engine v3.2 — AI Floor-Plan Ingestion & Geometry Pipeline Report

## 1. Supported Formats & Honest Capability Matrix

| Input Format | Pipeline Mode | Calibration Behavior | 3D Output | Status |
| :--- | :--- | :--- | :--- | :---: |
| **SVG (`.svg`)** | Deterministic vector parser (`transform` affine matrix + `viewBox` origin normalization; `<rect>`, `<polygon>`, `<line>`, `<polyline>`, `<circle>`, `<text>`, with full decimal/leading-dot/exponent number tokenization) | Caller `calibratedWidthMeters` -> valid numeric `data-scale-meters` fallback -> explicit `scaleCalibrated: false` | Procedural 3D rooms, booths, polygonal footprints, walls & facilities | **Production** |
| **PDF (`.pdf`)** | Server-assisted Poppler page rasterization (`pdftoppm -png`) + embedded vector text-layer extraction (`pdftotext -bbox-layout`) via `POST /api/ingest/pdf`, with client-registered `registerPDFPageRenderer` or single-page-scoped uncompressed PDF stream fallback (`options.page`) | Caller `calibratedWidthMeters` -> explicit `scaleCalibrated: false` if omitted | Procedural 3D rooms, walls, facilities + embedded raster background plan | **Production (requires `poppler-utils` on backend for compressed PDFs)** |
| **PNG / JPEG (`.png`, `.jpg`)** | Aspect-ratio-preserving adaptive grid downsampling (`maxGrid = 140`) + noise filtering + connected-component room/wall/door/corridor segmentation + pluggable Arabic/English OCR adapter (`registerOCRAdapter`) | Per-axis `(srcW / gridW) * (calibratedWidthMeters / srcW)`; `scaleCalibrated: false` when uncalibrated | Rectangular & row-envelope polygonal 3D footprints + surviving `data:image/*` floor background | **Production** |
| **GeoJSON (`.geojson`)** | Deterministic `Polygon`, `LineString`, and `Point` feature parser | Honors `calibratedWidthMeters` or explicit `coordinateScale` | Procedural 3D rooms, polygonal spaces, walls & POIs | **Production** |
| **ASCII DXF (`.dxf`)** | Deterministic `LWPOLYLINE` and `LINE` geometry entity parser (does **not** parse `TEXT`/`MTEXT`; assigns generated `CAD Unit` labels for manual naming in Map Studio) | Honors `calibratedWidthMeters` or explicit `coordinateScale` | Procedural 3D rooms, walls & generated-ID units | **Production** |
| **Venue JSON (`.json`)** | Full `VenueSchema` normalizer & topological validator | Retains supplied `coordinateScale` and `scaleCalibrated` | Complete multi-floor 3D venue | **Production** |
| **3D glTF Binary (`.glb`)** | Magic-header (`glTF` v2) & byte-ceiling (`<= 15 MB` ingestion check; `10 MiB` default `AssetRegistry.parseGLTFBuffer` local attachment & `loadGLTF` download budget) + `AssetRegistry.parseGLTFBuffer` -> live `Map3DEngine.attachImportedGLB({ id, scene, floorId, x, y })` | Uses authored glTF meter units (`1 unit = 1 m`), aligned to target floor elevation & exploded-view offset | Direct Three.js 3D mesh attachment on active floor (local Studio attachment accepts up to `10 MiB` by default; does **not** auto-extract 2D routing topology from arbitrary 3D meshes) | **3D Asset Attachment** |
| **Proprietary Binary DWG (`.dwg`)** | Explicit unsupported rejection (`UNSUPPORTED_FORMAT_DWG`) instructing conversion to ASCII `.dxf`, `.svg`, or `.pdf` | N/A | N/A (never fabricated) | **Explicitly Blocked** |

---

## 2. Key v3.1 / v3.2 Pipeline Hardening

1. **Proportional Raster Aspect Ratio & Meter Conversion (`Findings #25, #26`):**
   - Both browser canvas and headless raw-buffer raster paths downsample proportionally up to **`maxGrid = 140`** with per-axis conversion factors (`cellMetersX`, `cellMetersY`).
   - Converted plan formats (SVG, PDF, PNG/JPEG, GeoJSON, ASCII DXF) emit geometry in calibrated meters (`coordinateScale: 1`) and store the conversion factor in **`venue.sourceCoordinateScale`**, while Structured Venue JSON retains its supplied `coordinateScale`.
2. **Full SVG Transform, `<polyline>` Wall & Complete Number Tokenization (`Findings #27, #42`):**
   - Composes 2D affine matrices (`translate`, `scale`, `rotate(deg[, cx, cy])`, `matrix(a,b,c,d,e,f)`) from root `<svg>` through nested `<g>` ancestors down to `<rect>`, `<polygon>`, `<line>`, `<polyline>`, and `<text>` nodes.
   - `<polygon>` and `<polyline>` `points` attributes tokenize complete signed decimal, leading-decimal (`.5`), and scientific-notation (`1e1`) numbers prior to coordinate pairing.
3. **Row-Envelope Polygonal Approximation & Pluggable Arabic/English OCR (`Findings #28, #29`):**
   - Non-rectangular connected raster components (`fillRatio < 0.88`) emit an approximate `polygon` vertex loop constructed by sampling left and right horizontal extents across rows (an envelope approximation rather than full marching-squares boundary tracing; disconnected horizontal spans on the same row are bridged by the row envelope, while `validationStatus` depends on scale calibration and OCR label confidence rather than span bridging alone).
   - **`FloorPlanIngestionPipeline.registerOCRAdapter(fn)`** integrates external Arabic/English OCR engines (or `pdftotext -bbox-layout` word boxes from `/api/ingest/pdf`) to associate detected text labels and unit codes with nearby room centroids and facility keywords.
4. **Wall-Aware Bounded NavGraph (`MAX_GENERATED_NODES = 1600`) & Calibrated Collision-Free Floor Merging (`Findings #30, #31, #44–#47, #87`):**
   - `buildCandidateNavGraph` enforces **`MAX_GENERATED_NODES = 1600`**, omits candidate edges that cross extracted walls, preserves the main-gate component and any additional gate-accessible components, and prunes sealed un-gated cavities.
   - `mergeFloorIntoVenue(existingVenue, importedDataset, targetFloorId)` rejects uncalibrated floor merges by default (`UNCALIBRATED_FLOOR_MERGE`), rescales imported coordinate geometry and edge distances into the destination venue's `coordinateScale` while preserving metric `aisleWidth`, replaces target-floor `restrictedAreas` alongside `zones`, allocates collision-free `${targetFloorId}_`-prefixed graph node/edge IDs and `${targetFloorId}-`-prefixed entity IDs, updates `venue.defaultOriginId` when its gate is replaced, and reconnects cross-floor elevator/stair transitions.

---

## 3. Automated Evaluation Fixtures & Honest Accuracy Disclosure

> **Important Honesty Disclosure:** Accuracy figures below are measured on deterministic automated fixtures executed via `npm run test:unit` (`tests/unit-v3.test.mjs`, `tests/unit-v31-regressions.test.mjs`, and `tests/unit-v32-regressions.test.mjs`). Synthetic and clean vector fixtures do **not** represent universal real-world extraction accuracy on noisy hand-annotated architectural blueprints or low-DPI scans; therefore every import opens in **Map Studio** with confidence badges (`verified` vs `needs_review`) requiring human administrator review and topological validation before publishing.

| Evaluation Fixture (Executed by `npm run test:unit`) | Source Test File | Ground-Truth Elements | Measured Output |
| :--- | :--- | :--- | :--- |
| Clean Vector Sanitization & Entity/Wall Count Fixtures (SVG XSS Sanitizer, GeoJSON, ASCII DXF) | `tests/unit-v3.test.mjs` (§6) | SVG XSS payload + GeoJSON & ASCII DXF room/wall/facility fixtures | **`sanitizeSvgMarkup` strips `<script>` / `onload`; GeoJSON & ASCII DXF room/wall/facility counts match expected fixture totals** |
| Nested-Transform & `15°` Rotated 3-Room SVG (`translate + rotate(15)` + `calibratedWidthMeters: 140`) | `tests/unit-v32-regressions.test.mjs` (§2F.1) | 3 rotated rooms (`R-01`..`R-03`) | **3 / 3 polygonal 4-vertex rooms extracted with verified non-axis-aligned transformed coordinates** |
| Scientific (`1e1`) & Leading-Decimal (`.5`) SVG Polygons + `<polyline>` Walls | `tests/unit-v32-regressions.test.mjs` (§2C) | 2 `<polygon>` units + 2-segment `<polyline>` wall | **2 / 2 units (`x = 10`, `y = 0.5`) + `>= 2` wall segments** |
| Noisy `320×160` Raster Plan (`2,074 / 51,200` modified LCG pixels = `4.05%`: `2,058` dark & `16` light, `calibratedWidthMeters: 96`) | `tests/unit-v32-regressions.test.mjs` (§2F.2) | 3 colored office rooms under 4.05% deterministic pixel noise | **3 / 3 clean rooms extracted (`0` speckle false-positive explosion)** |
| Irregular `240×180` L-Wing Raster Plan + Bilingual AR/EN `registerOCRAdapter` (`calibratedWidthMeters: 72`) | `tests/unit-v32-regressions.test.mjs` (§2F.3) | 3 wing rooms + 3 bilingual OCR labels (`عيادة القلب Cardiology`, `مصعد Elevator`, `مختبر Lab L-3`) | **`>= 3` entities extracted; `مصعد Elevator` classified as `elevator` facility** |
| Live Backend Poppler PDF Page Rasterization (`pdftoppm` + `pdftotext -bbox-layout`) & 2-Page Vector Isolation | `tests/unit-v31-regressions.test.mjs` (§6) & `tests/unit-v32-regressions.test.mjs` (§2D) | Colored rooms + text layer (`format === 'pdf-page'`); 2-page PDF (`page: 2`) | **Backend `pdf-page` verified; Page 2 fallback isolates `P2` without Page 1 bleed** |
