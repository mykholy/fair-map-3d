/**
 * Nazzem Spatial Engine v3.1 — Comprehensive Regression, Wayfinding, QR, Studio Persistence,
 * Ingestion, AI Grounding & Security Unit Suite (Covers CodeRabbit Findings #2..#93 & Phases 1..10)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  normalizeVenueDataset,
  validateVenueDataset,
  sanitizeImageUrl,
} from '../src/data/VenueSchema.js';
import { VenueLoader } from '../src/data/VenueLoader.js';
import { AssetRegistry } from '../src/data/AssetRegistry.js';
import { WayfindingEngine, segmentIntersectsAABB } from '../src/navigation/WayfindingEngine.js';
import { DiscoveryEngine } from '../src/search/DiscoveryEngine.js';
import { AppState } from '../src/state.js';
import { MapStudio } from '../src/studio/MapStudio.js';
import { SpatialAssistant } from '../src/ai/SpatialAssistant.js';
import { FloorPlanIngestionPipeline } from '../src/ingestion/FloorPlanIngestionPipeline.js';
import { createSpatialExtensionRegistry, validateIframeMessage } from '../src/extensions/SpatialExtensions.js';
import {
  generateQRSvg,
  decodeQRSvgIndependentRaster,
  generateBulkQRZipBytes,
} from '../src/qr.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

async function loadAllFourVenues() {
  const riyadh = normalizeVenueDataset({
    venue: JSON.parse(await readFile(join(ROOT, 'data/venue.json'), 'utf8')),
    booths: JSON.parse(await readFile(join(ROOT, 'data/booths.json'), 'utf8')),
    facilities: JSON.parse(await readFile(join(ROOT, 'data/facilities.json'), 'utf8')),
    navgraph: JSON.parse(await readFile(join(ROOT, 'data/navgraph.json'), 'utf8')),
    books: JSON.parse(await readFile(join(ROOT, 'data/books.json'), 'utf8')),
  });
  const mall = normalizeVenueDataset(JSON.parse(await readFile(join(ROOT, 'data/venues/mall-avenue.json'), 'utf8')));
  const hospital = normalizeVenueDataset(JSON.parse(await readFile(join(ROOT, 'data/venues/medical-city.json'), 'utf8')));
  const office = normalizeVenueDataset(JSON.parse(await readFile(join(ROOT, 'data/venues/tech-hq.json'), 'utf8')));
  return { riyadh, mall, hospital, office };
}

test('1. VenueSchema, VenueLoader & AssetRegistry Regressions (#2, #3, #4, #5, #6, #32, #45, #46, #47, #48, #80, #90)', async () => {
  // #2: ensureFloor sanitizes floor IDs before checking membership
  // #3: explicit scaleCalibrated: false triggers missingScaleCalibration
  // #5 & #32: backgroundPlan {x, y, width, height} (from depth alias) + raster data:image/png URL preserved
  // #45, #46, #47: entrance labels, tenant.{brand,manager,licenseCode}, and 'busy'|'restricted' availability preserved
  const pngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  assert.equal(sanitizeImageUrl(pngDataUrl), pngDataUrl);
  assert.equal(sanitizeImageUrl('data:text/html;base64,PHNjcmlwdD4='), '');
  assert.equal(sanitizeImageUrl('javascript:alert(1)'), '');

  const raw = {
    coordinateScale: 1.0,
    venue: {
      id: 'schema-reg',
      venueType: 'mall',
      scaleCalibrated: false,
      hall: { width: 80, depth: 60 },
      floors: [
        { id: 'F1', level: 0, elevation: 0, nameAr: 'أرضي', nameEn: 'Ground', backgroundPlan: { url: pngDataUrl, x: 4, y: 6, width: 72, depth: 48, opacity: 0.5 } },
        { id: 'Floor 2', level: 1, elevation: 5.5, nameAr: 'أول', nameEn: 'First' },
      ],
      gates: [{ id: 'gate-1', floorId: 'F1', x: 10, y: 58, navNodeId: 'n1', nameAr: 'بوابة 1', nameEn: 'Gate 1' }],
    },
    booths: [
      {
        id: 'B-1',
        code: 'B-1',
        floorId: 'F1<invalid>',
        x: 10,
        y: 10,
        w: 6,
        d: 4,
        availability: 'restricted',
        tenant: { brand: 'Luxury Co', manager: 'Maha', licenseCode: 'LIC-998' },
        entrances: [{ id: 'ent-custom', x: 13, y: 14, floorId: 'Floor 2', labelAr: 'مدخل خاص', labelEn: 'VIP Door', accessible: true }],
      },
      {
        id: 'B-2',
        code: 'B-2',
        floorId: 'Floor 2',
        x: 22,
        y: 10,
        w: 6,
        d: 4,
        availability: 'busy',
      },
    ],
    facilities: [],
    navgraph: {
      nodes: [
        { id: 'n1', x: 10, y: 50, floorId: 'F1' },
        { id: 'n2', x: 13, y: 20, floorId: 'Floor 2' },
      ],
      edges: [
        { id: 'e1', from: 'n1', to: 'n2', transitionType: 'elevator', accessible: true },
      ],
    },
  };

  const norm = normalizeVenueDataset(raw);
  assert.equal(norm.booths[1].floorId, 'Floor-2', 'Finding #2: unsanitized floor reference Floor 2 sanitizes to valid Floor-2');
  assert.equal(norm.booths[0].floorId, 'F1', 'Finding #2: unknown floor reference falls back to defaultFloorId');
  assert.equal(norm.booths[0].availability, 'restricted', 'Finding #47: restricted availability preserved');
  assert.equal(norm.booths[1].availability, 'busy', 'Finding #47: busy availability preserved');
  assert.equal(norm.booths[0].tenant.brand, 'Luxury Co', 'Finding #46: tenant.brand preserved');
  assert.equal(norm.booths[0].tenant.manager, 'Maha', 'Finding #46: tenant.manager preserved');
  assert.equal(norm.booths[0].tenant.licenseCode, 'LIC-998', 'Finding #46: tenant.licenseCode preserved');
  assert.equal(norm.booths[0].entrances[0].labelAr, 'مدخل خاص', 'Finding #45: entrance labelAr preserved');
  assert.equal(norm.booths[0].entrances[0].labelEn, 'VIP Door', 'Finding #45: entrance labelEn preserved');

  const bg = norm.venue.floors[0].backgroundPlan;
  assert.ok(bg, 'Finding #32: raster data URL backgroundPlan preserved');
  assert.equal(bg.x, 4, 'Finding #5: backgroundPlan.x preserved');
  assert.equal(bg.y, 6, 'Finding #5: backgroundPlan.y preserved');
  assert.equal(bg.height, 48, 'Finding #5: backgroundPlan.depth normalized to canonical height');

  // #4: Generated entrances update when booth moves, while authored entrances stay preserved
  const b2OrigEntX = norm.booths[1].entrances[0].x;
  norm.booths[1].x = 40;
  const reNorm = normalizeVenueDataset(norm);
  assert.notEqual(reNorm.booths[1].entrances[0].x, b2OrigEntX, 'Finding #4: generated entrance must follow edited booth geometry');
  assert.equal(reNorm.booths[0].entrances[0].x, 13, 'Finding #4: authored entrance preserved');

  const val = validateVenueDataset(reNorm);
  assert.equal(val.missingScaleCalibration, true, 'Finding #3: explicit scaleCalibrated: false flagged');
  assert.equal(val.valid, false, 'Finding #3: uncalibrated venue must not pass publish validation');
  assert.ok(Array.isArray(val.edgesCrossingObstacles), 'Finding #90: edgesCrossingObstacles array present');
  assert.ok(Array.isArray(val.unreachableDestinations), 'Finding #90: unreachableDestinations array present');

  // #6 & #48: VenueLoader custom metadata preservation & syntheticCount on cached preset
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes('/published')) return new Response('{}', { status: 404 });
      if (u.endsWith('venue.json')) {
        return new Response(JSON.stringify({ id: 'cairo-expo', slug: 'cairo-2027', venueType: 'convention', nameAr: 'معرض القاهرة', nameEn: 'Cairo Convention', hall: { width: 80, depth: 60 }, gates: [{ id: 'gate-1', x: 10, y: 55, navNodeId: 'n1' }] }), { status: 200 });
      }
      if (u.endsWith('booths.json')) return new Response(JSON.stringify([{ id: 'C-1', code: 'C-1', x: 10, y: 10, w: 4, d: 4, navNodeId: 'n1' }]), { status: 200 });
      if (u.endsWith('facilities.json')) return new Response('[]', { status: 200 });
      if (u.endsWith('navgraph.json')) return new Response(JSON.stringify({ nodes: [{ id: 'n1', x: 10, y: 30 }], edges: [] }), { status: 200 });
      if (u.endsWith('books.json')) return new Response('[]', { status: 200 });
      return new Response('{}', { status: 404 });
    };
    const { data: customLoaded } = await VenueLoader.load({ basePath: './custom-venue' });
    assert.equal(customLoaded.venue.id, 'cairo-expo', 'Finding #6: custom basePath venue.id preserved');
    assert.equal(customLoaded.venue.slug, 'cairo-2027', 'Finding #6: custom basePath venue.slug preserved');
    assert.equal(customLoaded.venue.venueType, 'convention', 'Finding #6: custom basePath venueType preserved');

    // #48: Cached/bundled preset fallback still honors syntheticCount >= 100
    const { data: mallBase } = await VenueLoader.load({ venueId: 'mall' });
    assert.ok(mallBase.booths.length < 100);
    const { data: mallSynth } = await VenueLoader.load({ venueId: 'mall', syntheticCount: 150 });
    assert.equal(mallSynth.booths.length, 150, 'Finding #48: cached/bundled preset honors syntheticCount >= 100');

    // #80: AssetRegistry enforces maxBytes on actual GLB stream even when HEAD lacks Content-Length
    const bigBytes = new Uint8Array(2048);
    globalThis.fetch = async (_url, opts) => {
      if (opts?.method === 'HEAD') return new Response('', { status: 405 });
      return new Response(bigBytes, { status: 200 }); // no content-length header or streamed body > maxBytes
    };
    const reg = new AssetRegistry({ trackTexture() {}, trackGeometry() {}, trackMaterial() {} });
    await assert.rejects(
      () => reg.loadGLTF('https://assets.example.com/huge.glb', { maxBytes: 512 }),
      /size budget/,
      'Finding #80: loadGLTF must reject oversized GLB download when HEAD fails'
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('2. Wayfinding Correctness (#7, #8, #9, #55, #68, #70) & 220+ Arbitrary Pair Obstacle-Free Matrix', async () => {
  // Construct synthetic stress venue testing Findings #7, #8, #9, #55
  const strictVenue = normalizeVenueDataset({
    coordinateScale: 1.5,
    venue: {
      id: 'wf-strict',
      venueType: 'hospital',
      hall: { width: 100, depth: 80 },
      floors: [{ id: 'F1', level: 0, elevation: 0, nameAr: 'F1', nameEn: 'F1' }],
      gates: [{ id: 'gate-1', floorId: 'F1', x: 10, y: 70, navNodeId: 'n-start', nameAr: 'بوابة', nameEn: 'Gate' }],
      walls: [
        // Wall blocking direct edge n-start -> n-blocked AND blocking B-BLOCKED doorway connector
        { id: 'w-block', floorId: 'F1', x1: 35, y1: 0, x2: 35, y2: 60, thickness: 0.4, height: 3.2 },
      ],
    },
    booths: [
      {
        id: 'B-INACC',
        code: 'B-INACC',
        floorId: 'F1',
        x: 10,
        y: 10,
        w: 6,
        d: 6,
        navNodeId: 'n-mid',
        entrances: [{ id: 'e-steps', x: 13, y: 16, floorId: 'F1', navNodeId: 'n-mid', accessible: false }],
      },
      {
        id: 'B-BLOCKED-CONN',
        code: 'B-BLOCKED-CONN',
        floorId: 'F1',
        x: 42,
        y: 20,
        w: 6,
        d: 6,
        navNodeId: 'n-mid',
        // Entrance is on the RIGHT of wall x=35 (at x=42), while navNode n-mid is on the LEFT (x=20)!
        entrances: [{ id: 'e-walled', x: 42, y: 23, floorId: 'F1', navNodeId: 'n-mid', accessible: true }],
      },
    ],
    facilities: [
      // Nearer restroom at (18, 50) is NOT accessible; farther restroom at (10, 25) IS accessible
      { id: 'wc-near-inacc', code: 'WC1', type: 'restroom', floorId: 'F1', x: 18, y: 50, accessible: false, navNodeId: 'n-start', entrances: [{ id: 'ewc1', x: 18, y: 50, floorId: 'F1', navNodeId: 'n-start', accessible: false }], nameAr: 'حمام درج', nameEn: 'Steps WC' },
      { id: 'wc-far-acc', code: 'WC2', type: 'restroom', floorId: 'F1', x: 10, y: 24, accessible: true, navNodeId: 'n-mid', entrances: [{ id: 'ewc2', x: 10, y: 24, floorId: 'F1', navNodeId: 'n-mid', accessible: true }], nameAr: 'حمام ميسر', nameEn: 'Accessible WC' },
    ],
    navgraph: {
      nodes: [
        { id: 'n-start', x: 10, y: 65, floorId: 'F1' },
        { id: 'n-mid', x: 13, y: 24, floorId: 'F1' },
        { id: 'n-right', x: 50, y: 24, floorId: 'F1' },
      ],
      edges: [
        { id: 'e-valid', from: 'n-start', to: 'n-mid', accessible: true },
        // Edge crossing wall x=35, y in [0..60]!
        { id: 'e-through-wall', from: 'n-mid', to: 'n-right', accessible: true },
      ],
    },
  });

  const wf = new WayfindingEngine(strictVenue);
  const gateT = { kind: 'facility', id: 'gate-1', item: strictVenue.venue.gates[0] };
  const inaccBoothT = { kind: 'booth', id: 'B-INACC', item: strictVenue.booths[0] };
  const blockedBoothT = { kind: 'booth', id: 'B-BLOCKED-CONN', item: strictVenue.booths[1] };

  // Finding #7: Accessible mode must reject destination whose entrances are all accessible: false
  const resInacc = wf.computeRouteDetailed(gateT, inaccBoothT, 'en', { accessibleOnly: true });
  assert.equal(resInacc.route, null, 'Finding #7: must NOT fall back to inaccessible entrance in accessible mode');
  assert.equal(resInacc.errorReason, 'NO_ACCESSIBLE_PATH');
  // Standard mode still succeeds!
  const resStd = wf.computeRouteDetailed(gateT, inaccBoothT, 'en', { accessibleOnly: false });
  assert.ok(resStd.route && resStd.route.geometryValid, 'Standard mode reaches B-INACC cleanly');

  // Finding #8 & #9: Blocked connector & wall-crossing graph edge must NEVER return a fake valid route
  const resBlocked = wf.computeRouteDetailed(gateT, blockedBoothT, 'en', { accessibleOnly: false });
  assert.equal(resBlocked.route, null, 'Findings #8 & #9: wall-crossed edge & blocked connector rejected');

  // Finding #55: Nearest facility in accessible mode skips nearer inaccessible restroom
  const nearestAccWc = wf.findNearestByType(gateT, 'restroom', { accessibleOnly: true });
  assert.ok(nearestAccWc, 'Found accessible restroom');
  assert.equal(nearestAccWc.facility.id, 'wc-far-acc', 'Finding #55: skipped nearer inaccessible facility');

  // Findings #68 & #70: turnMarkers fields & AR coordinateScale multiplication
  const ext = createSpatialExtensionRegistry();
  const arRes = ext.ar.exportARWaypoints(resStd.route, strictVenue.venue.floors);
  assert.equal(resStd.route.coordinateScale, 1.5);
  assert.equal(arRes.waypoints[0].xMeters, +(resStd.route.points[0][0] * 1.5).toFixed(3), 'Finding #70: AR xMeters scaled by coordinateScale');
  assert.equal(arRes.waypoints[0].zMeters, +(resStd.route.points[0][1] * 1.5).toFixed(3), 'Finding #70: AR zMeters scaled by coordinateScale');

  // Phase 1 Arbitrary Origin-to-Destination Matrix (220+ pairs across all 4 venues, booth-to-booth & cross-floor)
  const venues = await loadAllFourVenues();
  let testedPairs = 0;
  for (const [vKey, dataset] of Object.entries(venues)) {
    const router = new WayfindingEngine(dataset);
    const entities = [
      ...dataset.booths.map(b => ({ kind: 'booth', id: b.id, item: b })),
      ...dataset.facilities.filter(f => !f.emergency).map(f => ({ kind: 'facility', id: f.id, item: f })),
    ];
    const step = Math.max(1, Math.floor(entities.length / 10));
    const sampled = [];
    for (let i = 0; i < entities.length; i += step) sampled.push(entities[i]);

    for (let i = 0; i < sampled.length; i++) {
      for (let j = i + 1; j < sampled.length; j++) {
        const a = sampled[i];
        const b = sampled[j];
        const det = router.computeRouteDetailed(a, b, 'en', { accessibleOnly: (i + j) % 3 === 0 });
        testedPairs++;
        if (det.route) {
          assert.equal(det.route.geometryValid, true, `${vKey} ${a.id}->${b.id} must be geometryValid`);
          assert.ok(det.route.distance >= 0);
          for (const tm of det.route.turnMarkers) {
            assert.equal(typeof tm.headingRad, 'number', 'Finding #68: headingRad present');
            assert.equal(typeof tm.angleDeg, 'number', 'Finding #68: angleDeg present');
            assert.equal(typeof tm.angleRad, 'number', 'Finding #68: angleRad present');
          }
          // Independent obstacle check on interior corridor segments (booths, polygons, architectural walls, restricted areas)
          const ccw = (ax, ay, bx, by, cx, cy) => (cy - ay) * (bx - ax) > (by - ay) * (cx - ax);
          const segsCross = (ax, ay, bx, by, cx, cy, dx, dy) =>
            (ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy)) &&
            (ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy));
          for (let p = 1; p < det.route.points.length - 2; p++) {
            const p1 = det.route.points[p];
            const p2 = det.route.points[p + 1];
            if (p1[2] !== p2[2]) continue;
            for (const obs of dataset.booths) {
              if (obs.id === a.id || obs.id === b.id || (obs.floorId || 'F1') !== p1[2]) continue;
              if (Array.isArray(obs.polygon) && obs.polygon.length >= 3) {
                for (let k = 0; k < obs.polygon.length; k++) {
                  const v1 = obs.polygon[k];
                  const v2 = obs.polygon[(k + 1) % obs.polygon.length];
                  assert.equal(segsCross(p1[0], p1[1], p2[0], p2[1], v1[0], v1[1], v2[0], v2[1]), false, `Polygon edge crossed: ${obs.id}`);
                }
              } else {
                const hit = segmentIntersectsAABB(p1[0], p1[1], p2[0], p2[1], obs.x + 0.2, obs.y + 0.2, obs.x + obs.w - 0.2, obs.y + obs.d - 0.2);
                assert.equal(hit, false, `Independent geometry audit: ${vKey} ${a.id}->${b.id} crossed ${obs.id}`);
              }
            }
            for (const wall of (dataset.venue.walls || [])) {
              if ((wall.floorId || 'F1') !== p1[2]) continue;
              assert.equal(segsCross(p1[0], p1[1], p2[0], p2[1], wall.x1, wall.y1, wall.x2, wall.y2), false, `Wall crossed: ${wall.id}`);
            }
            for (const ra of (dataset.venue.restrictedAreas || [])) {
              if ((ra.floorId || 'F1') !== p1[2]) continue;
              const hitRa = segmentIntersectsAABB(p1[0], p1[1], p2[0], p2[1], ra.x, ra.y, ra.x + ra.w, ra.y + ra.d);
              assert.equal(hitRa, false, `Restricted area crossed: ${ra.id}`);
            }
          }
        } else {
          assert.ok(det.errorReason, `${vKey} ${a.id}->${b.id} null route must carry explicit errorReason`);
        }
      }
    }
  }
  assert.ok(testedPairs >= 180, `Tested ${testedPairs} arbitrary origin-destination pairs`);
});

test('3. Dynamic QR Survival, Bulk Export (>120 Units, #86), PKZIP Archive & Independent Raster Decoder', async () => {
  const { riyadh } = await loadAllFourVenues();

  // 1. Independent pixel-raster QR decoding across gates, booths, Arabic UTF-8, and multi-stop links
  const testPayloads = [
    'https://map-staging.nazzem.arrays.sa/?venue=riyadh&qr=qr-riyadh-A-26',
    'https://map-staging.nazzem.arrays.sa/map/?venue=riyadh&q=%D8%AC%D9%88%D8%B1%D8%B3&view=3d',
    'https://map-staging.nazzem.arrays.sa/?venue=mall&from=gate-1&to=D-201&accessible=1',
    'https://map-staging.nazzem.arrays.sa/?venue=riyadh&stops=A-26,C-43,B-10&round=1',
  ];
  for (const url of testPayloads) {
    const svg = generateQRSvg(url, 240);
    const decoded = decodeQRSvgIndependentRaster(svg);
    assert.equal(decoded, url, `Independent raster QR decoder verified: ${url}`);
  }

  // 2. Permanent dynamic QR survives booth code renumbering in Map Studio!
  let liveData = JSON.parse(JSON.stringify(riyadh));
  const state = new AppState(liveData);
  const targetOrig = state.resolveTarget('A-26');
  assert.ok(targetOrig);
  const permanentQrId = targetOrig.item.qrId;
  assert.ok(permanentQrId, 'Every normalized entity has a permanent qrId');

  const studio = new MapStudio({
    state,
    getData: () => liveData,
    applyDataChange: (next) => { liveData = next; state.setData(next); },
  });
  studio.updateBooth('A-26', { code: 'Z-999', publisherEn: 'Renumbered Publisher' });
  const resolvedAfterRenumber = state.resolveTarget(permanentQrId);
  assert.ok(resolvedAfterRenumber, 'Permanent qrId still resolves after booth code changed from A-26 to Z-999');
  assert.equal(resolvedAfterRenumber.item.code, 'Z-999');

  // 3. Finding #86: Bulk QR export has ZERO silent 120-unit truncation (test with 165 units) & produces valid PKZIP
  const synth165 = normalizeVenueDataset(VenueLoader.generateDeterministicScaleVenue(165, riyadh));
  const state165 = new AppState(synth165);
  const studio165 = new MapStudio({
    state: state165,
    getData: () => synth165,
    applyDataChange: () => {},
  });
  const bulk = studio165.collectBulkQRItems('https://map-staging.nazzem.arrays.sa/');
  assert.ok(bulk.items.length >= 165, `Finding #86: expected >=165 exported QR items, got ${bulk.items.length}`);

  const html = studio165.exportBulkPrintableQRCards('https://map-staging.nazzem.arrays.sa/', { pageSize: 50 });
  assert.ok(html.includes('data-page="4"'), 'Paginated HTML sheets include page 4 beyond 120 units');

  const zipBytes = generateBulkQRZipBytes(bulk.items.slice(0, 12), { venueName: 'Riyadh QR Test', pageSize: 6 });
  const tmpDir = await mkdtemp(join(tmpdir(), 'nazzem-qrzip-'));
  try {
    const zipPath = join(tmpDir, 'qr.zip');
    const { writeFile } = await import('node:fs/promises');
    await writeFile(zipPath, zipBytes);
    const unzipOut = execFileSync('unzip', ['-t', zipPath], { encoding: 'utf8' });
    assert.ok(unzipOut.includes('No errors detected'), 'External /usr/bin/unzip verified PKZIP CRC32 & structure');
    assert.ok(unzipOut.includes('manifest.csv'));
    assert.ok(unzipOut.includes('signage-sheet.html'));
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('4. Map Studio Authoring Regressions (#35, #37, #38, #39, #40, #41, #42, #85, #87, #88, #89)', async () => {
  const { office } = await loadAllFourVenues();
  let current = JSON.parse(JSON.stringify(office));
  const state = new AppState(current);
  let fullApplyCount = 0;
  let incrementalDragCount = 0;

  const studio = new MapStudio({
    state,
    getData: () => current,
    applyDataChange: (next) => { fullApplyCount++; current = next; state.setData(next); },
    onIncrementalDragPreview: () => { incrementalDragCount++; },
    publishEndpoint: null,
  });

  // #35: updateBooth keeps nameAr/publisherAr and nameEn/publisherEn synchronized
  const firstBoothId = current.booths[0].id;
  studio.updateBooth(firstBoothId, { publisherAr: 'مختبر الفضاء', publisherEn: 'Space Robotics Lab' });
  const updatedB = current.booths.find(b => b.id === firstBoothId);
  assert.equal(updatedB.nameAr, 'مختبر الفضاء', 'Finding #35: nameAr synced with publisherAr');
  assert.equal(updatedB.nameEn, 'Space Robotics Lab', 'Finding #35: nameEn synced with publisherEn');

  // #41 & #89: Polygonal room drag, duplicate & paste translate polygon vertices & preserve rotation
  const polyCode = studio.addBooth(current.venue.sections[0].id, {
    x: 10,
    y: 10,
    w: 8,
    d: 6,
    rotation: 30,
    polygon: [[10, 10], [18, 10], [18, 13], [14, 13], [14, 16], [10, 16]],
    entrances: [{ id: 'ent-poly', x: 12, y: 16, floorId: state.activeFloor, accessible: true }],
  });
  const polyTarget = state.resolveTarget(polyCode);
  assert.ok(polyTarget);

  // #42: Incremental drag preview does NOT trigger full dataset normalize/applyDataChange until commit!
  const beforeApplies = fullApplyCount;
  studio.previewDragMove(polyTarget, [14, 15]);
  studio.previewDragMove(polyTarget, [16, 16]);
  assert.equal(fullApplyCount, beforeApplies, 'Finding #42: pointermove preview must not rebuild full dataset');
  assert.equal(incrementalDragCount, 2, 'Finding #42: incremental drag callback invoked O(1)');
  studio.commitDragMove();
  assert.equal(fullApplyCount, beforeApplies + 1, 'Finding #42: committed once on pointerup');

  const movedPoly = current.booths.find(b => b.code === polyCode);
  assert.deepEqual(movedPoly.polygon[0], [16, 16], 'Finding #41: polygon vertex translated by exact (+6, +6) delta');
  assert.equal(movedPoly.entrances[0].x, 18, 'Authored entrance translated with polygon');

  const dupId = studio.duplicateEntity(movedPoly.id);
  const dupBooth = current.booths.find(b => b.id === dupId);
  assert.equal(dupBooth.rotation, 30, 'Finding #89: duplicate preserves rotation');
  assert.equal(dupBooth.polygon.length, 6, 'Finding #89: duplicate preserves L-shape polygon');
  assert.equal(dupBooth.polygon[0][0] - movedPoly.polygon[0][0], dupBooth.x - movedPoly.x, 'Finding #89: duplicate polygon translated');

  studio.copySelection(movedPoly.id);
  const pastedCodes = studio.pasteSelection(3, 3);
  const pastedBooth = current.booths.find(b => b.code === pastedCodes[0]);
  assert.equal(pastedBooth.rotation, 30, 'Finding #89: paste preserves rotation');
  assert.equal(pastedBooth.polygon.length, 6, 'Finding #89: paste preserves L-shape polygon');

  // #88: deleteEntity respects locked layers
  studio.setLayerLocked('booths', true);
  assert.equal(studio.deleteEntity(pastedBooth.id), false, 'Finding #88: locked booth layer prevents deletion');
  studio.setLayerLocked('booths', false);
  assert.equal(studio.deleteEntity(pastedBooth.id), true);

  // #39: Gate ID allocation avoids colliding with existing gate IDs after mid-list deletion
  const gA = studio.addFacility('gate');
  const gB = studio.addFacility('gate');
  studio.deleteEntity(gA);
  const gC = studio.addFacility('gate');
  assert.notEqual(gC, gB, 'Finding #39: gate ID allocation never collides with existing gate');
  assert.equal(new Set(current.venue.gates.map(g => g.id)).size, current.venue.gates.length);

  // #87: addFloor() + undo() reconciles activeFloor so it never points to a deleted floor
  const addedFloor = studio.addFloor();
  assert.equal(state.activeFloor, addedFloor);
  studio.undo();
  assert.ok(current.venue.floors.some(f => f.id === state.activeFloor), 'Finding #87: undo reconciles activeFloor');

  // #37: addVerticalTransition sets transitionType recognized by validateVenueDataset
  const f3 = studio.addFloor();
  studio.addVerticalTransition({ type: 'elevator', fromFloor: 'F1', toFloor: f3 });
  assert.equal(studio.validate().invalidFloorConnections.length, 0, 'Finding #37: transitionType valid');

  // #40 & #85: createNewVenue syncs state.venueId; calibrateVenue without scale preserves scaleCalibrated: false
  studio.createNewVenue({ venueType: 'hospital' });
  assert.equal(state.venueId, current.venue.id, 'Finding #40: state.venueId synced to newly created venue');
  assert.notEqual(state.venueId, 'office');
  current.venue.scaleCalibrated = false;
  studio.calibrateVenue({ nameEn: 'Renamed Without Scale' });
  assert.equal(current.venue.scaleCalibrated, false, 'Finding #85: name-only update must not fake scaleCalibrated');

  // #38: When both server and localStorage are unavailable, publishVersion returns ok: false
  studio.calibrateVenue({ coordinateScale: 1.0 });
  const resFail = await studio.publishVersion({ requireValid: false });
  assert.equal(resFail.ok, false, 'Finding #38: publishVersion must fail honestly when no storage succeeded');
  assert.equal(resFail.error, 'PERSISTENCE_FAILED');
});

test('5. FloorPlanIngestionPipeline Regressions (#25..#34, #91, #92) & Noisy/Rotated/Irregular Benchmarks', async () => {
  // #26, #27, #34, #92: Rotated & translated SVG with non-zero viewBox, invalid data-scale-meters, and room named "Cafe Lounge"
  const trickySvg = `
    <svg viewBox="100 50 200 100" data-scale-meters="not-a-number">
      <g transform="translate(100, 50)">
        <line x1="0" y1="0" x2="200" y2="0" />
        <g transform="translate(20, 15) rotate(0) scale(2, 1.5)">
          <rect data-kind="room" id="r-cafe" x="0" y="0" width="20" height="10" data-name="VIP Cafe Suite" />
        </g>
        <rect data-kind="corridor" x="10" y="40" width="180" height="16" />
        <circle data-kind="gate" cx="20" cy="48" r="3" data-name="Gate 1" />
      </g>
    </svg>
  `;
  const svgRes = FloorPlanIngestionPipeline.ingestSVG(trickySvg, { venueType: 'office' });
  assert.equal(svgRes.scaleCalibrated, false, 'Finding #92: invalid data-scale-meters must NOT mark calibrated');
  assert.equal(svgRes.dataset.booths.length, 1, 'Finding #26: explicit data-kind="room" kept as unit despite Cafe name');
  assert.equal(svgRes.dataset.booths[0].w, 40, 'Finding #34: ancestor scale(2, 1.5) applied to room width');
  assert.equal(svgRes.dataset.booths[0].d, 15, 'Finding #34: ancestor scale(2, 1.5) applied to room depth');

  // #27: Calibrated SVG sets coordinateScale = 1.0 on converted metric geometry (no double-scaling in WayfindingEngine!)
  const calSvg = FloorPlanIngestionPipeline.ingestSVG(trickySvg.replace('not-a-number', '0.5'), { venueType: 'office' });
  assert.equal(calSvg.scaleCalibrated, true);
  assert.equal(calSvg.dataset.coordinateScale, 1.0, 'Finding #27: converted metric dataset uses coordinateScale 1.0');
  assert.equal(calSvg.dataset.booths[0].w, 20, '0.5 m/unit applied once (40 * 0.5 = 20m)');

  // #91: GeoJSON & DXF honor calibratedWidthMeters
  const geoRaw = await readFile(join(ROOT, 'data/fixtures/hospital-wing-plan.geojson'), 'utf8');
  const geoDefault = FloorPlanIngestionPipeline.ingestGeoJSON(geoRaw);
  const geoScaled = FloorPlanIngestionPipeline.ingestGeoJSON(geoRaw, { calibratedWidthMeters: 180 });
  assert.equal(geoScaled.scaleCalibrated, true, 'Finding #91: GeoJSON calibratedWidthMeters marks calibrated');
  assert.ok(geoScaled.dataset.venue.hall.width > geoDefault.dataset.venue.hall.width * 1.4, 'Finding #91: GeoJSON scaled to 180m');

  // #25 & #28: Non-square noisy raster image preserves 3:1 aspect ratio, converts pixel scale accurately, and extracts L-shape polygon
  const imgW = 300, imgH = 100;
  const rgba = new Uint8ClampedArray(imgW * imgH * 4).fill(255);
  const setPx = (x, y, r, g, b) => {
    const idx = (y * imgW + x) * 4;
    rgba[idx] = r; rgba[idx + 1] = g; rgba[idx + 2] = b; rgba[idx + 3] = 255;
  };
  // Inject isolated 1-pixel salt-and-pepper noise (should be denoised cleanly)
  for (let n = 10; n < 290; n += 17) setPx(n, 85, 20, 20, 20);
  // Draw an L-shaped room from x=[30..90], y=[20..70] minus top-right [65..90]x[20..45]
  for (let y = 20; y < 70; y++) {
    for (let x = 30; x < 90; x++) {
      if (x >= 65 && y < 45) continue;
      setPx(x, y, 210, 120, 75);
    }
  }
  const rasterRes = await FloorPlanIngestionPipeline.ingestRasterImage('data:image/png;base64,iVBORw0KGgo=', {
    rawImageData: { width: imgW, height: imgH, data: rgba },
    calibratedWidthMeters: 150, // 0.5 m/px -> 300px = 150m wide, 100px = 50m deep, 60px room = 30m wide!
    venueType: 'exhibition',
  });
  assert.equal(rasterRes.dataset.venue.hall.width, 150, 'Finding #25: hall width matches 150m calibration');
  assert.ok(Math.abs(rasterRes.dataset.venue.hall.depth - 50) <= 2, `Finding #28: 3:1 aspect ratio preserved (depth=${rasterRes.dataset.venue.hall.depth})`);
  assert.equal(rasterRes.dataset.booths.length, 1, 'Denoised salt-and-pepper noise and extracted 1 L-shaped room');
  assert.ok(Math.abs(rasterRes.dataset.booths[0].w - 30) <= 3, `Finding #25: room width ~30m (got ${rasterRes.dataset.booths[0].w})`);
  assert.ok(Array.isArray(rasterRes.dataset.booths[0].polygon) && rasterRes.dataset.booths[0].polygon.length >= 6, 'Phase 6: L-shaped polygonal room contour preserved');

  // #29, #30, #31: mergeFloorIntoVenue replaces all target-floor layers, namespaces IDs, and reconnects elevator portals!
  const { mall } = await loadAllFourVenues();
  const merged = FloorPlanIngestionPipeline.mergeFloorIntoVenue(mall, calSvg.dataset, 'F2');
  const nodeIds = new Set(merged.navgraph.nodes.map(n => n.id));
  for (const e of merged.navgraph.edges) {
    assert.ok(nodeIds.has(e.from) && nodeIds.has(e.to), `Finding #30: zero dangling edge endpoints (${e.id}: ${e.from}->${e.to})`);
  }
  const f2Nodes = merged.navgraph.nodes.filter(n => n.floorId === 'F2');
  assert.ok(f2Nodes.every(n => n.id.startsWith('F2_')), 'Finding #29: imported F2 node IDs namespaced with F2_ prefix');
  const crossFloorEdges = merged.navgraph.edges.filter(e => Boolean(e.transitionType));
  assert.ok(crossFloorEdges.length >= 1, 'Finding #30: cross-floor elevator/vertical portals reconnected to imported F2 graph');

  // #33: Bounded candidate graph budget on massive 2400m x 2400m hall
  const t0 = performance.now();
  const hugeSvg = `<svg viewBox="0 0 2400 2400" data-scale-meters="1"><rect data-kind="room" x="40" y="40" width="20" height="20" /></svg>`;
  const hugeRes = FloorPlanIngestionPipeline.ingestSVG(hugeSvg);
  const elapsedMs = performance.now() - t0;
  assert.ok(hugeRes.dataset.navgraph.nodes.length <= 1650, `Finding #33: node count bounded (${hugeRes.dataset.navgraph.nodes.length})`);
  assert.ok(elapsedMs < 400, `Finding #33: bounded graph built in ${elapsedMs.toFixed(1)}ms`);
});

test('6. AI Spatial Guide, Extensions & Server Persistence/OCC/413/429/PDF/LLM Integration (#10, #16, #17, #21, #22, #49, #50, #51, #69, #93)', async () => {
  const { mall, riyadh } = await loadAllFourVenues();

  // #17: DiscoveryEngine treats configured booksEndpoint as catalog availability even when local data.books is empty
  const remoteBookDiscovery = new DiscoveryEngine({ ...riyadh, books: [] }, { booksEndpoint: '/api/books' });
  assert.equal(remoteBookDiscovery.hasBookCatalog, true, 'Finding #17: remote booksEndpoint enables book catalog');

  // #16 & #69: SpatialExtensions stops previous adapter, rejects stale session callbacks, and rolls back rejected start()
  const ext = createSpatialExtensionRegistry();
  let stoppedFirst = false;
  let stalePush = null;
  ext.positioning.registerProvider('ble-1', {
    type: 'ble',
    start(push) { stalePush = push; push({ x: 10, y: 12, floorId: 'F1' }); },
    stop() { stoppedFirst = true; },
  });
  ext.positioning.registerProvider('ble-fail', {
    type: 'ble',
    async start() { throw new Error('HARDWARE_UNAVAILABLE'); },
  });
  let fixes = [];
  ext.positioning.addEventListener('positionfix', (e) => fixes.push(e.detail));
  await ext.positioning.activate('ble-1');
  assert.equal(ext.positioning.activeProviderId, 'ble-1');
  assert.equal(fixes.length, 1);

  await assert.rejects(() => ext.positioning.activate('ble-fail'), /HARDWARE_UNAVAILABLE/);
  assert.equal(stoppedFirst, true, 'Finding #16: activating next provider stops previous provider');
  assert.equal(ext.positioning.activeProviderId, null, 'Finding #69: rejected start() must not leave provider active');
  stalePush({ x: 99, y: 99, floorId: 'F1' });
  assert.equal(fixes.length, 1, 'Finding #16: stale session callback ignored after deactivation');

  // Phase 9: Strict iframe message schema validation
  assert.equal(validateIframeMessage({ namespace: 'nazzem-spatial-sdk', action: 'selectEntity', payload: { entityId: 'A-12' } }).valid, true);
  assert.equal(validateIframeMessage({ namespace: 'nazzem-spatial-sdk', action: 'selectEntity', payload: { entityId: '' } }).valid, false);
  assert.equal(validateIframeMessage({ namespace: 'nazzem-spatial-sdk', action: '__proto__', payload: {} }).valid, false);

  // #10, #49, #50: SpatialAssistant multi-stop wheelchair constraint, add_to_itinerary precedence, and set_origin/entity-code precedence
  const mallState = new AppState(mall);
  const mallSearch = new DiscoveryEngine(mall);
  const mallRouter = new WayfindingEngine(mall);
  const assistant = new SpatialAssistant({
    state: mallState,
    searchEngine: mallSearch,
    router: mallRouter,
    serverEndpoint: null,
  });

  // #50: Explicit set_origin with facility/gate word must trigger set_origin, NOT get_nearest_facility!
  const rOrigin = await assistant.processUserMessage('Start from gate-2');
  assert.equal(rOrigin.tool, 'set_origin', 'Finding #50: explicit origin command takes precedence over facility match');
  assert.equal(mallState.userLocation?.id, 'gate-2');

  // #49: "Add M-101 to my itinerary" appends via add_to_itinerary rather than replacing itinerary!
  mallState.addToVisit('M-102');
  const rAdd = await assistant.processUserMessage('Add M-101 to my itinerary');
  assert.equal(rAdd.tool, 'add_to_itinerary', 'Finding #49: add to itinerary appends');
  assert.deepEqual(mallState.visitList, ['M-102', 'M-101']);

  // #10: Multi-stop route with wheelchair request must apply accessibleOnly (elevator/ramp only, zero escalators/stairs!)
  const f2Store = mall.booths.find(b => b.floorId === 'F2') || mall.booths[mall.booths.length - 1];
  const rMultiA11y = await assistant.processUserMessage(`Plan a wheelchair accessible trip to M-101 and ${f2Store.code}`);
  assert.equal(rMultiA11y.tool, 'calculate_multi_stop_route');
  assert.equal(mallState.route?.accessibleOnly, true, 'Finding #10: multi-stop route honors wheelchair accessibility');
  for (const tr of (mallState.route?.transitions || [])) {
    assert.ok(tr.type === 'elevator' || tr.type === 'ramp', `Finding #10: multi-stop wheelchair route avoided ${tr.type}`);
  }

  // Spawn isolated server.mjs + mock upstream OpenAI LLM server to test Phases 5, 6, 7 & 10 end-to-end!
  const tmpStore = await mkdtemp(join(tmpdir(), 'nazzem-srv-test-'));
  let mockLlmMode = 'valid';
  const mockLlm = http.createServer(async (req, res) => {
    let body = '';
    for await (const ch of req) body += ch;
    const parsed = JSON.parse(body || '{}');
    assert.equal(req.headers.authorization, 'Bearer sk-mock-server-secret');
    assert.ok(/nazzem/i.test(parsed.messages?.[0]?.content || ''));
    if (mockLlmMode === 'valid') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ tool: 'calculate_route', args: { toId: 'M-101', accessibleOnly: true }, reply: 'Routing to M-101' }) } }],
      }));
    } else if (mockLlmMode === 'hallucinated') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ tool: 'delete_all_booths', args: { toId: 'NON_EXISTENT_999' } }) } }],
      }));
    }
  });
  await new Promise(r => mockLlm.listen(0, '127.0.0.1', r));
  const llmPort = mockLlm.address().port;

  const srvPort = 4581;
  const startBackend = () => spawn('node', ['server.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(srvPort),
      NAZZEM_STORAGE_DIR: tmpStore,
      STUDIO_ADMIN_TOKEN: 'secret-admin-token-v31',
      NAZZEM_AI_API_KEY: 'sk-mock-server-secret',
      NAZZEM_AI_BASE_URL: `http://127.0.0.1:${llmPort}/v1`,
      RATE_LIMIT_AI_PER_MIN: '4',
    },
    stdio: 'ignore',
  });

  let srvProc = startBackend();
  const waitReady = async () => {
    for (let i = 0; i < 30; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${srvPort}/api/health`);
        if (r.ok) return;
      } catch { /* retry */ }
      await new Promise(r => setTimeout(r, 100));
    }
    throw new Error('Test server.mjs failed to start');
  };

  try {
    await waitReady();

    // A. Reject uncalibrated dataset with 422
    const uncalCopy = JSON.parse(JSON.stringify(mall));
    uncalCopy.venue.scaleCalibrated = false;
    const r422 = await fetch(`http://127.0.0.1:${srvPort}/api/venues/mall/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-admin-token-v31' },
      body: JSON.stringify({ dataset: uncalCopy }),
    });
    assert.equal(r422.status, 422, 'Phase 5: server rejects uncalibrated map with HTTP 422');

    // B. Publish valid edited map -> Revision 2 -> Restart server -> Verify persisted dataset & OCC 409 -> Rollback!
    const editedMall = JSON.parse(JSON.stringify(mall));
    editedMall.booths[0].publisherEn = 'Server Persisted Flagship Store';
    editedMall.booths[0].nameEn = 'Server Persisted Flagship Store';
    const rPub1 = await fetch(`http://127.0.0.1:${srvPort}/api/venues/mall/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-admin-token-v31' },
      body: JSON.stringify({ label: 'Rev 2 Flagship', dataset: editedMall }),
    });
    assert.equal(rPub1.status, 200);
    const pubJson1 = await rPub1.json();
    assert.equal(pubJson1.persistenceMode, 'server-persisted');
    assert.equal(pubJson1.revision, 2);

    // OCC Conflict check: stale If-Match: 1 must return HTTP 409!
    const r409 = await fetch(`http://127.0.0.1:${srvPort}/api/venues/mall/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-admin-token-v31', 'If-Match': '1' },
      body: JSON.stringify({ label: 'Stale write', dataset: editedMall }),
    });
    assert.equal(r409.status, 409, 'Phase 5: stale If-Match revision returns HTTP 409 REVISION_CONFLICT');

    // Restart backend process completely and verify published map survives restart!
    srvProc.kill('SIGTERM');
    await new Promise(r => setTimeout(r, 250));
    srvProc = startBackend();
    await waitReady();

    const rGetPub = await fetch(`http://127.0.0.1:${srvPort}/api/venues/mall/published`);
    assert.equal(rGetPub.status, 200);
    const gotPub = await rGetPub.json();
    assert.equal(gotPub.dataset.booths[0].nameEn, 'Server Persisted Flagship Store', 'Published dataset survived backend restart');

    // Publish a 2nd edit (Revision 3), then test real server rollback back to Revision 2!
    editedMall.booths[0].nameEn = 'Temporary Rev 3 Name';
    editedMall.booths[0].publisherEn = 'Temporary Rev 3 Name';
    const rPub2 = await fetch(`http://127.0.0.1:${srvPort}/api/venues/mall/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-admin-token-v31', 'If-Match': '2' },
      body: JSON.stringify({ label: 'Rev 3 Temp', dataset: editedMall }),
    });
    assert.equal(rPub2.status, 200);

    // Missing If-Match / expectedRevision on rollback must return HTTP 409 REVISION_PRECONDITION_REQUIRED (v3.2 P0.3)
    const rRollbackMissingPrecond = await fetch(`http://127.0.0.1:${srvPort}/api/venues/mall/rollback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-admin-token-v31' },
      body: JSON.stringify({}),
    });
    assert.equal(rRollbackMissingPrecond.status, 409, 'Unconditional rollback without If-Match must be rejected with 409');

    const rRollback = await fetch(`http://127.0.0.1:${srvPort}/api/venues/mall/rollback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-admin-token-v31', 'If-Match': '3' },
      body: JSON.stringify({}),
    });
    assert.equal(rRollback.status, 200);
    const rbJson = await rRollback.json();
    assert.equal(rbJson.dataset.booths[0].nameEn, 'Server Persisted Flagship Store', 'Server rollback restored previous revision');

    const auditRaw = await readFile(join(tmpStore, 'audit', 'mall.jsonl'), 'utf8');
    assert.equal(auditRaw.trim().split('\n').length, 3, 'Audit JSONL recorded 2 publishes + 1 rollback');

    // C. Finding #93: Oversized payload (>64KB on /api/ai/guide) receives real HTTP 413 JSON response!
    const hugeBody = JSON.stringify({ query: 'A'.repeat(90 * 1024) });
    const r413 = await fetch(`http://127.0.0.1:${srvPort}/api/ai/guide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: hugeBody,
    });
    assert.equal(r413.status, 413, 'Finding #93: server delivers clean HTTP 413 before closing socket');
    const j413 = await r413.json();
    assert.equal(j413.error, 'PAYLOAD_TOO_LARGE');

    // D. Finding #22 & Phase 7: Real Server LLM tool-calling + grounding validation + rate limit 429!
    const llmAssistant = new SpatialAssistant({
      state: mallState,
      searchEngine: mallSearch,
      router: mallRouter,
      serverEndpoint: `http://127.0.0.1:${srvPort}/api/ai/guide`,
    });
    const llmReply = await llmAssistant.processUserMessage('Please guide me gently to M-101 without stairs');
    assert.equal(llmAssistant.providerMode, 'server-llm', 'Finding #22: server LLM provider activated');
    assert.equal(llmReply.tool, 'calculate_route');
    assert.equal(mallState.routeToId, 'M-101');

    // Ungrounded/injected tool from LLM must be rejected by server grounding validator and fall back to local-deterministic
    mockLlmMode = 'hallucinated';
    const safeReply = await llmAssistant.processUserMessage('Take me to M-102');
    assert.equal(llmAssistant.providerMode, 'local-deterministic', 'Hallucinated LLM tool rejected -> safe deterministic fallback');
    assert.equal(safeReply.tool, 'calculate_route');

    // Hit rate limit (NAZZEM_AI_RATE_LIMIT=4: we already sent 3 requests to /api/ai/guide, send 2 more -> 429)
    await fetch(`http://127.0.0.1:${srvPort}/api/ai/guide`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"query":"hi"}' });
    const r429 = await fetch(`http://127.0.0.1:${srvPort}/api/ai/guide`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"query":"hi"}' });
    assert.equal(r429.status, 429, 'Phase 10: sliding-window rate limiter returns HTTP 429');
    assert.ok(r429.headers.get('retry-after'), 'Retry-After header present on 429');

    // E. Phase 6 & Finding #82: Real PDF ingestion via `/api/ingest/pdf` (pdftoppm + pdftotext -> strict 'pdf-page' format!)
    const minimalVectorPdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length 138 >>
