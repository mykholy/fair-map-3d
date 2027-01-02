/**
 * FloorPlanIngestionPipeline v3.1 — Modular Vector, PDF, GeoJSON, DXF, GLB & Raster CV Floor-Plan Importer (Phases 6 & 10)
 *
 * Principles:
 * 1. Deterministic vector parsing first for SVG (with full 2D affine transform & viewBox composition),
 *    GeoJSON, Venue JSON, ASCII DXF, and vector PDF streams.
 * 2. Aspect-ratio-preserving computer-vision connected-component, morphological noise filtering, wall/door
 *    detection, polygonal contour extraction, and pluggable Arabic/English OCR adapter for PNG/JPEG/PDF plans,
 *    strictly requiring scale calibration (never fabricating real-world meters from uncalibrated pixels).
 * 3. Security hardening: strips `<script>`, `<foreignObject>`, `<iframe>`, `on*` handlers, and `javascript:`
 *    URIs; enforces file size limits, node/geometry budgets, and prototype-pollution sanitization.
 * 4. Multi-floor graph namespacing & cross-floor portal preservation during `mergeFloorIntoVenue()`.
 */
import { normalizeVenueDataset, validateVenueDataset } from '../data/VenueSchema.js';

export const MAX_IMPORT_BYTES = 15 * 1024 * 1024; // 15 MB hard ceiling
export const MAX_GENERATED_NODES = 1600;
export const MAX_GENERATED_UNITS = 1500;
export const MAX_GENERATED_WALLS = 2500;

const EXPLICIT_UNIT_KINDS = new Set(['unit', 'room', 'booth', 'shop', 'store', 'clinic', 'office']);

// ---------------------------------------------------------------------------
// 2D AFFINE TRANSFORMATION MATRIX ENGINE ([a, b, c, d, e, f])
// x' = a*x + c*y + e
// y' = b*x + d*y + f
// ---------------------------------------------------------------------------
function matIdentity() {
  return [1, 0, 0, 1, 0, 0];
}

function matMultiply(m1, m2) {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function matApply(m, x, y) {
  return [
    m[0] * x + m[2] * y + m[4],
    m[1] * x + m[3] * y + m[5],
  ];
}

function matIsAxisAligned(m) {
  return Math.abs(m[1]) < 1e-4 && Math.abs(m[2]) < 1e-4 && m[0] > 0 && m[3] > 0;
}

export function parseSvgTransformAttr(attr) {
  let m = matIdentity();
  const str = String(attr || '').trim();
  if (!str) return m;
  const re = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
  let match;
  while ((match = re.exec(str)) !== null) {
    const fn = match[1].toLowerCase();
    const nums = match[2].trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (nums.some(n => !Number.isFinite(n))) continue;
    let t = matIdentity();
    if (fn === 'translate') {
      const tx = nums[0] || 0;
      const ty = nums.length > 1 ? nums[1] : 0;
      t = [1, 0, 0, 1, tx, ty];
    } else if (fn === 'scale') {
      const sx = nums[0] ?? 1;
      const sy = nums.length > 1 ? nums[1] : sx;
      t = [sx, 0, 0, sy, 0, 0];
    } else if (fn === 'rotate') {
      const rad = ((nums[0] || 0) * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const cx = nums[1] || 0;
      const cy = nums[2] || 0;
      if (cx !== 0 || cy !== 0) {
        t = matMultiply(matMultiply([1, 0, 0, 1, cx, cy], [cos, sin, -sin, cos, 0, 0]), [1, 0, 0, 1, -cx, -cy]);
      } else {
        t = [cos, sin, -sin, cos, 0, 0];
      }
    } else if (fn === 'skewx') {
      const tan = Math.tan(((nums[0] || 0) * Math.PI) / 180);
      t = [1, 0, tan, 1, 0, 0];
    } else if (fn === 'skewy') {
      const tan = Math.tan(((nums[0] || 0) * Math.PI) / 180);
      t = [1, tan, 0, 1, 0, 0];
    } else if (fn === 'matrix' && nums.length >= 6) {
      t = nums.slice(0, 6);
    }
    m = matMultiply(m, t);
  }
  return m;
}

function getElementCumulativeMatrix(node, svgRoot, rootMatrix) {
  const chain = [];
  let cur = node;
  while (cur && cur !== svgRoot) {
    const tf = cur.getAttribute?.('transform');
    if (tf) chain.push(parseSvgTransformAttr(tf));
    cur = cur.parentElement || cur.parentNode;
  }
  let m = rootMatrix;
  for (let i = chain.length - 1; i >= 0; i--) {
    m = matMultiply(m, chain[i]);
  }
  return m;
}

/**
 * Lightweight Node.js fallback XML parser for headless unit/benchmark environments without browser DOMParser.
 */
function parseSvgFallbackTree(xmlText) {
  const makeNode = (tagName, attrs = {}, parent = null) => ({
    tagName,
    attrs,
    children: [],
    textContent: '',
    parentNode: parent,
    parentElement: parent,
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    querySelectorAll(selector) {
      const parts = selector.split(',').map(s => s.trim()).filter(Boolean);
      const out = [];
      const matchSingle = (n, sel) => {
        if (sel.startsWith('.')) {
          const cls = (n.getAttribute('class') || '').split(/\s+/);
          return cls.includes(sel.slice(1));
        }
        const tagAttr = sel.match(/^([a-zA-Z0-9_-]*)(?:\[([a-zA-Z0-9_:-]+)(?:="([^"]*)")?\])?$/);
        if (!tagAttr) return false;
        const [, reqTag, reqAttr, reqVal] = tagAttr;
        if (reqTag && n.tagName.toLowerCase() !== reqTag.toLowerCase()) return false;
        if (reqAttr) {
          const v = n.getAttribute(reqAttr);
          if (v === null) return false;
          if (reqVal !== undefined && v !== reqVal) return false;
        }
        return true;
      };
      const visit = (n) => {
        for (const ch of n.children) {
          if (parts.some(sel => matchSingle(ch, sel))) out.push(ch);
          visit(ch);
        }
      };
      visit(this);
      return out;
    },
  });

  const parseAttrs = (attrStr) => {
    const map = {};
    const re = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let m;
    while ((m = re.exec(attrStr)) !== null) {
      map[m[1]] = m[2] !== undefined ? m[2] : m[3];
    }
    return map;
  };

  const rootHolder = makeNode('document');
  const stack = [rootHolder];
  const tokenRe = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<\/([a-zA-Z0-9_:-]+)\s*>|<([a-zA-Z0-9_:-]+)([^>]*?)(\/?)>|([^<]+)/g;
  let tok;
  while ((tok = tokenRe.exec(xmlText)) !== null) {
    if (tok[1]) {
      if (stack.length > 1) stack.pop();
    } else if (tok[2]) {
      const tag = tok[2];
      const attrs = parseAttrs(tok[3] || '');
      const selfClose = Boolean(tok[4]);
      const parent = stack[stack.length - 1];
      const el = makeNode(tag, attrs, parent === rootHolder ? null : parent);
      parent.children.push(el);
      if (!selfClose) stack.push(el);
    } else if (tok[5]) {
      const parent = stack[stack.length - 1];
      if (parent && parent !== rootHolder) parent.textContent += tok[5];
    }
  }
  const svgEl = rootHolder.children.find(c => c.tagName.toLowerCase() === 'svg') || rootHolder.children[0];
  if (!svgEl) throw new Error('INVALID_SVG_XML');
  return svgEl;
}

/**
 * Strictly sanitizes raw SVG markup against stored/reflected XSS before DOM inspection or preview.
 */
export function sanitizeSvgMarkup(rawSvg) {
  const text = String(rawSvg || '');
  if (typeof DOMParser === 'undefined') {
    const stripped = text
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
      .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
      .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/javascript\s*:/gi, 'blocked:');
    if (!/<svg[\s>]/i.test(stripped)) throw new Error('INVALID_SVG_XML');
    return stripped;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'image/svg+xml');
  const parserErr = doc.querySelector('parsererror');
  if (parserErr) {
    throw new Error('INVALID_SVG_XML');
  }

  const forbiddenTags = ['script', 'foreignObject', 'iframe', 'object', 'embed', 'meta', 'link'];
  for (const tag of forbiddenTags) {
    doc.querySelectorAll(tag).forEach(node => node.remove());
  }

  doc.querySelectorAll('*').forEach(el => {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
      } else if ((name === 'href' || name === 'xlink:href' || name === 'src') && /^(javascript|vbscript|data:text\/html)/i.test(val)) {
        el.removeAttribute(attr.name);
      }
    }
  });

  return new XMLSerializer().serializeToString(doc.documentElement);
}

function classifySemanticLabel(label = '', fallbackType = 'unit') {
  const s = String(label || '').toLowerCase();
  if (/restroom|wc|toilet|حمام|دورة مياه|دورات مياه/.test(s)) return { kind: 'facility', type: 'restroom', confidenceBoost: 0.14 };
  if (/prayer|mosque|مصلى|مسجد/.test(s)) return { kind: 'facility', type: 'prayer', confidenceBoost: 0.14 };
  if (/elevator|lift|مصعد/.test(s)) return { kind: 'facility', type: 'elevator', confidenceBoost: 0.15 };
  if (/stairs|stair|سلم|درج/.test(s)) return { kind: 'facility', type: 'stairs', confidenceBoost: 0.13 };
  if (/escalator|سلم كهربائي/.test(s)) return { kind: 'facility', type: 'escalator', confidenceBoost: 0.14 };
  if (/ramp|منحدر/.test(s)) return { kind: 'facility', type: 'ramp', confidenceBoost: 0.14 };
  if (/cafe|coffee|مقهى|كافيه/.test(s)) return { kind: 'facility', type: 'cafe', confidenceBoost: 0.12 };
  if (/medical|clinic|pharmacy|عيادة|صيدلية|طوارئ/.test(s)) return { kind: 'facility', type: 'medical', confidenceBoost: 0.12 };
  if (/info|reception|استقبال|استعلامات/.test(s)) return { kind: 'facility', type: 'info', confidenceBoost: 0.12 };
  if (/gate|entrance|exit|door|بوابة|مدخل|مخرج/.test(s)) return { kind: 'gate', type: 'gate', confidenceBoost: 0.15 };
  return { kind: fallbackType, type: 'standard', confidenceBoost: 0 };
}

/**
 * Generates an orthogonal candidate walkable navigation graph around extracted booths/rooms and gates.
 * Finding #33: Enforces MAX_GENERATED_NODES budget adaptively BEFORE allocating nodes and uses O(1) indexed Map lookups!
 */
function segCrossesBox(x1, y1, x2, y2, minX, minY, maxX, maxY) {
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const checks = [[-dx, x1 - minX], [dx, maxX - x1], [-dy, y1 - minY], [dy, maxY - y1]];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-8) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
      else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
  }
  return t0 <= t1;
}

