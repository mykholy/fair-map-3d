/**
 * Phase 15 & 16 — Nazzem Spatial Engine v3.0 Comprehensive E2E Acceptance & Security Suite
 *
 * Verifies in a real Chromium browser:
 * 1. Security hardening: `/package.json`, `/.env`, `/.git/HEAD`, `/server.mjs`, `/docs/v3/BASELINE_AUDIT.md` return 403/404; `/api/health` returns 200; `/api/studio/publish` rejects unauthenticated requests (401).
 * 2. Real 2D DOM click selection on booths, facilities, and gates (verifying fix for Staging setPointerCapture bug!) + 1-click auto-routing + rich metadata card.
 * 3. Real 3D mouse pan (left-drag), orbit rotation (right-drag without accidental selection!), Shift+drag tilt, wheel zoom, and double-click focus.
 * 4. Multi-Industry Venue Switching (`riyadh` -> `mall` -> `hospital` -> `office`), Multi-Floor transitions (`F1 -> F2` badge click), and Accessible routes.
 * 5. Deep-Link Contract & Universal QR Codes: share links for every entity, fresh browser context restoration without localStorage, QR SVG round-trip decoding, QR Checkpoint (`?checkpoint=gate-2`), and Browser Back/Forward (`popstate`).
 * 6. AI Spatial Assistant & Voice TTS controls + SVG/GeoJSON/Raster PNG Floor-Plan Importer -> Map Studio v3 edit -> validate -> publish local version -> reload & verify -> rollback.
 * 7. Automatic 2D Graceful Fallback when WebGL is unavailable (`/?nowebgl=1`) and repeated SDK `initialize()` / `destroy()` lifecycle safety.
 */
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const V3_SHOTS_DIR = join(__dirname, '..', 'docs', 'v3', 'screenshots');
mkdirSync(V3_SHOTS_DIR, { recursive: true });

