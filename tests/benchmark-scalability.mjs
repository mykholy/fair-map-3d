/**
 * Phase 15 — Multi-Scale Performance & Memory Benchmark Suite
 * Deterministically tests:
 *  - Default production-like venue (106 booths, 2 floors, 22 zones, 36 facilities)
 *  - 100 booths
 *  - 500 booths
 *  - 1,000 booths
 *  - 2,000 booths
 * Measures boot time, overview draw calls, close-up LOD 3 draw calls, triangles,
 * textures, geometries, buffers, rotation frame time, idle RAF calls, and 15-cycle route/view churn leaks.
 */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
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

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const PORT = 4473;

const srv = spawn('node', ['server.mjs'], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT) },
  stdio: 'ignore',
});

await new Promise(r => setTimeout(r, 700));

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
    ],
  });

  const results = [];
  let envInfo = null;

  for (const scale of SCALES) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();

    await page.route('https://fonts.googleapis.com/**', r => r.abort());
    await page.route('https://fonts.gstatic.com/**', r => r.abort());

    await page.addInitScript(() => {
      window.__glAudit = { buffers: 0, textures: 0, rafCount: 0 };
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
    await page.waitForFunction(() => Boolean(window.fairMapEngine?.map3d));
    await page.waitForTimeout(250);
    const loadMs = Date.now() - t0;

    if (!envInfo) {
      envInfo = await page.evaluate(() => {
        const gl = document.getElementById('glCanvas').getContext('webgl2') || document.getElementById('glCanvas').getContext('webgl');
        const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
        return {
          userAgent: navigator.userAgent,
          renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER),
          vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl?.getParameter(gl.VENDOR),
        };
      });
    }

    // 1. Overview LOD 0 Telemetry
    const overview = await page.evaluate(() => {
      const eng = window.fairMapEngine;
      eng.state.forcedLod = 0;
      eng.map3d.applyLODState(true);
      eng.map3d.renderer.render(eng.map3d.scene, eng.map3d.camera);
      const info = eng.map3d.renderer.info;
      return {
        booths: eng.data.booths.length,
        navNodes: eng.data.navgraph.nodes.length,
        navEdges: eng.data.navgraph.edges.length,
        drawCalls: info.render.calls,
        triangles: info.render.triangles,
        textures: info.memory.textures,
        geometries: info.memory.geometries,
        liveGLBuffers: window.__glAudit.buffers,
        domNodes: document.querySelectorAll('*').length,
      };
    });

    // 2. Close-Up LOD 3 Telemetry (High quality with all furniture, plants, bookshelves & fascia atlas!)
    const closeupLod3 = await page.evaluate(() => {
      const eng = window.fairMapEngine;
      eng.state.forcedLod = 3;
      eng.map3d.applyLODState(true);
      eng.map3d.renderer.render(eng.map3d.scene, eng.map3d.camera);
      const calls = eng.map3d.renderer.info.render.calls;
      const tris = eng.map3d.renderer.info.render.triangles;
      eng.state.forcedLod = null;
      eng.map3d.applyLODState(true);
      eng.map3d.renderer.render(eng.map3d.scene, eng.map3d.camera);
      return {
        drawCalls: calls,
        triangles: tris,
      };
    });

    // 3. Idle RAF check over 600ms
    const rafStart = await page.evaluate(() => window.__glAudit.rafCount);
    await page.waitForTimeout(600);
    const rafEnd = await page.evaluate(() => window.__glAudit.rafCount);

    // 4. Rotation frame render cost (6 synchronous camera steps on identical SwiftShader VM)
    const rotPerf = await page.evaluate(() => {
      const eng = window.fairMapEngine;
      const samples = [];
      for (let i = 0; i < 6; i++) {
        const s = performance.now();
        eng.map3d.camera.position.x += (i % 2 === 0 ? 4 : -4);
        eng.map3d.camera.lookAt(eng.map3d.cameraCtrl.controls.target);
        eng.map3d.renderer.render(eng.map3d.scene, eng.map3d.camera);
        samples.push(performance.now() - s);
      }
      samples.sort((a, b) => a - b);
      const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
      const p95 = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.95))];
      return { avgRenderMs: +avg.toFixed(2), p95RenderMs: +p95.toFixed(2) };
    });

    // 4b. Route calculation latency (A* + doorway L-jog + collision-checked Bezier fillets)
    const routePerf = await page.evaluate(() => {
      const eng = window.fairMapEngine;
      const targetId = eng.data.booths[eng.data.booths.length - 1].id;
      const tStart = performance.now();
      const r = eng.navigate('gate-1', targetId);
      const routeMs = +(performance.now() - tStart).toFixed(2);
      eng.clearRoute();
      return { routeMs, distance: r?.distance || 0, geometryValid: Boolean(r?.geometryValid) };
    });

    // 5. 10-Cycle Churn Test (Rendered route GPU upload + disposal & 2D/3D switching)
    const churn = await page.evaluate(async () => {
      const eng = window.fairMapEngine;
      const firstId = eng.data.booths[0].id;
      const midId = eng.data.booths[Math.floor(eng.data.booths.length / 2)].id;
      const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));

      // Warm up first route allocation AND force WebGL buffer upload via render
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
        eng.map3d.renderer.render(eng.map3d.scene, eng.map3d.camera);
        await nextFrame();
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

    results.push({
      scale: scale.label,
      loadMs,
      idleRafCalls600ms: rafEnd - rafStart,
      overview,
      closeupLod3,
      rotPerf,
      routePerf,
      churn10Cycles: churn,
    });

    await context.close();
  }

  const outDir = join(ROOT, 'docs', 'performance');
  mkdirSync(outDir, { recursive: true });
  const payload = { timestamp: new Date().toISOString(), environment: envInfo, benchmarks: results };
  writeFileSync(join(outDir, 'benchmark-results.json'), JSON.stringify(payload, null, 2));
  console.log(JSON.stringify(payload, null, 2));

  await browser.close();
} finally {
  srv.kill();
}
