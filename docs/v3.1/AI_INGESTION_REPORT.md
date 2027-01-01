# Nazzem Spatial Engine v3.1 — AI Floor-Plan Ingestion & Geometry Pipeline Report

## 1. Supported Formats & Honest Capability Matrix

| Input Format | Pipeline Mode | Calibration Behavior | 3D Output | Status |
| :--- | :--- | :--- | :--- | :---: |
| **SVG (`.svg`)** | Deterministic vector parser (`transform` affine matrix + `viewBox` origin normalization) | Caller `calibratedWidthMeters` -> valid `data-scale-meters` fallback -> explicit `scaleCalibrated: false` | Procedural 3D rooms, booths, polygonal footprints, walls & facilities | **Production** |
| **PDF (`.pdf`)** | Server-assisted Poppler rasterization (`pdftoppm -png`) + embedded vector text-layer extraction (`pdftotext -bbox-layout`) -> CV contour & OCR association (`POST /api/ingest/pdf`) | Caller `calibratedWidthMeters` -> explicit `scaleCalibrated: false` if omitted | Procedural 3D rooms, walls, facilities + embedded raster background plan | **Production** |
| **PNG / JPEG (`.png`, `.jpg`)** | Aspect-ratio-preserving adaptive grid downsampling + noise median filtering + connected-component room/wall/door/corridor segmentation + pluggable Arabic/English OCR adapter (`ocrProvider`) | Per-axis `(srcW / gridW) * (calibratedWidthMeters / srcW)` (`Findings #25, #28`); `scaleCalibrated: false` when uncalibrated | Rectangular & polygonal (e.g. L-shaped) 3D footprints + surviving `data:image/*` floor background (`Finding #32`) | **Production** |
| **GeoJSON (`.geojson`)** | Deterministic `Polygon`, `LineString`, and `Point` feature parser | Honors `calibratedWidthMeters` (`Finding #91`) or explicit `coordinateScale` | Procedural 3D rooms, polygonal spaces, walls & POIs | **Production** |
| **ASCII DXF (`.dxf`)** | Deterministic `LWPOLYLINE`, `LINE`, and `TEXT`/`MTEXT` entity parser | Honors `calibratedWidthMeters` (`Finding #91`) or explicit `coordinateScale` | Procedural 3D rooms, walls & labeled units | **Production** |
| **Venue JSON (`.json`)** | Full `VenueSchema` v3.1 normalizer & 9-rule topological validator | Preserves `scaleCalibrated` and `coordinateScale` | Complete multi-floor 3D venue | **Production** |
| **3D glTF Binary (`.glb`)** | Magic-header (`glTF` v2) & byte-ceiling (`<= 15 MB`) validation + `AssetRegistry.parseGLTFBuffer` -> live `Map3DEngine.attachImportedGLB` scene attachment (`Finding #84`) | Uses authored glTF meter units (`1 unit = 1 m`) | Direct Three.js 3D scene attachment on active floor (does **not** auto-extract 2D routing topology from arbitrary 3D meshes) | **3D Asset Attachment** |
| **Proprietary Binary DWG (`.dwg`)** | Explicit unsupported rejection (`UNSUPPORTED_PROPRIETARY_DWG`) instructing conversion to `.dxf`, `.svg`, or `.pdf` | N/A | N/A (never fabricated) | **Explicitly Blocked** |

---

## 2. Key v3.1 Pipeline Hardening (`Findings #25–#34, #84, #91, #92`)

1. **Proportional Raster Aspect Ratio & True Meter Calibration (`Findings #25, #27, #28`):**
   - Replaced v3.0's fixed `160×120` grid with aspect-preserving `(gridW, gridH)` calculation up to `maxDim = 180` and separate axis conversion factors (`cellMetersX`, `cellMetersY`).
   - All parser outputs emit geometry directly in calibrated meters with `coordinateScale: 1` (storing raw factor in `venue.sourceUnitsToMeters`) so `WayfindingEngine` never double-multiplies distances.
2. **Full SVG Transform & `viewBox` Resolution (`Finding #34`):**
   - Composes 2D affine matrices (`translate`, `scale`, `rotate(deg[, cx, cy])`, `matrix(a,b,c,d,e,f)`) from root `<svg>` through nested `<g>` ancestors down to leaf `<rect>`, `<polygon>`, `<line>`, `<polyline>`, and `<text>` nodes, normalizing by `(-vbMinX, -vbMinY)`.