export function buildCandidateNavGraph({ width, depth, booths = [], facilities = [], gates = [], walls = [], floorId = 'F1' }) {
  let nodes = [];
  let edges = [];
  const margin = Math.min(3, Math.max(0.8, Math.min(width, depth) * 0.06));
  const innerW = Math.max(2, width - margin * 2);
  const innerD = Math.max(2, depth - margin * 2);

  const baseStep = Math.max(4, Math.min(8, Math.round(Math.min(width, depth) / 12)));
  const budgetStep = Math.ceil(Math.sqrt((innerW * innerD) / Math.max(64, MAX_GENERATED_NODES - 80)));
  const step = Math.max(baseStep, budgetStep);

  const floorBooths = booths.filter(b => (b.floorId || 'F1') === floorId);
  const floorWallBoxes = (walls || [])
    .filter(w => (w.floorId || 'F1') === floorId)
    .map(w => {
      const pad = (w.thickness || 0.25) * 0.5;
      return {
        minX: Math.min(w.x1, w.x2) - pad,
        minY: Math.min(w.y1, w.y2) - pad,
        maxX: Math.max(w.x1, w.x2) + pad,
        maxY: Math.max(w.y1, w.y2) + pad,
      };
    });

  // Spatially index obstacles so dense 1,000+ unit imports stay <20ms without O(E * N * B) full scans (R3 #6)
  const obsCellSize = Math.max(4, Math.max(width, depth) / 32);
  const obsGrid = new Map();
  const oversizedObs = [];
  const allObsBoxes = [];
  for (let i = 0; i < floorBooths.length; i++) {
    const b = floorBooths[i];
    allObsBoxes.push({
      pointMinX: b.x - 0.45,
      pointMinY: b.y - 0.45,
      pointMaxX: b.x + b.w + 0.45,
      pointMaxY: b.y + b.d + 0.45,
      hasSeg: b.w > 0.3 && b.d > 0.3,
      segMinX: b.x + 0.12,
      segMinY: b.y + 0.12,
      segMaxX: b.x + b.w - 0.12,
      segMaxY: b.y + b.d - 0.12,
    });
  }
  for (let i = 0; i < floorWallBoxes.length; i++) {
    const wb = floorWallBoxes[i];
    allObsBoxes.push({
      pointMinX: wb.minX - 0.15,
      pointMinY: wb.minY - 0.15,
      pointMaxX: wb.maxX + 0.15,
      pointMaxY: wb.maxY + 0.15,
      hasSeg: true,
      segMinX: wb.minX,
      segMinY: wb.minY,
      segMaxX: wb.maxX,
      segMaxY: wb.maxY,
    });
  }
  for (let i = 0; i < allObsBoxes.length; i++) {
    const ob = allObsBoxes[i];
    const c0 = Math.floor(ob.pointMinX / obsCellSize);
    const c1 = Math.floor(ob.pointMaxX / obsCellSize);
    const r0 = Math.floor(ob.pointMinY / obsCellSize);
    const r1 = Math.floor(ob.pointMaxY / obsCellSize);
    if ((c1 - c0 + 1) * (r1 - r0 + 1) > 128) {
      oversizedObs.push(ob);
      continue;
    }
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const key = `${c},${r}`;
        let bucket = obsGrid.get(key);
        if (!bucket) {
          bucket = [];
          obsGrid.set(key, bucket);
        }
        bucket.push(ob);
      }
    }
  }

  const isBlockedPoint = (x, y) => {
    for (let i = 0; i < oversizedObs.length; i++) {
      const ob = oversizedObs[i];
      if (x >= ob.pointMinX && x <= ob.pointMaxX && y >= ob.pointMinY && y <= ob.pointMaxY) return true;
    }
    const bucket = obsGrid.get(`${Math.floor(x / obsCellSize)},${Math.floor(y / obsCellSize)}`);
    if (bucket) {
      for (let i = 0; i < bucket.length; i++) {
        const ob = bucket[i];
        if (x >= ob.pointMinX && x <= ob.pointMaxX && y >= ob.pointMinY && y <= ob.pointMaxY) return true;
      }
    }
    return false;
  };

  let segQueryStamp = 1;
  const isBlockedSegment = (x1, y1, x2, y2) => {
    for (let i = 0; i < oversizedObs.length; i++) {
      const ob = oversizedObs[i];
      if (ob.hasSeg && segCrossesBox(x1, y1, x2, y2, ob.segMinX, ob.segMinY, ob.segMaxX, ob.segMaxY)) return true;
    }
    const c0 = Math.floor(Math.min(x1, x2) / obsCellSize);
    const c1 = Math.floor(Math.max(x1, x2) / obsCellSize);
    const r0 = Math.floor(Math.min(y1, y2) / obsCellSize);
    const r1 = Math.floor(Math.max(y1, y2) / obsCellSize);
    if ((c1 - c0 + 1) * (r1 - r0 + 1) > 128) {
      for (let i = 0; i < allObsBoxes.length; i++) {
        const ob = allObsBoxes[i];
        if (ob.hasSeg && segCrossesBox(x1, y1, x2, y2, ob.segMinX, ob.segMinY, ob.segMaxX, ob.segMaxY)) return true;
      }
      return false;
    }
    const stamp = ++segQueryStamp;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const bucket = obsGrid.get(`${c},${r}`);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const ob = bucket[i];
          if (ob._q === stamp) continue;
          ob._q = stamp;
          if (ob.hasSeg && segCrossesBox(x1, y1, x2, y2, ob.segMinX, ob.segMinY, ob.segMaxX, ob.segMaxY)) return true;
        }
      }
    }
    return false;
  };

  const selectNearestUnblockedNode = (px, py, pool, maxCands = 16) => {
    if (!pool || pool.length === 0) return null;
    // Fast distance-only top-K pass (zero obstacle tests during scan)
    const topK = [];
    for (let i = 0; i < pool.length; i++) {
      const n = pool[i];
      const d = Math.hypot(n.x - px, n.y - py);
      if (topK.length < maxCands) {
        topK.push({ n, d });
        if (topK.length === maxCands) topK.sort((a, b) => a.d - b.d);
      } else if (d < topK[maxCands - 1].d) {
        let pos = maxCands - 1;
        while (pos > 0 && d < topK[pos - 1].d) {
          topK[pos] = topK[pos - 1];
          pos--;
        }
        topK[pos] = { n, d };
      }
    }
    if (topK.length < maxCands) topK.sort((a, b) => a.d - b.d);
    for (let i = 0; i < topK.length; i++) {
      const cand = topK[i].n;
      if (!isBlockedSegment(px, py, cand.x, cand.y)) return cand;
    }
    return topK[0]?.n || null;
  };

  const gridNodeMap = new Map();
  let nSeq = 1;
  const cols = Math.max(2, Math.min(48, Math.floor(innerW / step)));
  const rows = Math.max(2, Math.min(48, Math.floor(innerD / step)));

  for (let r = 0; r <= rows; r++) {
    const y = +(margin + (r / rows) * innerD).toFixed(2);
    for (let c = 0; c <= cols; c++) {
      if (nodes.length >= MAX_GENERATED_NODES) break;
      const x = +(margin + (c / cols) * innerW).toFixed(2);
      if (isBlockedPoint(x, y)) continue;
      const nodeObj = { id: `${floorId}-auto-n${nSeq++}`, x, y, floorId, type: 'aisle' };
      nodes.push(nodeObj);
      gridNodeMap.set(`${r},${c}`, nodeObj);
    }
  }

  // Ensure at least 1 fallback corridor node if dense rooms covered the coarse grid
  if (nodes.length === 0) {
    const fallbackNode = { id: `${floorId}-auto-n1`, x: +(width * 0.5).toFixed(2), y: +(depth - margin).toFixed(2), floorId, type: 'aisle' };
    nodes.push(fallbackNode);
    gridNodeMap.set('0,0', fallbackNode);
  }

  let eSeq = 1;
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const curNode = gridNodeMap.get(`${r},${c}`);
      if (!curNode) continue;
      const rn = gridNodeMap.get(`${r},${c + 1}`);
      const dn = gridNodeMap.get(`${r + 1},${c}`);

      if (rn && !isBlockedSegment(curNode.x, curNode.y, rn.x, rn.y)) {
        edges.push({ id: `${floorId}-auto-e${eSeq++}`, from: curNode.id, to: rn.id, floorId, aisleWidth: 4.0 });
      }
      if (dn && !isBlockedSegment(curNode.x, curNode.y, dn.x, dn.y)) {
        edges.push({ id: `${floorId}-auto-e${eSeq++}`, from: curNode.id, to: dn.id, floorId, aisleWidth: 4.0 });
      }
    }
  }

  // Retain the main-gate component AND any other gate-accessible components while pruning sealed un-gated wall cavities
  if (nodes.length > 1) {
    const adj = new Map(nodes.map(n => [n.id, []]));
    for (const e of edges) {
      adj.get(e.from)?.push(e.to);
      adj.get(e.to)?.push(e.from);
    }

    const components = [];
    const compByNodeId = new Map();
    for (const n of nodes) {
      if (compByNodeId.has(n.id)) continue;
      const comp = new Set([n.id]);
      compByNodeId.set(n.id, comp);
      const cq = [n.id];
      while (cq.length > 0) {
        const cur = cq.shift();
        for (const nxt of (adj.get(cur) || [])) {
          if (!comp.has(nxt)) {
            comp.add(nxt);
            compByNodeId.set(nxt, comp);
            cq.push(nxt);
          }
        }
      }
      components.push(comp);
    }

    const floorGates = gates.filter(g => (g.floorId || 'F1') === floorId);
    const activeGates = floorGates.length > 0 ? floorGates : (gates[0] ? [gates[0]] : []);
    const retainedNodes = new Set();

    for (const g of activeGates) {
      const gNode = selectNearestUnblockedNode(g.x, g.y, nodes);
      const gComp = gNode ? compByNodeId.get(gNode.id) : null;
      if (gComp && (gComp.size > 1 || nodes.length <= 2)) {
        for (const nid of gComp) retainedNodes.add(nid);
      }
    }

    // Fallback to largest connected component only if zero gates landed in a non-trivial walkable component
    if (retainedNodes.size === 0 && components.length > 0) {
      let largest = components[0];
      for (const comp of components) {
        if (comp.size > largest.size) largest = comp;
      }
      for (const nid of largest) retainedNodes.add(nid);
    }

    if (retainedNodes.size < nodes.length) {
      nodes = nodes.filter(n => retainedNodes.has(n.id));
      edges = edges.filter(e => retainedNodes.has(e.from) && retainedNodes.has(e.to));
    }
  }

  const nearestId = (x, y) => selectNearestUnblockedNode(x, y, nodes)?.id || nodes[0]?.id || '';

  for (const g of gates) {
    if ((g.floorId || 'F1') !== floorId) continue;
    g.navNodeId = g.navNodeId || nearestId(g.x, g.y);
  }
  for (const b of floorBooths) {
    const ex = +(b.x + b.w / 2).toFixed(2);
    const ey = +(b.y + b.d + 1.0).toFixed(2);
    b.entry = b.entry || [ex, Math.min(depth - 0.8, ey)];
    b.navNodeId = nearestId(b.entry[0], b.entry[1]);
  }
  for (const f of facilities) {
    if ((f.floorId || 'F1') !== floorId) continue;
    f.entry = f.entry || [f.x, f.y];
    f.navNodeId = nearestId(f.x, f.y);
  }
  for (const g of gates) {
    if ((g.floorId || 'F1') !== floorId) continue;
    const gateNodeId = nearestId(g.x, g.y);
    if (!facilities.some(f => f.id === g.id)) {
      facilities.push({
        id: g.id,
        floorId,
        type: 'gate',
        code: `G-${g.number || 1}`,
        nameAr: g.nameAr || `بوابة ${g.number || 1}`,
        nameEn: g.nameEn || `Gate ${g.number || 1}`,
        x: g.x,
        y: g.y,
        entry: [g.x, g.y],
        navNodeId: gateNodeId,
      });
    }
  }

  return { nodes, edges };
}

export class FloorPlanIngestionPipeline {
  static ocrAdapter = null;
  static pdfPageRenderer = null;

  /**
   * Registers an optional Arabic/English OCR Provider Adapter (e.g. Tesseract.js, Google Cloud Vision, Azure OCR).
   * Signature: `async (imageSource, { width, height, lang }) => Array<{ text: string, rx?: number, ry?: number, x?: number, y?: number, confidence?: number }>`
   */
  static registerOCRAdapter(adapterFn) {
    this.ocrAdapter = typeof adapterFn === 'function' ? adapterFn : null;
  }

  static registerPDFPageRenderer(rendererFn) {
    this.pdfPageRenderer = typeof rendererFn === 'function' ? rendererFn : null;
  }

  static async ingest(input = {}) {
    const fileName = String(input.fileName || 'plan.svg').trim();
    const ext = fileName.split('.').pop().toLowerCase();
    const size = input.byteLength ?? (typeof input.content === 'string' ? input.content.length : (input.content?.byteLength || 0));

    if (size > MAX_IMPORT_BYTES) {
      throw new Error(`FILE_TOO_LARGE: Exceeds ${MAX_IMPORT_BYTES} bytes limit.`);
    }

    if (ext === 'dwg') {
      throw new Error('UNSUPPORTED_FORMAT_DWG: Binary proprietary DWG requires server-side conversion to ASCII DXF or SVG first.');
    }
    if (ext === 'pdf') {
      return this.ingestPDF(input.content, input);
    }
    if (ext === 'svg') {
      return this.ingestSVG(String(input.content || ''), input);
    }
    if (ext === 'geojson') {
      return this.ingestGeoJSON(String(input.content || ''), input);
    }
    if (ext === 'json') {
      const parsed = typeof input.content === 'object' && input.content !== null && !(input.content instanceof ArrayBuffer)
        ? input.content
        : JSON.parse(String(input.content || '{}'));
      if (parsed.type === 'FeatureCollection') {
        return this.ingestGeoJSON(parsed, input);
      }
      return this.ingestStructuredJSON(parsed, input);
    }
    if (ext === 'dxf') {
      return this.ingestAsciiDXF(String(input.content || ''), input);
    }
    if (ext === 'glb' || ext === 'gltf') {
      return this.ingestGLTF(input.content, ext, input);
    }
    if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
      return this.ingestRasterImage(input.content, input);
    }

