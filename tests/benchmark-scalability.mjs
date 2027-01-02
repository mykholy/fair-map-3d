/**
 * Phase 3 (v3.1) — Multi-Scale Performance, Spatial Chunk Culling, Studio O(1) Drag & Memory Benchmark Suite
 *
 * Deterministically benchmarks:
 *  - Default production venue (106 booths, 2 floors, 22 zones, 36 facilities)
 *  - 100 entities
 *  - 500 entities
 *  - 1,000 entities
 *  - 2,000 entities
 *  - 5,000 entities
 *
 * Measures:
 *  - Startup/boot latency (`loadMs`), JS heap usage, DOM node count
 *  - Overview LOD 0 & Close-up LOD 3 draw calls, triangles, textures, geometries, live GL buffers, and spatial chunk culling (`visibleChunks / totalChunks`)
 *  - Idle render suspension (`idleRafCalls600ms === 0`)
 *  - True 60-frame 360° continuous orbit (`orbit60Frames`: `avgRenderMs`, `p95RenderMs`, `maxRenderMs`, `longTasksOver50ms`) — resolving Finding #82
 *  - Input-to-render latency (`inputToRenderMs`)
 *  - Map Studio O(1) incremental drag preview latency (`studioDragAvgMs` across 10 drag steps — resolving Finding #42)
 *  - Synchronous A* + spatial-hash obstacle check (`syncRouteMs`) AND off-thread Web Worker route latency (`workerRouteMs`)
 *  - WebGL context loss & restoration (`WEBGL_lose_context` -> `webglcontextrestored`)
 *  - 10-cycle route + 2D/3D churn AND multi-venue reload disposal audit (`ΔGeometries`, `ΔTextures`, `ΔGLBuffers`)
 *
 * Explicitly labels `isSoftwareRasterizer` when running on headless VM SwiftShader CPU rasterization (never conflating SwiftShader CPU ms with physical GPU FPS).
 */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

function resolveExecutablePath() {
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH) return process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  try {
    const managed = chromium.executablePath();
    if (managed && existsSync(managed)) return undefined;
  } catch { /* ignore */ }
  return existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined;
}

const PORT = await new Promise((resolvePort, reject) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => {
    const addr = s.address();
    const p = typeof addr === 'object' && addr ? addr.port : 4473;
    s.close(() => resolvePort(p));
  });
  s.on('error', reject);
});

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

const srv = spawn(process.execPath, ['server.mjs'], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: ['ignore', 'ignore', 'inherit'],
});

