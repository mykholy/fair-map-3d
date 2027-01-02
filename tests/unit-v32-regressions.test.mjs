/**
 * Nazzem Spatial Engine v3.2 — Release Candidate Independent Negative & Hardening Regression Suite
 *
 * Covers P0, P1, and P2 CodeRabbit & RC findings:
 *  1. P0.2 Exact reproduced route endpoint connector bypass regressions (A=(10,10)->B=(20,10) one-way B->A,
 *     closed AB, restricted AB, inaccessible AB, and Worker closedEdges array->Set rehydration).
 *  2. P0.3 Atomic per-venue Optimistic Concurrency Control across BOTH single-process concurrent requests
 *     AND multi-process OS deployments (file lock), corrupted store 500 protection, audit failure resilience,
 *     and trusted-proxy X-Forwarded-For spoofing defense.
 *  3. P0.4 Map validation (obstacle-crossing edges block publishing), bounded spatial grid on mm/cm
 *     coordinateScale datasets, SVG <polyline> + .5 / 1e1 path tokenizers, multi-page PDF fallback isolation,
 *     calibrated/collision-free mergeFloorIntoVenue, and measured noisy/rotated/irregular ingestion benchmarks.
 *  4. P1.7 Bounded <=64-char collision-free permanent QR IDs across repeated normalizations + clean-room
 *     zero-shared-code ISO/IEC 18004 pixel QR decoder on 382-byte 18-stop & 820-byte near-capacity payloads.
 *  5. P1.9 & P2.12 MapStudio acknowledged revision across Undo/Redo, async rollback venue-switch guard,
 *     offline published snapshot restoration, RouteWorker cancel/terminate settlement, Positioning overlap
 *     safety, DiscoveryEngine staticBooksFallback reset, and SpatialAssistant cancel/multi-stop handling.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createServer } from 'node:net';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { allocatePermanentQrId, normalizeVenueDataset, validateVenueDataset } from '../src/data/VenueSchema.js';
import { VenueLoader } from '../src/data/VenueLoader.js';
import { WayfindingEngine } from '../src/navigation/WayfindingEngine.js';
import { FloorPlanIngestionPipeline } from '../src/ingestion/FloorPlanIngestionPipeline.js';
import { MapStudio } from '../src/studio/MapStudio.js';
import { AppState } from '../src/state.js';
import { DiscoveryEngine } from '../src/search/DiscoveryEngine.js';
import { SpatialAssistant } from '../src/ai/SpatialAssistant.js';
import { PositioningProviderRegistry, validateIframeMessage } from '../src/extensions/SpatialExtensions.js';
import { generateQRSvg } from '../src/qr.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

async function getFreePort() {
  return new Promise((resolvePort, reject) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      s.close(() => resolvePort(port));
    });
    s.on('error', reject);
  });
}

// ============================================================================
// CLEAN-ROOM ZERO-SHARED-CODE ISO/IEC 18004 PIXEL QR DECODER (Versions 1..20, Level L)
// Does NOT import or share VERSIONS, buildFunctionPatternMask, or decodeQRMatrix from src/qr.js!
// ============================================================================
const CLEANROOM_V1_20_L_SPECS = [
  null,
  { totalCw: 26, ecPerBlock: 7, blocks: 1 },
  { totalCw: 44, ecPerBlock: 10, blocks: 1 },
  { totalCw: 70, ecPerBlock: 15, blocks: 1 },
  { totalCw: 100, ecPerBlock: 20, blocks: 1 },
  { totalCw: 134, ecPerBlock: 26, blocks: 1 },
  { totalCw: 172, ecPerBlock: 18, blocks: 2 },
  { totalCw: 196, ecPerBlock: 20, blocks: 2 },
  { totalCw: 242, ecPerBlock: 24, blocks: 2 },
  { totalCw: 292, ecPerBlock: 30, blocks: 2 },
  { totalCw: 346, ecPerBlock: 18, blocks: 4 },
  { totalCw: 404, ecPerBlock: 20, blocks: 4 },
  { totalCw: 466, ecPerBlock: 24, blocks: 4 },
  { totalCw: 532, ecPerBlock: 26, blocks: 4 },
  { totalCw: 581, ecPerBlock: 30, blocks: 4 },
  { totalCw: 655, ecPerBlock: 22, blocks: 6 },
  { totalCw: 733, ecPerBlock: 24, blocks: 6 },
  { totalCw: 815, ecPerBlock: 28, blocks: 6 },
  { totalCw: 901, ecPerBlock: 30, blocks: 6 },
  { totalCw: 991, ecPerBlock: 28, blocks: 7 },
  { totalCw: 1085, ecPerBlock: 28, blocks: 8 },
];

function cleanRoomAlignmentCenters(ver) {
  if (ver === 1) return [];
  const count = Math.floor(ver / 7) + 2;
  const size = ver * 4 + 17;
  const step = ver === 32 ? 26 : Math.ceil((size - 13) / (count - 1) / 2) * 2;
  const centers = [6];
  for (let pos = size - 7; centers.length < count; pos -= step) {
    centers.splice(1, 0, pos);
  }
  return centers;
}

function cleanRoomDecodeQrSvgPixels(svgText) {
  const vb = String(svgText).match(/viewBox="0\s+0\s+(\d+)\s+(\d+)"/);
  assert.ok(vb, 'QR SVG must contain square viewBox');
  const W = Number(vb[1]);
  const H = Number(vb[2]);
  assert.equal(W, H);

  // Rasterize every `M x,y h1 v1 h-1 z` dark module onto a 2D pixel grid
  const pixels = Array.from({ length: H }, () => new Uint8Array(W));
  const pathMatch = String(svgText).match(/<path[^>]*\bd="([^"]+)"/);
  assert.ok(pathMatch, 'QR SVG must contain module path');
  const subRe = /M\s*(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)/g;
  let m;
  while ((m = subRe.exec(pathMatch[1])) !== null) {
    const px = Math.round(Number(m[1]));
    const py = Math.round(Number(m[2]));
    if (py >= 0 && py < H && px >= 0 && px < W) pixels[py][px] = 1;
  }

  // Detect top-left 7x7 finder pattern border + 3x3 solid core
  let qz = -1;
  for (let q = 0; q <= 10; q++) {
    if (
      pixels[q]?.[q] === 1 &&
      pixels[q]?.[q + 6] === 1 &&
      pixels[q + 6]?.[q] === 1 &&
      pixels[q + 6]?.[q + 6] === 1 &&
      pixels[q + 1]?.[q + 1] === 0 &&
      pixels[q + 3]?.[q + 3] === 1
    ) {
      qz = q;
      break;
    }
  }
  assert.ok(qz >= 0, 'Clean-room decoder must locate top-left ISO 18004 finder pattern');

  const n = W - qz * 2;
  const ver = (n - 17) / 4;
  assert.ok(Number.isInteger(ver) && ver >= 1 && ver <= 20, `Unsupported QR version ${ver}`);

  const mod = (r, c) => pixels[r + qz][c + qz] === 1;

  // Build reserved function-pattern map independently from ISO/IEC 18004 geometry rules
  const reserved = Array.from({ length: n }, () => new Uint8Array(n));
  const markRect = (r0, c0, h, w) => {
    for (let r = Math.max(0, r0); r < Math.min(n, r0 + h); r++) {
      for (let c = Math.max(0, c0); c < Math.min(n, c0 + w); c++) reserved[r][c] = 1;
    }
  };
  // 3 finders + separators + format strips
  markRect(0, 0, 9, 9);
  markRect(0, n - 8, 9, 8);
  markRect(n - 8, 0, 8, 9);
  // Timing patterns
  for (let i = 0; i < n; i++) {
    reserved[6][i] = 1;
    reserved[i][6] = 1;
  }
  // Dark module
  reserved[4 * ver + 9][8] = 1;
  // Alignment patterns (skipping overlaps with 3 finders)
  const centers = cleanRoomAlignmentCenters(ver);
  for (let i = 0; i < centers.length; i++) {
    for (let j = 0; j < centers.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === centers.length - 1) || (i === centers.length - 1 && j === 0)) {
        continue;
      }
      markRect(centers[i] - 2, centers[j] - 2, 5, 5);
    }
  }
  // Version >= 7 6x3 blocks
  if (ver >= 7) {
    markRect(0, n - 11, 6, 3);
    markRect(n - 11, 0, 3, 6);
  }

  // Extract 15-bit format info around top-left finder (MSB -> LSB) and unmask with 0x5412
  const fmtCoords = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  let fmtRaw = 0;
  for (const [fr, fc] of fmtCoords) {
    fmtRaw = (fmtRaw << 1) | (mod(fr, fc) ? 1 : 0);
  }
  const fmtUnmasked = fmtRaw ^ 0x5412;
  const maskId = (fmtUnmasked >> 10) & 0b111;
  const maskPred = (r, c) => {
    switch (maskId) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
      case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
      case 7: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
      default: return false;
    }
  };

  // Zig-zag read of all non-reserved modules
  const bits = [];
  let upward = true;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < n; step++) {
      const r = upward ? (n - 1 - step) : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = right - dc;
        if (reserved[r][c]) continue;
        const bit = (mod(r, c) ? 1 : 0) ^ (maskPred(r, c) ? 1 : 0);
        bits.push(bit);
      }
    }
    upward = !upward;
  }

  const codewords = [];
  for (let i = 0; i + 7 < bits.length; i += 8) {
    let b = 0;
    for (let k = 0; k < 8; k++) b = (b << 1) | bits[i + k];
    codewords.push(b);
  }

  // De-interleave Level-L data blocks per ISO/IEC 18004 Table 9
  const spec = CLEANROOM_V1_20_L_SPECS[ver];
  const totalDataCw = spec.totalCw - spec.ecPerBlock * spec.blocks;
  const shortLen = Math.floor(totalDataCw / spec.blocks);
  const numLong = totalDataCw % spec.blocks;
  const numShort = spec.blocks - numLong;
  const blockLengths = Array.from({ length: spec.blocks }, (_, b) => (b < numShort ? shortLen : shortLen + 1));
  const dataBlocks = blockLengths.map(() => []);

  let ptr = 0;
  const maxLen = Math.max(...blockLengths);
  for (let col = 0; col < maxLen; col++) {
    for (let b = 0; b < spec.blocks; b++) {
      if (col < blockLengths[b]) dataBlocks[b].push(codewords[ptr++]);
    }
  }
  const streamBytes = dataBlocks.flat();
  const dataBits = [];
  for (const byte of streamBytes) {
    for (let k = 7; k >= 0; k--) dataBits.push((byte >> k) & 1);
  }

  const readBits = (offset, len) => {
    let val = 0;
    for (let i = 0; i < len; i++) val = (val << 1) | (dataBits[offset + i] || 0);
    return val;
  };
  const mode = readBits(0, 4);
  assert.equal(mode, 0b0100, 'Expected ISO 18004 8-bit byte mode (0100)');
  const countBits = ver <= 9 ? 8 : 16;
  const byteLen = readBits(4, countBits);
  const out = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    out[i] = readBits(4 + countBits + i * 8, 8);
  }
  return { version: ver, modules: n, byteLength: byteLen, text: new TextDecoder('utf-8').decode(out) };
}

test('1. P0.2 Exact Endpoint Connector Negative Regressions (A=(10,10) -> B=(20,10) one-way, closed, restricted, inaccessible & Worker Set rehydration)', async () => {
  const dataset = normalizeVenueDataset({
    venue: {
      id: 'p0-connector-repro',
      venueType: 'exhibition',
      hall: { width: 40, depth: 30 },
      floors: [{ id: 'F1', level: 0, elevation: 0, nameAr: 'F1', nameEn: 'F1' }],
      gates: [],
    },
    booths: [
      {
        id: 'BOOTH-A',
        code: 'A',
        floorId: 'F1',
        x: 8,
        y: 2,
        w: 4,
        d: 4,
        navNodeId: 'A',
        entrances: [{ id: 'ent-a', x: 10, y: 10, floorId: 'F1', navNodeId: 'A', accessible: true }],
      },
      {
        id: 'BOOTH-B',
        code: 'B',
        floorId: 'F1',
        x: 18,
        y: 2,
        w: 4,
        d: 4,
        navNodeId: 'B',
        entrances: [{ id: 'ent-b', x: 20, y: 10, floorId: 'F1', navNodeId: 'B', accessible: true }],
      },
    ],
    facilities: [],
    navgraph: {
      nodes: [
        { id: 'A', x: 10, y: 10, floorId: 'F1' },
        { id: 'B', x: 20, y: 10, floorId: 'F1' },
      ],
      edges: [
        { id: 'AB', from: 'A', to: 'B', oneWay: true, accessible: true },
      ],
    },
  });

  const wf = new WayfindingEngine(dataset);
  const boothA = { kind: 'booth', id: 'BOOTH-A', item: dataset.booths[0] };
  const boothB = { kind: 'booth', id: 'BOOTH-B', item: dataset.booths[1] };
  const pinA = { kind: 'point', id: 'pin-a', item: { id: 'pin-a', x: 10, y: 10, floorId: 'F1' } };
  const pinB = { kind: 'point', id: 'pin-b', item: { id: 'pin-b', x: 20, y: 10, floorId: 'F1' } };

  // 1. A -> B normal: MUST succeed using edge AB
  const fwdEntity = wf.computeRouteDetailed(boothA, boothB, 'en');
  assert.ok(fwdEntity.route, 'A -> B forward route must succeed');
  assert.equal(fwdEntity.route.geometryValid, true);
  assert.deepEqual(fwdEntity.route.edgesUsedIds, ['AB']);

  const fwdPin = wf.computeRouteDetailed(pinA, pinB, 'en');
  assert.ok(fwdPin.route, 'Pin A -> Pin B forward route must succeed');
  assert.deepEqual(fwdPin.route.edgesUsedIds, ['AB']);

  // 2. B -> A against one-way direction: MUST FAIL (both entity-bound and raw coordinate pins!)
  const revEntity = wf.computeRouteDetailed(boothB, boothA, 'en');
  assert.equal(revEntity.route, null, 'B -> A against one-way AB must NEVER bypass graph via connector');

  const revPin = wf.computeRouteDetailed(pinB, pinA, 'en');
  assert.equal(revPin.route, null, 'Pin B -> Pin A against one-way AB must NEVER bypass graph via connector');

  // 3. A -> B with edge AB closed dynamically (Set and Array): MUST FAIL
  const closedDynamicSet = wf.computeRouteDetailed(boothA, boothB, 'en', { closedEdges: new Set(['AB']) });
  assert.equal(closedDynamicSet.route, null, 'A -> B with AB in closedEdges Set must fail');
  const closedPin = wf.computeRouteDetailed(pinA, pinB, 'en', { closedEdges: new Set(['AB']) });
  assert.equal(closedPin.route, null, 'Pin A -> Pin B with AB closed must fail');

  // Verify Web Worker rehydrates serialized closedEdges Array -> Set (#13)
  const workerClosed = await wf.computeRouteAsync(boothA, boothB, 'en', { closedEdges: new Set(['AB']) });
  assert.equal(workerClosed.route, null, 'Finding #13: RouteWorker must honor closedEdges Set after structured-clone');
  wf.terminateWorker();

  // 4. A -> B with static edge.closed = true: MUST FAIL
  const staticClosedData = JSON.parse(JSON.stringify(dataset));
  staticClosedData.navgraph.edges[0].closed = true;
  const wfStaticClosed = new WayfindingEngine(normalizeVenueDataset(staticClosedData));
  assert.equal(wfStaticClosed.computeRouteDetailed(boothA, boothB, 'en').route, null);
  assert.equal(wfStaticClosed.computeRouteDetailed(pinA, pinB, 'en').route, null);

  // 5. A -> B with AB crossing restrictedArea: MUST FAIL
  const restrictedData = JSON.parse(JSON.stringify(dataset));
  restrictedData.venue.restrictedAreas = [{ id: 'ra-1', floorId: 'F1', x: 14, y: 8, w: 3, d: 4 }];
  const wfRestricted = new WayfindingEngine(normalizeVenueDataset(restrictedData));
  assert.equal(wfRestricted.computeRouteDetailed(boothA, boothB, 'en').route, null);
  assert.equal(wfRestricted.computeRouteDetailed(pinA, pinB, 'en').route, null);

  // 6. A -> B with AB accessible: false in accessibleOnly mode: MUST FAIL (even for unlinked pin/doorway!)
  const inaccEdgeData = JSON.parse(JSON.stringify(dataset));
  inaccEdgeData.navgraph.edges[0].accessible = false;
  const wfInacc = new WayfindingEngine(normalizeVenueDataset(inaccEdgeData));
  const resInaccEntity = wfInacc.computeRouteDetailed(boothA, boothB, 'en', { accessibleOnly: true });
  assert.equal(resInaccEntity.route, null, 'Accessible mode must reject inaccessible AB');
  assert.equal(resInaccEntity.errorReason, 'NO_ACCESSIBLE_PATH');
  const resInaccPin = wfInacc.computeRouteDetailed(pinA, pinB, 'en', { accessibleOnly: true });
  assert.equal(resInaccPin.route, null, 'Accessible mode must reject unlinked pin across inaccessible AB');
});

test('2. P0.4 Spatial Grid Bounding on mm Datasets, Validation Blockers, SVG/PDF Parsers, Calibrated Floor Merges & 3 Ingestion Benchmarks', async () => {
  // A. Millimeter coordinateScale (0.001) with 120,000 x 80,000 mm hall must NOT explode spatial grid memory (#80)
  const mmDataset = normalizeVenueDataset({
    coordinateScale: 0.001,
    venue: {
      id: 'mm-cad-venue',
      venueType: 'office',
      scaleCalibrated: true,
      hall: { width: 120000, depth: 80000 },
      floors: [{ id: 'F1', level: 0, elevation: 0, nameAr: 'F1', nameEn: 'F1' }],
      gates: [{ id: 'g1', floorId: 'F1', x: 5000, y: 10000, navNodeId: 'n1', nameAr: 'G1', nameEn: 'G1' }],
      walls: [{ id: 'w-huge', floorId: 'F1', x1: 0, y1: 40000, x2: 100000, y2: 40000, thickness: 250 }],
    },
    booths: [
      { id: 'RM-1', code: 'RM-1', floorId: 'F1', x: 80000, y: 8000, w: 6000, d: 6000, navNodeId: 'n2' },
    ],
    facilities: [],
    navgraph: {
      nodes: [
        { id: 'n1', x: 5000, y: 15000, floorId: 'F1' },
        { id: 'n2', x: 83000, y: 15000, floorId: 'F1' },
      ],
      edges: [{ id: 'e1', from: 'n1', to: 'n2', accessible: true }],
    },
  });
  const mmRouter = new WayfindingEngine(mmDataset);
  assert.ok(mmRouter.gridCellSize >= 1000, `Expected mm-scale gridCellSize >= 1000, got ${mmRouter.gridCellSize}`);
  const mmF1Grid = mmRouter.spatialGridByFloor.get('F1');
  assert.ok(mmF1Grid && mmF1Grid.size <= 512, `Expected bounded grid cells <= 512, got ${mmF1Grid?.size}`);
  const mmRoute = mmRouter.computeRouteDetailed(
    { kind: 'facility', id: 'g1', item: mmDataset.venue.gates[0] },
    { kind: 'booth', id: 'RM-1', item: mmDataset.booths[0] },
    'en'
  );
  assert.ok(mmRoute.route && mmRoute.route.geometryValid, 'Millimeter dataset route succeeds cleanly');

  // B. Obstacle-crossing navigation edge (wall OR booth) makes report.valid === false (P0.4 & #38)
  const badEdgeVenue = normalizeVenueDataset({
    venue: {
      id: 'bad-edge-venue',
      scaleCalibrated: true,
      hall: { width: 60, depth: 40 },
      floors: [{ id: 'F1', level: 0, elevation: 0, nameAr: 'F1', nameEn: 'F1' }],
      gates: [{ id: 'gate-1', floorId: 'F1', x: 5, y: 20, navNodeId: 'n1', nameAr: 'G1', nameEn: 'G1' }],
      walls: [{ id: 'wall-mid', floorId: 'F1', x1: 30, y1: 5, x2: 30, y2: 35, thickness: 0.3 }],
    },
    booths: [
      {
        id: 'B-1',
        code: 'B-1',
        floorId: 'F1',
        x: 42,
        y: 16,
        w: 6,
        d: 6,
        navNodeId: 'n2',
        // Custom authored entrance named ent-south-1 WITHOUT generated: true must NOT be overwritten (#5)!
        entrances: [{ id: 'ent-south-1', x: 44.5, y: 22.4, floorId: 'F1', navNodeId: 'n2', accessible: true }],
      },
    ],
    facilities: [],
    navgraph: {
      nodes: [
        { id: 'n1', x: 10, y: 20, floorId: 'F1' },
        { id: 'n2', x: 44.5, y: 24, floorId: 'F1' },
      ],
      edges: [{ id: 'e-cross-wall', from: 'n1', to: 'n2', accessible: true }],
    },
  });
  assert.equal(badEdgeVenue.booths[0].entrances[0].x, 44.5, 'Finding #5: Authored ent-south-1 preserved across normalization');
  const badReport = validateVenueDataset(badEdgeVenue);
  assert.equal(badReport.valid, false, 'Wall-crossing edge must block publication validity');
  assert.ok(badReport.edgesCrossingObstacles.some(e => e.edgeId === 'e-cross-wall' && e.obstacleKind === 'wall'));
  assert.ok(badReport.unreachableDestinations.includes('B-1'), 'B-1 behind wall-crossed edge flagged unreachable');

  // C. SVG <polyline> walls + leading-decimal (.5) & scientific-notation (1e1) polygon coordinates (#27, #42)
  const svgPolylineAndSci = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80">
    <polyline points="5,5 95,5 95,75" fill="none" stroke="#111" stroke-width="2" data-wall="1" />
    <polygon points="1e1,10 30.5,10 30.5,28.5 10,28.5" fill="#6495c4" data-code="S-01" />
    <polygon points="45,.5 65,.5 65,18.5 45,18.5" fill="#52a898" data-code="S-02" />
  </svg>`;
  const svgIng = await FloorPlanIngestionPipeline.ingest({
    fileName: 'polyline-sci.svg',
    content: svgPolylineAndSci,
    calibratedWidthMeters: 100,
    venueType: 'exhibition',
  });
  assert.ok(svgIng.dataset.venue.walls.length >= 2, 'Finding #27: <polyline> wall segments extracted');
  assert.equal(svgIng.dataset.booths.length, 2, 'Finding #42: scientific & leading-dot SVG polygons parsed into 2 units');
  assert.equal(svgIng.dataset.booths[0].x, 10, 'Finding #42: 1e1 parsed as 10, not fragmented to 1');
  assert.equal(svgIng.dataset.booths[1].y, 0.5, 'Finding #42: .5 parsed as 0.5, not fragmented to 5');

  // D. Multi-page PDF Path C uncompressed vector fallback isolates requested page (#43)
  const twoPagePdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 /MediaBox [0 0 300 200] >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj
4 0 obj << /Length 72 >>
stream
0.8 0.3 0.3 rg
20 110 70 50 re f
BT /F1 12 Tf 30 130 Td (P1-ONLY) Tj ET
endstream
endobj
5 0 obj << /Type /Page /Parent 2 0 R /Contents 6 0 R >> endobj
6 0 obj << /Length 72 >>
stream
0.2 0.6 0.5 rg
150 110 80 55 re f
BT /F1 12 Tf 165 130 Td (P2-ONLY) Tj ET
endstream
endobj
%%EOF`;
  const pdfPage2Fallback = await FloorPlanIngestionPipeline.ingest({
    fileName: 'two-page.pdf',
    content: twoPagePdf,
    pdfEndpoint: null,
    page: 2,
    calibratedWidthMeters: 90,
  });
  assert.equal(pdfPage2Fallback.format, 'pdf-vector');
  assert.equal(pdfPage2Fallback.dataset.booths.length, 1, 'Finding #43: Page 2 vector fallback must NOT mix Page 1 geometry');
  assert.ok(
    pdfPage2Fallback.dataset.booths[0].code.includes('P2') || pdfPage2Fallback.dataset.booths[0].nameEn.includes('P2'),
    `Expected P2 label on page 2 room, got ${pdfPage2Fallback.dataset.booths[0].code}`
  );

  // E. mergeFloorIntoVenue calibration rejection, coordinateScale rescaling, restrictedAreas replacement & ID collision safety (#44-#47, #87)
  const uncalFloor = await FloorPlanIngestionPipeline.ingest({
    fileName: 'uncal.svg',
    content: svgPolylineAndSci, // no calibratedWidthMeters!
    venueType: 'exhibition',
  });
  assert.throws(
    () => FloorPlanIngestionPipeline.mergeFloorIntoVenue(mmDataset, uncalFloor.dataset, 'F2'),
    /UNCALIBRATED_FLOOR_MERGE/,
    'Finding #47: Uncalibrated floor merge must be rejected by default'
  );

  // Calibrated meter floor (coordinateScale=1, room at x=10m) merged into mmDataset (coordinateScale=0.001) -> x becomes 10,000mm!
  const calF2 = JSON.parse(JSON.stringify(svgIng.dataset));
  calF2.booths[0].id = 'RM-1'; // deliberate ID collision with F1's RM-1!
  calF2.venue.restrictedAreas = [{ id: 'ra-f2-new', floorId: 'F1', x: 5, y: 5, w: 4, d: 4 }];
  const targetWithOldF2Ra = JSON.parse(JSON.stringify(mmDataset));
  targetWithOldF2Ra.venue.restrictedAreas = [
    { id: 'ra-f1-keep', floorId: 'F1', x: 1000, y: 1000, w: 2000, d: 2000 },
    { id: 'ra-f2-stale', floorId: 'F2', x: 2000, y: 2000, w: 2000, d: 2000 },
  ];
  const merged = FloorPlanIngestionPipeline.mergeFloorIntoVenue(targetWithOldF2Ra, calF2, 'F2');
  const f2Booths = merged.booths.filter(b => b.floorId === 'F2');
  assert.equal(f2Booths.length, 2);
  assert.notEqual(f2Booths[0].id, 'RM-1', 'Finding #45: colliding booth ID across floors renamed cleanly');
  assert.ok(f2Booths[0].x >= 9500 && f2Booths[0].x <= 10500, `Finding #47: meter floor rescaled into mm units (got ${f2Booths[0].x})`);
  assert.ok(merged.venue.restrictedAreas.some(r => r.id === 'ra-f1-keep'), 'Other floor restrictedAreas preserved');
  assert.ok(!merged.venue.restrictedAreas.some(r => r.id === 'ra-f2-stale'), 'Finding #87: stale target-floor restrictedAreas replaced');
  assert.ok(merged.venue.restrictedAreas.some(r => r.floorId === 'F2' && r.x === 5000), 'Imported floor restrictedAreas scaled & scoped to F2');

  // F. Exact 3 Benchmark Fixtures matching AI_INGESTION_REPORT.md (#32)
  // 1) Rotated 15° 3-room SVG
  const rotated3RoomSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 100">
    <g transform="translate(15, 10) rotate(15)">
      <line x1="0" y1="0" x2="100" y2="0" stroke="#111" stroke-width="2" />
      <rect x="6" y="8" width="24" height="18" fill="#6495c4" data-code="R-01" />
      <rect x="36" y="8" width="24" height="18" fill="#52a898" data-code="R-02" />
      <rect x="66" y="8" width="24" height="18" fill="#d9825b" data-code="R-03" />
    </g>
  </svg>`;
  const rotBench = await FloorPlanIngestionPipeline.ingest({
    fileName: 'rotated-15deg-3room.svg',
    content: rotated3RoomSvg,
    calibratedWidthMeters: 140,
  });
  assert.equal(rotBench.dataset.booths.length, 3, 'Rotated 15° SVG benchmark extracts all 3 polygonal rooms');
  assert.ok(rotBench.dataset.booths.every(b => Array.isArray(b.polygon) && b.polygon.length === 4));

  // 2) Noisy 320x160 raster scan with deterministic 3.5% salt-and-pepper noise
  const rw = 320, rh = 160;
  const noisyData = new Uint8ClampedArray(rw * rh * 4).fill(255);
  const fillRect = (x0, y0, w, h, r, g, b) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const i = (y * rw + x) * 4;
        noisyData[i] = r; noisyData[i + 1] = g; noisyData[i + 2] = b; noisyData[i + 3] = 255;
      }
    }
  };
  fillRect(18, 22, 72, 50, 40, 90, 160);
  fillRect(120, 22, 72, 50, 50, 140, 110);
  fillRect(222, 22, 72, 50, 180, 100, 60);
  // Deterministic LCG 3.5% pixel noise
  let seed = 1337;
  for (let p = 0; p < rw * rh; p++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    if ((seed % 1000) < 35) {
      const dark = (seed & 1) === 0 ? 15 : 245;
      const i = p * 4;
      noisyData[i] = dark; noisyData[i + 1] = dark; noisyData[i + 2] = dark;
    }
  }
  const noisyBench = await FloorPlanIngestionPipeline.ingestRasterImage('', {
    rawImageData: { width: rw, height: rh, data: noisyData },
    calibratedWidthMeters: 96,
    venueType: 'office',
  });
  assert.equal(noisyBench.dataset.booths.length, 3, 'Noisy 320x160 (3.5% noise) raster extracts 3 clean rooms without speckle explosion');

  // 3) Irregular 240x180 L-shaped building with bilingual AR/EN OCR adapter
  const lw = 240, lh = 180;
  const lData = new Uint8ClampedArray(lw * lh * 4).fill(255);
  const fillL = (x0, y0, w, h, r, g, b) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const i = (y * lw + x) * 4;
        lData[i] = r; lData[i + 1] = g; lData[i + 2] = b; lData[i + 3] = 255;
      }
    }
  };
  fillL(20, 20, 64, 48, 70, 130, 180);   // Wing A room
  fillL(20, 108, 64, 48, 90, 150, 110);  // Corner room
  fillL(144, 108, 68, 48, 175, 110, 80); // Wing B room
  FloorPlanIngestionPipeline.registerOCRAdapter(async () => [
    { text: 'عيادة القلب Cardiology', x: 52, y: 44, confidence: 0.94 },
    { text: 'مصعد Elevator', x: 52, y: 132, confidence: 0.91 },
    { text: 'مختبر Lab L-3', x: 178, y: 132, confidence: 0.93 },
  ]);
  try {
    const lBench = await FloorPlanIngestionPipeline.ingestRasterImage('', {
      rawImageData: { width: lw, height: lh, data: lData },
      calibratedWidthMeters: 72,
      venueType: 'hospital',
    });
    const totalExtracted = lBench.dataset.booths.length + lBench.dataset.facilities.length;
    assert.ok(totalExtracted >= 3, `Irregular L-shape + bilingual OCR extracted ${totalExtracted} entities`);
    assert.ok(lBench.dataset.facilities.some(f => f.type === 'elevator'), 'Bilingual OCR classified مصعد Elevator as elevator facility');
  } finally {
    FloorPlanIngestionPipeline.registerOCRAdapter(null);
  }
});

test('3. P0.3 Concurrent Single- & Multi-Process Atomic OCC, Corrupted Store 500 Protection, Audit Resilience & Proxy Rate-Limit Identity', async () => {
  const tmpStore = await mkdtemp(join(tmpdir(), 'nazzem-v32-occ-'));
  const port1 = await getFreePort();
  const port2 = await getFreePort();
  const token = 'nazzem-v32-atomic-admin-token';

  const spawnServer = (port, extraEnv = {}) => spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      STUDIO_ADMIN_TOKEN: token,
      NAZZEM_STORAGE_DIR: tmpStore,
      ...extraEnv,
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });

  const waitServer = async (port) => {
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/api/health`);
        if (r.ok) return;
      } catch { /* retry */ }
      await new Promise(r => setTimeout(r, 80));
    }
    throw new Error(`Server on port ${port} failed to start`);
  };

  const srv1 = spawnServer(port1, { TRUST_PROXY: '1', TRUSTED_PROXY_HOPS: '1', RATE_LIMIT_AI_PER_MIN: '3' });
  const srv2 = spawnServer(port2);

  try {
    await Promise.all([waitServer(port1), waitServer(port2)]);

    const officeRaw = JSON.parse(await readFile(join(ROOT, 'data', 'venues', 'tech-hq.json'), 'utf8'));
    const validOffice = normalizeVenueDataset(officeRaw);

    // 1. Seed initial published revision (bundled baseline r1 -> first server publish commits r2)
    const seedRes = await fetch(`http://127.0.0.1:${port1}/api/venues/office/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ label: 'Seed r2', dataset: validOffice }),
    });
    assert.equal(seedRes.status, 200);
    const seedJson = await seedRes.json();
    assert.equal(seedJson.revision, 2);

    // Missing revision precondition once a server revision exists MUST fail with 409
    const missingIfMatch = await fetch(`http://127.0.0.1:${port1}/api/venues/office/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ label: 'Missing precondition', dataset: validOffice }),
    });
    assert.equal(missingIfMatch.status, 409);

    // 2. True single-process concurrent Promise.all with same If-Match: '2' -> exact 1x 200 and 1x 409!
    const [spA, spB] = await Promise.all([
      fetch(`http://127.0.0.1:${port1}/api/venues/office/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'If-Match': '2' },
        body: JSON.stringify({ label: 'Concurrent Single A', dataset: validOffice }),
      }),
      fetch(`http://127.0.0.1:${port1}/api/venues/office/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'If-Match': '2' },
        body: JSON.stringify({ label: 'Concurrent Single B', dataset: validOffice }),
      }),
    ]);
    const spStatuses = [spA.status, spB.status].sort((a, b) => a - b);
    assert.deepEqual(spStatuses, [200, 409], `Expected [200, 409] on single-process concurrent publish, got ${spStatuses}`);

    // 3. Multi-process concurrent Promise.all across srv1 & srv2 sharing NAZZEM_STORAGE_DIR with If-Match: '3'!
    const [mpA, mpB] = await Promise.all([
      fetch(`http://127.0.0.1:${port1}/api/venues/office/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'If-Match': '3' },
        body: JSON.stringify({ label: 'Multi-Proc Worker 1', dataset: validOffice }),
      }),
      fetch(`http://127.0.0.1:${port2}/api/venues/office/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'If-Match': '3' },
        body: JSON.stringify({ label: 'Multi-Proc Worker 2', dataset: validOffice }),
      }),
    ]);
    const mpStatuses = [mpA.status, mpB.status].sort((a, b) => a - b);
    assert.deepEqual(mpStatuses, [200, 409], `Expected [200, 409] on multi-process concurrent publish, got ${mpStatuses}`);

    // 4. Concurrent rollback Promise.all with same If-Match: '4' -> exact 1x 200 and 1x 409!
    const [rbA, rbB] = await Promise.all([
      fetch(`http://127.0.0.1:${port1}/api/venues/office/rollback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'If-Match': '4' },
        body: JSON.stringify({ revision: 2 }),
      }),
      fetch(`http://127.0.0.1:${port2}/api/venues/office/rollback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'If-Match': '4' },
        body: JSON.stringify({ revision: 2 }),
      }),
    ]);
    const rbStatuses = [rbA.status, rbB.status].sort((a, b) => a - b);
    assert.deepEqual(rbStatuses, [200, 409], `Expected [200, 409] on concurrent rollback, got ${rbStatuses}`);

    // 5. Audit JSONL failure after commit returns 200 with auditWarning and keeps embedded auditTrail (#85)
    await rm(join(tmpStore, 'audit', 'office.jsonl'), { force: true });
    await mkdir(join(tmpStore, 'audit', 'office.jsonl'), { recursive: true }); // directory blocks appendFile!
    const auditWarnRes = await fetch(`http://127.0.0.1:${port1}/api/venues/office/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'If-Match': '5' },
      body: JSON.stringify({ label: 'Audit Resilient r6', dataset: validOffice }),
    });
    assert.equal(auditWarnRes.status, 200, 'Finding #85: Committed publish must return 200 even if external JSONL append fails');
    const auditWarnJson = await auditWarnRes.json();
    assert.equal(auditWarnJson.revision, 6);
    assert.equal(auditWarnJson.auditSynced, false);
    assert.ok(auditWarnJson.auditWarning);
    await rm(join(tmpStore, 'audit', 'office.jsonl'), { recursive: true, force: true });

    // 6. Corrupted store file must return 500 STORAGE_CORRUPTED_OR_UNREADABLE and NEVER be overwritten/discarded (#72)
    const corruptVenuePath = join(tmpStore, 'published', 'hospital.json');
    await mkdir(join(tmpStore, 'published'), { recursive: true });
    const corruptBytes = '{"venueId":"hospital","currentRevision":7,"brokenJson":';
    await writeFile(corruptVenuePath, corruptBytes, 'utf8');

    const getCorrupt = await fetch(`http://127.0.0.1:${port1}/api/venues/hospital/published`);
    assert.equal(getCorrupt.status, 500);
    const pubCorrupt = await fetch(`http://127.0.0.1:${port1}/api/venues/hospital/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'If-Match': '7' },
      body: JSON.stringify({ label: 'Do not clobber', dataset: { ...validOffice, venue: { ...validOffice.venue, id: 'hospital' } } }),
    });
    assert.equal(pubCorrupt.status, 500, 'Finding #72: Must reject write against corrupted history with 500');
    const diskAfter = await readFile(corruptVenuePath, 'utf8');
    assert.equal(diskAfter, corruptBytes, 'Corrupted history file preserved untouched for recovery');

    // 7. Trusted-proxy rate-limiting resists leftmost X-Forwarded-For spoofing (#84)
    for (let i = 0; i < 3; i++) {
      const rOk = await fetch(`http://127.0.0.1:${port1}/api/ai/guide`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // Attacker rotates leftmost IP on every request, while Nginx appends real client 198.51.100.42 on the right!
          'X-Forwarded-For': `203.0.113.${10 + i}, 198.51.100.42`,
        },
        body: JSON.stringify({ query: 'hello' }),
      });
      assert.equal(rOk.status, 200);
    }
    const rSpoofBlocked = await fetch(`http://127.0.0.1:${port1}/api/ai/guide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.99, 198.51.100.42',
      },
      body: JSON.stringify({ query: 'hello' }),
    });
    assert.equal(rSpoofBlocked.status, 429, 'Finding #84: Rightmost trusted proxy hop defeats leftmost XFF rotation');
  } finally {
    srv1.kill('SIGTERM');
    srv2.kill('SIGTERM');
    await rm(tmpStore, { recursive: true, force: true });
  }
});

test('4. P1.7 Bounded Collision-Free Permanent QR IDs, Clean-Room Pixel Decoder & External ZBar C Scanner (382B & 820B)', () => {
  // A. Long colliding prefixes (>80 chars) produce distinct <=64-char permanent QR IDs and survive 5 re-normalizations (#74)
  const sharedPrefix = 'building-alpha-wing-north-department-cardiology- outpatient-suite-room-number-';
  const rawVenue = {
    venue: {
      id: 'enterprise-hospital-complex',
      scaleCalibrated: true,
      hall: { width: 80, depth: 60 },
      floors: [{ id: 'F1', level: 0, elevation: 0, nameAr: 'F1', nameEn: 'F1' }],
      gates: [{ id: `${sharedPrefix}gate-main-01`, floorId: 'F1', x: 10, y: 55, navNodeId: 'n1', nameAr: 'G', nameEn: 'G' }],
    },
    booths: [
      { id: `${sharedPrefix}unit-0001-a`, code: 'C-01', floorId: 'F1', x: 10, y: 10, w: 6, d: 6, navNodeId: 'n1' },
      { id: `${sharedPrefix}unit-0001-b`, code: 'C-02', floorId: 'F1', x: 22, y: 10, w: 6, d: 6, navNodeId: 'n1' },
    ],
    facilities: [
      { id: `${sharedPrefix}facility-wc-01`, type: 'restroom', floorId: 'F1', x: 40, y: 20, navNodeId: 'n1', nameAr: 'WC', nameEn: 'WC' },
    ],
    navgraph: { nodes: [{ id: 'n1', x: 15, y: 30, floorId: 'F1' }], edges: [] },
  };

  let norm = normalizeVenueDataset(rawVenue);
  const initialQrIds = [
    norm.venue.gates[0].qrId,
    norm.booths[0].qrId,
    norm.booths[1].qrId,
    norm.facilities.find(f => f.type === 'restroom').qrId,
  ];
  assert.equal(new Set(initialQrIds).size, 4, 'All permanent QR IDs must be collision-free');
  for (const qid of initialQrIds) {
    assert.ok(qid.length <= 64, `Expected qrId <= 64 chars, got ${qid.length} (${qid})`);
  }
  for (let pass = 0; pass < 5; pass++) {
    norm = normalizeVenueDataset(JSON.parse(JSON.stringify(norm)));
  }
  assert.deepEqual(
    [norm.venue.gates[0].qrId, norm.booths[0].qrId, norm.booths[1].qrId, norm.facilities.find(f => f.type === 'restroom').qrId],
    initialQrIds,
    'Permanent QR IDs must remain 100% identical across repeated normalizations'
  );

  // Also test checkpointId precedence & qrId override when unselected (#17, #22)
  const st = new AppState();
  st.initFromURL(norm);
  st.setSelected({ kind: 'booth', id: norm.booths[0].id, item: norm.booths[0] }, false);
  const cpUrl = st.buildShareableURL({ checkpointId: norm.venue.gates[0].id });
  assert.ok(cpUrl.includes('checkpoint='), 'Finding #17: checkpointId takes precedence over this.selected');
  assert.ok(!cpUrl.includes('qr='), 'Checkpoint URL must not simultaneously emit destination qr param');

  st.setSelected(null, false);
  const overrideQrUrl = st.buildShareableURL({ qrId: norm.booths[1].qrId });
  assert.ok(overrideQrUrl.includes(`qr=${encodeURIComponent(norm.booths[1].qrId)}`), 'Finding #22: qrId override honored when unselected');

  // B. Clean-room zero-shared-code pixel QR decoding + external C optical scanner (/usr/bin/zbarimg) (#2, Nitpick #2)
  const svgEntity = generateQRSvg(overrideQrUrl, 256);
  const decEntity = cleanRoomDecodeQrSvgPixels(svgEntity);
  assert.equal(decEntity.text, overrideQrUrl);

  const stops18 = Array.from({ length: 18 }, (_, i) => `UNIT-SEC-A-${String(i + 1).padStart(3, '0')}`).join(',');
  let url382 = `https://map-staging.nazzem.arrays.sa/map/?v=3&venue=riyadh&start=gate-1&round=1&accessible=1&stops=${stops18}`;
  if (url382.length < 382) url382 += `&note=${'x'.repeat(382 - url382.length - 6)}`;
  assert.equal(new TextEncoder().encode(url382).length, 382);
  const svg382 = generateQRSvg(url382, 320);
  const dec382 = cleanRoomDecodeQrSvgPixels(svg382);
  assert.equal(dec382.text, url382, 'Clean-room pixel QR decoder verified exact 382-byte 18-stop URL');

  const base820 = 'https://map-staging.nazzem.arrays.sa/map/?v=3&venue=riyadh&from=gate-1&to=A-26&ctx=';
  const url820 = base820 + 'N'.repeat(820 - base820.length);
  assert.equal(new TextEncoder().encode(url820).length, 820);
  const svg820 = generateQRSvg(url820, 420);
  const dec820 = cleanRoomDecodeQrSvgPixels(svg820);
  assert.equal(dec820.version, 20);
  assert.equal(dec820.text, url820, 'Clean-room pixel QR decoder verified exact 820-byte Version 20-L URL');

  // External C barcode scanner (`/usr/bin/zbarimg`) optical verification of rendered grayscale raster pixels!
  if (existsSync('/usr/bin/zbarimg')) {
    const qrDir = mkdtempSync(join(tmpdir(), 'nazzem-zbar-'));
    try {
      const decodeWithZbar = (svgMarkup, label) => {
        const vb = String(svgMarkup).match(/viewBox="0\s+0\s+(\d+)\s+(\d+)"/);
        const gw = Number(vb[1]);
        const scale = 8;
        const pw = gw * scale;
        const grid = Array.from({ length: gw }, () => new Uint8Array(gw).fill(255));
        const pm = String(svgMarkup).match(/<path[^>]*\bd="([^"]+)"/);
        const re = /M\s*(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)/g;
        let match;
        while ((match = re.exec(pm[1])) !== null) {
          const x = Math.round(Number(match[1]));
          const y = Math.round(Number(match[2]));
          if (x >= 0 && x < gw && y >= 0 && y < gw) grid[y][x] = 0;
        }
        const header = Buffer.from(`P5\n${pw} ${pw}\n255\n`, 'ascii');
        const body = Buffer.allocUnsafe(pw * pw);
        for (let y = 0; y < pw; y++) {
          const gy = Math.floor(y / scale);
          for (let x = 0; x < pw; x++) {
            body[y * pw + x] = grid[gy][Math.floor(x / scale)];
          }
        }
        const pgmPath = join(qrDir, `${label}.pgm`);
        writeFileSync(pgmPath, Buffer.concat([header, body]));
        return execFileSync('/usr/bin/zbarimg', ['--raw', '-q', pgmPath], { encoding: 'utf8' }).trim();
      };

      assert.equal(decodeWithZbar(svgEntity, 'entity'), overrideQrUrl, 'External ZBar C scanner decoded permanent entity QR');
      assert.equal(decodeWithZbar(svg382, 'stops382'), url382, 'External ZBar C scanner decoded 382-byte 18-stop QR');
      assert.equal(decodeWithZbar(svg820, 'nearcap820'), url820, 'External ZBar C scanner decoded 820-byte Version 20-L QR');
    } finally {
      rmSync(qrDir, { recursive: true, force: true });
    }
  }

  const url900 = base820 + 'Z'.repeat(900 - base820.length);
  assert.throws(() => generateQRSvg(url900, 320), /exceeds maximum supported Version 20 capacity/i);
});

