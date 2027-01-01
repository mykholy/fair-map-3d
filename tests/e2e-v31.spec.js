/**
 * Phase 11 — Nazzem Spatial Engine v3.1 Cross-Browser, Persistence & Production Hardening E2E Suite
 *
 * Runs across Chromium, Firefox, and WebKit (`npm run test:e2e:cross`) to verify:
 * 1. Desktop Arabic RTL & English LTR, real mouse left-drag pan (without accidental selection),
 *    wheel cursor-anchored zoom, Mini-Map radar click-to-fly, unified 2D↔3D `{cx, cy, span}` camera
 *    synchronization, right-drag orbit, Shift+drag tilt, and 3D Multi-Floor Exploded Cutaway (`#explodeBtn`).
 * 2. Real Server-Persisted Map Studio Lifecycle (Phase 5 Acceptance Gate):
 *    - Isolated backend process with atomic file persistence (`NAZZEM_STORAGE_DIR`)
 *    - Admin enters Bearer token in `#stAdminTokenInput`, edits map, clicks `#stPublishBtn` (`server-persisted`, rev 2)
 *    - Backend server process is genuinely killed and restarted
 *    - Unrelated fresh visitor browser context (zero `localStorage`) loads the published edit automatically
 *    - Optimistic Concurrency Control (`409 REVISION_CONFLICT`) + Admin `#stRollbackBtn` restores rev 2 for fresh visitors
 * 3. Deployed `/map/` base path, Permanent Dynamic QR survival (`?venue=riyadh&qr=qr-riyadh-A-26`),
 *    Cross-venue browser history (`popstate` `goBack`/`goForward` with route-free cleanup), and
 *    Graceful oversized QR byte-capacity error alert (`[data-qr-capacity-error]`) with functional link copy.
 * 4. Representative Android (Pixel 7) & iPhone (iPhone 14) mobile touch viewports:
 *    - Non-overlapping header & draggable bottom sheet
 *    - Unreachable / closed-corridor honesty (explicit `.unreachable-box`, zero fabricated paths)
 *    - First-person single-finger mobile touch drag-to-look (`Finding #78`)
 */
import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = join(__dirname, '..');
const V31_SHOTS_DIR = join(ROOT_DIR, 'docs', 'v3.1', 'screenshots');
mkdirSync(V31_SHOTS_DIR, { recursive: true });

async function setupOfflineSafeFonts(page) {
  await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('https://fonts.gstatic.com/**', r => r.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
}

async function getFreePort() {
  return new Promise((resolvePort, reject) => {
    const srv = createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolvePort(port));
    });
    srv.on('error', reject);
  });
}

async function spawnBackendServer({ port, storageDir, adminToken }) {
  const child = spawn(process.execPath, [join(ROOT_DIR, 'server.mjs')], {
    cwd: ROOT_DIR,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      NAZZEM_STORAGE_DIR: storageDir,
      STUDIO_ADMIN_TOKEN: adminToken,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return { child, baseUrl };
    } catch {
      // Wait for server listen
    }
    await new Promise(r => setTimeout(r, 90));
  }
  child.kill('SIGKILL');
  throw new Error(`Timed out waiting for isolated server.mjs on port ${port}`);
}

async function stopBackendServer(child) {
  if (!child || child.exitCode !== null) return;
  await new Promise((resolveStop) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolveStop();
    }, 3000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolveStop();
    });
    child.kill('SIGTERM');
  });
}