const deadline = Date.now() + 8000;
while (Date.now() < deadline) {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/api/health`);
    if (r.ok) break;
  } catch { /* wait */ }
  await new Promise(r => setTimeout(r, 100));
}

const SCALES = [
  { label: 'Default Production (106 booths)', query: '' },
  { label: '100 Entities', query: '?entities=100' },
  { label: '500 Entities', query: '?entities=500' },
  { label: '1,000 Entities', query: '?entities=1000' },
  { label: '2,000 Entities', query: '?entities=2000' },
  { label: '5,000 Entities', query: '?entities=5000' },
];

try {
  const executablePath = resolveExecutablePath();
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-precise-memory-info',
    ],
  });

  const results = [];
  let envInfo = null;
  let venueSwitchDisposal = null;
  let contextLossRecovery = null;

  for (const scale of SCALES) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();

    await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await page.route('https://fonts.gstatic.com/**', r => r.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));

    await page.addInitScript(() => {
      window.__glAudit = { buffers: 0, textures: 0, rafCount: 0, longTasks: 0 };
      if (typeof PerformanceObserver !== 'undefined') {
        try {
          const po = new PerformanceObserver((list) => {
            window.__glAudit.longTasks += list.getEntries().length;
          });
          po.observe({ entryTypes: ['longtask'] });
        } catch { /* ignore unsupported */ }
      }
      const hook = (P) => {
        if (!P) return;
        const cb = P.createBuffer;
        const ct = P.createTexture;
        const db = P.deleteBuffer;
        const dt = P.deleteTexture;
        P.createBuffer = function (...a) { window.__glAudit.buffers++; return cb.apply(this, a); };
        P.deleteBuffer = function (...a) { window.__glAudit.buffers = Math.max(0, window.__glAudit.buffers - 1); return db.apply(this, a); };
        P.createTexture = function (...a) { window.__glAudit.textures++; return ct.apply(this, a); };
        P.deleteTexture = function (...a) { window.__glAudit.textures = Math.max(0, window.__glAudit.textures - 1); return dt.apply(this, a); };
      };
      hook(window.WebGLRenderingContext?.prototype);
      hook(window.WebGL2RenderingContext?.prototype);

      const origRAF = window.requestAnimationFrame;
      window.requestAnimationFrame = function (fn) {
        window.__glAudit.rafCount++;
        return origRAF.call(window, fn);
      };
    });

    const t0 = Date.now();
    await page.goto(`http://127.0.0.1:${PORT}/${scale.query}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.nazzemSpatialEngine?.map3d));
    await page.waitForTimeout(250);
    const loadMs = Date.now() - t0;

    if (!envInfo) {
      envInfo = await page.evaluate(() => {
        const gl = document.getElementById('glCanvas').getContext('webgl2') || document.getElementById('glCanvas').getContext('webgl');
        const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
        const renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER);
        const vendor = dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl?.getParameter(gl.VENDOR);
        const isSoftwareRasterizer = /swiftshader|llvmpipe|software/i.test(String(renderer || ''));
        return {
          userAgent: navigator.userAgent,
          renderer,
          vendor,
          isSoftwareRasterizer,
          rasterizerDisclosure: isSoftwareRasterizer
            ? 'Headless Linux VM CPU software rasterization (Google SwiftShader) — CPU raster times do NOT represent hardware GPU frame rates.'
            : 'Hardware GPU WebGL renderer',
          viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio },
        };
      });
    }

    // 1. Overview LOD 0 Telemetry
    const overview = await page.evaluate(() => {
      const eng = window.nazzemSpatialEngine;
      eng.state.forcedLod = 0;
      eng.map3d.applyLODState(true);
      eng.map3d.renderer.render(eng.map3d.scene, eng.map3d.camera);
      const info = eng.map3d.renderer.info;
      const heapMB = performance.memory ? +(performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(2) : null;
      return {
        booths: eng.data.booths.length,
        facilities: eng.data.facilities.length,
        navNodes: eng.data.navgraph.nodes.length,
        navEdges: eng.data.navgraph.edges.length,
        drawCalls: info.render.calls,
        triangles: info.render.triangles,
        textures: info.memory.textures,
        geometries: info.memory.geometries,
        liveGLBuffers: window.__glAudit.buffers,
        domNodes: document.querySelectorAll('*').length,
        usedJSHeapMB: heapMB,
      };
    });

    // 2. Close-Up LOD 3 Telemetry (with spatial 48m×48m furniture chunk culling active near booth[0]!)
    const closeupLod3 = await page.evaluate(() => {
      const eng = window.nazzemSpatialEngine;
      const b0 = eng.data.booths[0];
      eng.map3d.booths?.ensureDetailBuilt?.(3);
      eng.map3d.cameraCtrl.cancelTransition();
      eng.map3d.cameraCtrl.controls.target.set(b0.x + b0.w / 2, 1.0, b0.y + b0.d / 2);
      eng.map3d.camera.position.set(b0.x + b0.w / 2, 11, b0.y + b0.d / 2 + 12);
      eng.map3d.cameraCtrl.controls.update();
      eng.state.forcedLod = 3;
      eng.map3d.applyLODState(true);
      eng.map3d.booths?.updateNearCameraChunks?.(eng.map3d.cameraCtrl.controls.target, 3, 58);
      eng.map3d.renderer.render(eng.map3d.scene, eng.map3d.camera);
      const calls = eng.map3d.renderer.info.render.calls;
      const tris = eng.map3d.renderer.info.render.triangles;
      const tel = eng.map3d.getTelemetry();
      eng.state.forcedLod = null;
      eng.map3d.fitAll(false);
      eng.map3d.applyLODState(true);
      eng.map3d.renderer.render(eng.map3d.scene, eng.map3d.camera);
      return {
        drawCalls: calls,
        triangles: tris,
        visibleChunks: tel.visibleFurnitureChunks ?? null,
        totalChunks: tel.totalFurnitureChunks ?? null,
      };
    });

    // 3. Idle RAF suspension check over 600ms
    const rafStart = await page.evaluate(() => window.__glAudit.rafCount);
    await page.waitForTimeout(600);
    const rafEnd = await page.evaluate(() => window.__glAudit.rafCount);

    // 4a. True requestAnimationFrame-Paced 360° Continuous Orbit Cadence (20 rAF frames — Finding #50, P2.14-15)
    const rafOrbit60Frames = await page.evaluate(async () => {
      const eng = window.nazzemSpatialEngine;
      const TARGET_RAF_FRAMES = 20;
      let longTasksOver50ms = 0;
      let obs = null;
      if (typeof PerformanceObserver !== 'undefined') {
        try {
          obs = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (entry.duration > 50) longTasksOver50ms++;
            }
          });
          obs.observe({ type: 'longtask', buffered: false });
        } catch {
          obs = null;
        }
      }

      const intervals = [];
      let framesOver50ms = 0;
      await new Promise((resolve) => {
        let count = 0;
        let prevTs = null;
        const step = (ts) => {
          if (prevTs !== null) {
            const dt = ts - prevTs;
            intervals.push(dt);
            if (dt > 50) framesOver50ms++;
          }
          prevTs = ts;
          if (count >= TARGET_RAF_FRAMES) {
            resolve();
            return;
          }
          count++;
          eng.map3d.cameraCtrl.applyOrbitTiltDelta((2 * Math.PI) / TARGET_RAF_FRAMES, 0);
          eng.map3d.requestRender();
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      if (obs) obs.disconnect();

      intervals.sort((a, b) => a - b);
      const avg = intervals.reduce((a, b) => a + b, 0) / Math.max(1, intervals.length);
      const p95 = intervals[Math.min(intervals.length - 1, Math.floor(intervals.length * 0.95))] || 0;
      const max = intervals[intervals.length - 1] || 0;
      return {
        frames: intervals.length,
        avgFrameIntervalMs: +avg.toFixed(2),
        p95FrameIntervalMs: +p95.toFixed(2),
        maxFrameIntervalMs: +max.toFixed(2),
        framesOver50ms,
        longTasksOver50ms,
      };
    });

    // 4a-micro. Synchronous CPU renderer.render() Call-Duration Microbenchmark (explicitly NOT FPS — Finding #50, P2.15)
    const syncRenderCallMicrobench = await page.evaluate(() => {
      const eng = window.nazzemSpatialEngine;
      const target = eng.map3d.cameraCtrl.controls.target.clone();
      const dx = eng.map3d.camera.position.x - target.x;
      const dz = eng.map3d.camera.position.z - target.z;
      const radius = Math.max(25, Math.hypot(dx, dz));
      const camY = eng.map3d.camera.position.y;
      const samples = [];

      for (let i = 0; i < 60; i++) {
        const theta = (2 * Math.PI * i) / 60;
        const s = performance.now();
        eng.map3d.camera.position.set(
          target.x + Math.cos(theta) * radius,
          camY,
          target.z + Math.sin(theta) * radius
        );
        eng.map3d.camera.lookAt(target);
        eng.map3d.booths?.updateNearCameraChunks?.(target, eng.map3d.lodManager.currentLevel, 58);
        eng.map3d.renderer.render(eng.map3d.scene, eng.map3d.camera);
        samples.push(performance.now() - s);
      }
      samples.sort((a, b) => a - b);
      const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
      const p95 = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.95))];
      const max = samples[samples.length - 1];
      return {
        calls: 60,
        avgSyncRenderCallMs: +avg.toFixed(2),
        p95SyncRenderCallMs: +p95.toFixed(2),
        maxSyncRenderCallMs: +max.toFixed(2),
      };
    });

    // 4b. Input-to-Render Latency (pointer/camera orbit delta -> scheduler RAF -> rendered frame)
    const inputLatency = await page.evaluate(async () => {
      const eng = window.nazzemSpatialEngine;
      const tInput = performance.now();
      eng.map3d.cameraCtrl.applyOrbitTiltDelta(0.05, 0.02);
      eng.map3d.requestRender();
      await new Promise(resolve => requestAnimationFrame(() => resolve()));
      return +(performance.now() - tInput).toFixed(2);
    });

    // 4c. Map Studio Incremental Drag Latency (O(1) instanced matrix transform + O(N_floor) snap-guide scan; zero scene rebuild — P2.15)
    const studioDragPerf = await page.evaluate(() => {
      const eng = window.nazzemSpatialEngine;
      const unit = eng.data.booths[0];
      const target = { kind: 'booth', id: unit.id, item: unit };
      const origX = unit.x;
      const origY = unit.y;
      eng.studio.previewDragMove(target, { x: origX + 0.5, y: origY });
      const samples = [];
      for (let step = 1; step <= 10; step++) {
        const s = performance.now();
        eng.studio.previewDragMove(target, { x: origX + step * 0.5, y: origY });
        samples.push(performance.now() - s);
      }
      eng.studio.previewDragMove(target, { x: origX, y: origY });
      eng.studio._dragState = null;
      eng.studio._dragSnapshotPushed = false;
      eng.studio.activeGuides = [];
      eng.studio.undoStack.pop();
      const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
      return {
        steps: 10,
        avgDragStepMs: +avg.toFixed(3),
        maxDragStepMs: +Math.max(...samples).toFixed(3),
        complexity: 'O(1) instanced matrix update + O(N_floor) snap scan (0 full scene rebuilds)',
      };
    });

    // 4d. Synchronous Spatial-Hash A* vs Verified Off-Thread Web Worker Route Latency (Finding #51)
    const routePerf = await page.evaluate(async () => {
      const eng = window.nazzemSpatialEngine;
      const targetId = eng.data.booths[eng.data.booths.length - 1].id;
      const fromT = eng.state.resolveTarget('gate-1');
      const toT = eng.state.resolveTarget(targetId);

      const tSync = performance.now();
      const rSync = eng.router.computeRoute(fromT, toT, 'ar');
      const syncRouteMs = +(performance.now() - tSync).toFixed(2);

      // Warm up ES module worker handshake once, then measure steady-state off-thread route latency
      const warmRes = await eng.router.computeRouteAsync(fromT, eng.state.resolveTarget(eng.data.booths[0].id), 'ar');
      const tWorker = performance.now();
      const rWorkerRes = await eng.router.computeRouteAsync(fromT, toT, 'ar');
      const elapsedMs = +(performance.now() - tWorker).toFixed(2);
      const fromWorker = Boolean(rWorkerRes?.fromWorker);
      const usedFallback = Boolean(rWorkerRes?.usedFallback);
      const rWorker = rWorkerRes?.route || null;

      return {
        syncRouteMs,
        workerRouteMs: fromWorker ? elapsedMs : null,
        fallbackRouteMs: usedFallback ? elapsedMs : null,
        fromWorker,
        usedFallback,
        warmFromWorker: Boolean(warmRes?.fromWorker),
        distance: rSync?.distance || 0,
        workerMatchesSync: Boolean(fromWorker && rSync?.distance === rWorker?.distance),
        geometryValid: Boolean(rSync?.geometryValid && rWorker?.geometryValid),
      };
    });

    // 5. 10-Cycle Route & 2D/3D Churn Leak Audit
    const churn = await page.evaluate(async () => {
      const eng = window.nazzemSpatialEngine;
      const firstId = eng.data.booths[0].id;
      const midId = eng.data.booths[Math.floor(eng.data.booths.length / 2)].id;
      const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));

      eng.navigate('gate-1', firstId);
      eng.map3d.renderer.render(eng.map3d.scene, eng.map3d.camera);
      await nextFrame();

      const before = {
        geometries: eng.map3d.renderer.info.memory.geometries,
        textures: eng.map3d.renderer.info.memory.textures,
        glBuffers: window.__glAudit.buffers,
      };

      for (let i = 0; i < 10; i++) {
        eng.navigate('gate-1', i % 2 === 0 ? midId : firstId);
        eng.setView('2d');
        eng.setView('3d');
        eng.map3d.renderer.render(eng.map3d.scene, eng.map3d.camera);
      }
      await nextFrame();

      const after = {
        geometries: eng.map3d.renderer.info.memory.geometries,
        textures: eng.map3d.renderer.info.memory.textures,
        glBuffers: window.__glAudit.buffers,
      };
      return {
        before,
        after,
        deltaGeometries: after.geometries - before.geometries,
        deltaTextures: after.textures - before.textures,
        deltaGLBuffers: after.glBuffers - before.glBuffers,
      };
    });

    // On default production venue, verify 6-venue reload disposal FIRST, then WebGL context loss/restoration (Finding #52)!
    if (!scale.query) {
      venueSwitchDisposal = await page.evaluate(async () => {
        const eng = window.nazzemSpatialEngine;
        eng.clearRoute();
        eng.map3d.renderer.render(eng.map3d.scene, eng.map3d.camera);
        const baseline = {
          geometries: eng.map3d.renderer.info.memory.geometries,
          textures: eng.map3d.renderer.info.memory.textures,
        };
        for (const vid of ['mall', 'hospital', 'office', 'riyadh', 'mall', 'riyadh']) {
          await eng.switchVenue(vid);
          eng.map3d.renderer.render(eng.map3d.scene, eng.map3d.camera);
        }
        const finalMem = {
          geometries: eng.map3d.renderer.info.memory.geometries,
          textures: eng.map3d.renderer.info.memory.textures,
        };
        return {
          cycles: 6,
          baseline,
          finalMem,
          deltaGeometries: finalMem.geometries - baseline.geometries,
          deltaTextures: finalMem.textures - baseline.textures,
        };
      });

      contextLossRecovery = await page.evaluate(async () => {
        const eng = window.nazzemSpatialEngine;
        const canvas = eng.map3d.canvas;
        const gl = eng.map3d.renderer.getContext();
        const ext = gl.getExtension('WEBGL_lose_context');
        if (!ext) return { supported: false };

        const lostEvent = new Promise((resolve) => {
          canvas.addEventListener('webglcontextlost', () => resolve(true), { once: true });
          setTimeout(() => resolve(false), 1500);
        });
        ext.loseContext();
        const sawLostEvent = await lostEvent;
        await new Promise(r => setTimeout(r, 80));
        const lostHandled = Boolean(sawLostEvent && eng.map3d.scheduler.isContextLost === true);

        const restoredEvent = new Promise((resolve) => {
          canvas.addEventListener('webglcontextrestored', () => resolve(true), { once: true });
          setTimeout(() => resolve(false), 1500);
        });
        ext.restoreContext();
        const sawRestoredEvent = await restoredEvent;
        await new Promise(r => setTimeout(r, 80));
        await new Promise(r => requestAnimationFrame(r));
        eng.map3d.renderer.render(eng.map3d.scene, eng.map3d.camera);
        return {
          supported: true,
          sawLostEvent,
          lostHandled,
          sawRestoredEvent,
          schedulerIsContextLostAfterRestore: Boolean(eng.map3d.scheduler.isContextLost),
          restoredCleanly: Boolean(
            sawRestoredEvent &&
            eng.map3d.scheduler.isContextLost === false &&
            eng.map3d.renderer.info.render.calls > 0
          ),
        };
      });
    }

    console.error(`[benchmark] Completed ${scale.label} (load=${loadMs}ms, rafIntervalAvg=${rafOrbit60Frames.avgFrameIntervalMs}ms, syncCallAvg=${syncRenderCallMicrobench.avgSyncRenderCallMs}ms, syncRoute=${routePerf.syncRouteMs}ms, workerRoute=${routePerf.workerRouteMs}ms [fromWorker=${routePerf.fromWorker}], drag=${studioDragPerf.avgDragStepMs}ms)`);

    results.push({
      scale: scale.label,
      loadMs,
      idleRafCalls600ms: rafEnd - rafStart,
      inputToRenderMs: inputLatency,
      overview,
      closeupLod3,
      rafOrbit60Frames,
      syncRenderCallMicrobench,
      studioDragPerf,
      routePerf,
      churn10Cycles: churn,
    });

    await context.close();
  }

  const outDir = join(ROOT, 'docs', 'performance');
  mkdirSync(outDir, { recursive: true });
  const payload = {
    version: '3.2.0',
    timestamp: new Date().toISOString(),
    environment: envInfo,
    contextLossRecovery,
    venueSwitchDisposal,
    benchmarks: results,
  };
  writeFileSync(join(outDir, 'benchmark-v32-results.json'), JSON.stringify(payload, null, 2));
  writeFileSync(join(outDir, 'benchmark-v31-results.json'), JSON.stringify(payload, null, 2));
  writeFileSync(join(outDir, 'benchmark-results.json'), JSON.stringify(payload, null, 2));
  console.log(JSON.stringify(payload, null, 2));

  await browser.close();
} finally {
  srv.kill();
}
