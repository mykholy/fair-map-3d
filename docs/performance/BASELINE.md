# Baseline Performance Audit (`b92afaf`)

## 1. Test Environment Disclosure

Per Phase 15 engineering standards, all baseline measurements below record exact telemetry from the automated profiling harness along with explicit hardware/driver disclosure:

- **Commit Audited:** `b92afaf` (`main` baseline before `feature/next-gen-premium-map-engine`)
- **OS / Runtime:** Linux Ubuntu 24.04 VM, Node.js `v22.23.5`
- **Browser:** Google Chrome `158.0.8127.36` (Playwright automation harness, `1280×720` viewport)
- **WebGL Renderer:** `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`
- **Important Note on Headless Software WebGL:** Because the VM uses software Vulkan rasterization (SwiftShader) rather than a dedicated hardware GPU, raw wall-clock frame times in headless runs reflect CPU-bound shader rasterization and are **not** reported as representative consumer desktop/mobile GPU FPS. Instead, WebGL **draw calls, GPU buffer allocations, texture binds, triangle counts, idle RAF invocations, and memory churn deltas** provide hardware-independent architectural ground truth, while wall-clock frame times measure relative speedup on identical VM hardware.

---

## 2. Measured Baseline Telemetry (94-Booth Dataset)

| Metric | Measured Baseline (`b92afaf`) | Engineering Target | Status at Baseline |
| :--- | ---: | ---: | :--- |
| **Dataset Size** | 94 booths, 14 zones, 22 facilities | Scalable 100 – 2,000 booths | Baseline only tested 94 |
| **3D Overview Draw Calls / Frame** | **2,466** | ~100 – 200 | **FAIL (12.3× over budget at 94 booths)** |
| **Active Route Draw Calls / Frame** | **2,299** | ~100 – 200 | **FAIL** |
| **WebGL Buffers Created at Boot** | **3,956** | `< 350` | **FAIL (unbatched per-booth geometries)** |
| **WebGL Textures Created at Boot** | **108** | `<= 16` (shared atlases) | **FAIL (1 texture per booth fascia)** |
| **WebGL Shader Programs** | 10 | `<= 16` | PASS |
| **DOM Nodes (Total / 2D SVG / 3D Labels)** | 681 / 473 / 22 | Bounded with culling | PASS at 94 booths |
| **Initial Boot Time (SwiftShader)** | **6,896 ms** | `< 2,000 ms` | **FAIL** |
| **Rotation Frame Time (SwiftShader Avg / P95)** | **995.87 ms / 1,733.80 ms** | Sub-20ms on GPU; >5× faster on SwiftShader | **FAIL (shadow + draw-call bound)** |
| **Idle RAF Calls over 1.0s (Static Scene)** | **0** | 0 | PASS |
| **10-Cycle Route/View Churn Buffer Delta** | **+220 GPU buffers leaked** | **0** | **FAIL (undisposed dynamic meshes)** |
| **10-Cycle Route/View Churn JS Heap Delta** | `14.87 MB → 16.28 MB` (`+1.41 MB`) | Bounded / 0 leak | **WARN** |

---

## 3. Root-Cause Bottleneck Verification

Code inspection of `src/engine-3d.js` combined with WebGL call interception confirmed five root causes:

1. **Per-Booth Mesh & Draw-Call Explosion (`src/engine-3d.js:311–376`):**
   - Although desks and shelves used `InstancedMesh` (2 draw calls), every booth still instantiated individual `THREE.Mesh` and `THREE.BoxGeometry` objects for:
     - 1 invisible raycast `pickMesh`
     - 1 floor `pad` (with a unique `MeshStandardMaterial` per booth)
     - 2–3 `wall` meshes + 2–3 colored `cap` meshes
     - 2 front `post` meshes
     - 1 multi-material `fascia` signboard mesh (6 material slots + 1 unique `256×64` `CanvasTexture` per booth)
   - Result: ~1,200 draw calls in the main camera pass.
2. **Redundant Full-Scene Shadow Pass Every Frame (`src/engine-3d.js:171, 225`):**
   - `renderer.shadowMap.enabled = true` with default `renderer.shadowMap.autoUpdate = true` caused Three.js to re-render all shadow-casting booth walls, posts, fascias, shelves, and desks into a `2048×2048` `PCFSoftShadowMap` on **every single camera pan, zoom, selection pulse, or route UV scroll**, doubling draw calls to **2,466/frame**.
3. **O(N) Fascia Texture Allocations (`src/engine-3d.js:369`):**
   - Creating a separate `CanvasTexture` per booth created 94 textures at 94 booths and would allocate 2,000 WebGL textures at 2,000 booths, causing severe driver texture-switching overhead.
4. **Dynamic Geometry & Material Memory Leaks (`src/engine-3d.js:823, 865, 940, 969`):**
   - `highlightGroup.clear()`, `routeGroup.clear()`, `filterGroup.clear()`, and `meGroup.clear()` detached meshes from the scene graph without disposing their `BufferGeometry` or `Material` instances, leaking **22 GPU buffers per route/selection cycle** (`+220` buffers in 10 cycles).
5. **Absence of 3D Level-of-Detail (LOD):**
   - Every close-up interior shelf, desk, post, wall cap, and fascia rendered even at maximum zoomed-out venue overview.
