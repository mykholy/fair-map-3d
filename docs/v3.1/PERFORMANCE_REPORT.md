# Nazzem Spatial Engine v3.2 — Multi-Scale Performance Engineering Report

## 1. Benchmark Environment & Honest Rasterizer / Metric Disclosure (`Findings #50, #51, #52, #59–#62`)

> **Important Hardware vs. Software Rasterizer & Metric Disclosure:**
> 1. **SwiftShader CPU Software Rasterization:** All automated WebGL timings below were recorded on a headless Ubuntu 24.04 Linux VM using **Google SwiftShader CPU Software Rasterization** (`ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`, `isSoftwareRasterizer: true`) at `1280×720` (`DPR = 1`). No physical discrete/integrated desktop GPU or physical Android/iPhone hardware GPU was present in the CI/VM environment, so **no physical-device FPS is claimed from these runs**.
> 2. **`requestAnimationFrame` Cadence vs. Synchronous CPU Render-Call Microbenchmark (`Findings #50, #59`):**
>    - **`rafOrbit60Frames` (Animation-Frame-Paced Orbit Intervals):** Schedules `20` consecutive `requestAnimationFrame` callbacks across a `360°` camera orbit (`applyOrbitTiltDelta` + `requestRender()`), measuring true browser compositor frame intervals (`532.48–1,257.45 ms` per full `1280×720` CPU software-rasterized frame on SwiftShader, with `0` main-thread JS Long Tasks `> 50 ms`).
>    - **`syncRenderCallMicrobench` (CPU `renderer.render()` Call Duration — NOT FPS):** Measures `60` synchronous JavaScript `renderer.render(scene, camera)` scene-traversal and WebGL command-submission calls (`1.89–4.26 ms` across `100` to `5,000` units; `124.84 ms` mean on Default Production due to cold first-angle multi-material shader compilation). These synchronous call timings measure main-thread JS submission overhead only and are **never** labeled FPS.

- **Raw Machine-Readable Telemetry Artifacts:** `docs/performance/benchmark-v32-results.json` (mirrored to `docs/performance/benchmark-v31-results.json` and `docs/performance/benchmark-results.json`)
- **Benchmark Harness:** `tests/benchmark-scalability.mjs` (`npm run benchmark`)

---

## 2. v3.1 / v3.2 Architectural Performance Optimizations

1. **Progressive First-Load Startup (`P2.13`, `11,109 ms -> 1,293 ms` on Default Production):**
   - Initial 3D boot builds lightweight LOD 0/1 base blocks and outlines immediately (`deferDetail: true`) with an accessible `#mapLoadingStatus` progress pill, warming up LOD 2/3 fascias, shelves, and furniture chunks via `requestIdleCallback` after the first interactive frame is presented.
   - Note (`Finding #62`): `loadMs` in `tests/benchmark-scalability.mjs` starts immediately before `page.goto(..., { waitUntil: 'domcontentloaded' })` inside an already-launched Chromium process, awaits `window.nazzemSpatialEngine?.map3d`, and includes a fixed `250 ms` post-init settle pause (`1,293–3,070 ms` across all 6 scales).
2. **Spatial `48 m × 48 m` Furniture Chunk Culling (`BoothFactory.js`):**
   - Partitions close-up LOD 3 interior meshes into `48 m × 48 m` spatial chunks (`5` to `72` total chunks across `100` to `5,000` units) and culls chunks beyond `58 m` of the camera target (`updateNearCameraChunks`), rendering only **`2–3` visible chunks (`24–41` draw calls)** at close-up LOD 3 even on **5,000-unit** venues.
3. **Scale-Bounded Spatial Obstacle Grid & Verified Off-Thread `RouteWorker` (`Findings #51, #80`, `P2.11–12`):**
   - Scale-aware spatial hash (`MAX_GRID_CELLS_PER_ITEM = 256`, `MAX_GRID_QUERY_CELLS = 256`) bounds memory even on millimeter CAD plans (`coordinateScale: 0.001`).
   - `UIController` delegates interactive visitor routes, alternatives, and multi-stop itineraries to `RouteWorker.js` (`fromWorker: true, usedFallback: false` verified on every scale: **`5.3–12.5 ms`** off-thread worker latency from `100` to `5,000` units).
4. **Incremental Map Studio Live Drag (`Findings #33, #60, #61`, `P2.15`):**
   - `MapStudio.previewDragMove` updates the dragged booth's 3D `InstancedMesh` transform (`O(1)` matrix write) and cached 2D SVG attributes directly while scanning active-floor booths (`O(N_floor)`) for alignment snap guides—avoiding full dataset normalization and 2D/3D scene rebuilds during pointer movement (**`0.09–1.37 ms`** average per drag step across the full `100`–`5,000` unit range, including `0.32 ms` at `100` units and `1.37 ms` at `1,000` units).