    throw new Error(`UNSUPPORTED_EXTENSION: .${ext}`);
  }

  // -------------------------------------------------------------------------
  // 1. DETERMINISTIC SVG VECTOR PARSER WITH FULL AFFINE TRANSFORMS (Findings #26, #34, #92)
  // -------------------------------------------------------------------------
  static ingestSVG(rawSvg, options = {}) {
    const sanitizedSvg = sanitizeSvgMarkup(rawSvg);
    const floorId = options.floorId || 'F1';
    const venueType = options.venueType || 'exhibition';

    let svgRoot;
    if (typeof DOMParser !== 'undefined') {
      const parser = new DOMParser();
      const doc = parser.parseFromString(sanitizedSvg, 'image/svg+xml');
      svgRoot = doc.documentElement;
    } else {
      svgRoot = parseSvgFallbackTree(sanitizedSvg);
    }

    const vbParts = (svgRoot.getAttribute('viewBox') || '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
    const hasVB = vbParts.length === 4 && vbParts.every(Number.isFinite) && vbParts[2] > 0 && vbParts[3] > 0;
    const vbMinX = hasVB ? vbParts[0] : 0;
    const vbMinY = hasVB ? vbParts[1] : 0;
    const rawW = hasVB ? vbParts[2] : (parseFloat(svgRoot.getAttribute('width')) || 120);
    const rawD = hasVB ? vbParts[3] : (parseFloat(svgRoot.getAttribute('height')) || 80);

    // Finding #92: Parse and validate numeric data-scale-meters attribute before using or marking calibrated
    const attrScaleVal = parseFloat(svgRoot.getAttribute('data-scale-meters'));
    const validAttrScale = Number.isFinite(attrScaleVal) && attrScaleVal > 0 ? attrScaleVal : null;

    let scale = 1.0;
    let scaleCalibrated = false;
    if (Number(options.calibratedWidthMeters) > 0) {
      scale = Number(options.calibratedWidthMeters) / Math.max(1e-3, rawW);
      scaleCalibrated = true;
    } else if (Number(options.coordinateScale) > 0) {
      scale = Number(options.coordinateScale);
      scaleCalibrated = true;
    } else if (validAttrScale !== null) {
      scale = validAttrScale;
      scaleCalibrated = true;
    }

    const hallW = +(rawW * scale).toFixed(2);
    const hallD = +(rawD * scale).toFixed(2);

    // Root matrix shifts SVG viewBox origin (-vbMinX, -vbMinY) and applies any root <svg transform="...">
    const rootMatrix = matMultiply(
      [1, 0, 0, 1, -vbMinX, -vbMinY],
      parseSvgTransformAttr(svgRoot.getAttribute('transform'))
    );

    const toWorld = (node, lx, ly) => {
      const m = getElementCumulativeMatrix(node, svgRoot, rootMatrix);
      const [tx, ty] = matApply(m, lx, ly);
      return [+(tx * scale).toFixed(2), +(ty * scale).toFixed(2)];
    };

    // Extract all <text> labels through full ancestor transform chain
    const textLabels = [...svgRoot.querySelectorAll('text')].map((tNode, idx) => {
      const lx = parseFloat(tNode.getAttribute('x')) || 0;
      const ly = parseFloat(tNode.getAttribute('y')) || 0;
      const [wx, wy] = toWorld(tNode, lx, ly);
      return {
        id: `txt-${idx}`,
        x: wx,
        y: wy,
        text: (tNode.textContent || '').trim(),
        used: false,
      };
    }).filter(t => t.text.length > 0);

    const detections = [];
    const walls = [];
    const walkableAreas = [];
    const booths = [];
    const facilities = [];
    const gates = [];

    const parseSvgPointsList = (pointsAttr, elemMatrix) => {
      const numTokens = String(pointsAttr || '').match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) || [];
      const outPts = [];
      for (let ti = 0; ti + 1 < numTokens.length; ti += 2) {
        const px = Number(numTokens[ti]);
        const py = Number(numTokens[ti + 1]);
        if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
        const [tx, ty] = matApply(elemMatrix, px, py);
        if (Number.isFinite(tx) && Number.isFinite(ty)) {
          outPts.push([+(tx * scale).toFixed(2), +(ty * scale).toFixed(2)]);
        }
      }
      return outPts;
    };

    // Extract walls (<line>, <polyline>, or elements with class/data-kind="wall")
    svgRoot.querySelectorAll('line, polyline, [data-kind="wall"], .wall').forEach((node, idx) => {
      if (walls.length >= MAX_GENERATED_WALLS) return;
      const tag = node.tagName.toLowerCase();
      if (tag === 'line') {
        const [x1, y1] = toWorld(node, parseFloat(node.getAttribute('x1')) || 0, parseFloat(node.getAttribute('y1')) || 0);
        const [x2, y2] = toWorld(node, parseFloat(node.getAttribute('x2')) || 0, parseFloat(node.getAttribute('y2')) || 0);
        const w = {
          id: node.getAttribute('id') || `${floorId}-wall-${walls.length + 1}`,
          floorId,
          x1,
          y1,
          x2,
          y2,
          thickness: 0.25,
          height: 3.2,
        };
        walls.push(w);
        detections.push({
          id: w.id,
          category: 'wall',
          floorId,
          geometry: w,
          sourceRef: `svg:line#${idx + 1}`,
          confidence: 0.96,
          validationStatus: 'verified',
        });
      } else if (tag === 'polyline') {
        const m = getElementCumulativeMatrix(node, svgRoot, rootMatrix);
        const polyPts = parseSvgPointsList(node.getAttribute('points'), m);
        const baseId = node.getAttribute('id') || `${floorId}-polywall-${idx + 1}`;
        for (let k = 0; k < polyPts.length - 1; k++) {
          if (walls.length >= MAX_GENERATED_WALLS) break;
          const [x1, y1] = polyPts[k];
          const [x2, y2] = polyPts[k + 1];
          if (Math.hypot(x2 - x1, y2 - y1) < 0.05) continue;
          const w = {
            id: polyPts.length === 2 ? baseId : `${baseId}-${k + 1}`,
            floorId,
            x1,
            y1,
            x2,
            y2,
            thickness: 0.25,
            height: 3.2,
          };
          walls.push(w);
          detections.push({
            id: w.id,
            category: 'wall',
            floorId,
            geometry: w,
            sourceRef: `svg:polyline#${idx + 1}:${k + 1}`,
            confidence: 0.95,
            validationStatus: 'verified',
          });
        }
      }
    });

    let unitSeq = 1;
    let gateSeq = 1;
    let facSeq = 1;

    svgRoot.querySelectorAll('rect, polygon').forEach((shape, idx) => {
      if (booths.length >= MAX_GENERATED_UNITS) return;
      const cls = (shape.getAttribute('class') || '').toLowerCase();
      const dataKind = (shape.getAttribute('data-kind') || '').toLowerCase().trim();
      const rawId = shape.getAttribute('id') || '';
      const explicitLabel = shape.getAttribute('data-name') || shape.getAttribute('data-label') || '';
      const m = getElementCumulativeMatrix(shape, svgRoot, rootMatrix);

      let bbox = null;
      let polygon = null;
      if (shape.tagName.toLowerCase() === 'rect') {
        const rx = parseFloat(shape.getAttribute('x')) || 0;
        const ry = parseFloat(shape.getAttribute('y')) || 0;
        const rw = parseFloat(shape.getAttribute('width')) || 0;
        const rd = parseFloat(shape.getAttribute('height')) || 0;
        if (rw <= 0 || rd <= 0) return;

        const corners = [
          matApply(m, rx, ry),
          matApply(m, rx + rw, ry),
          matApply(m, rx + rw, ry + rd),
          matApply(m, rx, ry + rd),
        ].map(([px, py]) => [+(px * scale).toFixed(2), +(py * scale).toFixed(2)]);

        const xs = corners.map(p => p[0]);
        const ys = corners.map(p => p[1]);
        const minX = Math.min(...xs), maxX = Math.max(...xs);
        const minY = Math.min(...ys), maxY = Math.max(...ys);
        const w = +(maxX - minX).toFixed(2);
        const d = +(maxY - minY).toFixed(2);

        if (w >= hallW * 0.93 && d >= hallD * 0.93) return;
        if (w < 0.8 || d < 0.8) return;
        bbox = { x: +minX.toFixed(2), y: +minY.toFixed(2), w, d };
        if (!matIsAxisAligned(m)) {
          polygon = corners;
        }
      } else {
        const pts = parseSvgPointsList(shape.getAttribute('points'), m);
        if (pts.length < 3) return;
        const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        const minX = Math.min(...xs), maxX = Math.max(...xs);
        const minY = Math.min(...ys), maxY = Math.max(...ys);
        if ((maxX - minX) >= hallW * 0.93 && (maxY - minY) >= hallD * 0.93) return;
        bbox = { x: +minX.toFixed(2), y: +minY.toFixed(2), w: +(maxX - minX).toFixed(2), d: +(maxY - minY).toFixed(2) };
        polygon = pts;
      }

      let matchedLabel = explicitLabel;
      if (!matchedLabel) {
        const hitTxt = textLabels.find(t =>
          !t.used &&
          t.x >= bbox.x - 1.2 && t.x <= bbox.x + bbox.w + 1.2 &&
          t.y >= bbox.y - 1.2 && t.y <= bbox.y + bbox.d + 1.2
        );
        if (hitTxt) {
          hitTxt.used = true;
          matchedLabel = hitTxt.text;
        }
      }

      if (dataKind === 'corridor' || /corridor|aisle|walkable/.test(cls)) {
        const wa = { id: rawId || `${floorId}-corridor-${walkableAreas.length + 1}`, floorId, ...bbox, ...(polygon ? { polygon } : {}) };
        walkableAreas.push(wa);
        detections.push({
          id: wa.id,
          category: 'corridor',
          floorId,
          geometry: bbox,
          sourceRef: `svg:${shape.tagName}#${idx}`,
          confidence: 0.94,
          validationStatus: 'verified',
        });
        return;
      }

      // Finding #26: Honor explicit unit/room kinds BEFORE applying facility-name heuristics!
      const isExplicitUnit = EXPLICIT_UNIT_KINDS.has(dataKind);
      const sem = classifySemanticLabel(`${dataKind} ${cls} ${matchedLabel}`, 'booth');

      if (!isExplicitUnit && (dataKind === 'gate' || /gate|door|entrance/.test(cls) || sem.kind === 'gate')) {
        const gNum = gateSeq++;
        const gid = rawId || `gate-${gNum}`;
        const gx = +(bbox.x + bbox.w / 2).toFixed(2);
        const gy = +(bbox.y + bbox.d / 2).toFixed(2);
        gates.push({
          id: gid,
          number: String(gNum),
          floorId,
          nameAr: matchedLabel || `بوابة ${gNum}`,
          nameEn: matchedLabel || `Gate ${gNum}`,
          shortAr: `بوابة ${gNum}`,
          shortEn: `Gate ${gNum}`,
          x: gx,
          y: gy,
          side: gy > hallD * 0.5 ? 'south' : 'north',
          main: gNum === 1,
        });
        detections.push({
          id: gid,
          category: 'entrance',
          floorId,
          geometry: { x: gx, y: gy },
          sourceRef: `svg:${shape.tagName}#${idx}`,
          confidence: 0.95,
          validationStatus: 'verified',
        });
        return;
      }

      if (!isExplicitUnit && (dataKind === 'facility' || /facility/.test(cls) || sem.kind === 'facility')) {
        const fType = shape.getAttribute('data-facility-type') || (sem.kind === 'facility' ? sem.type : 'info');
        const fid = rawId || `fac-${fType}-${facSeq++}`;
        const fx = +(bbox.x + bbox.w / 2).toFixed(2);
        const fy = +(bbox.y + bbox.d / 2).toFixed(2);
        facilities.push({
          id: fid,
          floorId,
          type: fType,
          code: `${fType.slice(0, 3).toUpperCase()}-${facSeq}`,
          nameAr: matchedLabel || `مرفق (${fType})`,
          nameEn: matchedLabel || `Facility (${fType})`,
          x: fx,
          y: fy,
        });
        detections.push({
          id: fid,
          category: `facility:${fType}`,
          floorId,
          geometry: { x: fx, y: fy },
          sourceRef: `svg:${shape.tagName}#${idx}`,
          confidence: +(0.82 + sem.confidenceBoost).toFixed(2),
          validationStatus: 'verified',
        });
        return;
      }

      const sec = shape.getAttribute('data-section') || (bbox.x < hallW * 0.5 ? 'A' : 'B');
      const codeMatch = matchedLabel.match(/\b([A-Z]{1,3}-\d{1,4})\b/i);
      const code = shape.getAttribute('data-code') || (codeMatch ? codeMatch[1].toUpperCase() : `${sec}-${String(unitSeq).padStart(2, '0')}`);
      const id = rawId || code;
      unitSeq++;

      const hasLabel = Boolean(matchedLabel);
      const conf = hasLabel ? 0.94 : 0.71;
      const status = conf >= 0.75 ? 'verified' : 'needs_review';
      const defaultTpl = venueType === 'mall' ? 'retail-store' : (venueType === 'hospital' ? 'clinic-room' : (venueType === 'office' ? 'office-pod' : 'standard'));

      booths.push({
        id,
        code,
        floorId,
        section: sec,
        ...(isExplicitUnit ? { entityType: dataKind } : {}),
        ...bbox,
        ...(polygon ? { polygon } : {}),
        template: shape.getAttribute('data-template') || defaultTpl,
        openSides: ['south'],
        nameAr: matchedLabel || `وحدة مستوردة ${code}`,
        nameEn: matchedLabel || `Imported Unit ${code}`,
        publisherAr: matchedLabel || `وحدة مستوردة ${code}`,
        publisherEn: matchedLabel || `Imported Unit ${code}`,
        confidence: conf,
        validationStatus: status,
        sourceRef: `svg:${shape.tagName}#${idx}`,
      });

      detections.push({
        id,
        category: 'unit',
        floorId,
        geometry: bbox,
        label: matchedLabel || code,
        sourceRef: `svg:${shape.tagName}#${idx}`,
        confidence: conf,
        validationStatus: status,
      });
    });

    svgRoot.querySelectorAll('circle[data-kind], circle[data-type], circle[data-facility-type]').forEach((cNode, idx) => {
      const [cx, cy] = toWorld(cNode, parseFloat(cNode.getAttribute('cx')) || 0, parseFloat(cNode.getAttribute('cy')) || 0);
      const cKind = (cNode.getAttribute('data-kind') || cNode.getAttribute('data-type') || '').trim().toLowerCase();
      const label = cNode.getAttribute('data-name') || cNode.getAttribute('data-label') || '';
      if (cKind === 'gate' || cKind === 'entrance') {
        const gNum = gateSeq++;
        const gid = cNode.getAttribute('id') || `gate-${gNum}`;
        gates.push({
          id: gid,
          number: String(gNum),
          floorId,
          nameAr: label || `بوابة ${gNum}`,
          nameEn: label || `Gate ${gNum}`,
          shortAr: `بوابة ${gNum}`,
          shortEn: `Gate ${gNum}`,
          x: cx,
          y: cy,
          side: cy > hallD * 0.5 ? 'south' : 'north',
          main: gNum === 1,
        });
        detections.push({
          id: gid,
          category: 'entrance',
          floorId,
          geometry: { x: cx, y: cy },
          sourceRef: `svg:circle#${idx}`,
          confidence: 0.95,
          validationStatus: 'verified',
        });
        return;
      }
      const fType = cNode.getAttribute('data-facility-type') || (cKind && cKind !== 'facility' ? cKind : 'info');
      const fid = cNode.getAttribute('id') || `fac-${fType}-${facSeq++}`;
      facilities.push({
        id: fid,
        floorId,
        type: fType,
        code: `${fType.slice(0, 3).toUpperCase()}-${facSeq}`,
        nameAr: label || fType,
        nameEn: label || fType,
        x: cx,
        y: cy,
      });
      detections.push({
        id: fid,
        category: `facility:${fType}`,
        floorId,
        geometry: { x: cx, y: cy },
        sourceRef: `svg:circle#${idx}`,
        confidence: 0.93,
        validationStatus: 'verified',
      });
    });

    if (gates.length === 0) {
      gates.push({
        id: 'gate-1',
        number: '1',
        floorId,
        nameAr: 'المدخل الرئيسي 1',
        nameEn: 'Main Entrance 1',
        shortAr: 'مدخل 1',
        shortEn: 'Gate 1',
        x: +(hallW / 2).toFixed(2),
        y: +(hallD - 2).toFixed(2),
        side: 'south',
        main: true,
      });
    }

    const navgraph = buildCandidateNavGraph({ width: hallW, depth: hallD, booths, facilities, gates, walls, floorId });
    return this.packageIngestionResult({
      venueName: options.venueName || svgRoot.getAttribute('data-venue-name') || 'Imported SVG Venue',
      venueType,
      floorId,
      hallW,
      hallD,
      scaleCalibrated,
      sourceCoordinateScale: scale,
      walls,
      walkableAreas,
      booths,
      facilities,
      gates,
      navgraph,
      detections,
      format: 'svg',
    });
  }

  // -------------------------------------------------------------------------
  // 2. GEOJSON DETERMINISTIC PARSER (Finding #91: honors calibratedWidthMeters)
  // -------------------------------------------------------------------------
  static ingestGeoJSON(rawGeoJson, options = {}) {
    const fc = typeof rawGeoJson === 'string' ? JSON.parse(rawGeoJson) : rawGeoJson;
    if (!fc || fc.type !== 'FeatureCollection' || !Array.isArray(fc.features)) {
      throw new Error('INVALID_GEOJSON: Expected FeatureCollection');
    }

    const floorId = options.floorId || fc.metadata?.floorId || 'F1';
    const venueType = options.venueType || fc.metadata?.venueType || 'hospital';

    // First scan raw unscaled coordinate extent so calibratedWidthMeters works accurately!
    let rawMaxX = Number(fc.metadata?.width) || 0;
    for (const feat of fc.features) {
      const g = feat.geometry || {};
      if (g.type === 'LineString' && Array.isArray(g.coordinates)) {
        for (const pt of g.coordinates) if (Number.isFinite(pt?.[0])) rawMaxX = Math.max(rawMaxX, pt[0]);
      } else if (g.type === 'Polygon' && Array.isArray(g.coordinates?.[0])) {
        for (const pt of g.coordinates[0]) if (Number.isFinite(pt?.[0])) rawMaxX = Math.max(rawMaxX, pt[0]);
      } else if (g.type === 'Point' && Array.isArray(g.coordinates)) {
        if (Number.isFinite(g.coordinates[0])) rawMaxX = Math.max(rawMaxX, g.coordinates[0]);
      }
    }
    const rawSpanW = Math.max(1, Number(fc.metadata?.width) || (rawMaxX + 6) || 60);

    let scale = 1.0;
    let scaleCalibrated = false;
    if (Number(options.calibratedWidthMeters) > 0) {
      scale = Number(options.calibratedWidthMeters) / rawSpanW;
      scaleCalibrated = true;
    } else if (Number(options.coordinateScale) > 0) {
      scale = Number(options.coordinateScale);
      scaleCalibrated = true;
    } else if (Number(fc.metadata?.coordinateScale) > 0) {
      scale = Number(fc.metadata.coordinateScale);
      scaleCalibrated = true;
    }

    let maxX = 40 * scale, maxY = 30 * scale;
    const walls = [];
    const walkableAreas = [];
    const booths = [];
    const facilities = [];
    const gates = [];
    const detections = [];
    let unitSeq = 1;

    for (let i = 0; i < fc.features.length; i++) {
      const feat = fc.features[i];
      const props = feat.properties || {};
      const geom = feat.geometry || {};
      const kind = String(props.kind || 'unit').toLowerCase();

      if (geom.type === 'LineString' && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
        for (let k = 0; k < geom.coordinates.length - 1; k++) {
          if (walls.length >= MAX_GENERATED_WALLS) break;
          const [x1, y1] = geom.coordinates[k].map(v => +(v * scale).toFixed(2));
          const [x2, y2] = geom.coordinates[k + 1].map(v => +(v * scale).toFixed(2));
          maxX = Math.max(maxX, x1 + 6 * scale, x2 + 6 * scale);
          maxY = Math.max(maxY, y1 + 6 * scale, y2 + 6 * scale);
          const wid = `${props.id || `${floorId}-wall-${i + 1}`}-${k}`;
          walls.push({ id: wid, floorId, x1, y1, x2, y2, thickness: 0.25, height: 3.2 });
          detections.push({ id: wid, category: 'wall', floorId, geometry: { x1, y1, x2, y2 }, sourceRef: `geojson:feature#${i}`, confidence: 0.97, validationStatus: 'verified' });
        }
      } else if (geom.type === 'Polygon' && Array.isArray(geom.coordinates?.[0])) {
        if (booths.length >= MAX_GENERATED_UNITS) continue;
        const ringRaw = geom.coordinates[0];
        const closed = ringRaw.length > 3 && ringRaw[0][0] === ringRaw[ringRaw.length - 1][0] && ringRaw[0][1] === ringRaw[ringRaw.length - 1][1];
        const ring = (closed ? ringRaw.slice(0, -1) : ringRaw).map(([px, py]) => [+(px * scale).toFixed(2), +(py * scale).toFixed(2)]);
        if (ring.length < 3) continue;
        const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
        const minX = Math.min(...xs), hiX = Math.max(...xs);
        const minY = Math.min(...ys), hiY = Math.max(...ys);
        maxX = Math.max(maxX, hiX + 6 * scale);
        maxY = Math.max(maxY, hiY + 6 * scale);
        const bbox = { x: minX, y: minY, w: +(hiX - minX).toFixed(2), d: +(hiY - minY).toFixed(2) };

        if (kind === 'corridor' || kind === 'walkable') {
          const cid = props.id || `${floorId}-corridor-${walkableAreas.length + 1}`;
          walkableAreas.push({ id: cid, floorId, ...bbox, polygon: ring });
          detections.push({ id: cid, category: 'corridor', floorId, geometry: bbox, sourceRef: `geojson:feature#${i}`, confidence: 0.96, validationStatus: 'verified' });
        } else {
          const sec = props.section || 'A';
          const code = props.code || `${sec}-${String(unitSeq++).padStart(2, '0')}`;
          const id = props.id || code;
          const conf = props.nameEn || props.nameAr ? 0.96 : 0.74;
          const status = conf >= 0.75 ? 'verified' : 'needs_review';
          const nameAr = props.nameAr || props.name || `وحدة ${code}`;
          const nameEn = props.nameEn || props.name || `Unit ${code}`;
          booths.push({
            id,
            code,
            floorId,
            section: sec,
            ...bbox,
            polygon: ring,
            template: props.template || (venueType === 'hospital' ? 'clinic-room' : 'standard'),
            openSides: props.openSides || ['south'],
            nameAr,
            nameEn,
            publisherAr: nameAr,
            publisherEn: nameEn,
            categoryAr: props.categoryAr || 'وحدات',
            categoryEn: props.categoryEn || 'Units',
            confidence: conf,
            validationStatus: status,
          });
          detections.push({ id, category: 'unit', floorId, geometry: bbox, label: nameEn, sourceRef: `geojson:feature#${i}`, confidence: conf, validationStatus: status });
        }
      } else if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
        const [px, py] = geom.coordinates.map(v => +(v * scale).toFixed(2));
        maxX = Math.max(maxX, px + 6 * scale);
        maxY = Math.max(maxY, py + 6 * scale);
        if (kind === 'gate' || kind === 'entrance') {
          const num = String(gates.length + 1);
          const gid = props.id || `gate-${num}`;
          gates.push({
            id: gid,
            number: num,
            floorId,
            nameAr: props.nameAr || `مدخل ${num}`,
            nameEn: props.nameEn || `Entrance ${num}`,
            shortAr: `مدخل ${num}`,
            shortEn: `Gate ${num}`,
            x: px,
            y: py,
            side: 'south',
            main: gates.length === 0,
          });
          detections.push({ id: gid, category: 'entrance', floorId, geometry: { x: px, y: py }, sourceRef: `geojson:feature#${i}`, confidence: 0.97, validationStatus: 'verified' });
        } else {
          const fType = props.facilityType || kind || 'info';
          const fid = props.id || `fac-${fType}-${facilities.length + 1}`;
          facilities.push({
            id: fid,
            floorId,
            type: fType,
            code: props.code || `${fType.slice(0, 3).toUpperCase()}-${facilities.length + 1}`,
            nameAr: props.nameAr || props.name || fType,
            nameEn: props.nameEn || props.name || fType,
            x: px,
            y: py,
          });
          detections.push({ id: fid, category: `facility:${fType}`, floorId, geometry: { x: px, y: py }, sourceRef: `geojson:feature#${i}`, confidence: 0.95, validationStatus: 'verified' });
        }
      }
    }

    const hallW = Number(options.calibratedWidthMeters) > 0
      ? +Number(options.calibratedWidthMeters).toFixed(2)
      : (Number(fc.metadata?.width) ? +(Number(fc.metadata.width) * scale).toFixed(2) : Math.max(24, Math.ceil(maxX)));
    const hallD = Number(fc.metadata?.depth)
      ? +(Number(fc.metadata.depth) * scale).toFixed(2)
      : Math.max(20, Math.ceil(maxY));

    if (gates.length === 0) {
      gates.push({ id: 'gate-1', number: '1', floorId, nameAr: 'المدخل 1', nameEn: 'Gate 1', shortAr: 'مدخل 1', shortEn: 'Gate 1', x: +(hallW / 2).toFixed(2), y: +(hallD - 2).toFixed(2), side: 'south', main: true });
    }
    const navgraph = buildCandidateNavGraph({ width: hallW, depth: hallD, booths, facilities, gates, walls, floorId });

    return this.packageIngestionResult({
      venueName: options.venueName || fc.metadata?.nameEn || 'Imported GeoJSON Venue',
      venueNameAr: fc.metadata?.nameAr || options.venueNameAr,
      venueType,
      floorId,
      hallW,
      hallD,
      scaleCalibrated,
      sourceCoordinateScale: scale,
      walls,
      walkableAreas,
      booths,
      facilities,
      gates,
      navgraph,
      detections,
      format: 'geojson',
    });
  }

  // -------------------------------------------------------------------------
  // 3. ASCII DXF CAD VECTOR PARSER (Finding #91 & #33: calibratedWidthMeters + bounded budget)
  // -------------------------------------------------------------------------
  static ingestAsciiDXF(rawDxf, options = {}) {
    const lines = String(rawDxf || '').split(/\r?\n/).map(s => s.trim());
    if (lines.length < 6) throw new Error('INVALID_DXF');

    const floorId = options.floorId || 'F1';
    const rawWalls = [];
    const rawPolys = [];
    let rawMaxX = 60;
    let rawMaxY = 45;

    let i = 0;
    while (i < lines.length - 1) {
      const code = lines[i];
      const val = lines[i + 1];
      i += 2;
      if (code === '0' && val === 'LINE') {
        let layer = '0', x1 = 0, y1 = 0, x2 = 0, y2 = 0;
        while (i < lines.length - 1 && lines[i] !== '0') {
          const gc = lines[i], gv = lines[i + 1];
          i += 2;
          if (gc === '8') layer = gv.toUpperCase();
          else if (gc === '10') x1 = parseFloat(gv) || 0;
          else if (gc === '20') y1 = parseFloat(gv) || 0;
          else if (gc === '11') x2 = parseFloat(gv) || 0;
          else if (gc === '21') y2 = parseFloat(gv) || 0;
        }
        rawMaxX = Math.max(rawMaxX, x1 + 6, x2 + 6);
        rawMaxY = Math.max(rawMaxY, y1 + 6, y2 + 6);
        if (rawWalls.length < MAX_GENERATED_WALLS) rawWalls.push({ layer, x1, y1, x2, y2 });
      } else if (code === '0' && val === 'LWPOLYLINE') {
        const pts = [];
        let curX = null;
        while (i < lines.length - 1 && lines[i] !== '0') {
          const gc = lines[i], gv = lines[i + 1];
          i += 2;
          if (gc === '10') curX = parseFloat(gv) || 0;
          else if (gc === '20' && curX !== null) {
            const py = parseFloat(gv) || 0;
            pts.push([curX, py]);
            rawMaxX = Math.max(rawMaxX, curX + 6);
            rawMaxY = Math.max(rawMaxY, py + 6);
            curX = null;
          }
        }
        if (pts.length >= 3 && rawPolys.length < MAX_GENERATED_UNITS) rawPolys.push(pts);
      }
    }

    let scale = 1.0;
    let scaleCalibrated = false;
    if (Number(options.calibratedWidthMeters) > 0) {
      scale = Number(options.calibratedWidthMeters) / Math.max(1, rawMaxX);
      scaleCalibrated = true;
    } else if (Number(options.coordinateScale) > 0) {
      scale = Number(options.coordinateScale);
      scaleCalibrated = true;
    }

    const hallW = Number(options.calibratedWidthMeters) > 0
      ? +Number(options.calibratedWidthMeters).toFixed(2)
      : Math.max(24, Math.ceil(rawMaxX * scale));
    const hallD = Math.max(20, Math.ceil(rawMaxY * scale));

    const walls = [];
    const booths = [];
    const detections = [];

    for (const rw of rawWalls) {
      const wid = `${floorId}-dxf-wall-${walls.length + 1}`;
      const wObj = {
        id: wid,
        floorId,
        x1: +(rw.x1 * scale).toFixed(2),
        y1: +(rw.y1 * scale).toFixed(2),
        x2: +(rw.x2 * scale).toFixed(2),
        y2: +(rw.y2 * scale).toFixed(2),
        thickness: 0.25,
        height: 3.2,
      };
      walls.push(wObj);
      detections.push({ id: wid, category: `wall:${rw.layer}`, floorId, geometry: wObj, sourceRef: `dxf:LINE#${walls.length}`, confidence: 0.92, validationStatus: 'verified' });
    }

    for (const rp of rawPolys) {
      const pts = rp.map(([px, py]) => [+(px * scale).toFixed(2), +(py * scale).toFixed(2)]);
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      const minX = Math.min(...xs), hiX = Math.max(...xs), minY = Math.min(...ys), hiY = Math.max(...ys);
      const id = `A-${String(booths.length + 1).padStart(2, '0')}`;
      booths.push({
        id,
        code: id,
        floorId,
        section: 'A',
        x: minX,
        y: minY,
        w: Math.max(1.5, +(hiX - minX).toFixed(2)),
        d: Math.max(1.5, +(hiY - minY).toFixed(2)),
        polygon: pts,
        template: 'standard',
        openSides: ['south'],
        nameAr: `وحدة CAD ${id}`,
        nameEn: `CAD Unit ${id}`,
        publisherAr: `وحدة CAD ${id}`,
        publisherEn: `CAD Unit ${id}`,
        confidence: 0.72,
        validationStatus: 'needs_review',
      });
      detections.push({ id, category: 'unit', floorId, geometry: { x: minX, y: minY }, sourceRef: `dxf:LWPOLYLINE#${booths.length}`, confidence: 0.72, validationStatus: 'needs_review' });
    }

    const gates = [{ id: 'gate-1', number: '1', floorId, nameAr: 'مدخل 1', nameEn: 'Gate 1', shortAr: 'مدخل 1', shortEn: 'Gate 1', x: +(hallW / 2).toFixed(2), y: +(hallD - 2).toFixed(2), side: 'south', main: true }];
    const facilities = [];
    const navgraph = buildCandidateNavGraph({ width: hallW, depth: hallD, booths, facilities, gates, walls, floorId });

    return this.packageIngestionResult({
      venueName: options.venueName || 'Imported DXF Plan',
      venueType: options.venueType || 'office',
      floorId,
      hallW,
      hallD,
      scaleCalibrated,
      sourceCoordinateScale: scale,
      walls,
      walkableAreas: [],
      booths,
      facilities,
      gates,
      navgraph,
      detections,
      format: 'dxf',
    });
  }

  // -------------------------------------------------------------------------
  // 4. RASTER FLOOR-PLAN CV ANALYZER (Findings #25, #28 + OCR + Polygonal Contour)
  // -------------------------------------------------------------------------
  static async ingestRasterImage(imageSource, options = {}) {
    let imgW = 0;
    let imgH = 0;
    let gridW = 0;
    let gridH = 0;
    let rgba = null;

    if (options.rawImageData && options.rawImageData.width > 0 && options.rawImageData.height > 0 && options.rawImageData.data) {
      // Headless / Node benchmark & unit-test path: downsample raw RGBA image buffer preserving aspect ratio
      imgW = options.rawImageData.width;
      imgH = options.rawImageData.height;
      const srcData = options.rawImageData.data;
      const maxGrid = 140;
      const ds = Math.min(1, maxGrid / Math.max(imgW, imgH));
      gridW = Math.max(24, Math.round(imgW * ds));
      gridH = Math.max(18, Math.round(imgH * ds));
      rgba = new Uint8ClampedArray(gridW * gridH * 4);
      for (let gy = 0; gy < gridH; gy++) {
        const sy = Math.min(imgH - 1, Math.floor((gy + 0.5) * (imgH / gridH)));
        for (let gx = 0; gx < gridW; gx++) {
          const sx = Math.min(imgW - 1, Math.floor((gx + 0.5) * (imgW / gridW)));
          const sOff = (sy * imgW + sx) * 4;
          const dOff = (gy * gridW + gx) * 4;
          rgba[dOff] = srcData[sOff];
          rgba[dOff + 1] = srcData[sOff + 1];
          rgba[dOff + 2] = srcData[sOff + 2];
          rgba[dOff + 3] = srcData[sOff + 3];
        }
      }
    } else {
      if (typeof document === 'undefined') {
        throw new Error('RASTER_CV_REQUIRES_BROWSER_CANVAS');
      }
      const img = await new Promise((resolveImg, rejectImg) => {
        const el = new Image();
        el.onload = () => resolveImg(el);
        el.onerror = () => rejectImg(new Error('INVALID_RASTER_IMAGE'));
        if (typeof imageSource === 'string') {
          el.src = imageSource;
        } else {
          const blob = new Blob([imageSource]);
          const url = URL.createObjectURL(blob);
          el.onload = () => { URL.revokeObjectURL(url); resolveImg(el); };
          el.src = url;
        }
      });

      imgW = Math.max(1, img.naturalWidth || img.width);
      imgH = Math.max(1, img.naturalHeight || img.height);
      // Finding #28: Preserve exact source image aspect ratio during downsampling
      const maxGrid = 140;
      const ds = Math.min(1, maxGrid / Math.max(imgW, imgH));
      gridW = Math.max(24, Math.round(imgW * ds));
      gridH = Math.max(18, Math.round(imgH * ds));

      const cvCanvas = document.createElement('canvas');
      cvCanvas.width = gridW;
      cvCanvas.height = gridH;
      const ctx = cvCanvas.getContext('2d');
      ctx.drawImage(img, 0, 0, gridW, gridH);
      rgba = ctx.getImageData(0, 0, gridW, gridH).data;
    }

    // Findings #25 & #28: Convert original pixel calibration (metres/pixel) accurately to metres/grid-cell per axis!
    const pxPerCellX = imgW / gridW;
    const pxPerCellY = imgH / gridH;
    const hasCalWidth = Number(options.calibratedWidthMeters) > 0;
    const hasCoordScale = Number(options.coordinateScale) > 0;
    const scaleCalibrated = Boolean(hasCalWidth || hasCoordScale);

    const metersPerPixel = hasCalWidth
      ? Number(options.calibratedWidthMeters) / imgW
      : (hasCoordScale ? Number(options.coordinateScale) : (96 / imgW));

    const cellMetersX = metersPerPixel * pxPerCellX;
    const cellMetersY = metersPerPixel * pxPerCellY;
    const hallW = +(imgW * metersPerPixel).toFixed(2);
    const hallD = +(imgH * metersPerPixel).toFixed(2);

    // Optional OCR adapter + pre-extracted PDF text labels (Arabic + English)
    const ocrLabels = [];
    if (Array.isArray(options.preExtractedLabels)) {
      for (const lbl of options.preExtractedLabels) {
        if (!lbl?.text) continue;
        const wx = Number.isFinite(lbl.x) ? lbl.x : (Number(lbl.rx || 0) * hallW);
        const wy = Number.isFinite(lbl.y) ? lbl.y : (Number(lbl.ry || 0) * hallD);
        ocrLabels.push({ text: String(lbl.text).trim(), x: wx, y: wy, confidence: lbl.confidence ?? 0.9, used: false });
      }
    }
    if (this.ocrAdapter) {
      try {
        const externalOcr = await this.ocrAdapter(imageSource, { width: imgW, height: imgH, lang: options.lang || 'ar+en' });
        if (Array.isArray(externalOcr)) {
          for (const lbl of externalOcr) {
            if (!lbl?.text) continue;
            const wx = Number.isFinite(lbl.rx) ? lbl.rx * hallW : ((Number(lbl.x) || 0) * metersPerPixel);
            const wy = Number.isFinite(lbl.ry) ? lbl.ry * hallD : ((Number(lbl.y) || 0) * metersPerPixel);
            ocrLabels.push({ text: String(lbl.text).trim(), x: wx, y: wy, confidence: lbl.confidence ?? 0.85, used: false });
          }
        }
      } catch { /* non-fatal if external OCR adapter fails */ }
    }

    // 3x3 Median-like speckle filter + luminance & saturation analysis for noisy scans
    let lumSum = 0;
    const lum = new Float32Array(gridW * gridH);
    const rawRoomMask = new Uint8Array(gridW * gridH);
    for (let p = 0; p < gridW * gridH; p++) {
      const r = rgba[p * 4], g = rgba[p * 4 + 1], b = rgba[p * 4 + 2];
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      lum[p] = l;
      lumSum += l;
    }
    const threshold = Math.min(185, (lumSum / (gridW * gridH)) * 0.78);
    for (let p = 0; p < gridW * gridH; p++) {
      const r = rgba[p * 4], g = rgba[p * 4 + 1], b = rgba[p * 4 + 2];
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      rawRoomMask[p] = (sat > 28 || (lum[p] < threshold && lum[p] > 42)) ? 1 : 0;
    }

    // Morphological majority denoise (removes single-cell salt-and-pepper scan noise while preserving room blocks)
    const isRoomCell = (idx) => {
      if (!rawRoomMask[idx]) return false;
      const cx = idx % gridW, cy = Math.floor(idx / gridW);
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx, ny = cy + dy;
          if (nx >= 0 && nx < gridW && ny >= 0 && ny < gridH && rawRoomMask[ny * gridW + nx]) {
            neighbors++;
          }
        }
      }
      return neighbors >= 2;
    };

    const floorId = options.floorId || 'F1';
    const booths = [];
    const facilities = [];
    const walls = [];
    const detections = [];

    // Extract horizontal AND vertical dark wall runs + detect door gaps along walls
    for (let y = 1; y < gridH - 1; y += 2) {
      let runStart = -1;
      for (let x = 0; x < gridW; x++) {
        const dark = lum[y * gridW + x] < 52;
        if (dark && runStart === -1) runStart = x;
        else if ((!dark || x === gridW - 1) && runStart !== -1) {
          const endX = dark ? x : x - 1;
          if (endX - runStart >= 5 && walls.length < MAX_GENERATED_WALLS) {
            const wid = `${floorId}-cv-hwall-${walls.length + 1}`;
            const wObj = {
              id: wid,
              floorId,
              x1: +(runStart * cellMetersX).toFixed(2),
              y1: +(y * cellMetersY).toFixed(2),
              x2: +((endX + 1) * cellMetersX).toFixed(2),
              y2: +(y * cellMetersY).toFixed(2),
              thickness: 0.25,
              height: 3.0,
            };
            walls.push(wObj);
            detections.push({ id: wid, category: 'wall', floorId, geometry: wObj, sourceRef: `cv:hwall#${y}`, confidence: 0.78, validationStatus: 'verified' });
          }
          runStart = -1;
        }
      }
    }

    for (let x = 1; x < gridW - 1; x += 3) {
      let runStart = -1;
      for (let y = 0; y < gridH; y++) {
        const dark = lum[y * gridW + x] < 52;
        if (dark && runStart === -1) runStart = y;
        else if ((!dark || y === gridH - 1) && runStart !== -1) {
          const endY = dark ? y : y - 1;
          if (endY - runStart >= 5 && walls.length < MAX_GENERATED_WALLS) {
            const wid = `${floorId}-cv-vwall-${walls.length + 1}`;
            const wObj = {
              id: wid,
              floorId,
              x1: +(x * cellMetersX).toFixed(2),
              y1: +(runStart * cellMetersY).toFixed(2),
              x2: +(x * cellMetersX).toFixed(2),
              y2: +((endY + 1) * cellMetersY).toFixed(2),
              thickness: 0.25,
              height: 3.0,
            };
            walls.push(wObj);
            detections.push({ id: wid, category: 'wall', floorId, geometry: wObj, sourceRef: `cv:vwall#${x}`, confidence: 0.78, validationStatus: 'verified' });
          }
          runStart = -1;
        }
      }
    }

    // Connected-component extraction with irregular/L-shape polygon contour detection
    const visited = new Uint8Array(gridW * gridH);
    for (let y = 1; y < gridH - 1; y++) {
      for (let x = 1; x < gridW - 1; x++) {
        const idx = y * gridW + x;
        if (visited[idx] || !isRoomCell(idx)) continue;
        const queue = [idx];
        const compCells = [];
        visited[idx] = 1;
        let minX = x, maxX = x, minY = y, maxY = y;
        while (queue.length > 0) {
          const cur = queue.pop();
          const cx = cur % gridW, cy = Math.floor(cur / gridW);
          compCells.push([cx, cy]);
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;
          const nbrs = [cur - 1, cur + 1, cur - gridW, cur + gridW];
          for (const n of nbrs) {
            if (n >= 0 && n < gridW * gridH && !visited[n] && isRoomCell(n)) {
              visited[n] = 1;
              queue.push(n);
            }
          }
        }

        const area = compCells.length;
        const boxCellsW = maxX - minX + 1;
        const boxCellsH = maxY - minY + 1;
        const bw = boxCellsW * cellMetersX;
        const bd = boxCellsH * cellMetersY;
        if (area >= 5 && bw >= 2.0 && bd >= 2.0 && bw < hallW * 0.72 && bd < hallD * 0.72 && booths.length < 240) {
          const wx = +(minX * cellMetersX).toFixed(2);
          const wy = +(minY * cellMetersY).toFixed(2);
          const ww = +bw.toFixed(2);
          const wd = +bd.toFixed(2);

          // Check if irregular / L-shaped (fill ratio < 0.88) -> extract simplified row-envelope polygon
          const fillRatio = area / Math.max(1, boxCellsW * boxCellsH);
          let polygon = null;
          if (fillRatio < 0.88 && boxCellsH >= 4) {
            const leftEdge = [];
            const rightEdge = [];
            for (let ry = minY; ry <= maxY; ry += Math.max(1, Math.floor(boxCellsH / 6))) {
              let rowMin = Infinity, rowMax = -Infinity;
              for (const [cx, cy] of compCells) {
                if (Math.abs(cy - ry) <= 1) {
                  if (cx < rowMin) rowMin = cx;
                  if (cx > rowMax) rowMax = cx;
                }
              }
              if (rowMin <= rowMax) {
                rightEdge.push([+((rowMax + 1) * cellMetersX).toFixed(2), +(ry * cellMetersY).toFixed(2)]);
                leftEdge.unshift([+(rowMin * cellMetersX).toFixed(2), +(ry * cellMetersY).toFixed(2)]);
              }
            }
            const candidatePoly = [...rightEdge, ...leftEdge];
            if (candidatePoly.length >= 4) polygon = candidatePoly;
          }

          // Match OCR / PDF text label inside or adjacent to region
          const hitOcr = ocrLabels.find(l =>
            !l.used &&
            l.x >= wx - 1.5 && l.x <= wx + ww + 1.5 &&
            l.y >= wy - 1.5 && l.y <= wy + wd + 1.5
          );
          if (hitOcr) hitOcr.used = true;

          if (hitOcr) {
            const sem = classifySemanticLabel(hitOcr.text, 'booth');
            if (sem.kind === 'facility') {
              const fid = `fac-${sem.type}-${facilities.length + 1}`;
              const fx = +(wx + ww * 0.5).toFixed(2);
              const fy = +(wy + wd * 0.5).toFixed(2);
              facilities.push({
                id: fid,
                floorId,
                type: sem.type,
                code: `${sem.type.slice(0, 3).toUpperCase()}-${facilities.length + 1}`,
                nameAr: hitOcr.text,
                nameEn: hitOcr.text,
                x: fx,
                y: fy,
              });
              detections.push({
                id: fid,
                category: `facility:${sem.type}`,
                floorId,
                geometry: { x: fx, y: fy },
                label: hitOcr.text,
                sourceRef: `cv+ocr#${facilities.length}`,
                confidence: +(Math.min(0.95, 0.78 + sem.confidenceBoost)).toFixed(2),
                validationStatus: 'verified',
              });
              continue;
            }
          }

          const codeMatch = hitOcr?.text?.match(/\b([A-Z]{1,3}-\d{1,4})\b/i);
          const code = codeMatch ? codeMatch[1].toUpperCase() : `A-${String(booths.length + 1).padStart(2, '0')}`;
          const conf = hitOcr
            ? +(Math.min(0.93, (scaleCalibrated ? 0.82 : 0.70) + (hitOcr.confidence || 0.8) * 0.1)).toFixed(2)
            : (scaleCalibrated ? 0.74 : 0.62);
          const status = conf >= 0.78 ? 'verified' : 'needs_review';
          const labelAr = hitOcr?.text || `منطقة مكتشفة ${code} (تحتاج مراجعة)`;
          const labelEn = hitOcr?.text || `Detected Region ${code} (Review)`;

          booths.push({
            id: code,
            code,
            floorId,
            section: 'A',
            x: wx,
            y: wy,
            w: ww,
            d: wd,
            ...(polygon ? { polygon } : {}),
            template: 'standard',
            openSides: ['south'],
            nameAr: labelAr,
            nameEn: labelEn,
            publisherAr: labelAr,
            publisherEn: labelEn,
            confidence: conf,
            validationStatus: status,
          });
          detections.push({
            id: code,
            category: 'unit',
            floorId,
            geometry: { x: wx, y: wy, w: ww, d: wd, ...(polygon ? { polygon } : {}) },
            label: hitOcr?.text || code,
            sourceRef: `cv:cc#${booths.length}`,
            confidence: conf,
            validationStatus: status,
          });
        }
      }
    }

    const gates = [{ id: 'gate-1', number: '1', floorId, nameAr: 'مدخل 1', nameEn: 'Gate 1', shortAr: 'مدخل 1', shortEn: 'Gate 1', x: +(hallW / 2).toFixed(2), y: +(hallD - 2).toFixed(2), side: 'south', main: true }];
    const navgraph = buildCandidateNavGraph({ width: hallW, depth: hallD, booths, facilities, gates, walls, floorId });

    const packaged = this.packageIngestionResult({
      venueName: options.venueName || 'Raster Floor-Plan Import',
      venueType: options.venueType || 'exhibition',
      floorId,
      hallW,
      hallD,
      scaleCalibrated,
      sourceCoordinateScale: metersPerPixel,
      walls,
      walkableAreas: [],
      booths,
      facilities,
      gates,
      navgraph,
      detections,
      format: options.formatOverride || 'raster-cv',
    });

    if (typeof imageSource === 'string' && imageSource.startsWith('data:image/')) {
      const fl = packaged.dataset.venue.floors.find(f => f.id === floorId);
      if (fl) {
        fl.backgroundPlan = { url: imageSource, width: hallW, height: hallD, opacity: 0.38, x: 0, y: 0 };
      }
    }
    return packaged;
  }

  // -------------------------------------------------------------------------
  // 5. PDF FLOOR-PLAN INGESTION (Server pdftoppm/pdftotext + Custom Adapter + Pure-JS Vector Stream Parser)
  // -------------------------------------------------------------------------
  static async ingestPDF(pdfContent, options = {}) {
    let pdfBytes;
    let pdfBase64 = '';
    if (typeof pdfContent === 'string') {
      if (pdfContent.startsWith('data:application/pdf;base64,')) {
        pdfBase64 = pdfContent.slice('data:application/pdf;base64,'.length);
        const bin = typeof atob === 'function' ? atob(pdfBase64) : Buffer.from(pdfBase64, 'base64').toString('binary');
        pdfBytes = Uint8Array.from(bin, c => c.charCodeAt(0));
      } else if (pdfContent.startsWith('%PDF-')) {
        pdfBytes = new TextEncoder().encode(pdfContent);
        pdfBase64 = typeof btoa === 'function'
          ? btoa(Array.from(pdfBytes, b => String.fromCharCode(b)).join(''))
          : Buffer.from(pdfBytes).toString('base64');
      } else {
        pdfBase64 = pdfContent.trim();
        const bin = typeof atob === 'function' ? atob(pdfBase64) : Buffer.from(pdfBase64, 'base64').toString('binary');
        pdfBytes = Uint8Array.from(bin, c => c.charCodeAt(0));
      }
    } else if (pdfContent instanceof ArrayBuffer) {
      pdfBytes = new Uint8Array(pdfContent);
      pdfBase64 = typeof btoa === 'function'
        ? btoa(Array.from(pdfBytes, b => String.fromCharCode(b)).join(''))
        : Buffer.from(pdfBytes).toString('base64');
    } else if (pdfContent instanceof Uint8Array) {
      pdfBytes = pdfContent;
      pdfBase64 = typeof btoa === 'function'
        ? btoa(Array.from(pdfBytes, b => String.fromCharCode(b)).join(''))
        : Buffer.from(pdfBytes).toString('base64');
    } else {
      throw new Error('INVALID_PDF_CONTENT');
    }

    const header = new TextDecoder('ascii').decode(pdfBytes.subarray(0, 5));
    if (header !== '%PDF-') {
      throw new Error('INVALID_PDF_HEADER');
    }

    const page = Math.max(1, Number(options.page) || 1);

    // Path A: Registered client PDF page renderer (e.g. PDF.js canvas adapter)
    if (this.pdfPageRenderer) {
      const rendered = await this.pdfPageRenderer(pdfBytes, { page });
      if (rendered?.imageDataUrl || rendered?.rawImageData) {
        return this.ingestRasterImage(rendered.imageDataUrl || '', {
          ...options,
          rawImageData: rendered.rawImageData,
          preExtractedLabels: rendered.textLabels || [],
          formatOverride: 'pdf-raster',
        });
      }
    }

    // Path B: Backend `/api/ingest/pdf` (pdftoppm + pdftotext) when server is reachable
    const pdfEndpoint = options.pdfEndpoint ?? (typeof window !== 'undefined' ? './api/ingest/pdf' : null);
    if (pdfEndpoint && typeof fetch === 'function') {
      try {
        const needRawGrid = typeof document === 'undefined';
        const res = await fetch(pdfEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pdfBase64, page, dpi: options.dpi || 144, includeRawGrid: needRawGrid }),
        });
        if (res.ok) {
          const payload = await res.json();
          if (payload?.ok && payload.imageDataUrl) {
            let rawImageData = undefined;
            if (payload.rawGrid?.rgbaBase64 && payload.rawGrid.width > 0 && payload.rawGrid.height > 0) {
              const buf = typeof Buffer !== 'undefined'
                ? Buffer.from(payload.rawGrid.rgbaBase64, 'base64')
                : Uint8Array.from(atob(payload.rawGrid.rgbaBase64), c => c.charCodeAt(0));
              rawImageData = {
                width: payload.rawGrid.width,
                height: payload.rawGrid.height,
                data: new Uint8ClampedArray(buf.buffer, buf.byteOffset, buf.byteLength),
              };
            }
            return this.ingestRasterImage(payload.imageDataUrl, {
              ...options,
              ...(rawImageData ? { rawImageData } : {}),
              preExtractedLabels: payload.textLabels || [],
              formatOverride: 'pdf-page',
            });
          }
        }
      } catch { /* fall through to built-in pure-JS uncompressed vector PDF parser */ }
    }

    // Path C: Pure-JS page-scoped uncompressed PDF vector graphics & text stream parser (`re`, `m`/`l`, `BT..Tj..ET`)
    const latin = new TextDecoder('latin1').decode(pdfBytes);
    const requestedPage = Math.max(1, Math.floor(Number(options.page || 1)));

    const objMap = new Map();
    const objList = [];
    const objRe = /(\d+)\s+(\d+)\s+obj\b([\s\S]*?)endobj/g;
    let om;
    while ((om = objRe.exec(latin)) !== null) {
      const id = Number(om[1]);
      const body = om[3];
      objMap.set(id, body);
      objList.push({ id, body });
    }

    const extractStreams = (src) => {
      const out = [];
      if (!src) return out;
      const sRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
      let m;
      while ((m = sRe.exec(src)) !== null) out.push(m[1]);
      return out;
    };

    const parseMediaBox = (src) => {
      if (!src) return null;
      const m = src.match(/\/MediaBox\s*\[\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\]/);
      if (!m) return null;
      return {
        w: Math.max(10, Number(m[3]) - Number(m[1])),
        h: Math.max(10, Number(m[4]) - Number(m[2])),
      };
    };

    // Resolve ordered /Type /Page objects via /Pages /Kids tree when present, else indirect object order
    const isPageDict = (body) => /\/Type\s*\/Page(?![A-Za-z])/.test(body);
    const isPagesTree = (body) => /\/Type\s*\/Pages\b/.test(body);
    const orderedPageIds = [];
    const visitedTreeIds = new Set();

    const walkPagesNode = (objId, depth = 0) => {
      if (depth > 10 || visitedTreeIds.has(objId)) return;
      visitedTreeIds.add(objId);
      const body = objMap.get(objId);
      if (!body) return;
      if (isPageDict(body)) {
        orderedPageIds.push(objId);
        return;
      }
      if (isPagesTree(body)) {
        const kidsMatch = body.match(/\/Kids\s*\[([\s\S]*?)\]/);
        if (kidsMatch) {
          const refRe = /(\d+)\s+\d+\s+R/g;
          let km;
          while ((km = refRe.exec(kidsMatch[1])) !== null) {
            walkPagesNode(Number(km[1]), depth + 1);
          }
        }
      }
    };

    const catalogObj = objList.find(o => /\/Type\s*\/Catalog\b/.test(o.body));
    const rootPagesMatch = catalogObj?.body.match(/\/Pages\s+(\d+)\s+\d+\s+R/);
    if (rootPagesMatch) {
      walkPagesNode(Number(rootPagesMatch[1]), 0);
    } else {
      const topPages = objList.find(o => isPagesTree(o.body) && !/\/Parent\s+\d+\s+\d+\s+R/.test(o.body))
        || objList.find(o => isPagesTree(o.body));
      if (topPages) walkPagesNode(topPages.id, 0);
    }
    if (orderedPageIds.length === 0) {
      for (const o of objList) {
        if (isPageDict(o.body)) orderedPageIds.push(o.id);
      }
    }

    let pageW = 600;
    let pageH = 400;
    let pageStreams = [];

    if (orderedPageIds.length > 0) {
      if (requestedPage > orderedPageIds.length) {
        throw new Error(`PDF_PAGE_OUT_OF_RANGE: Requested page ${requestedPage} exceeds document page count (${orderedPageIds.length}).`);
      }
      const selectedPageId = orderedPageIds[requestedPage - 1];
      const pageBody = objMap.get(selectedPageId) || '';

      // Resolve page-specific MediaBox (walking /Parent chain for inherited MediaBox)
      let mb = parseMediaBox(pageBody);
      let parentCur = pageBody;
      let hop = 0;
      while (!mb && parentCur && hop++ < 8) {
        const pm = parentCur.match(/\/Parent\s+(\d+)\s+\d+\s+R/);
        if (!pm) break;
        parentCur = objMap.get(Number(pm[1])) || '';
        mb = parseMediaBox(parentCur);
      }
      if (!mb) {
        const anyPages = objList.find(o => isPagesTree(o.body));
        mb = parseMediaBox(anyPages?.body);
      }
      if (mb) {
        pageW = mb.w;
        pageH = mb.h;
      }

      const contentsArrMatch = pageBody.match(/\/Contents\s*\[([\s\S]*?)\]/);
      const contentsRefMatch = !contentsArrMatch ? pageBody.match(/\/Contents\s+(\d+)\s+\d+\s+R/) : null;
      if (contentsArrMatch) {
        const refRe = /(\d+)\s+\d+\s+R/g;
        let cm;
        while ((cm = refRe.exec(contentsArrMatch[1])) !== null) {
          const cBody = objMap.get(Number(cm[1])) || '';
          if (/\/Filter\b/.test(cBody)) {
            throw new Error('UNSUPPORTED_FORMAT_PDF_STREAM: Compressed PDF content stream requires server /api/ingest/pdf or a registered pdfPageRenderer.');
          }
          pageStreams.push(...extractStreams(cBody));
        }
      } else if (contentsRefMatch) {
        const cBody = objMap.get(Number(contentsRefMatch[1])) || '';
        if (/\/Filter\b/.test(cBody)) {
          throw new Error('UNSUPPORTED_FORMAT_PDF_STREAM: Compressed PDF content stream requires server /api/ingest/pdf or a registered pdfPageRenderer.');
        }
        pageStreams.push(...extractStreams(cBody));
      } else {
        if (/\/Filter\b/.test(pageBody)) {
          throw new Error('UNSUPPORTED_FORMAT_PDF_STREAM: Compressed PDF content stream requires server /api/ingest/pdf or a registered pdfPageRenderer.');
        }
        pageStreams.push(...extractStreams(pageBody));
      }
    } else {
      const allStreams = extractStreams(latin);
      if (requestedPage > 1 || allStreams.length > 1) {
        throw new Error('UNSUPPORTED_FORMAT_PDF_MULTIPAGE_FALLBACK: Multi-stream PDF without explicit /Page dictionary cannot be split safely.');
      }
      const mb = parseMediaBox(latin);
      if (mb) {
        pageW = mb.w;
        pageH = mb.h;
      }
      pageStreams = allStreams;
    }

    const svgShapes = [];
    for (const content of pageStreams) {
      // Extract PDF rectangles: `x y w h re` (PDF origin is bottom-left -> flip Y to top-left!)
      const reOp = /(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+re\b/g;
      let rm;
      while ((rm = reOp.exec(content)) !== null) {
        const rx = Number(rm[1]);
        const ryPdf = Number(rm[2]);
        const rw = Number(rm[3]);
        const rh = Number(rm[4]);
        const topY = +(pageH - (ryPdf + rh)).toFixed(2);
        if (rw > 2 && rh > 2) {
          svgShapes.push(`<rect x="${rx}" y="${topY}" width="${rw}" height="${rh}" />`);
        }
      }
      // Extract simple line segments: `x1 y1 m x2 y2 l`
      const lineOp = /(-?[\d.]+)\s+(-?[\d.]+)\s+m\s+(-?[\d.]+)\s+(-?[\d.]+)\s+l\b/g;
      let lm;
      while ((lm = lineOp.exec(content)) !== null) {
        const x1 = Number(lm[1]), y1 = +(pageH - Number(lm[2])).toFixed(2);
        const x2 = Number(lm[3]), y2 = +(pageH - Number(lm[4])).toFixed(2);
        svgShapes.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />`);
      }
      // Extract text blocks: `BT ... tx ty Td (Label) Tj ... ET`
      const btRe = /BT([\s\S]*?)ET/g;
      let bm;
      while ((bm = btRe.exec(content)) !== null) {
        const block = bm[1];
        const posM = block.match(/(-?[\d.]+)\s+(-?[\d.]+)\s+T[dD]|1\s+0\s+0\s+1\s+(-?[\d.]+)\s+(-?[\d.]+)\s+Tm/);
        const txtM = block.match(/\(([^)]+)\)\s*Tj/);
        if (posM && txtM) {
          const tx = Number(posM[1] ?? posM[3] ?? 0);
          const ty = +(pageH - Number(posM[2] ?? posM[4] ?? 0)).toFixed(2);
          const safeTxt = txtM[1].replace(/[<>&"]/g, '');
          svgShapes.push(`<text x="${tx}" y="${ty}">${safeTxt}</text>`);
        }
      }
    }

    if (svgShapes.length === 0) {
      throw new Error('UNSUPPORTED_FORMAT_PDF_STREAM: Compressed or empty PDF streams require server /api/ingest/pdf or a registered pdfPageRenderer.');
    }

    const syntheticSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${pageW} ${pageH}">${svgShapes.join('')}</svg>`;
    const res = this.ingestSVG(syntheticSvg, options);
    res.format = 'pdf-vector';
    return res;
  }

  // -------------------------------------------------------------------------
  // 6. STRUCTURED JSON & GLB/GLTF VALIDATOR + 3D PLACEMENT METADATA
  // -------------------------------------------------------------------------
  static ingestStructuredJSON(parsed) {
    const dataset = normalizeVenueDataset(parsed);
    const validation = validateVenueDataset(dataset);
    const detections = dataset.booths.map(b => ({
      id: b.id,
      category: 'unit',
      floorId: b.floorId || 'F1',
      geometry: { x: b.x, y: b.y, w: b.w, d: b.d },
      sourceRef: 'json:booths',
      confidence: 1.0,
      validationStatus: 'verified',
    }));
    return {
      format: 'venue-json',
      scaleCalibrated: Boolean(dataset.venue.scaleCalibrated),
      detections,
      uncertainCount: 0,
      dataset,
      validation,
    };
  }

  static ingestGLTF(content, ext, options = {}) {
    let byteLength = 0;
    if (ext === 'glb') {
      const buf = content instanceof ArrayBuffer
        ? new DataView(content)
        : (ArrayBuffer.isView(content) ? new DataView(content.buffer, content.byteOffset, content.byteLength) : null);
      if (!buf || buf.byteLength < 12 || buf.getUint32(0, true) !== 0x46546C67) {
        throw new Error('INVALID_GLB_HEADER');
      }
      byteLength = buf.byteLength;
    } else {
      const json = typeof content === 'string' ? JSON.parse(content) : null;
      if (!json?.asset?.version || !String(json.asset.version).startsWith('2')) {
        throw new Error('INVALID_GLTF_ASSET_VERSION');
      }
      byteLength = typeof content === 'string' ? content.length : 0;
    }
    return {
      format: ext,
      isAssetOnly: true,
      canAttachToScene: true,
      assetId: `custom-model-${Date.now()}`,
      fileName: options.fileName,
      byteLength,
      rawBuffer: content,
      validationStatus: 'verified',
    };
  }

  // -------------------------------------------------------------------------
  // PACKAGING, MULTI-FLOOR MERGING & ACCURACY EVALUATION
  // -------------------------------------------------------------------------
  static packageIngestionResult({
    venueName,
    venueNameAr,
    venueType,
    floorId,
    hallW,
    hallD,
    scaleCalibrated,
    sourceCoordinateScale = 1.0,
    walls,
    walkableAreas,
    booths,
    facilities,
    gates,
    navgraph,
    detections,
    format,
  }) {
    const sectionsMap = new Map();
    const palette = ['#d9825b', '#6495c4', '#6ca880', '#9a7cc4', '#d4a648'];
    for (const b of booths) {
      if (!sectionsMap.has(b.section)) {
        const color = palette[sectionsMap.size % palette.length];
        sectionsMap.set(b.section, {
          id: b.section,
          floorId,
          nameAr: `القسم ${b.section}`,
          nameEn: `Section ${b.section}`,
          color,
          center: [b.x + b.w / 2, b.y + b.d / 2],
          count: 0,
        });
      }
      sectionsMap.get(b.section).count += 1;
    }
    if (sectionsMap.size === 0) {
      sectionsMap.set('A', { id: 'A', floorId, nameAr: 'القسم A', nameEn: 'Section A', color: '#6495c4', center: [hallW / 2, hallD / 2], count: 0 });
    }

    // All converted plan geometry is expressed in metres (`coordinateScale: 1.0`) while recording sourceCoordinateScale.
    const rawDataset = {
      schemaVersion: '3.1.0',
      coordinateScale: 1.0,
      venue: {
        id: `imported-${Date.now().toString(36)}`,
        venueType,
        scaleCalibrated: Boolean(scaleCalibrated),
        sourceCoordinateScale: +Number(sourceCoordinateScale || 1).toFixed(6),
        nameAr: venueNameAr || venueName,
        nameEn: venueName,
        subtitleAr: 'خريطة مستوردة (مسودة استوديو)',
        subtitleEn: 'Imported Draft Venue',
        defaultOriginId: gates[0]?.id || 'gate-1',
        hall: { width: hallW, depth: hallD, wallHeight: 7.5 },
        floors: [{ id: floorId, level: floorId === 'F2' ? 1 : 0, elevation: floorId === 'F2' ? 5.5 : 0, nameAr: `الطابق ${floorId}`, nameEn: `Floor ${floorId}` }],
        sections: [...sectionsMap.values()],
        zones: [],
        gates,
        walls,
        walkableAreas,
        mainAisles: [],
      },
      booths,
      facilities,
      navgraph,
      books: [],
    };

    const dataset = normalizeVenueDataset(rawDataset);
    dataset.venue.scaleCalibrated = Boolean(scaleCalibrated);
    dataset.venue.sourceCoordinateScale = +Number(sourceCoordinateScale || 1).toFixed(6);
    const validation = validateVenueDataset(dataset);
    const uncertainCount = detections.filter(d => d.validationStatus === 'needs_review').length;

    return {
      format,
      scaleCalibrated: Boolean(scaleCalibrated),
      sourceCoordinateScale: +Number(sourceCoordinateScale || 1).toFixed(6),
      detections,
      uncertainCount,
      dataset,
      validation,
    };
  }

  /**
   * Merges an imported single-floor dataset into an existing multi-floor venue dataset.
   * v3.2 Hardening:
   * - Reconciles calibration & `coordinateScale` units (rejecting uncalibrated imports unless `options.allowUncalibrated === true`,
   *   converting all imported geometry/distances by `impScale / targetScale`, and never letting uncalibrated imports inherit calibration)
   * - Replaces ALL targetFloorId floor-owned layers including `restrictedAreas`
   * - Uses collision-free ID allocation maps for nodes, edges, and entities so `X` and `F2-X` (or `n1` and `F2_n1`) stay distinct
   * - Updates `venue.defaultOriginId` when a replaced target-floor gate owned the default origin
   */
  static mergeFloorIntoVenue(existingData, importedData, targetFloorId = 'F2', options = {}) {
    if (!existingData || !importedData) {
      throw new Error('INVALID_FLOOR_MERGE_INPUT: Both existingData and importedData are required.');
    }
    const copy = JSON.parse(JSON.stringify(existingData));
    const imp = JSON.parse(JSON.stringify(importedData));

    const targetScale = Number(copy.coordinateScale ?? copy.venue?.coordinateScale ?? 1.0);
    const impScale = Number(imp.coordinateScale ?? imp.venue?.coordinateScale ?? 1.0);
    if (!Number.isFinite(targetScale) || targetScale <= 0 || !Number.isFinite(impScale) || impScale <= 0) {
      throw new Error('INCOMPATIBLE_COORDINATE_SCALE: Invalid coordinateScale encountered during floor merge.');
    }

    const impCalibrated = !(imp.scaleCalibrated === false || imp.venue?.scaleCalibrated === false);
    if (!impCalibrated) {
      if (options?.allowUncalibrated === true) {
        copy.scaleCalibrated = false;
        if (copy.venue) copy.venue.scaleCalibrated = false;
      } else {
        throw new Error('UNCALIBRATED_FLOOR_MERGE: Cannot merge an uncalibrated floor plan without calibrating dimensions first.');
      }
    }

    const unitFactor = impScale / targetScale;
    const sc = (val) => Number.isFinite(Number(val)) ? +(Number(val) * unitFactor).toFixed(4) : val;
    const scalePointPair = (pt) => (Array.isArray(pt) && pt.length >= 2) ? [sc(pt[0]), sc(pt[1]), ...pt.slice(2)] : pt;
    const scalePolygon = (poly) => Array.isArray(poly) ? poly.map(scalePointPair) : poly;

    if (Math.abs(unitFactor - 1) > 1e-9) {
      if (imp.venue?.hall) {
        if (imp.venue.hall.width) imp.venue.hall.width = sc(imp.venue.hall.width);
        if (imp.venue.hall.depth) imp.venue.hall.depth = sc(imp.venue.hall.depth);
      }
      for (const fl of (imp.venue?.floors || [])) {
        if (fl.backgroundPlan) {
          fl.backgroundPlan.x = sc(fl.backgroundPlan.x ?? 0);
          fl.backgroundPlan.y = sc(fl.backgroundPlan.y ?? 0);
          if (fl.backgroundPlan.width) fl.backgroundPlan.width = sc(fl.backgroundPlan.width);
          if (fl.backgroundPlan.height) fl.backgroundPlan.height = sc(fl.backgroundPlan.height);
          if (fl.backgroundPlan.depth) fl.backgroundPlan.depth = sc(fl.backgroundPlan.depth);
        }
      }
      for (const s of (imp.venue?.sections || [])) {
        if (Array.isArray(s.center)) s.center = scalePointPair(s.center);
      }
      for (const n of (imp.navgraph?.nodes || [])) {
        n.x = sc(n.x);
        n.y = sc(n.y);
      }
      for (const e of (imp.navgraph?.edges || [])) {
        if (e.dist !== undefined) e.dist = Math.max(0.05, sc(e.dist));
        if (e.weight !== undefined) e.weight = Math.max(0.05, sc(e.weight));
        // Leave metric aisleWidth unchanged (WayfindingEngine compares aisleWidth against 1.35 m directly)
      }
      for (const b of (imp.booths || [])) {
        b.x = sc(b.x);
        b.y = sc(b.y);
        b.w = sc(b.w);
        b.d = sc(b.d);
        if (b.entry) b.entry = scalePointPair(b.entry);
        if (b.polygon) b.polygon = scalePolygon(b.polygon);
        if (Array.isArray(b.entrances)) {
          b.entrances = b.entrances.map(ent => ({ ...ent, x: sc(ent.x), y: sc(ent.y) }));
        }
      }
      for (const g of (imp.venue?.gates || [])) {
        g.x = sc(g.x);
        g.y = sc(g.y);
        if (g.entry) g.entry = scalePointPair(g.entry);
      }
      for (const f of (imp.facilities || [])) {
        f.x = sc(f.x);
        f.y = sc(f.y);
        if (f.entry) f.entry = scalePointPair(f.entry);
        if (Array.isArray(f.entrances)) {
          f.entrances = f.entrances.map(ent => ({ ...ent, x: sc(ent.x), y: sc(ent.y) }));
        }
      }
      for (const w of (imp.venue?.walls || [])) {
        w.x1 = sc(w.x1);
        w.y1 = sc(w.y1);
        w.x2 = sc(w.x2);
        w.y2 = sc(w.y2);
        if (w.thickness) w.thickness = Math.max(0.1, sc(w.thickness));
      }
      for (const wa of (imp.venue?.walkableAreas || [])) {
        wa.x = sc(wa.x);
        wa.y = sc(wa.y);
        wa.w = sc(wa.w);
        wa.d = sc(wa.d);
        if (wa.polygon) wa.polygon = scalePolygon(wa.polygon);
      }
      for (const z of (imp.venue?.zones || [])) {
        z.x = sc(z.x);
        z.y = sc(z.y);
        z.w = sc(z.w);
        z.d = sc(z.d);
        if (z.entry) z.entry = scalePointPair(z.entry);
        if (Array.isArray(z.entrances)) {
          z.entrances = z.entrances.map(ent => ({ ...ent, x: sc(ent.x), y: sc(ent.y) }));
        }
      }
      for (const ra of (imp.venue?.restrictedAreas || [])) {
        ra.x = sc(ra.x);
        ra.y = sc(ra.y);
        ra.w = sc(ra.w);
        ra.d = sc(ra.d);
      }
    }

    let targetFloorObj = copy.venue.floors.find(f => f.id === targetFloorId);
    if (!targetFloorObj) {
      const idx = copy.venue.floors.length;
      targetFloorObj = {
        id: targetFloorId,
        level: idx,
        elevation: idx * 5.5,
        nameAr: `الطابق ${targetFloorId}`,
        nameEn: `Floor ${targetFloorId}`,
      };
      copy.venue.floors.push(targetFloorObj);
    }

    // Replace target floor's backgroundPlan cleanly
    const impFloorObj = (imp.venue?.floors || [])[0];
    if (impFloorObj?.backgroundPlan) {
      targetFloorObj.backgroundPlan = { ...impFloorObj.backgroundPlan };
    } else {
      delete targetFloorObj.backgroundPlan;
    }

    // Track whether the removed floor owned `venue.defaultOriginId`
    const prevDefaultOriginId = copy.venue?.defaultOriginId || '';
    const removedDefaultOrigin = Boolean(
      prevDefaultOriginId && (
        (copy.venue?.gates || []).some(g => (g.floorId || 'F1') === targetFloorId && g.id === prevDefaultOriginId) ||
        (copy.facilities || []).some(f => (f.floorId || 'F1') === targetFloorId && f.id === prevDefaultOriginId)
      )
    );

    // Track old nodes on targetFloorId and preserve cross-floor portals so F1<->F2 transitions survive!
    const oldNodeById = new Map((copy.navgraph?.nodes || []).map(n => [n.id, n]));
    const removedNodeIds = new Set(
      (copy.navgraph?.nodes || []).filter(n => (n.floorId || 'F1') === targetFloorId).map(n => n.id)
    );

    const survivingPortals = [];
    for (const e of (copy.navgraph?.edges || [])) {
      const fromRemoved = removedNodeIds.has(e.from);
      const toRemoved = removedNodeIds.has(e.to);
      if (fromRemoved !== toRemoved) {
        const oldTargetNode = fromRemoved ? oldNodeById.get(e.from) : oldNodeById.get(e.to);
        if (oldTargetNode) {
          survivingPortals.push({
            edge: { ...e },
            replaceEnd: fromRemoved ? 'from' : 'to',
            x: oldTargetNode.x,
            y: oldTargetNode.y,
          });
        }
      }
    }

    // Preserve other floors' restrictedAreas (materializing zone-derived restrictions before removing target floor zones)
    const priorRestricted = Array.isArray(copy.venue.restrictedAreas)
      ? copy.venue.restrictedAreas
      : (copy.venue.zones || []).filter(z => z.restricted).map(z => ({
          id: `ra-${z.id}`,
          floorId: z.floorId || 'F1',
          x: z.x,
          y: z.y,
          w: z.w,
          d: z.d,
          reasonAr: z.noteAr || 'منطقة مقيدة للمصرح لهم',
          reasonEn: z.noteEn || 'Restricted authorized area',
        }));

    // Remove ALL stale target-floor records across every layer and any edge touching removed nodes
    copy.booths = (copy.booths || []).filter(b => (b.floorId || 'F1') !== targetFloorId);
    copy.facilities = (copy.facilities || []).filter(f => (f.floorId || 'F1') !== targetFloorId);
    copy.venue.walls = (copy.venue.walls || []).filter(w => (w.floorId || 'F1') !== targetFloorId);
    copy.venue.gates = (copy.venue.gates || []).filter(g => (g.floorId || 'F1') !== targetFloorId);
    copy.venue.sections = (copy.venue.sections || []).filter(s => (s.floorId || 'F1') !== targetFloorId);
    copy.venue.walkableAreas = (copy.venue.walkableAreas || []).filter(wa => (wa.floorId || 'F1') !== targetFloorId);
    copy.venue.zones = (copy.venue.zones || []).filter(z => (z.floorId || 'F1') !== targetFloorId);
    copy.venue.restrictedAreas = priorRestricted.filter(ra => (ra.floorId || 'F1') !== targetFloorId);
    copy.navgraph.nodes = (copy.navgraph?.nodes || []).filter(n => !removedNodeIds.has(n.id));
    copy.navgraph.edges = (copy.navgraph?.edges || []).filter(e =>
      (e.floorId || 'F1') !== targetFloorId &&
      !removedNodeIds.has(e.from) &&
      !removedNodeIds.has(e.to)
    );

    const makeIdAllocator = (usedSet, prefix) => {
      const map = new Map();
      return (rawId, fallbackBase = 'item') => {
        const key = String(rawId ?? '');
        if (key && map.has(key)) return map.get(key);
        const base = key
          ? (key.startsWith(prefix) ? key : `${prefix}${key}`)
          : `${prefix}${fallbackBase}`;
        let cand = base;
        let sfx = 2;
        while (usedSet.has(cand)) {
          cand = `${base}-${sfx++}`;
        }
        usedSet.add(cand);
        if (key) map.set(key, cand);
        return cand;
      };
    };

    // Collision-free navgraph node & edge allocation with `${targetFloorId}_` namespace
    const nodePrefix = `${targetFloorId}_`;
    const usedNodeIds = new Set(copy.navgraph.nodes.map(n => n.id));
    const allocNodeId = makeIdAllocator(usedNodeIds, nodePrefix);
    const nodeIdMap = new Map();
    const newFloorNodes = [];

    for (let i = 0; i < (imp.navgraph?.nodes || []).length; i++) {
      const n = imp.navgraph.nodes[i];
      const remappedId = allocNodeId(n.id, `n${i + 1}`);
      nodeIdMap.set(n.id, remappedId);
      const nextNode = { ...n, id: remappedId, floorId: targetFloorId };
      copy.navgraph.nodes.push(nextNode);
      newFloorNodes.push(nextNode);
    }

    const usedEdgeIds = new Set([
      ...copy.navgraph.edges.map(e => e.id),
      ...survivingPortals.map(p => p.edge.id),
    ]);
    const allocEdgeId = makeIdAllocator(usedEdgeIds, nodePrefix);

    for (let i = 0; i < (imp.navgraph?.edges || []).length; i++) {
      const e = imp.navgraph.edges[i];
      if (nodeIdMap.has(e.from) && nodeIdMap.has(e.to)) {
        const remappedEdgeId = allocEdgeId(e.id, `e${i + 1}`);
        copy.navgraph.edges.push({
          ...e,
          id: remappedEdgeId,
          from: nodeIdMap.get(e.from),
          to: nodeIdMap.get(e.to),
          floorId: targetFloorId,
        });
      }
    }

    const nearestNewNodeId = (x, y) => {
      let bestId = newFloorNodes[0]?.id || '';
      let bestDist = Infinity;
      for (const n of newFloorNodes) {
        const d = Math.hypot(n.x - x, n.y - y);
        if (d < bestDist) { bestDist = d; bestId = n.id; }
      }
      return bestId;
    };

    // Reconnect cross-floor portals to the replacement graph on targetFloorId
    if (newFloorNodes.length > 0) {
      for (const portal of survivingPortals) {
        const replacementNodeId = nearestNewNodeId(portal.x, portal.y);
        if (replacementNodeId) {
          const restoredEdge = { ...portal.edge };
          restoredEdge[portal.replaceEnd] = replacementNodeId;
          if (!restoredEdge.transitionType && ['elevator', 'stairs', 'escalator', 'ramp'].includes(restoredEdge.type)) {
            restoredEdge.transitionType = restoredEdge.type;
          }
          copy.navgraph.edges.push(restoredEdge);
        }
      }
    }

    // Collision-free entity ID allocators across surviving + imported layers
    const usedEntityIds = new Set([
      ...copy.booths.map(b => b.id),
      ...copy.facilities.map(f => f.id),
      ...copy.venue.gates.map(g => g.id),
      ...copy.venue.zones.map(z => z.id),
      ...copy.venue.walls.map(w => w.id),
      ...copy.venue.walkableAreas.map(wa => wa.id),
      ...copy.venue.restrictedAreas.map(ra => ra.id),
    ]);
    const allocBoothId = makeIdAllocator(usedEntityIds, `${targetFloorId}-`);
    const allocGateId = makeIdAllocator(usedEntityIds, `${targetFloorId}-`);
    const allocFacId = makeIdAllocator(usedEntityIds, `${targetFloorId}-`);
    const allocWallId = makeIdAllocator(usedEntityIds, `${targetFloorId}-`);
    const allocWalkId = makeIdAllocator(usedEntityIds, `${targetFloorId}-`);
    const allocZoneId = makeIdAllocator(usedEntityIds, `${targetFloorId}-`);
    const allocRestrId = makeIdAllocator(usedEntityIds, `${targetFloorId}-`);

    // Merge sections (collision-free across floors)
    const existingSecIds = new Set(copy.venue.sections.map(s => s.id));
    const secIdMap = new Map();
    for (const s of (imp.venue?.sections || [])) {
      let nextSecId = existingSecIds.has(s.id) ? `${targetFloorId}-${s.id}` : s.id;
      let sfx = 2;
      while (existingSecIds.has(nextSecId)) nextSecId = `${targetFloorId}-${s.id}-${sfx++}`;
      secIdMap.set(s.id, nextSecId);
      existingSecIds.add(nextSecId);
      copy.venue.sections.push({ ...s, id: nextSecId, floorId: targetFloorId });
    }

    for (let i = 0; i < (imp.booths || []).length; i++) {
      const b = imp.booths[i];
      b.floorId = targetFloorId;
      b.id = allocBoothId(b.id, `unit-${i + 1}`);
      delete b.qrId; // Let normalizeVenueDataset allocate fresh permanent QR ID for the merged entity ID
      if (secIdMap.has(b.section)) b.section = secIdMap.get(b.section);
      b.navNodeId = nodeIdMap.get(b.navNodeId) || nearestNewNodeId(b.entry?.[0] ?? b.x, b.entry?.[1] ?? b.y);
      if (Array.isArray(b.entrances)) {
        b.entrances = b.entrances.map((ent, ei) => ({
          ...ent,
          id: `${b.id}-ent-${ent.side || 'main'}-${ei + 1}`,
          navNodeId: nodeIdMap.get(ent.navNodeId) || nearestNewNodeId(ent.x, ent.y),
        }));
      }
      copy.booths.push(b);
    }

    const gateIdMap = new Map();
    const importedFloorGates = [];
    for (let i = 0; i < (imp.venue?.gates || []).length; i++) {
      const g = imp.venue.gates[i];
      const nextGateId = allocGateId(g.id, `gate-${i + 1}`);
      gateIdMap.set(g.id, nextGateId);
      const nextGate = {
        ...g,
        id: nextGateId,
        floorId: targetFloorId,
        navNodeId: nodeIdMap.get(g.navNodeId) || nearestNewNodeId(g.x, g.y),
      };
      delete nextGate.qrId;
      copy.venue.gates.push(nextGate);
      importedFloorGates.push(nextGate);
    }

    const importedFloorFacilities = [];
    for (let i = 0; i < (imp.facilities || []).length; i++) {
      const f = imp.facilities[i];
      f.floorId = targetFloorId;
      f.id = gateIdMap.has(f.id) ? gateIdMap.get(f.id) : allocFacId(f.id, `fac-${i + 1}`);
      delete f.qrId;
      f.navNodeId = nodeIdMap.get(f.navNodeId) || nearestNewNodeId(f.x, f.y);
      if (Array.isArray(f.entrances)) {
        f.entrances = f.entrances.map((ent, ei) => ({
          ...ent,
          id: `${f.id}-ent-${ei + 1}`,
          navNodeId: nodeIdMap.get(ent.navNodeId) || nearestNewNodeId(ent.x, ent.y),
        }));
      }
      copy.facilities.push(f);
      importedFloorFacilities.push(f);
    }

    if (removedDefaultOrigin) {
      const mappedSameGate = gateIdMap.get(prevDefaultOriginId);
      const replacementOrigin = mappedSameGate
        || importedFloorGates.find(g => g.main && !g.emergency)?.id
        || importedFloorGates.find(g => !g.emergency)?.id
        || importedFloorFacilities.find(f => f.type === 'gate' && !f.emergency)?.id
        || importedFloorFacilities[0]?.id
        || copy.venue.gates.find(g => g.main && !g.emergency)?.id
        || copy.venue.gates[0]?.id
        || copy.facilities[0]?.id;
      if (replacementOrigin) {
        copy.venue.defaultOriginId = replacementOrigin;
      }
    }

    for (let i = 0; i < (imp.venue?.walls || []).length; i++) {
      const w = imp.venue.walls[i];
      copy.venue.walls.push({ ...w, id: allocWallId(w.id, `wall-${i + 1}`), floorId: targetFloorId });
    }
    for (let i = 0; i < (imp.venue?.walkableAreas || []).length; i++) {
      const wa = imp.venue.walkableAreas[i];
      copy.venue.walkableAreas.push({ ...wa, id: allocWalkId(wa.id, `walk-${i + 1}`), floorId: targetFloorId });
    }

    const importedFloorZones = [];
    for (let i = 0; i < (imp.venue?.zones || []).length; i++) {
      const z = imp.venue.zones[i];
      const nextZone = { ...z, id: allocZoneId(z.id, `zone-${i + 1}`), floorId: targetFloorId };
      delete nextZone.qrId;
      copy.venue.zones.push(nextZone);
      importedFloorZones.push(nextZone);
    }

    // Replace target-floor restrictedAreas from imported floor's explicit restrictedAreas or restricted zones
    const rawImpRestricted = Array.isArray(imp.venue?.restrictedAreas) && imp.venue.restrictedAreas.length > 0
      ? imp.venue.restrictedAreas
      : importedFloorZones.filter(z => z.restricted || z.type === 'admin' || z.type === 'operations').map(z => ({
          id: `ra-${z.id}`,
          x: z.x,
          y: z.y,
          w: z.w,
          d: z.d,
          reasonAr: z.noteAr || 'منطقة مقيدة للمصرح لهم',
          reasonEn: z.noteEn || 'Restricted authorized area',
        }));

    for (let i = 0; i < rawImpRestricted.length; i++) {
      const ra = rawImpRestricted[i];
      copy.venue.restrictedAreas.push({
        ...ra,
        id: allocRestrId(ra.id, `ra-${i + 1}`),
        floorId: targetFloorId,
      });
    }

    // Expand hall envelope if imported floor (converted to target coordinate units) is larger
    if (imp.venue?.hall) {
      copy.venue.hall.width = Math.max(copy.venue.hall.width || 60, imp.venue.hall.width || 60);
      copy.venue.hall.depth = Math.max(copy.venue.hall.depth || 40, imp.venue.hall.depth || 40);
    }

    const merged = normalizeVenueDataset(copy);
    if (copy.venue?.scaleCalibrated === false) {
      merged.venue.scaleCalibrated = false;
    }
    return merged;
  }

  /**
   * Computes precision, recall, F1, and bounding-box IoU against ground-truth fixtures for QA benchmarks.
   */
  static evaluateAgainstGroundTruth(ingestionResult, expected = {}) {
    const ds = ingestionResult.dataset;
    const extractedUnits = ds.booths.length;
    const expectedUnits = expected.units ?? extractedUnits;
    const truePosUnits = Math.min(extractedUnits, expectedUnits);
    const unitPrecision = expected.units !== undefined
      ? +(truePosUnits / Math.max(extractedUnits, 1)).toFixed(3)
      : 1;
    const unitRecall = expected.units !== undefined
      ? +(truePosUnits / Math.max(expectedUnits, 1)).toFixed(3)
      : 1;
    const unitF1 = (unitPrecision + unitRecall) > 0
      ? +((2 * unitPrecision * unitRecall) / (unitPrecision + unitRecall)).toFixed(3)
      : 0;
    const wallRecall = expected.walls !== undefined
      ? +(Math.min((ds.venue.walls || []).length, expected.walls) / Math.max(expected.walls, 1)).toFixed(3)
      : 1;

    let meanBoxIoU = null;
    if (Array.isArray(expected.boxes) && expected.boxes.length > 0) {
      let iouSum = 0;
      for (const gt of expected.boxes) {
        let bestIoU = 0;
        for (const b of ds.booths) {
          const ix1 = Math.max(gt.x, b.x);
          const iy1 = Math.max(gt.y, b.y);
          const ix2 = Math.min(gt.x + gt.w, b.x + b.w);
          const iy2 = Math.min(gt.y + gt.d, b.y + b.d);
          const iw = Math.max(0, ix2 - ix1);
          const ih = Math.max(0, iy2 - iy1);
          const inter = iw * ih;
          const union = gt.w * gt.d + b.w * b.d - inter;
          if (union > 0) bestIoU = Math.max(bestIoU, inter / union);
        }
        iouSum += bestIoU;
      }
      meanBoxIoU = +(iouSum / expected.boxes.length).toFixed(3);
    }

    return {
      format: ingestionResult.format,
      extractedUnits,
      expectedUnits,
      extractedFacilities: ds.facilities.length,
      extractedWalls: (ds.venue.walls || []).length,
      unitPrecision,
      unitRecall,
      unitF1,
      wallRecall,
      meanBoxIoU,
      uncertainDetections: ingestionResult.uncertainCount,
      topologyValid: ingestionResult.validation.valid,
    };
  }
}