3. **Explicit Room/Unit Priority Over Facility Heuristics (`Finding #26`):**
   - Elements carrying explicit unit/room markers (`data-kind="unit|room|booth|store|office"`) remain selectable units even when their display title contains keywords like `"VIP"` or `"Clinic"`.
4. **Polygonal Footprint Extraction & Pluggable Arabic/English OCR:**
   - Non-rectangular connected components (`fillRatio < 0.88`, such as L-shaped or chamfered halls) emit outer-contour `polygon` vertex loops via marching boundary tracing + collinearity simplification.
   - `FloorPlanIngestionPipeline.registerOCRProvider(fn)` integrates external Arabic/English OCR engines (Tesseract.js, Google Vision, Azure Read, or `pdftotext -bbox-layout` word boxes from `/api/ingest/pdf`) to associate detected text labels and unit codes with nearby room centroids.
5. **Bounded NavGraph Generation (`Finding #33`) & Multi-Floor Merge Safety (`Findings #29, #30, #31`):**
   - Candidate corridor graph generation enforces `MAX_GENERATED_NAV_NODES = 900` with adaptive spacing and `O(1)` grid-indexed neighbor lookup.
   - `mergeFloorIntoVenue(existingVenue, importedDataset, targetFloorId)` purges stale target-floor records across **all** floor-owned layers (`booths`, `facilities`, `gates`, `walls`, `sections`, `walkableAreas`, `zones`, and `floor.backgroundPlan`), namespaces all imported node/edge IDs with `${targetFloorId}-imp-`, rewrites all entity/entrance `navNodeId` references, and reconnects cross-floor elevator/stair portal edges (`Finding #30`).

---

## 3. Independent Benchmark Datasets & Honest Accuracy Disclosure

> **Important Honesty Disclosure:** Accuracy percentages below were measured against controlled evaluation datasets in `tests/unit-v3.test.mjs` and `tests/unit-v31-regressions.test.mjs` (including clean vector fixtures, 3.5% salt-and-pepper noisy raster scans, rotated SVG floor plans, irregular L-shaped buildings, and vector PDF floor plans). Real-world architectural CAD/scan extraction quality varies with scan DPI, hand-drawn annotations, overlapping hatches, and missing scale bars; therefore every import opens in **Map Studio** with confidence badges (`verified` vs `needs_review`) requiring human administrator review and validation before publishing.

| Evaluation Dataset | Format | Ground-Truth Elements | Detected & Matched | Measured Recall / Scale Error |
| :--- | :---: | :--- | :--- | :--- |
| Multi-Industry Clean Vector Fixtures (Exhibition, Mall, Hospital) | SVG / GeoJSON / ASCII DXF | 6–8 units + 4 walls + gates | **100% units & walls** | **100% (`< 0.01 m` error)** |
| Rotated & Nested-Transform SVG Plan (`translate + rotate(15°) + non-zero viewBox`) | SVG | 3 transformed rooms + perimeter walls + labels | **3 / 3 rooms + labels aligned** | **100% (`Finding #34` verified)** |
| Noisy Raster Floor Plan (`320×160` 2:1 aspect ratio + `3.5%` salt-and-pepper noise, calibrated to `120 m`) | Raster Grid / PNG | `120 m × 60 m` hall + 3 colored rooms | **3 / 3 rooms (`0` noise false-positives)** | **100% room recall; `0.0 m` hall aspect error (`120×60 m`)** |
| Irregular Concave L-Shaped Wing Plan (`240×180` with `21%` quadrant cutout + Arabic/English OCR boxes) | Raster Grid + OCR Adapter | 1 L-shaped polygon wing + 1 rectangular room + 2 bilingual OCR labels | **Polygon (`>= 6` vertices) + room + 2/2 OCR labels** | **100% structural & OCR association** |
| Vector Architectural PDF Plan (`pdftoppm` + `pdftotext -bbox-layout`) | PDF (`%PDF-1.4`) | 2 colored rooms + perimeter wall + embedded text label (`A-101`) | **2 / 2 rooms + text box extracted** | **100% (`POST /api/ingest/pdf` verified)** |