---

## 3. Measured Multi-Scale Benchmark Matrix (`106` to `5,000` Units — `benchmark-v32-results.json`)

| Venue Scale | Navigation + Init + 250ms Settle (`loadMs`) | Idle RAF (`600ms`) | LOD 0 Calls / Tris | LOD 3 Close-Up Calls / Visible Chunks | 20-Frame `rAF` Orbit Interval Avg / P95 (`ms`, SwiftShader CPU) | 60-Call Sync `renderer.render()` Microbench Avg / P95 (`ms`, NOT FPS) | Studio Incremental Drag Avg (`ms`) | Sync / Verified Worker Route (`ms`) | JS Heap (`MB`) | 10-Cycle Churn `ΔGeo / ΔTex / ΔBuf` |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| **Default Production (`106` units, 2 floors, 36 facilities)** | **`1,293`** | **`0`** | `161` / `5,620` | `41` / `2 of 6` | `883.30` / `1,866.5` (`0` JS long tasks) | `124.84` / `671.7` *(cold multi-material shader compile)* | **`0.11 ms`** | `6.1` / **`6.0`** (`fromWorker: true`) | `10.33` | **`0 / 0 / 0`** |
| **100 Entities** | `2,259` | **`0`** | `59` / `3,790` | `26` / `3 of 5` | `532.48` / `1,033.2` (`0` JS long tasks) | **`2.26` / `12.9`** | **`0.32 ms`** | `12.0` / **`5.3`** (`fromWorker: true`) | `12.76` | **`0 / 0 / 0`** |
| **500 Entities** | `3,070` | **`0`** | `59` / `9,022` | `24` / `3 of 12` | `583.31` / `1,333.3` (`0` JS long tasks) | **`1.92` / `6.1`** | **`0.13 ms`** | `3.0` / **`7.0`** (`fromWorker: true`) | `17.07` | **`0 / 0 / 0`** |
| **1,000 Entities** | `2,358` | **`0`** | `59` / `15,622` | `24` / `3 of 18` | `666.64` / `1,599.9` (`0` JS long tasks) | **`4.26` / `14.2`** | **`1.37 ms`** | `19.1` / **`7.3`** (`fromWorker: true`) | `19.11` | **`0 / 0 / 0`** |
| **2,000 Entities** | `2,214` | **`0`** | `59` / `28,774` | `24` / `3 of 32` | `968.29` / `4,033.1` (`0` JS long tasks) | **`1.89` / `7.2`** | **`0.13 ms`** | `20.8` / **`7.2`** (`fromWorker: true`) | `31.20` | **`0 / 0 / 0`** |
| **5,000 Entities** | **`2,467`** | **`0`** | **`59`** / `67,094` | **`24` / `3 of 72`** | `1,257.45` / `5,416.5` (`0` JS long tasks) | **`2.82` / `12.4`** | **`0.09 ms`** | `7.7` / **`12.5`** (`fromWorker: true`) | `50.47` | **`0 / 0 / 0`** |

- **Input-to-Render Latency (Default Production):** **`10.7 ms`** from orbit input delta (`applyOrbitTiltDelta` + `requestRender()`) to presented `requestAnimationFrame` callback.

---

## 4. Resource Disposal & WebGL Context Recovery Audit (`Findings #52, #75`)

- **6-Cycle Multi-Venue Reload Disposal (`riyadh -> mall -> hospital -> office -> riyadh -> mall -> riyadh`):**
  - Baseline: `22` geometries, `18` textures -> Final after 6 full 3D venue switches: `15` geometries, `15` textures (`ΔGeometries = -7`, `ΔTextures = -3` — **zero unbounded growth**).
  - Retained imported `.glb` models use dedicated `_disposeImportedGLBSpec` lifecycle tracking so same-venue `rebuildScene()` preserves attached meshes while replacement, removal, `venueChange`, and `destroy()` release all geometries, materials, and textures (`Finding #75`).
- **WebGL Context Loss & Restoration (`WEBGL_lose_context`, `Finding #52`):**
  - Verified against `eng.map3d.scheduler.isContextLost` across real `webglcontextlost` and `webglcontextrestored` DOM events: `sawLostEvent: true`, `lostHandled: true`, `sawRestoredEvent: true`, `schedulerIsContextLostAfterRestore: false`, `restoredCleanly: true`.
- **10-Cycle Route & 2D/3D View Churn:**
  - Verified **`ΔGeometries = 0`, `ΔTextures = 0`, `ΔGLBuffers = 0`** at every single scale from `106` up to `5,000` units.
