# Nazzem Spatial Engine v3.0 — Scalability & Performance Engineering Report

## 1. Measurement Methodology & Honest Hardware Disclosure

All automated scalability benchmarks in [`tests/benchmark-scalability.mjs`](../../tests/benchmark-scalability.mjs) and raw artifacts in [`docs/performance/benchmark-results.json`](../performance/benchmark-results.json) were captured on:

- **Execution Environment**: Ubuntu 24.04 x86_64 Cloud VM (`HeadlessChrome/158.0.0.0`, viewport `1440×900`)
- **WebGL Backend**: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)` — **CPU software rasterizer** (no discrete or integrated hardware GPU available in the headless VM).
- **Important Engineering Disclosure**:
  - In this v3.0 baseline report, `avgRenderMs` and `p95RenderMs` measure main-thread CPU WebGL command submission + SwiftShader software rasterization across 6 synchronous renders while alternating camera x-position (`p95RenderMs` = maximum of those 6 samples). See [`docs/v3.1/PERFORMANCE_REPORT.md`](../v3.1/PERFORMANCE_REPORT.md) for the expanded v3.1 60-frame continuous 360° orbit + Studio drag + input-latency benchmark suite.
  - Under **SwiftShader CPU rasterization**, software pixel shading dominates execution time and **must not** be reported as representative real-device hardware GPU frame rates.
  - Conversely, **architectural invariants**—**`O(1)` draw calls**, **triangle counts**, **idle `requestAnimationFrame` count (`0`)**, **texture/geometry counts**, and **10-cycle GPU buffer/texture/geometry memory deltas (`0/0/0`)**—are deterministic engine properties independent of the host GPU driver.

---

## 2. Multi-Scale Benchmark Matrix (`106` Production up to `5,000` Entities)

| Scale Tier | Entities | Nav Nodes / Edges | Idle RAF (`600 ms`) | Overview Draw Calls | Overview Triangles | LOD 3 Close-Up Draw Calls | LOD 3 Triangles | Avg / P95 Render (`ms`, SwiftShader) | A* + AABB Verified Route (`ms`) | 10-Cycle Churn Leak (`ΔGeom / ΔTex / ΔGLBuf`) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| **Default Production (2 Floors)** | `106` | `176 / 212` | **`0`** | **`161`** | `5,620` | **`215`** | `52,436` | `4.63 / 7.70 ms` | `111.8 ms` (`93 m`, valid) | **`0 / 0 / 0`** |
| **100 Entities** | `100` | `92 / 106` | **`0`** | **`59`** | `3,790` | **`112`** | `36,830` | `5.83 / 9.50 ms` | `54.6 ms` (`17 m`, valid) | **`0 / 0 / 0`** |
| **500 Entities** | `500` | `376 / 445` | **`0`** | **`59`** | `9,022` | **`112`** | `161,966` | `1.92 / 2.70 ms` | `62.6 ms` (`54 m`, valid) | **`0 / 0 / 0`** |
| **1,000 Entities** | `1,000` | `706 / 831` | **`0`** | **`59`** | `15,622` | **`112`** | `318,350` | `3.10 / 4.40 ms` | `123.2 ms` (`110 m`, valid) | **`0 / 0 / 0`** |
| **2,000 Entities** | `2,000` | `1,376 / 1,641` | **`0`** | **`59`** | `28,774` | **`112`** | `630,974` | `4.85 / 10.00 ms` | `256.3 ms` (`135 m`, valid) | **`0 / 0 / 0`** |
| **5,000 Entities** | `5,000` | `1,342 / 1,971` | **`0`** | **`59`** | `67,094` | **`112`** | `1,568,126` | `9.92 / 18.30 ms` | `675.2 ms` (`191 m`, valid) | **`0 / 0 / 0`** |

*(Note: Default Production includes 24 bespoke multi-mesh architectural landmark zones—Main Theater, VIP Lounges, Accompanying Manuscripts Exhibition, Kids Zone, Cafés, Elevators, Escalators, Stairs, Gates—adding ~102 static architectural draw calls on top of the 59 core instanced unit draw calls.)*

---

## 3. Core Performance Optimizations Preserved & Extended in v3.0

1. **`O(1)` Instanced Unit Rendering up to `5,000+` Entities (`BoothFactory.js`)**:
   - All walls, floors, fascia headers, structural frames, domain-adaptive interior shelves/displays (`bookshelf`, `retail`, `clinical-office`), reception desks, chairs, tables, and plants are packed into `THREE.InstancedMesh` batches.
   - Upgraded fascia UV atlas capacity to a `32 × 160` grid (`4096×4096`, `5,120` unique fascia cells per atlas) using a custom `onBeforeCompile` per-instance `aAtlasUV` attribute—keeping overview draw calls strictly constant at **`59`** from `100` to **`5,000` entities**!
2. **Strict On-Demand Rendering (`RenderScheduler.js`)**:
   - Verified **`0` `requestAnimationFrame` invocations** over a `600 ms` idle window across every single benchmark tier (`106` through `5,000` entities).
   - Continuous animation runs only during active camera damping/transitions, active route dash flow, or Guided Tour / First-Person movement, and automatically suspends on `document.hidden` (Page Visibility API) and `prefers-reduced-motion: reduce`.
3. **Screen-Space 4-Tier Dynamic LOD with Hysteresis (`LODManager.js`)**:
   - Computes projected screen-space pixel size of a reference unit (`3m`) with `±12%` hysteresis dead-bands to eliminate LOD thrashing during zoom.
   - Overview (`LOD 0`) renders only **`67,094` triangles** for `5,000` entities (`~13.4` triangles/entity), while detailed furniture/fixtures (`1,568,126` triangles at `5,000` entities) activate only at close-up `LOD 2` / `LOD 3`.
4. **Cached Static Shadow Maps & Baked Lighting (`ArchitectureBuilder.js`, `Map3DEngine.js`)**:
   - `renderer.shadowMap.autoUpdate = false`; static directional shadow maps are rendered once per scene/floor change (`shadowMap.needsUpdate = true`), paired with procedural baked ambient-occlusion + warm spotlight floor textures.
5. **Viewport-Culled 2D SVG Codes & Throttled 3D HTML Label Projection (`Map2DEngine.js`, `SmartLabelManager.js`)**:
   - 2D SVG `renderVisibleCodes(u)` culls booth code `<text>` nodes against the active `viewBox` (capped at `260` visible labels), preventing multi-thousand-node SVG text layout stalls at `5,000` entities.
   - 3D `SmartLabelManager` performs priority-ordered AABB screen-space collision avoidance (`route pins > selected destination > gates > sections > facilities > clustered booth codes`).
6. **Deterministic Resource Disposal (`ResourceTracker.js`)**:
   - Verified across **10 back-to-back route + selection + 2D↔3D switch cycles** at every tier (`ΔGeometries = 0`, `ΔTextures = 0`, `ΔWebGLBuffers = 0`), plus repeated `engine.destroy()` / re-initialization tests in Playwright E2E.
7. **Route Computation Latency**:
   - Standard multi-floor venues (`100–500` entities, including Riyadh Book Fair, Avenue Mall, Medical City, and Innovation Campus): **`3–112 ms`** end-to-end (including multi-entrance A*, L-jog doorway clearance, Bézier corner filleting, and exact 2D AABB obstacle-intersection verification).
   - At extreme synthetic density (`5,000` entities / `1,971` edges + `5,000` obstacle AABB checks per candidate connector), cold route calculation completes in `675.2 ms` on a single thread; real hardware GPUs and spatial grid bucketing for `>2,000`-entity obstacle checks remain documented optimization paths for mega-venues.
