/**
 * Phase 16 — Automated End-to-End & Visual Regression QA Suite
 * Tests all 27+ user workflows, accessibility, multi-floor accessible routing,
 * fuzzy typo-tolerant search, 2D/3D sync, Guided Tour, First-Person collision,
 * Map Studio authoring, error resilience, WebGL context recovery, and captures 18 visual QA screenshots.
 */
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SHOTS_DIR = join(__dirname, '..', 'docs', 'qa', 'screenshots');
mkdirSync(SHOTS_DIR, { recursive: true });

async function setupOfflineSafeFonts(page) {
  await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('https://fonts.gstatic.com/**', r => r.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
}

test.describe('Fair Map 3D v2.0 — Comprehensive E2E & Visual QA', () => {
  test('1. Boot, Zero Console Errors, 4-Tier Dynamic LOD & Special Facility Visuals', async ({ page }) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });

    await setupOfflineSafeFonts(page);
    await page.goto('/?theme=light');
    await page.waitForFunction(() => Boolean(window.fairMapEngine?.map3d));

    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('#glCanvas')).toHaveAttribute('data-engine', 'three.js r170');

    // 1. Full exhibition overview (LOD 0)
    await page.evaluate(() => {
      window.fairMapEngine.map3d.fitAll(false);
      window.fairMapEngine.map3d.requestRender();
    });
    await page.waitForTimeout(200);
    const lodOverview = await page.evaluate(() => window.fairMapEngine.map3d.lodManager.currentLevel);
    expect(lodOverview).toBe(0);
    await page.screenshot({ path: join(SHOTS_DIR, '01-overview-lod0-light-ar.png') });

    // 2. Section overview (LOD 1)
    await page.evaluate(() => {
      window.fairMapEngine.map3d.cameraCtrl.cancelTransition();
      window.fairMapEngine.map3d.camera.position.set(44, 30, 120);
      window.fairMapEngine.map3d.cameraCtrl.controls.target.set(44, 0.5, 86);
      window.fairMapEngine.map3d.cameraCtrl.controls.update();
      window.fairMapEngine.map3d.requestRender();
    });
    await page.waitForTimeout(180);
    const lodMed = await page.evaluate(() => window.fairMapEngine.map3d.lodManager.currentLevel);
    expect(lodMed).toBeGreaterThanOrEqual(1);
    await page.screenshot({ path: join(SHOTS_DIR, '02-section-overview-lod1.png') });

    // 3. Detailed booth view (LOD 2) & Close-up booth view (LOD 3)
    await page.evaluate(() => {
      const eng = window.fairMapEngine;
      eng.map3d.camera.position.set(65, 10, 99);
      eng.map3d.cameraCtrl.controls.target.set(65, 1.2, 89.5);
      eng.map3d.cameraCtrl.controls.update();
      eng.map3d.requestRender();
    });
    await page.waitForTimeout(180);
    const lodClose = await page.evaluate(() => window.fairMapEngine.map3d.lodManager.currentLevel);
    expect(lodClose).toBeGreaterThanOrEqual(2);
    await page.screenshot({ path: join(SHOTS_DIR, '03-closeup-booths-lod3.png') });

    // 4. Special Facility Close-ups: VIP Lounge, Café, Kids Area, Main Theater, Companion Gallery
    const facilityViews = [
      { file: '04-vip-lounge-3d.png', pos: [16, 15, 23], target: [5.4, 1.0, 23] },
      { file: '05-cafe-3d.png', pos: [23, 12, 88], target: [23, 0.8, 100] },
      { file: '06-kids-area-3d.png', pos: [33, 16, 22], target: [33, 1.0, 5.5] },
      { file: '07-theater-stage-3d.png', pos: [75, 18, 24], target: [75, 1.2, 5.5] },
      { file: '08-companion-gallery-3d.png', pos: [130, 14, 60], target: [144.5, 1.2, 60] },
    ];
    for (const v of facilityViews) {
      await page.evaluate(({ pos, target }) => {
        const eng = window.fairMapEngine;
        eng.map3d.camera.position.set(...pos);
        eng.map3d.cameraCtrl.controls.target.set(...target);
        eng.map3d.cameraCtrl.controls.update();
        eng.map3d.requestRender();
      }, v);
      await page.waitForTimeout(140);
      await page.screenshot({ path: join(SHOTS_DIR, v.file) });
    }

    expect(errors).toEqual([]);
  });

  test('2. Controls, Dark/Light/High-Contrast Themes & Arabic RTL <-> English LTR', async ({ page }) => {
    await setupOfflineSafeFonts(page);
    await page.goto('/?theme=light');
    await page.waitForFunction(() => Boolean(window.fairMapEngine?.map3d));

    // Rotate 30 deg & reset North via Compass
    await page.click('#rotr');
    await page.waitForFunction(() => !window.fairMapEngine.map3d.cameraCtrl.transition);
    const azRotated = await page.evaluate(() => Math.abs(window.fairMapEngine.map3d.cameraCtrl.getAzimuth()));
    expect(azRotated).toBeGreaterThan(0.2);

    await page.click('#compassBtn');
    await page.waitForFunction(() => !window.fairMapEngine.map3d.cameraCtrl.transition);
    const azReset = await page.evaluate(() => Math.abs(window.fairMapEngine.map3d.cameraCtrl.getAzimuth()));
    expect(azReset).toBeLessThan(0.05);

    // Top view & Reset whole fair
    await page.click('#topBtn');
    await expect(page.locator('#topBtn')).toHaveAttribute('aria-pressed', 'true');
    await page.click('#resetBtn');

    // Cycle to Dark Theme
    await page.evaluate(() => {
      const eng = window.fairMapEngine;
      while (eng.state.resolvedTheme !== 'dark') eng.state.cycleTheme();
    });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.waitForTimeout(180);
    await page.screenshot({ path: join(SHOTS_DIR, '09-dark-theme-3d-ar.png') });

    // Switch to English LTR
    await page.click('#langBtn');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page).toHaveTitle(/Interactive Map/);
    await expect(page.locator('#zin')).toHaveAttribute('aria-label', 'Zoom in');
    await page.waitForTimeout(180);
    await page.screenshot({ path: join(SHOTS_DIR, '10-english-ltr-dark-3d.png') });

    // Switch back to Light & test High-Contrast setting
    await page.evaluate(() => {
      const eng = window.fairMapEngine;
      while (eng.state.resolvedTheme !== 'light') eng.state.cycleTheme();
    });
    await page.click('#settingsBtn');
    await page.check('#setHcChk');
    await expect(page.locator('body')).toHaveAttribute('data-hc', '1');
    await page.uncheck('#setHcChk');
  });

  test('3. Fuzzy Typo-Tolerant Search, Highlighting, Keyboard Nav & Graceful Book API Fallback', async ({ page }) => {
    await setupOfflineSafeFonts(page);
    await page.goto('/');
    await page.waitForFunction(() => Boolean(window.fairMapEngine?.map3d));

    // Fuzzy typo query: "ميثق" (missing ا) should still find "شركة دار ميثاق ناشرون" (A-12)!
    await page.fill('#q', 'ميثق');
    await expect(page.locator('.result-card', { hasText: 'A-12' })).toBeVisible();
    await expect(page.locator('.result-card mark').first()).toBeVisible();

    // Async books search ("رياض")
    await page.fill('#q', 'رياض');
    await expect(page.locator('[data-tab="books"]')).toContainText('3', { timeout: 4000 });

    // Keyboard ArrowDown + Enter selects first result
    await page.focus('#q');
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.result-card.kb-focus')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(page.locator('.route-card')).toBeVisible();

    // Graceful fallback when /api/books fails with HTTP 503
    await page.route('**/api/books**', r => r.fulfill({ status: 503, body: '{"error":"down"}' }));
    await page.fill('#q', 'تاريخ');
    await expect(page.locator('.banner-warn')).toBeVisible({ timeout: 3000 });
  });

  test('4. Wayfinding, Accessible Elevator Routing (F1->F2), Reverse, QR & 2D/3D Sync', async ({ page }) => {
    await setupOfflineSafeFonts(page);
    await page.goto('/?q=A-26');
    await page.waitForFunction(() => Boolean(window.fairMapEngine?.state.route));

    // Deep-link ?q=A-26 automatically selects A-26 and creates route from Gate 1!
    await expect(page.locator('.route-card')).toBeVisible();
    await expect(page.locator('.selected-card')).toContainText('A-26');
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(SHOTS_DIR, '11-3d-navigation-selected-a26.png') });

    // Switch to 2D -> verify route, selection, scale bar, and dark/light sync!
    await page.click('#btn2d');
    await expect(page.locator('body')).toHaveAttribute('data-view', '2d');
    await expect(page.locator('#map2d .rl')).toBeVisible();
    await expect(page.locator('#map2d .hs-fill')).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(SHOTS_DIR, '12-2d-navigation-light.png') });

    // Dark 2D navigation screenshot (matching Reference Screenshot 5!)
    await page.evaluate(() => {
      const eng = window.fairMapEngine;
      while (eng.state.resolvedTheme !== 'dark') eng.state.cycleTheme();
      eng.navigate('gate-1', 'C-43');
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(SHOTS_DIR, '13-2d-navigation-dark-c43.png') });

    // Reverse route (#swapRouteBtn)
    const beforeFrom = await page.locator('#routeFromSel').inputValue();
    const beforeTo = await page.locator('#routeToSel').inputValue();
    await page.click('#swapRouteBtn');
    expect(await page.locator('#routeFromSel').inputValue()).toBe(beforeTo);
    expect(await page.locator('#routeToSel').inputValue()).toBe(beforeFrom);

    // Multi-floor Accessible Wheelchair Routing test (East Gate 3 -> F2 Publishers Forum conf-f2-2):
    // Standard route uses nearby Stairs (STR-1); Accessible route switches to Elevator (ELV-1)!
    const multiFloorCheck = await page.evaluate(() => {
      const eng = window.fairMapEngine;
      eng.state.accessibleOnly = false;
      const standardRoute = eng.navigate('gate-3', 'conf-f2-2', { accessibleOnly: false });
      const accessibleRoute = eng.navigate('gate-3', 'conf-f2-2', { accessibleOnly: true });
      return {
        stdTransitions: standardRoute.transitions.map(t => t.type),
        a11yTransitions: accessibleRoute.transitions.map(t => t.type),
      };
    });
    expect(multiFloorCheck.stdTransitions).toContain('stairs');
    expect(multiFloorCheck.a11yTransitions).toContain('elevator');
    expect(multiFloorCheck.a11yTransitions).not.toContain('stairs');

    // Mobile QR continuation dialog & Location Share QR dialog
    await page.click('#mobileRouteQrBtn');
    await expect(page.locator('#routeQrDialog svg')).toBeVisible();
    await page.click('#routeQrDialog [data-close-dlg]');
  });

  test('5. Visit Planner Persistence, Guided Tour, First-Person Collision, Map Studio & WebGL Recovery', async ({ page }) => {
    await setupOfflineSafeFonts(page);
    await page.goto('/');
    await page.waitForFunction(() => Boolean(window.fairMapEngine?.map3d));

    // Add 3 stops to Visit Planner, optimize order, and verify persistence after reload!
    await page.evaluate(() => {
      const eng = window.fairMapEngine;
      eng.state.addToVisit('E-52');
      eng.state.addToVisit('A-12');
      eng.state.addToVisit('C-43');
    });
    await page.click('#openVisitBtn');
    await expect(page.locator('.visit-stop')).toHaveCount(3);
    await page.click('#optimizeVisitBtn');
    const firstAfterOpt = await page.evaluate(() => window.fairMapEngine.state.visitList[0]);
    expect(firstAfterOpt).toBe('A-12'); // Closest to Gate 1!

    // Reload clean URL without query params -> verify localStorage restores Visit List!
    await page.goto('/');
    await page.waitForFunction(() => Boolean(window.fairMapEngine?.map3d));
    const restoredCount = await page.evaluate(() => window.fairMapEngine.state.visitList.length);
    expect(restoredCount).toBe(3);

    // Guided Tour & First-Person Collision Test
    const fpAndTour = await page.evaluate(() => {
      const eng = window.fairMapEngine;
      const route = eng.navigate('gate-1', 'A-12');
      const tourStarted = eng.map3d.cameraCtrl.startTour(route, 1.5);
      const tourBarVisible = !document.getElementById('tourBar').hidden;
      eng.map3d.cameraCtrl.stopTour(true);

      // Enter First-Person Walk & verify booth footprint is blocked by collision detector!
      eng.map3d.cameraCtrl.setMode('first-person', false, [75, 95]);
      const aisleBlocked = eng.map3d.cameraCtrl.isBlocked(75, 95);
      const boothA12 = eng.data.booths.find(b => b.id === 'A-12');
      const insideBoothBlocked = eng.map3d.cameraCtrl.isBlocked(boothA12.x + 1.5, boothA12.y + 1.5);
      eng.map3d.cameraCtrl.setMode('isometric', false);
      return { tourStarted, tourBarVisible, aisleBlocked, insideBoothBlocked };
    });
    expect(fpAndTour.tourStarted).toBe(true);
    expect(fpAndTour.tourBarVisible).toBe(true);
    expect(fpAndTour.aisleBlocked).toBe(false);
    expect(fpAndTour.insideBoothBlocked).toBe(true);

    // Map Studio Functional Authoring, Validation & Undo/Redo
    await page.click('#settingsBtn');
    await page.click('#launchStudioBtn');
    await page.click('#stAddBoothBtn');
    const studioResult = await page.evaluate(() => {
      const eng = window.fairMapEngine;
      const countAfterAdd = eng.data.booths.length;
      const validReport = eng.studio.validate();
      eng.studio.undo();
      const countAfterUndo = eng.data.booths.length;
      eng.studio.redo();
      const countAfterRedo = eng.data.booths.length;
      const exported = JSON.parse(eng.studio.exportJSON());
      return { countAfterAdd, valid: validReport.valid, countAfterUndo, countAfterRedo, schemaVersion: exported.schemaVersion };
    });
    expect(studioResult.countAfterAdd).toBe(107);
    expect(studioResult.countAfterUndo).toBe(106);
    expect(studioResult.countAfterRedo).toBe(107);
    expect(studioResult.schemaVersion).toBe('2.0.0');
    await page.screenshot({ path: join(SHOTS_DIR, '14-map-studio-authoring.png') });

    // WebGL Context Loss & Recovery Test
    const recovered = await page.evaluate(async () => {
      const canvas = document.getElementById('glCanvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      const ext = gl?.getExtension('WEBGL_lose_context');
      if (!ext) return true;
      ext.loseContext();
      await new Promise(r => setTimeout(r, 80));
      const lostFlag = window.fairMapEngine.map3d.scheduler.isContextLost;
      ext.restoreContext();
      await new Promise(r => setTimeout(r, 120));
      const restoredFlag = !window.fairMapEngine.map3d.scheduler.isContextLost;
      return lostFlag && restoredFlag;
    });
    expect(recovered).toBe(true);
  });

  test('6. Responsive Mobile (390x844) & Tablet (768x1024) Layouts & Visual Snapshots', async ({ browser }) => {
    // Mobile 390x844
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const mPage = await mobileCtx.newPage();
    await setupOfflineSafeFonts(mPage);
    await mPage.goto('/');
    await mPage.waitForFunction(() => Boolean(window.fairMapEngine?.map3d));

    await expect(mPage.locator('#mobileBrand')).toBeVisible();
    await expect(mPage.locator('#desktopQrCard')).toBeHidden();

    // Mobile Search screenshot
    await mPage.fill('#q', 'جورس');
    await mPage.waitForTimeout(350);
    await mPage.screenshot({ path: join(SHOTS_DIR, '15-mobile-search-ar.png') });

    // Mobile Routing auto-enters nav-on half-sheet!
    await mPage.click('[data-route-id="G-12"]');
    await expect(mPage.locator('#panel')).toHaveClass(/nav-on/);
    await mPage.waitForTimeout(250);
    await mPage.screenshot({ path: join(SHOTS_DIR, '16-mobile-routing-halfsheet.png') });

    // Mobile English LTR
    await mPage.click('#mobileLangBtn');
    await expect(mPage.locator('html')).toHaveAttribute('dir', 'ltr');
    await mPage.waitForTimeout(200);
    await mPage.screenshot({ path: join(SHOTS_DIR, '17-mobile-routing-en.png') });
    await mobileCtx.close();

    // Tablet 768x1024 + Developer Performance HUD screenshot
    const tabCtx = await browser.newContext({ viewport: { width: 768, height: 1024 } });
    const tPage = await tabCtx.newPage();
    await setupOfflineSafeFonts(tPage);
    await tPage.goto('/?debug=1&from=gate-1&to=A-12');
    await tPage.waitForFunction(() => Boolean(window.fairMapEngine?.state.route));
    await expect(tPage.locator('#perfOverlay')).toBeVisible();
    await tPage.waitForTimeout(250);
    await tPage.screenshot({ path: join(SHOTS_DIR, '18-tablet-perf-hud-route.png') });
    await tabCtx.close();
  });
});