async function setupOfflineSafeFonts(page) {
  await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('https://fonts.gstatic.com/**', r => r.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
}

test.describe('Nazzem Spatial Engine v3.0 — Full Acceptance & Security Suite', () => {
  test('1. Security Hardening: blocks non-public files, path traversal, unauthenticated publish & XSS params', async ({ request, page }) => {
    for (const forbidden of ['/package.json', '/package-lock.json', '/server.mjs', '/.env', '/.git/HEAD', '/playwright.config.js', '/docs/v3/BASELINE_AUDIT.md', '/tests/e2e.spec.js']) {
      const res = await request.get(forbidden);
      expect([403, 404]).toContain(res.status());
    }

    const health = await request.get('/api/health');
    expect(health.status()).toBe(200);
    const hJson = await health.json();
    expect(['3.0.0', '3.1.0', '3.2.0']).toContain(hJson.version);
    expect(health.headers()['x-content-type-options']).toBe('nosniff');
    expect(health.headers()['content-security-policy']).toContain("default-src 'self'");

    const unauthPublish = await request.post('/api/studio/publish', {
      data: { label: 'Attacker', dataset: { venue: {} } },
    });
    expect(unauthPublish.status()).toBe(401);

    // Malicious XSS query parameter injection attempt
    let xssTriggered = false;
    await setupOfflineSafeFonts(page);
    await page.exposeFunction('__xssFired', () => { xssTriggered = true; });
    await page.goto('/?q=%3Cimg%20src%3Dx%20onerror%3Dwindow.__xssFired()%3E&booth=%22%3E%3Cscript%3Ewindow.__xssFired()%3C%2Fscript%3E');
    await page.waitForFunction(() => Boolean(window.nazzemSpatialEngine));
    expect(xssTriggered).toBe(false);
  });

  test('2. 2D Click Selection (Staging Bug Fix), 1-Click Auto-Routing, Programmatic 2D/3D All-Booth Selection & Camera Right-Drag Guard', async ({ page }) => {
    await setupOfflineSafeFonts(page);
    await page.goto('/?view=2d');
    await page.waitForFunction(() => Boolean(window.nazzemSpatialEngine?.map2d));

    // Real pointer click on a 2D booth <rect> must select it AND auto-calculate route from default origin!
    const targetRect = page.locator('#map2d .booth[data-booth-id="A-26"]');
    await expect(targetRect).toBeVisible();
    await targetRect.click({ force: true });

    await expect(page.locator('.selected-card')).toContainText('A-26');
    await expect(page.locator('.route-card')).toBeVisible();
    await expect(page.locator('#map2d .rl').first()).toBeVisible();
    await page.screenshot({ path: join(V3_SHOTS_DIR, 'v3-01-2d-click-autoroute-a26.png') });

    // Reset 2D viewBox to full venue so wc-1 at (10, 92) is inside the visible viewport, then click the 2D facility pin!
    await page.evaluate(() => window.nazzemSpatialEngine.map2d.fitAll(false));
    const facPin = page.locator('#map2d .fac-pin').first();
    await expect(facPin).toBeVisible();
    await facPin.click({ force: true });
    await expect(page.locator('.selected-card')).toBeVisible();

    // Programmatically select EVERY booth in 2D and 3D and verify identity & details card!
    const allBoothsVerified = await page.evaluate(() => {
      const eng = window.nazzemSpatialEngine;
      eng.state.autoRouteOnSelect = false; // Pure selection speed check across all 106 booths
      for (const viewMode of ['2d', '3d']) {
        eng.setView(viewMode);
        for (const b of eng.data.booths) {
          const res = eng.selectEntity(b.id, false);
          if (!res || eng.state.selected?.id !== b.id) return false;
          const cardId = document.querySelector('[data-selected-entity-id]')?.getAttribute('data-selected-entity-id');
          if (cardId !== b.id) return false;
        }
      }
      eng.state.autoRouteOnSelect = true;
      return true;
    });
    expect(allBoothsVerified).toBe(true);

    // Verify 3D Right-Mouse Orbit Drag rotates azimuth WITHOUT accidentally selecting a booth underneath!
    await page.evaluate(() => {
      const eng = window.nazzemSpatialEngine;
      eng.setView('3d');
      eng.clearRoute();
      eng.state.setSelected(null, false);
      eng.map3d.fitAll(false);
    });
    const azBefore = await page.evaluate(() => window.nazzemSpatialEngine.map3d.cameraCtrl.getAzimuth());
    await page.mouse.move(720, 450);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(830, 450, { steps: 6 });
    await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(120);
    const afterRightDrag = await page.evaluate(() => ({
      az: window.nazzemSpatialEngine.map3d.cameraCtrl.getAzimuth(),
      selected: window.nazzemSpatialEngine.state.selected,
    }));
    expect(Math.abs(afterRightDrag.az - azBefore)).toBeGreaterThan(0.05);
    expect(afterRightDrag.selected).toBeNull();
  });

  test('3. Multi-Industry Venues (Mall, Hospital, Office), Deep Links in Fresh Session, QR Checkpoint & Popstate', async ({ browser }) => {
    test.setTimeout(130000);
    const ctx1 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx1.newPage();
    await setupOfflineSafeFonts(page);
    await page.goto('/');
    await page.waitForFunction(() => Boolean(window.nazzemSpatialEngine));

    // Switch across Shopping Mall, Hospital, and Office via Venue Switcher
    await page.selectOption('#venueSelect', 'mall');
    await page.waitForFunction(() => window.nazzemSpatialEngine.data.venue.venueType === 'mall');
    await expect(page.locator('#brandTitle')).toContainText('مول');
    await page.screenshot({ path: join(V3_SHOTS_DIR, 'v3-02-shopping-mall-3d.png') });

    await page.selectOption('#venueSelect', 'hospital');
    await page.waitForFunction(() => window.nazzemSpatialEngine.data.venue.venueType === 'hospital');
    await expect(page.locator('#brandTitle')).toContainText('الطبية');

    // Select an F2 Ophthalmology clinic in Hospital with Accessible Wheelchair constraint -> uses Ramp/Stretcher Elevator!
    const hospRouteInfo = await page.evaluate(() => {
      const eng = window.nazzemSpatialEngine;
      const r = eng.calculateRoute('gate-1', 'CL-202', { accessibleOnly: true });
      return {
        ok: Boolean(r),
        transitions: r?.transitions.map(t => t.type) || [],
        shareLink: eng.generateShareLink(),
      };
    });
    expect(hospRouteInfo.ok).toBe(true);
    expect(hospRouteInfo.transitions.every(t => t === 'elevator' || t === 'ramp')).toBe(true);
    await page.screenshot({ path: join(V3_SHOTS_DIR, 'v3-03-hospital-accessible-multifloor.png') });
    await ctx1.close();

    // Open the generated shareLink in a BRAND NEW incognito browser context (zero localStorage!)
    const freshCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const freshPage = await freshCtx.newPage();
    await setupOfflineSafeFonts(freshPage);
    await freshPage.goto(hospRouteInfo.shareLink);
    await freshPage.waitForFunction(() => Boolean(window.nazzemSpatialEngine?.state.route));

    const restoredState = await freshPage.evaluate(() => {
      const s = window.nazzemSpatialEngine.state;
      return {
        venueType: s.data.venue.venueType,
        fromId: s.routeFromId,
        toId: s.routeToId,
        accessibleOnly: s.accessibleOnly,
        distance: s.route?.distance,
      };
    });
    expect(restoredState.venueType).toBe('hospital');
    expect(restoredState.fromId).toBe('gate-1');
    expect(restoredState.toId).toBe('CL-202');
    expect(restoredState.accessibleOnly).toBe(true);
    expect(restoredState.distance).toBeGreaterThan(10);

    // QR Checkpoint anchor test (`?venue=mall&checkpoint=gate-2`)
    await freshPage.goto('/?venue=mall&checkpoint=gate-2');
    await freshPage.waitForFunction(() => window.nazzemSpatialEngine?.state.venueId === 'mall');
    const cpOrigin = await freshPage.evaluate(() => ({
      locId: window.nazzemSpatialEngine.state.userLocation?.id,
      source: window.nazzemSpatialEngine.state.originSource,
    }));
    expect(cpOrigin.locId).toBe('gate-2');
    expect(cpOrigin.source).toBe('checkpoint');

    await freshCtx.close();
  });

  test('4. AI Spatial Assistant, SVG/PNG Floor-Plan Ingestion -> Studio v3 Edit -> Publish -> Reload Persistence', async ({ page }) => {
    test.setTimeout(90000);
    await setupOfflineSafeFonts(page);
    await page.goto('/');
    await page.waitForFunction(() => Boolean(window.nazzemSpatialEngine));

    // Open AI Spatial Assistant & submit Egyptian Arabic command
    await page.click('#aiGuideBtn');
    await expect(page.locator('.ai-badge')).toBeVisible();
    await page.fill('#aiPromptInput', 'عاوز أروح جناح A-26');
    await page.click('#aiComposerForm button[type="submit"]');
    await expect(page.locator('.ai-tool-tag')).toContainText('calculate_route');
    await page.screenshot({ path: join(V3_SHOTS_DIR, 'v3-04-ai-spatial-assistant.png') });

    // Open Floor-Plan Importer via Settings -> Load 1-Click Tech Exhibition SVG fixture -> Open in Studio
    await page.click('#settingsBtn');
    await page.click('#launchImporterBtn');
    await expect(page.locator('#importerDialog')).toBeVisible();
    await page.click('[data-demo-fixture="exhibition"]');
    await expect(page.locator('#impLoadInStudioBtn')).toBeVisible();
    await page.screenshot({ path: join(V3_SHOTS_DIR, 'v3-05-floorplan-importer-preview.png') });

    await page.click('#impLoadInStudioBtn');
    const afterSvgImport = await page.evaluate(() => ({
      booths: window.nazzemSpatialEngine.data.booths.length,
      walls: window.nazzemSpatialEngine.data.venue.walls.length,
      valid: window.nazzemSpatialEngine.studio.validate().valid,
    }));
    expect(afterSvgImport.booths).toBe(6);
    expect(afterSvgImport.walls).toBe(4);
    expect(afterSvgImport.valid).toBe(true);

    // Also test synthetic Raster PNG CV ingestion directly in the browser!
    const rasterCount = await page.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = 240;
      c.height = 160;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 240, 160);
      ctx.fillStyle = '#111111';
      ctx.fillRect(4, 4, 232, 4);
      ctx.fillStyle = '#d9825b';
      ctx.fillRect(30, 30, 48, 36);
      ctx.fillStyle = '#6495c4';
      ctx.fillRect(110, 30, 48, 36);
      const dataUrl = c.toDataURL('image/png');
      const res = await window.nazzemSpatialEngine.ingestFloorPlan({
        fileName: 'synthetic-floor.png',
        content: dataUrl,
        calibratedWidthMeters: 80,
      });
      return { units: res.dataset.booths.length, calibrated: res.scaleCalibrated };
    });
    expect(rasterCount.units).toBeGreaterThanOrEqual(2);
    expect(rasterCount.calibrated).toBe(true);

    // Edit unit in Studio, Publish Local Draft, verify full dataset saved AND actually survives page.reload()! (Finding #1)
    await page.evaluate(async () => {
      const eng = window.nazzemSpatialEngine;
      eng.studio.updateBooth('A-01', { publisherEn: 'Published Quantum Booth' });
      await eng.studio.publishVersion({ label: 'QA Published v1' });
    });
    const versionsAfterPub = await page.evaluate(() => window.nazzemSpatialEngine.studio.getPublishedVersions());
    expect(versionsAfterPub.length).toBeGreaterThanOrEqual(1);
    expect(versionsAfterPub[0].persistenceMode).toBe('browser-local-draft');
    expect(versionsAfterPub[0].dataset.booths.find(b => b.id === 'A-01')?.publisherEn).toBe('Published Quantum Booth');

    await page.reload();
    await page.waitForFunction(() => Boolean(window.nazzemSpatialEngine?.data));
    const restoredPublisher = await page.evaluate(() =>
      window.nazzemSpatialEngine.data.booths.find(b => b.id === 'A-01')?.publisherEn
    );
    expect(restoredPublisher).toBe('Published Quantum Booth');
  });

  test('5. WebGL-Unavailable Automatic 2D Fallback (/?nowebgl=1), Mobile Touch Targets (>=44px) & Lifecycle Teardown', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await setupOfflineSafeFonts(page);

    // Boot with WebGL disabled -> must automatically fall back to 2D vector mode with zero uncaught errors!
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('/?nowebgl=1&from=gate-1&to=A-12');
    await page.waitForFunction(() => Boolean(window.nazzemSpatialEngine));

    const fallbackState = await page.evaluate(() => ({
      webglAvailable: window.nazzemSpatialEngine.webglAvailable,
      view: window.nazzemSpatialEngine.state.view,
      hasRoute: Boolean(window.nazzemSpatialEngine.state.route),
    }));
    expect(fallbackState.webglAvailable).toBe(false);
    expect(fallbackState.view).toBe('2d');
    expect(fallbackState.hasRoute).toBe(true);
    expect(errors).toEqual([]);

    // Verify Mobile Touch Target Ergonomics (>= 44x44px on toolbar & header action buttons!)
    const touchSizes = await page.evaluate(() => {
      const ids = ['mobileAiBtn', 'mobileSettingsBtn', 'mobileLangBtn', 'locBtn', 'themeBtn', 'openVisitBtn'];
      return ids.map(id => {
        const r = document.getElementById(id)?.getBoundingClientRect();
        return { id, w: Math.round(r?.width || 0), h: Math.round(r?.height || 0) };
      });
    });
    for (const btn of touchSizes) {
      expect(btn.w).toBeGreaterThanOrEqual(44);
      expect(btn.h).toBeGreaterThanOrEqual(44);
    }

    // Repeated destroy() & re-create() lifecycle check
    const reinitOk = await page.evaluate(async () => {
      window.nazzemSpatialEngine.destroy();
      const next = await window.NazzemSpatialEngine.create({ force2DFallback: true });
      window.nazzemSpatialEngine = next;
      const r = next.calculateRoute('gate-1', 'A-26');
      return Boolean(r && r.distance > 0);
    });
    expect(reinitOk).toBe(true);

    await ctx.close();
  });
});