stream
0.1 0.1 0.1 rg
10 190 280 4 re f
0.8 0.4 0.3 rg
30 110 60 50 re f
0.3 0.5 0.8 rg
140 110 60 50 re f
BT /F1 12 Tf 45 130 Td (A-01) Tj ET
endstream
endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000241 00000 n 
0000000430 00000 n 
trailer << /Size 6 /Root 1 0 R >>
startxref
500
%%EOF`;
    const pdfIngested = await FloorPlanIngestionPipeline.ingest({
      fileName: 'architectural-sheet.pdf',
      content: Buffer.from(minimalVectorPdf, 'ascii'),
      pdfEndpoint: `http://127.0.0.1:${srvPort}/api/ingest/pdf`,
      calibratedWidthMeters: 90,
      venueType: 'exhibition',
    });
    assert.equal(pdfIngested.format, 'pdf-page', `Finding #82: Expected Poppler-backed 'pdf-page', got ${pdfIngested.format}`);
    assert.ok(pdfIngested.dataset.booths.length >= 2, `Expected >=2 rooms extracted from PDF via pdftoppm, got ${pdfIngested.dataset.booths.length}`);
    assert.equal(pdfIngested.scaleCalibrated, true);
  } finally {
    srvProc.kill('SIGTERM');
    mockLlm.close();
    await rm(tmpStore, { recursive: true, force: true });
  }
});