test.describe('Nazzem Spatial Engine v3.1 — Cross-Browser Production Hardening Suite', () => {
  test('1. Desktop RTL/LTR, Real Mouse Gestures, 2D↔3D Camera Contract, Mini-Map Radar & 3D Exploded Multi-Floor', async ({ page, browserName }) => {
    test.setTimeout(90000);
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await setupOfflineSafeFonts(page);
    await page.goto('/?venue=mall&theme=light&view=2d');
    await page.waitForFunction(() => Boolean(window.nazzemSpatialEngine?.map2d));

    // Verify Arabic RTL -> English LTR -> Arabic RTL switching
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await page.click('#langBtn');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.click('#langBtn');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('body')).toHaveAttribute('data-view', '2d');

    // Real DOM click selection + auto-route in 2D
    const firstStoreId = await page.evaluate(() => window.nazzemSpatialEngine.data.booths[0].id);
    const boothRect = page.locator(`#map2d .booth[data-booth-id="${firstStoreId}"]`);
    await expect(boothRect).toBeVisible();
    await boothRect.click({ force: true });
    await expect(page.locator('.selected-card')).toContainText(firstStoreId);
    await expect(page.locator('.route-card')).toBeVisible();

    // Cancel any active fitPoints ViewBox animation so our drag measurement starts from rest
    const vpBeforeDrag = await page.evaluate(() => {
      window.nazzemSpatialEngine.map2d.applyViewportState({ cx: 52, cy: 40, span: 90 }, false);
      return window.nazzemSpatialEngine.map2d.getViewportState();
    });

    // Real 2D mouse left-drag pan over booth must translate viewport WITHOUT changing selection
    const box2d = await boothRect.boundingBox();
    expect(box2d).not.toBeNull();
    const startX = box2d.x + box2d.width / 2;
    const startY = box2d.y + box2d.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down({ button: 'left' });
    await page.mouse.move(startX + 120, startY + 70, { steps: 8 });
    await page.mouse.up({ button: 'left' });
    await page.waitForTimeout(60);

    const after2dDrag = await page.evaluate(() => ({
      vp: window.nazzemSpatialEngine.map2d.getViewportState(),
      selectedId: window.nazzemSpatialEngine.state.selected?.id || null,
    }));
    expect(Math.hypot(after2dDrag.vp.cx - vpBeforeDrag.cx, after2dDrag.vp.cy - vpBeforeDrag.cy)).toBeGreaterThan(2.5);
    expect(after2dDrag.selectedId).toBe(firstStoreId);

    // Real mouse wheel cursor-anchored zoom in 2D
    const spanBeforeWheel = after2dDrag.vp.span;
    await page.mouse.move(650, 420);
    await page.mouse.wheel(0, -360);
    await page.waitForTimeout(80);
    const vpAfterWheel = await page.evaluate(() => window.nazzemSpatialEngine.map2d.getViewportState());
    expect(vpAfterWheel.span).toBeLessThan(spanBeforeWheel);

    // Mini-Map Radar presence & real mouse click-to-fly to far corner
    await expect(page.locator('#miniMapSvg')).toBeVisible();
    const miniBox = await page.locator('#miniMapSvg').boundingBox();
    expect(miniBox).not.toBeNull();
    await page.locator('#miniMapSvg').click({
      position: { x: Math.round(miniBox.width * 0.88), y: Math.round(miniBox.height * 0.82) },
      force: true,
    });
    await page.waitForFunction(
      (prev) => {
        const cur = window.nazzemSpatialEngine.map2d.getViewportState();
        return Math.hypot(cur.cx - prev.cx, cur.cy - prev.cy) > 5;
      },
      vpAfterWheel,
      { timeout: 4000 }
    );

    // Verify 3D synchronization, real 3D mouse gestures & Exploded Multi-Floor Cutaway when WebGL is supported
    const webglAvailable = await page.evaluate(() => window.nazzemSpatialEngine.webglAvailable);
    if (webglAvailable) {
      const vp2dRef = await page.evaluate(() => {
        window.nazzemSpatialEngine.map2d.applyViewportState({ cx: 58, cy: 42, span: 64 }, false);
        return window.nazzemSpatialEngine.map2d.getViewportState();
      });

      await page.click('#btn3d');
      await expect(page.locator('body')).toHaveAttribute('data-view', '3d');
      await page.waitForTimeout(120);

      const sync3d = await page.evaluate(() => ({
        vp3d: window.nazzemSpatialEngine.map3d.getViewportState(),
        selectedId: window.nazzemSpatialEngine.state.selected?.id,
        hasRoute: Boolean(window.nazzemSpatialEngine.state.route),
        floor: window.nazzemSpatialEngine.state.activeFloor,
      }));
      expect(Math.abs(sync3d.vp3d.cx - vp2dRef.cx)).toBeLessThan(6);
      expect(Math.abs(sync3d.vp3d.cy - vp2dRef.cy)).toBeLessThan(6);
      expect(sync3d.selectedId).toBe(firstStoreId);
      expect(sync3d.hasRoute).toBe(true);

      // Real 3D Right-Drag Orbit & Shift+Left-Drag Tilt
      const camBefore3d = await page.evaluate(() => ({
        az: window.nazzemSpatialEngine.map3d.cameraCtrl.getAzimuth(),
        polar: window.nazzemSpatialEngine.map3d.cameraCtrl.getPolarAngle(),
      }));
      await page.mouse.move(700, 440);
      await page.mouse.down({ button: 'right' });
      await page.mouse.move(820, 440, { steps: 6 });
      await page.mouse.up({ button: 'right' });
      await page.waitForTimeout(80);

      await page.keyboard.down('Shift');
      await page.mouse.move(700, 440);
      await page.mouse.down({ button: 'left' });
      await page.mouse.move(700, 520, { steps: 6 });
      await page.mouse.up({ button: 'left' });
      await page.keyboard.up('Shift');
      await page.waitForTimeout(80);

      const camAfter3d = await page.evaluate(() => ({
        az: window.nazzemSpatialEngine.map3d.cameraCtrl.getAzimuth(),
        polar: window.nazzemSpatialEngine.map3d.cameraCtrl.getPolarAngle(),
      }));
      expect(Math.abs(camAfter3d.az - camBefore3d.az)).toBeGreaterThan(0.03);
      expect(Math.abs(camAfter3d.polar - camBefore3d.polar)).toBeGreaterThan(0.02);

      // Toggle 3D Exploded Multi-Floor Cutaway
      await page.click('#explodeBtn');
      await expect(page.locator('#explodeBtn')).toHaveAttribute('aria-pressed', 'true');
      const explodedInfo = await page.evaluate(() => {
        const m3d = window.nazzemSpatialEngine.map3d;
        const archF2Y = m3d.arch?.f2Group?.position?.y ?? 0;
        const boothF2Y = m3d.booths?.floorGroups?.get?.('F2')?.position?.y ?? 0;
        return {
          exploded: Boolean(m3d.explodedView),
          maxOffsetY: Math.max(archF2Y, boothF2Y),
        };
      });
      expect(explodedInfo.exploded).toBe(true);
      expect(explodedInfo.maxOffsetY).toBeGreaterThanOrEqual(7.5);

      // Switch 3D -> 2D and verify viewport center & selection remain synchronized
      const vp3dBeforeSwitch = await page.evaluate(() => {
        window.nazzemSpatialEngine.map3d.cameraCtrl.cancelTransition();
        return window.nazzemSpatialEngine.map3d.getViewportState();
      });
      await page.click('#btn2d');
      const vp2dAfterSwitch = await page.evaluate(() => window.nazzemSpatialEngine.map2d.getViewportState());
      expect(Math.abs(vp2dAfterSwitch.cx - vp3dBeforeSwitch.cx)).toBeLessThan(6);
      expect(Math.abs(vp2dAfterSwitch.cy - vp3dBeforeSwitch.cy)).toBeLessThan(6);
      await page.click('#btn3d');
    }

    await page.screenshot({ path: join(V31_SHOTS_DIR, `v31-01-${browserName}-mall-sync.png`) });
    expect(pageErrors).toEqual([]);
  });

  test('2. Real Server-Persisted Map Studio Lifecycle: Admin UI Publish -> Backend Restart -> Fresh Visitor Browser -> Rollback', async ({ browser }) => {
    test.setTimeout(120000);
    const storageDir = await mkdtemp(join(tmpdir(), 'nazzem-e2e-persist-'));
    const adminToken = 'nazzem-v31-prod-gate-secret';
    const port = await getFreePort();
    let srv = await spawnBackendServer({ port, storageDir, adminToken });

    try {
      // 1. Administrator browser context edits Nazzem Innovation Campus (`office`) and publishes to server via real UI!
      const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const adminPage = await adminCtx.newPage();
      await setupOfflineSafeFonts(adminPage);
      await adminPage.goto(`${srv.baseUrl}/?venue=office&studio=1&view=2d`);
      await adminPage.waitForFunction(() => Boolean(window.nazzemSpatialEngine?.studio));

      const targetUnitId = await adminPage.evaluate(() => {
        const eng = window.nazzemSpatialEngine;
        const unit = eng.data.booths[0];
        eng.studio.updateBooth(unit.id, {
          nameEn: 'Quantum Spatial Lab v3.1',
          publisherEn: 'Quantum Spatial Lab v3.1',
          nameAr: 'مختبر الفضاء الكمي ٣.١',
          publisherAr: 'مختبر الفضاء الكمي ٣.١',
        });
        eng.ui.renderStudioView();
        return unit.id;
      });

      await adminPage.fill('#stAdminTokenInput', adminToken);
      await adminPage.click('#stPublishBtn');
      await expect(adminPage.locator('#toast')).toContainText('server-persisted', { timeout: 10000 });

      // Verify OCC rejects a stale expectedRevision=1 write with REVISION_CONFLICT (409)
      const staleConflict = await adminPage.evaluate(async () =>
        window.nazzemSpatialEngine.studio.publishVersion({ expectedRevision: 1 })
      );
      expect(staleConflict.ok).toBe(false);
      expect(staleConflict.error).toBe('REVISION_CONFLICT');
      await adminCtx.close();

      // 2. Kill and restart the backend server process to prove durable disk persistence!
      await stopBackendServer(srv.child);
      srv = await spawnBackendServer({ port, storageDir, adminToken });

      // 3. Open an UNRELATED fresh visitor browser context (zero localStorage / sessionStorage!)
      const visitorCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const visitorPage = await visitorCtx.newPage();
      await setupOfflineSafeFonts(visitorPage);
      await visitorPage.goto(`${srv.baseUrl}/?venue=office&view=2d`);
      await visitorPage.waitForFunction(() => Boolean(window.nazzemSpatialEngine?.data));

      const visitorLoaded = await visitorPage.evaluate((uid) => {
        const eng = window.nazzemSpatialEngine;
        const u = eng.data.booths.find(b => b.id === uid);
        return {
          revision: eng.data.venue.revision,
          nameEn: u?.nameEn,
          localStorageKeys: Object.keys(localStorage).filter(k => k.startsWith('nazzem_studio_')),
        };
      }, targetUnitId);
      expect(visitorLoaded.localStorageKeys).toEqual([]);
      expect(visitorLoaded.revision).toBe(2);
      expect(visitorLoaded.nameEn).toBe('Quantum Spatial Lab v3.1');

      // 4. Admin publishes Rev 3, then clicks Server Rollback -> unrelated fresh visitor reload sees Rev 2 content again!
      const adminCtx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const adminPage2 = await adminCtx2.newPage();
      await setupOfflineSafeFonts(adminPage2);
      await adminPage2.goto(`${srv.baseUrl}/?venue=office&studio=1&view=2d`);
      await adminPage2.waitForFunction(() => Boolean(window.nazzemSpatialEngine?.studio));

      await adminPage2.evaluate((uid) => {
        window.nazzemSpatialEngine.studio.updateBooth(uid, {
          nameEn: 'Ephemeral Rev 3 Room',
          publisherEn: 'Ephemeral Rev 3 Room',
        });
        window.nazzemSpatialEngine.ui.renderStudioView();
      }, targetUnitId);
      await adminPage2.fill('#stAdminTokenInput', adminToken);
      await adminPage2.click('#stPublishBtn');
      await expect(adminPage2.locator('#toast')).toContainText('server-persisted', { timeout: 10000 });

      await visitorPage.reload();
      await visitorPage.waitForFunction(() => Boolean(window.nazzemSpatialEngine?.data));
      expect(await visitorPage.evaluate((uid) =>
        window.nazzemSpatialEngine.data.booths.find(b => b.id === uid)?.nameEn, targetUnitId)
      ).toBe('Ephemeral Rev 3 Room');

      // Click Rollback in Admin UI
      await adminPage2.fill('#stAdminTokenInput', adminToken);
      await adminPage2.click('#stRollbackBtn');
      await expect(adminPage2.locator('#toast')).toContainText('Rolled back server revision', { timeout: 10000 });

      await visitorPage.reload();
      await visitorPage.waitForFunction(() => Boolean(window.nazzemSpatialEngine?.data));
      const afterRollback = await visitorPage.evaluate((uid) => ({
        revision: window.nazzemSpatialEngine.data.venue.revision,
        nameEn: window.nazzemSpatialEngine.data.booths.find(b => b.id === uid)?.nameEn,
      }), targetUnitId);
      expect(afterRollback.revision).toBe(4);
      expect(afterRollback.nameEn).toBe('Quantum Spatial Lab v3.1');

      await adminCtx2.close();
      await visitorCtx.close();
    } finally {
      await stopBackendServer(srv.child);
      await rm(storageDir, { recursive: true, force: true });
    }
  });

  test('3. /map/ Subpath Deployment, Permanent Dynamic QR Survival, Cross-Venue Popstate & Oversized QR Capacity Alert', async ({ page }) => {
    test.setTimeout(90000);
    await setupOfflineSafeFonts(page);

    // 1. Load through deployed `/map/` base path with permanent dynamic QR identifier (`?venue=riyadh&qr=qr-riyadh-A-26&view=2d`)
    await page.goto('/map/?venue=riyadh&qr=qr-riyadh-A-26&view=2d');
    await page.waitForFunction(() => Boolean(window.nazzemSpatialEngine?.state.route));

    const qrState = await page.evaluate(() => ({
      pathname: window.location.pathname,
      venueId: window.nazzemSpatialEngine.data.venue.id,
      selectedId: window.nazzemSpatialEngine.state.selected?.id,
      routeToId: window.nazzemSpatialEngine.state.routeToId,
    }));
    expect(qrState.pathname).toBe('/map/');
    expect(qrState.venueId).toBe('riyadh');
    expect(qrState.selectedId).toBe('A-26');
    expect(qrState.routeToId).toBe('A-26');

    // 2. Push a route-free state on Riyadh, then switch venue to Mall (pushes Mall route-free) and compute a Mall route (pushes Mall+route)
    await page.evaluate(() => {
      window.nazzemSpatialEngine.clearRoute();
      window.nazzemSpatialEngine.state.setSelected(null, false);
      window.history.pushState({}, '', '/map/?venue=riyadh&view=2d');
    });
    await page.selectOption('#venueSelect', 'mall');
    await page.waitForFunction(() => window.nazzemSpatialEngine.data.venue.id === 'mall');
    const mallUnitId = await page.evaluate(() => {
      const uid = window.nazzemSpatialEngine.data.booths[0].id;
      window.nazzemSpatialEngine.calculateRoute('gate-1', uid);
      return uid;
    });
    expect(await page.evaluate(() => window.nazzemSpatialEngine.state.routeToId)).toBe(mallUnitId);

    // 3a. First Browser Back (`popstate`) returns to route-free Mall entry and MUST clear the active route!
    await page.goBack();
    await page.waitForFunction(() => !window.nazzemSpatialEngine.state.route);
    expect(await page.evaluate(() => window.nazzemSpatialEngine.data.venue.id)).toBe('mall');

    // 3b. Second Browser Back (`popstate`) crosses venue boundary back to route-free Riyadh entry!
    await page.goBack();
    await page.waitForFunction(() => window.nazzemSpatialEngine.data.venue.id === 'riyadh');
    const afterBackToRiyadh = await page.evaluate(() => ({
      venueId: window.nazzemSpatialEngine.data.venue.id,
      hasRoute: Boolean(window.nazzemSpatialEngine.state.route),
      selected: window.nazzemSpatialEngine.state.selected,
    }));
    expect(afterBackToRiyadh.venueId).toBe('riyadh');
    expect(afterBackToRiyadh.hasRoute).toBe(false);
    expect(afterBackToRiyadh.selected).toBeNull();

    // Browser Forward (`popstate`) restores Mall dataset!
    await page.goForward();
    await page.waitForFunction(() => window.nazzemSpatialEngine.data.venue.id === 'mall');
    expect(await page.evaluate(() => window.nazzemSpatialEngine.data.venue.venueType)).toBe('mall');

    // 4. Oversized >858-byte URL in QR Dialog shows graceful `[data-qr-capacity-error]` while keeping Copy Link working!
    const longUrl = `${page.url()}&extra=${'A-26,'.repeat(210)}`;
    await page.evaluate((u) => {
      const eng = window.nazzemSpatialEngine;
      eng.ui.openQRDialog(eng.ui.els.routeQrDialog, 'Oversized Itinerary', 'Test >858 byte payload', u);
    }, longUrl);
    await expect(page.locator('#routeQrDialog')).toBeVisible();
    await expect(page.locator('#routeQrDialog [data-qr-capacity-error]')).toBeVisible();
    await expect(page.locator('#routeQrDialog [data-copy-link]')).toBeVisible();
  });

  test('4. Mobile Android & iPhone Touch Viewports: Bottom Sheet, Closed-Corridor Unreachable Honesty & First-Person Touch Look', async ({ browser }) => {
    test.setTimeout(90000);
    const mobileProfiles = [
      { label: 'android-pixel7', viewport: { width: 412, height: 915 } },
      { label: 'iphone-14', viewport: { width: 390, height: 844 } },
    ];

    for (const prof of mobileProfiles) {
      const ctx = await browser.newContext({
        viewport: prof.viewport,
        hasTouch: true,
        isMobile: true,
      });
      const page = await ctx.newPage();
      await setupOfflineSafeFonts(page);
      await page.goto('/?venue=riyadh&view=2d');
      await page.waitForFunction(() => Boolean(window.nazzemSpatialEngine?.map2d));

      // Verify mobile header & bottom sheet do not overlap and mobile language switch works
      const boxes = await page.evaluate(() => {
        const hdr = document.getElementById('mobileBrand')?.getBoundingClientRect();
        const pnl = document.getElementById('panel')?.getBoundingClientRect();
        return { hdrBottom: hdr?.bottom || 0, pnlTop: pnl?.top || 0 };
      });
      expect(boxes.pnlTop).toBeGreaterThanOrEqual(boxes.hdrBottom - 2);

      await page.tap('#mobileLangBtn');
      await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
      await page.tap('#mobileLangBtn');
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

      // Closed-corridor / unreachable destination must show explicit `.unreachable-box` and NEVER fabricate a route!
      const unreachableCheck = await page.evaluate(() => {
        const eng = window.nazzemSpatialEngine;
        for (const e of eng.data.navgraph.edges) {
          eng.state.closedEdges.add(e.id);
        }
        const target = eng.state.resolveTarget('C-25') || eng.state.resolveTarget(eng.data.booths[5].id);
        eng.ui.startRouteTo(target);
        return {
          route: eng.state.route,
          error: eng.state.lastRouteError,
          hasAlertBox: Boolean(document.querySelector('.unreachable-box')),
        };
      });
      expect(unreachableCheck.route).toBeNull();
      expect(unreachableCheck.error).toBeTruthy();
      expect(unreachableCheck.hasAlertBox).toBe(true);

      // Re-open corridors and verify First-Person single-finger touch drag-to-look when WebGL is active
      const fpVerified = await page.evaluate(() => {
        const eng = window.nazzemSpatialEngine;
        eng.state.closedEdges.clear();
        if (!eng.webglAvailable || !eng.map3d) return { skippedNoWebgl: true };
        eng.setView('3d');
        const camCtrl = eng.map3d.cameraCtrl;
        camCtrl.setMode('first-person', false, [60, 80]);
        const yawBefore = camCtrl.fp.yaw;
        const canvas = document.getElementById('glCanvas');
        canvas.dispatchEvent(new PointerEvent('pointerdown', {
          pointerId: 11, pointerType: 'touch', clientX: 200, clientY: 320, isPrimary: true, bubbles: true,
        }));
        canvas.dispatchEvent(new PointerEvent('pointermove', {
          pointerId: 11, pointerType: 'touch', clientX: 275, clientY: 300, isPrimary: true, bubbles: true,
        }));
        canvas.dispatchEvent(new PointerEvent('pointerup', {
          pointerId: 11, pointerType: 'touch', clientX: 275, clientY: 300, isPrimary: true, bubbles: true,
        }));
        return { skippedNoWebgl: false, deltaYaw: Math.abs(camCtrl.fp.yaw - yawBefore) };
      });
      if (!fpVerified.skippedNoWebgl) {
        expect(fpVerified.deltaYaw).toBeGreaterThan(0.05);
      }

      await page.screenshot({ path: join(V31_SHOTS_DIR, `v31-04-mobile-${prof.label}.png`) });
      await ctx.close();
    }
  });
});