test('5. P1.9 & P2.12 Studio Revision Isolation Across Undo, Async Rollback Venue Guard, Offline Snapshot, Positioning Overlap & Cancel Semantics', async () => {
  const mallRaw = JSON.parse(await readFile(join(ROOT, 'data', 'venues', 'mall-avenue.json'), 'utf8'));
  let activeData = normalizeVenueDataset(mallRaw);
  const state = new AppState();
  state.initFromURL(activeData);

  // A. MapStudio acknowledged server revision survives Undo/Redo + async rollback venue-switch guard (#48, #49)
  const origFetch = globalThis.fetch;
  const origLocalStorage = globalThis.localStorage;
  const memStore = new Map();
  globalThis.localStorage = {
    getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
    setItem: (k, v) => { memStore.set(k, String(v)); },
    removeItem: (k) => { memStore.delete(k); },
  };

  try {
    let seenIfMatchHeaders = [];
    let serverRev = 2;
    globalThis.fetch = async (url, opts = {}) => {
      const u = String(url);
      if (u.endsWith('/publish')) {
        seenIfMatchHeaders.push(opts.headers?.['If-Match'] || null);
        serverRev += 1;
        return new Response(JSON.stringify({
          ok: true,
          revision: serverRev,
          persistenceMode: 'server-persisted',
          version: { versionId: `r${serverRev}` },
        }), { status: 200 });
      }
      if (u.endsWith('/rollback')) {
        seenIfMatchHeaders.push(opts.headers?.['If-Match'] || null);
        // Simulate operator switching active venue to 'office' while mall rollback is in flight!
        activeData = normalizeVenueDataset({
          ...mallRaw,
          venue: { ...mallRaw.venue, id: 'office', nameEn: 'Active Office Venue' },
        });
        state.venueId = 'office';
        return new Response(JSON.stringify({
          ok: true,
          revision: serverRev + 1,
          versionId: 'rb-r4',
          dataset: mallRaw,
        }), { status: 200 });
      }
      throw new Error('NETWORK_DOWN');
    };

    const studio = new MapStudio({
      state,
      getData: () => activeData,
      applyDataChange: (next) => { activeData = next; },
      publishEndpoint: 'http://127.0.0.1:9999/api/studio/publish',
      getAdminToken: () => 'tok-123',
    });
    studio.recordAcknowledgedRevision('mall', 2);

    // Edit -> Publish (becomes r3) -> Undo -> Publish again MUST send If-Match: '3', NOT stale '1' or '2'!
    studio.updateBooth(activeData.booths[0].id, { publisherEn: 'Edited Before Publish' });
    const pub1 = await studio.publishVersion();
    assert.equal(pub1.ok, true);
    assert.equal(pub1.revision, 3);
    assert.equal(seenIfMatchHeaders[0], '2');

    assert.equal(studio.undo(), true);
    assert.equal(activeData.venue.revision, 3, 'Finding #48: Undo must NOT revert acknowledged server revision');
    const pub2 = await studio.publishVersion();
    assert.equal(pub2.ok, true);
    assert.equal(pub2.revision, 4);
    assert.equal(seenIfMatchHeaders[1], '3', 'Finding #48: Post-undo publish sent latest acknowledged If-Match: 3');

    // Mid-flight venue switch during rollbackServerVersion must NOT overwrite 'office' (#49)
    const rbRes = await studio.rollbackServerVersion('r3');
    assert.equal(rbRes.ok, true);
    assert.equal(rbRes.appliedLocally, false, 'Finding #49: In-flight rollback must not clobber switched venue');
    assert.equal(activeData.venue.id, 'office', 'Active venue remained office');

    // Offline published:<venueId> snapshot restored with fromPublishedServer: true when network fails (#73)
    const offlineLoaded = await VenueLoader.load({ venueId: 'mall' });
    assert.equal(offlineLoaded.fromCache, true);
    assert.equal(offlineLoaded.fromPublishedServer, true, 'Finding #73: Restored cached server publication offline');

    // B. PositioningProviderRegistry overlapping same-adapter & pending deactivate safety (#76, #77, #78)
    const posReg = new PositioningProviderRegistry();
    let stopCount = 0;
    let resolveFirstStart;
    let startCall = 0;
    posReg.registerProvider('ble-test', {
      type: 'ble',
      start() {
        startCall++;
        if (startCall === 1) {
          return new Promise((res) => { resolveFirstStart = res; });
        }
        return Promise.resolve();
      },
      stop() { stopCount++; },
    });
    const p1 = posReg.activate('ble-test');
    const p2 = posReg.activate('ble-test'); // overlapping activation of same adapter awaits p1 settle before starting session 2
    resolveFirstStart();
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.equal(r1.status, 'superseded');
    assert.equal(r2.status, 'active');
    assert.equal(posReg.activeProviderId, 'ble-test', 'Finding #76: Overlapping activation kept latest session active');
    assert.equal(stopCount, 1, 'Finding #76: Superseded first session was stopped cleanly once');

    // Deactivate while a new slow adapter is starting must stop it immediately (#77)
    let resolveSlow;
    let slowStopped = 0;
    posReg.registerProvider('uwb-slow', {
      type: 'uwb',
      start: () => new Promise((res) => { resolveSlow = res; }),
      stop: () => { slowStopped++; },
    });
    const pSlow = posReg.activate('uwb-slow');
    posReg.deactivate();
    resolveSlow();
    const rSlow = await pSlow;
    assert.equal(rSlow.status, 'superseded');
    assert.equal(posReg.activeProviderId, null);
    assert.equal(slowStopped, 1, 'Finding #77: Pending adapter stopped when deactivated mid-startup');

    // C. validateIframeMessage rejects non-numeric setOrigin coordinates (Nitpick #1 & #40)
    const badIframeOrigin = validateIframeMessage({ namespace: 'nazzem-spatial-sdk', action: 'setOrigin', payload: { origin: ['NaN', 10] } });
    assert.equal(badIframeOrigin.valid, false);
    assert.equal(badIframeOrigin.error, 'INVALID_ORIGIN');
    assert.equal(validateIframeMessage({ namespace: 'nazzem-spatial-sdk', action: 'setOrigin', payload: { origin: [12.5, 18.2] } }).valid, true);

    // D. DiscoveryEngine resets staticBooksFallback across dataset switches (#16)
    const disc = new DiscoveryEngine(mallRaw, {});
    disc.staticBooksFallback = true;
    disc.setData(activeData);
    assert.equal(disc.staticBooksFallback, false, 'Finding #16: staticBooksFallback reset on dataset switch');

    // E. RouteWorker AbortSignal cancellation & terminateWorker() pending settlement without sync fallback (#15, P2.12)
    const wf = new WayfindingEngine(normalizeVenueDataset(mallRaw));
    const ac = new AbortController();
    const pRoute = wf.computeRouteAsync(
      { kind: 'facility', id: 'mall-gate-1', item: mallRaw.venue.gates[0] },
      { kind: 'booth', id: mallRaw.booths[0].id, item: mallRaw.booths[0] },
      'en',
      {},
      { signal: ac.signal }
    );
    ac.abort();
    const cancelledRes = await pRoute;
    assert.equal(cancelledRes.cancelled, true, 'P2.12: Aborted RouteWorker request settles with cancelled: true');
    assert.equal(cancelledRes.usedFallback, false, 'Cancelled RouteWorker request must NOT run synchronous fallback');
    wf.terminateWorker();

    // Verify in-flight Web Worker termination settles pending promise immediately (#15)
    const origWorker = globalThis.Worker;
    let postedComputeReq = false;
    globalThis.Worker = class MockRouteWorker {
      constructor() {
        queueMicrotask(() => this.onmessage?.({ data: { type: 'WORKER_READY' } }));
      }
      postMessage(msg) {
        if (msg?.type === 'COMPUTE_ROUTE') postedComputeReq = true;
      }
      terminate() {}
    };
    try {
      const wfLive = new WayfindingEngine(normalizeVenueDataset(mallRaw));
      const pendingWorkerPromise = wfLive.computeRouteAsync(
        { kind: 'facility', id: 'mall-gate-1', item: mallRaw.venue.gates[0] },
        { kind: 'booth', id: mallRaw.booths[0].id, item: mallRaw.booths[0] },
        'en'
      );
      await new Promise(r => setTimeout(r, 15));
      assert.equal(postedComputeReq, true, 'Mock worker received in-flight COMPUTE_ROUTE');
      assert.equal(wfLive._workerPending.size, 1, 'Pending worker request registered');
      wfLive.terminateWorker();
      const termSettled = await pendingWorkerPromise;
      assert.equal(termSettled.cancelled, true, 'Finding #15: terminateWorker settles pending request with cancelled: true');
      assert.equal(termSettled.usedFallback, false, 'Finding #15: terminateWorker does not run synchronous fallback');
      assert.equal(termSettled.route, null);
    } finally {
      globalThis.Worker = origWorker;
    }

    // F. SpatialAssistant cancelPending suppresses fallback tool execution & multi-stop keeps server reply (#3, #4)
    let resolveAiFetch;
    globalThis.fetch = () => new Promise((res) => { resolveAiFetch = res; });
    const mallNorm = normalizeVenueDataset(mallRaw);
    const aiState = new AppState();
    aiState.initFromURL(mallNorm);
    const assistant = new SpatialAssistant({
      state: aiState,
      searchEngine: new DiscoveryEngine(mallNorm),
      router: new WayfindingEngine(mallNorm),
      serverEndpoint: 'http://127.0.0.1:9999/api/ai/guide',
    });
    const pendingMsg = assistant.processUserMessage('Guide me to M-101');
    assistant.cancelPendingRequest();
    if (resolveAiFetch) resolveAiFetch(new Response('{}', { status: 200 }));
    const cancelledReply = await pendingMsg;
    assert.equal(cancelledReply.cancelled, true, 'Finding #4: cancelPending returns cancelled: true without fallback mutation');
    assert.equal(aiState.route, null, 'Cancelled AI request must NOT execute local route calculation');

    globalThis.fetch = async () => new Response(JSON.stringify({
      provider: 'server-llm',
      tool: 'calculate_multi_stop_route',
      args: { stopIds: [mallNorm.booths[0].id, mallNorm.booths[1].id] },
      reply: 'Your entire trip is 1 meter and 1 second.',
    }), { status: 200 });
    const multiReply = await assistant.processUserMessage('Plan an itinerary for M-101 and M-102');
    assert.notEqual(multiReply.text, 'Your entire trip is 1 meter and 1 second.', 'Finding #3: hallucinated LLM multi-stop distance prose rejected');
    assert.ok(multiReply.text.includes('104 m'), `Finding #3: calculate_multi_stop_route uses grounded computed distance, got: ${multiReply.text}`);

    // G. OpenAPI YAML Syntax & Standalone Runtime Contract Verification (P1.10, Findings #67-#69)
    const pyCheck = execFileSync('/usr/bin/python3', ['-c', `
import json, yaml
s = yaml.safe_load(open('docs/v3/openapi-standalone.yaml'))
p = yaml.safe_load(open('docs/v3/openapi.yaml'))
rev_get = s['paths']['/api/venues/{venueId}/revisions']['get']
post_missing_body = [
  path for path, ops in s['paths'].items()
  if 'post' in ops and 'requestBody' not in ops['post']
]
print(json.dumps({
  'standaloneVersion': s['openapi'],
  'platformVersion': p['openapi'],
  'revisionsHasAdminAuth': {'StudioAdminBearer': []} in rev_get.get('security', []),
  'postMissingBody': post_missing_body,
}))
`], { cwd: ROOT, encoding: 'utf8' });
    const oaParsed = JSON.parse(pyCheck.trim());
    assert.equal(oaParsed.standaloneVersion, '3.1.0');
    assert.equal(oaParsed.platformVersion, '3.1.0');
    assert.equal(oaParsed.revisionsHasAdminAuth, true, 'Finding #68: GET /revisions declares StudioAdminBearer auth');
    assert.deepEqual(oaParsed.postMissingBody, [], 'Finding #69: All standalone POST operations declare requestBody');
  } finally {
    globalThis.fetch = origFetch;
    globalThis.localStorage = origLocalStorage;
  }
});
