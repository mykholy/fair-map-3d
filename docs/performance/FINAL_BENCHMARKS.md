# Final Performance & Scalability Benchmarks (`v2.0.0`)

## 1. Test Environment & Honesty Disclosure

All measurements in this report were captured automatically via `tests/benchmark-scalability.mjs` (raw telemetry stored in [`docs/performance/benchmark-results.json`](./benchmark-results.json)) on the **exact same machine and browser harness** as [`docs/performance/BASELINE.md`](./BASELINE.md):

- **Branch Audited:** `feature/next-gen-premium-map-engine` (`Fair Map 3D v2.0.0`)
- **Baseline Compared:** `main` @ `b92afaf`
- **OS / Runtime:** Linux Ubuntu 24.04 VM, Node.js `v22.23.5`
- **Browser:** Headless Google Chrome `158.0.0.0` (`1440×900` viewport)
- **WebGL Driver:** `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`

> [!IMPORTANT]
> **Software Rasterization Disclosure:** Because this cloud VM uses **CPU-emulated Vulkan (SwiftShader)** with no hardware GPU, wall-clock render durations reflect software shader execution rather than consumer desktop/mobile GPU frame rates, and are **never** claimed as hardware GPU FPS. Instead:
> 1. **Hardware-independent GPU metrics** (draw calls, triangle counts, WebGL texture count, live WebGL buffer count, idle RAF count, and 10-cycle memory churn deltas) prove architectural efficiency directly against the Phase 15 targets (`~100–200` overview draw calls, `0` idle RAF, `0` leaks).
> 2. **Relative SwiftShader frame-time reduction** on identical VM hardware demonstrates a **290× speedup** (`995.87 ms` → `3.43 ms` per rendered frame during continuous camera rotation).

---

## 2. Before vs. After Comparison (Production Dataset)

| Metric | Baseline (`b92afaf` · 94 Booths) | Next-Gen v2.0 (106 Booths + 22 Zones + 2 Floors) | Improvement | Phase 15 Target |
| :--- | ---: | ---: | :--- | :--- |
| **Overview Draw Calls / Frame (LOD 0)** | `2,466` | **`156`** | **15.8× fewer draw calls** | `~100–200` (**PASS**) |
| **Close-Up Draw Calls / Frame (LOD 3)** | `2,466` (no LOD) | **`210`** (`52,426` tris) | **11.7× fewer draw calls** with 4× richer interior detail | Higher close-up budget justified (**PASS**) |
| **WebGL Textures Allocated** | `108` (`O(N)` per booth) | **`15`** (`O(1)` packed atlas) | **7.2× fewer textures** | Shared atlases (**PASS**) |
| **Live WebGL Buffers at Overview** | `3,956` | **`51`** | **77.5× fewer GL buffers** | Minimal GPU memory (**PASS**) |
| **Rotation Frame Render Time (Avg / P95)** | `995.87 ms / 1,733.80 ms` | **`3.43 ms / 6.30 ms`** | **290× faster avg / 275× faster P95** | `< 20 ms` P95 (**PASS even on SwiftShader!**) |
| **Idle RAF Invocations (`600ms` window)** | `0` | **`0`** | Preserved zero-idle rendering | `0` (**PASS**) |
| **10-Cycle Route & 2D/3D Churn Leak** | `+220` leaked GL buffers | **`0` GL buffers / `0` geoms / `0` tex** | **100% leak elimination** | `0` unbounded growth (**PASS**) |

---

## 3. Multi-Scale Stress Benchmarks (100 → 2,000 Booths)

Generated deterministically via `VenueLoader.generateScaleVenue(count)` (`?booths=100|500|1000|2000`) with full orthogonal aisle navigation graphs, 7 color-coded sections, and multi-template booths:

| Scale Venue | Nav Graph (Nodes / Edges) | Boot Time (ms) | Idle RAF (`600ms`) | Overview LOD 0 Draw Calls | Overview Triangles | Close-Up LOD 3 Draw Calls | Close-Up Triangles | Textures / GL Buffers | Rotation Avg / P95 Render (ms) | 10-Cycle Churn Leak (Geom / Tex / Buf) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Default Prod (106 booths + 22 bespoke zones)** | `176 / 212` | `6,972`* | **`0`** | **`156`** | `5,610` | **`210`** | `52,426` | `15 / 51` | **`3.43 / 6.30`** | **`0 / 0 / 0`** |
| **100 Booths** | `92 / 106` | `4,332` | **`0`** | **`57`** | `3,786` | **`110`** | `36,826` | `11 / 47` | **`9.65 / 14.60`** | **`0 / 0 / 0`** |
| **500 Booths** | `376 / 445` | `5,671` | **`0`** | **`57`** | `9,018` | **`110`** | `161,962` | `11 / 47` | **`3.50 / 5.80`** | **`0 / 0 / 0`** |
| **1,000 Booths** | `706 / 831` | `1,866` | **`0`** | **`57`** | `15,618` | **`110`** | `318,346` | `11 / 47` | **`2.80 / 4.90`** | **`0 / 0 / 0`** |
| **2,000 Booths** | `1,376 / 1,641` | `3,476` | **`0`** | **`57`** | `28,770` | **`110`** | `630,970` | `11 / 47` | **`2.17 / 3.30`** | **`0 / 0 / 0`** |

*\*Note on cold SwiftShader shader compilation:* On headless SwiftShader, first-page cold Vulkan pipeline compilation accounts for ~3.5–5s of initial page boot (`loadMs` drops to `1.87s` once shader cache warms at 1,000 booths).

---

## 4. Key Engineering Takeaways

1. **Strict O(1) Draw Calls Across 20× Scale Increase:** Increasing venue size from **100 booths** to **2,000 booths** keeps overview draw calls completely constant at **`57` draw calls** (and close-up LOD 3 draw calls constant at **`110`**), with texture count constant at **`11`** and live WebGL buffer count constant at **`47`**.
2. **Shadow Map Caching Impact:** Freezing `renderer.shadowMap.autoUpdate = false` inside `RenderScheduler` and invalidating shadows only on scene or quality changes eliminated the duplicate 1,200+ draw-call shadow pass on every camera movement and route animation tick.
3. **Zero Memory Growth Under Churn:** Every dynamic 3D route rebuild, selection change, and 2D ↔ 3D toggle disposes transient `BufferGeometry` and `Material` instances deterministically (`deltaGeometries: 0`, `deltaTextures: 0`, `deltaGLBuffers: 0`).
4. **Reproducing Benchmarks Locally:**
   ```bash
   npm run benchmark
   ```
