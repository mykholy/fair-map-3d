/**
 * WayfindingEngine v3.0 — Production-Grade Geometry-Validated Indoor Routing Engine (Phase 3)
 *
 * Features:
 * - Multi-entrance optimal doorway evaluation per origin & destination
 * - Multi-floor transitions: elevator, ramp (wheelchair-accessible), escalator, stairs
 * - Directed one-way corridors, closed corridors, and restricted areas
 * - Configurable walking speeds (standard vs wheelchair/assisted) + vertical transition durations
 * - Exact 2D segment-vs-padded-AABB obstacle intersection validator (booths, non-walkable zones, walls, restricted areas)
 * - Safe orthogonal aisle L-jog connectors & collision-free quadratic Bézier corner fillets
 * - Diversified k-shortest Alternative Routes (Primary Fastest vs Main-Corridor / Accessible alternative)
 * - Dynamic semantic turn-by-turn instructions, turn markers, floor transition portals & 2-Opt multi-stop optimizer
 */
import { t } from '../i18n.js';

const TRANSITION_PENALTY_METERS = {
  elevator: 14,
  ramp: 10,
  escalator: 11,
  stairs: 15,
};

export function segmentIntersectsAABB(x1, y1, x2, y2, minX, minY, maxX, maxY) {
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const checks = [
    [-dx, x1 - minX],
    [dx, maxX - x1],
    [-dy, y1 - minY],
    [dy, maxY - y1],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-8) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

export class WayfindingEngine {
  constructor(data) {
    this.setData(data);
  }

  setData(data) {
    this.data = data;
    this.scale = Number(data.coordinateScale || 1.0);
    this.nodes = new Map(data.navgraph.nodes.map(n => [n.id, n]));
    this.adj = new Map();

    for (const n of data.navgraph.nodes) {
      this.adj.set(n.id, []);
    }

    const preferWide = data.venue?.routingRules?.preferWideCorridors !== false;
    for (const e of data.navgraph.edges) {
      const nA = this.nodes.get(e.from);
      const nB = this.nodes.get(e.to);
      const rawDist = Number(e.dist ?? e.weight) || (nA && nB ? Math.max(1, +Math.hypot(nB.x - nA.x, nB.y - nA.y).toFixed(2)) : 6);
      const baseCost = preferWide && (e.aisleWidth || 4) >= 4.4 ? rawDist * 0.94 : rawDist;
      const tr = e.transitionType || (['elevator', 'stairs', 'escalator', 'ramp'].includes(e.type) ? e.type : null);
      const isAccessible = tr === 'stairs' || tr === 'escalator' ? false : (e.accessible !== false);

      const baseEdge = {
        id: e.id,
        dist: rawDist,
        cost: baseCost,
        aisleWidth: e.aisleWidth || 4.0,
        accessible: isAccessible,
        restricted: Boolean(e.restricted),
        closed: Boolean(e.closed),
        oneWay: Boolean(e.oneWay),
        transitionType: tr,
        corridorNameAr: e.corridorNameAr || '',
        corridorNameEn: e.corridorNameEn || '',
      };

      if (e.oneWay) {
        if (e.direction === 'reverse') {
          this.adj.get(e.to)?.push({ ...baseEdge, to: e.from });
        } else {
          this.adj.get(e.from)?.push({ ...baseEdge, to: e.to });
        }
      } else {
        this.adj.get(e.from)?.push({ ...baseEdge, to: e.to });
        this.adj.get(e.to)?.push({ ...baseEdge, to: e.from });
      }
    }

    this.buildObstacleIndex();
  }

  buildObstacleIndex() {
    this.obstaclesByFloor = new Map();
    const pushObs = (floorId, obs) => {
      const f = floorId || 'F1';
      if (!this.obstaclesByFloor.has(f)) this.obstaclesByFloor.set(f, []);
      this.obstaclesByFloor.get(f).push(obs);
    };

    for (const b of (this.data.booths || [])) {
      pushObs(b.floorId || 'F1', {
        id: b.id,
        kind: 'booth',
        minX: b.x + 0.04,
        minY: b.y + 0.04,
        maxX: b.x + b.w - 0.04,
        maxY: b.y + b.d - 0.04,
        restricted: false,
      });
    }

    for (const z of (this.data.venue?.zones || [])) {
      if (z.walkable) continue;
      pushObs(z.floorId || 'F1', {
        id: z.id,
        kind: 'zone',
        minX: z.x + 0.08,
        minY: z.y + 0.08,
        maxX: z.x + z.w - 0.08,
        maxY: z.y + z.d - 0.08,
        restricted: Boolean(z.restricted),
      });
    }

    for (const w of (this.data.venue?.walls || [])) {
      const pad = (w.thickness || 0.25) * 0.5;
      pushObs(w.floorId || 'F1', {
        id: w.id,
        kind: 'wall',
        minX: Math.min(w.x1, w.x2) - pad,
        minY: Math.min(w.y1, w.y2) - pad,
        maxX: Math.max(w.x1, w.x2) + pad,
        maxY: Math.max(w.y1, w.y2) + pad,
        restricted: false,
      });
    }

    for (const ra of (this.data.venue?.restrictedAreas || [])) {
      pushObs(ra.floorId || 'F1', {
        id: ra.id,
        kind: 'restricted',
        minX: ra.x,
        minY: ra.y,
        maxX: ra.x + ra.w,
        maxY: ra.y + ra.d,
        restricted: true,
      });
    }
  }

  segmentHitsObstacle(x1, y1, x2, y2, floorId = 'F1', excludeIds = new Set(), allowRestricted = false, margin = 0.06) {
    const list = this.obstaclesByFloor.get(floorId || 'F1') || [];
    for (const ob of list) {
      if (excludeIds.has(ob.id)) continue;
      if (ob.restricted && allowRestricted && ob.kind === 'restricted') continue;
      if (segmentIntersectsAABB(x1, y1, x2, y2, ob.minX - margin, ob.minY - margin, ob.maxX + margin, ob.maxY + margin)) {
        return ob;
      }
    }
    return null;
  }

  /**
   * Validates that an entire route polyline never crosses any solid booth, wall, or forbidden restricted area.
   */
  validateRouteGeometry(points, fromTarget, toTarget, allowRestricted = false) {
    const exclude = new Set([fromTarget?.id, toTarget?.id].filter(Boolean));
    // Only allow endpoint doorway step into zones/facilities if they are the actual endpoints
    const collisions = [];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      if ((a[2] || 'F1') !== (b[2] || 'F1')) continue;
      const hit = this.segmentHitsObstacle(a[0], a[1], b[0], b[1], a[2] || 'F1', exclude, allowRestricted, 0.01);
      if (hit) {
        collisions.push({ segmentIndex: i, obstacleId: hit.id, obstacleKind: hit.kind });
      }
    }
    return { valid: collisions.length === 0, collisions };
  }

  findNearestNode(x, y, floorId = 'F1', excludeIds = new Set(), allowRestricted = false) {
    let bestUnblocked = null;
    let bestUnblockedD = Infinity;
    let bestAny = null;
    let bestAnyD = Infinity;

    for (const n of this.nodes.values()) {
      if ((n.floorId || 'F1') !== floorId) continue;
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < bestAnyD) {
        bestAnyD = d;
        bestAny = n;
      }
      if (d < bestUnblockedD && d < 24 && !this.segmentHitsObstacle(x, y, n.x, n.y, floorId, excludeIds, allowRestricted, 0.02)) {
        bestUnblockedD = d;
        bestUnblocked = n;
      }
    }
    return bestUnblocked || bestAny || this.data.navgraph.nodes[0];
  }

  getCandidateEntrances(target, accessibleOnly = false, allowRestricted = false) {
    const item = target?.item || target;
    if (!item) return [];
    const floorId = item.floorId || 'F1';
    const exclude = new Set([target?.id, item.id].filter(Boolean));

    if (Array.isArray(item.entrances) && item.entrances.length > 0) {
      const usable = accessibleOnly ? item.entrances.filter(e => e.accessible !== false) : item.entrances;
      const list = usable.length > 0 ? usable : item.entrances;
      return list.map((e) => {
        const nodeId = (e.navNodeId && this.nodes.has(e.navNodeId))
          ? e.navNodeId
          : (item.navNodeId && this.nodes.has(item.navNodeId) && e.primary
              ? item.navNodeId
              : this.findNearestNode(e.x, e.y, floorId, exclude, allowRestricted)?.id);
        return { x: e.x, y: e.y, side: e.side, nodeId };
      }).filter(c => c.nodeId);
    }

    const [ex, ey] = Array.isArray(item.entry) ? item.entry : [item.x ?? 75, item.y ?? 95];
    const nodeId = (item.navNodeId && this.nodes.has(item.navNodeId))
      ? item.navNodeId
      : this.findNearestNode(ex, ey, floorId, exclude, allowRestricted)?.id;
    return nodeId ? [{ x: ex, y: ey, side: (item.openSides?.[0] || 'south'), nodeId }] : [];
  }

  getNodeId(target) {
    const cands = this.getCandidateEntrances(target, false, true);
    return cands[0]?.nodeId || this.data.navgraph.nodes[0]?.id;
  }

  getExactEntrancePoint(target, aisleNode, chosenDoor = null) {
    if (!target) return [aisleNode.x, aisleNode.y, aisleNode.floorId || 'F1'];
    const item = target.item || target;
    const floorId = item.floorId || 'F1';
    if (target.kind === 'booth' || target.kind === 'zone') {
      const open = chosenDoor?.side ? [chosenDoor.side] : (item.openSides || ['south']);
      let ex = Math.max(item.x + 0.4, Math.min(item.x + item.w - 0.4, chosenDoor?.x ?? aisleNode.x));
      let ey = Math.max(item.y + 0.4, Math.min(item.y + item.d - 0.4, chosenDoor?.y ?? aisleNode.y));
      if (open.includes('south')) ey = +(item.y + item.d + 0.22).toFixed(2);
      else if (open.includes('north')) ey = +(item.y - 0.22).toFixed(2);
      else if (open.includes('east')) ex = +(item.x + item.w + 0.22).toFixed(2);
      else if (open.includes('west')) ex = +(item.x - 0.22).toFixed(2);
      return [ex, ey, floorId];
    }
    return [item.x, item.y, floorId];
  }

  /**
   * Connects an aisle node to a doorway without ever cutting diagonally across an adjacent booth/wall.
   */
  buildSafeConnector(fromPt, toPt, floorId, excludeIds, allowRestricted) {
    const dist = Math.hypot(toPt[0] - fromPt[0], toPt[1] - fromPt[1]);
    if (dist <= 0.3 || dist > 14) return [];
    if (!this.segmentHitsObstacle(fromPt[0], fromPt[1], toPt[0], toPt[1], floorId, excludeIds, allowRestricted, 0.03)) {
      return [toPt];
    }
    // Try orthogonal L-jog 1: (toX, fromY) -> (toX, toY)
    const elbowA = [toPt[0], fromPt[1], floorId];
    if (!this.segmentHitsObstacle(fromPt[0], fromPt[1], elbowA[0], elbowA[1], floorId, excludeIds, allowRestricted, 0.03) &&
        !this.segmentHitsObstacle(elbowA[0], elbowA[1], toPt[0], toPt[1], floorId, excludeIds, allowRestricted, 0.03)) {
      return [elbowA, toPt];
    }
    // Try orthogonal L-jog 2: (fromX, toY) -> (toX, toY)
    const elbowB = [fromPt[0], toPt[1], floorId];
    if (!this.segmentHitsObstacle(fromPt[0], fromPt[1], elbowB[0], elbowB[1], floorId, excludeIds, allowRestricted, 0.03) &&
        !this.segmentHitsObstacle(elbowB[0], elbowB[1], toPt[0], toPt[1], floorId, excludeIds, allowRestricted, 0.03)) {
      return [elbowB, toPt];
    }
    return [];
  }

  findPathNodes(startId, goalId, options = {}) {
    const {
      accessibleOnly = false,
      allowRestricted = false,
      closedEdges = null,
      penalizedEdges = null,
      preferWideOverride = null,
    } = options;

    if (startId === goalId) {
      const n = this.nodes.get(startId);
      return n ? { nodes: [n], edgesUsed: [], transitions: [], distance: 0 } : null;
    }

    const start = this.nodes.get(startId);
    const goal = this.nodes.get(goalId);
    if (!start || !goal) return null;

    const open = new Set([startId]);
    const cameFrom = new Map();
    const edgeUsed = new Map();
    const gScore = new Map([[startId, 0]]);
    const distScore = new Map([[startId, 0]]);
    const floorPenalty = start.floorId === goal.floorId ? 0 : 12;
    const fScore = new Map([[startId, Math.hypot(goal.x - start.x, goal.y - start.y) * 0.90 + floorPenalty]]);

    while (open.size > 0) {
      let current = null;
      let bestF = Infinity;
      for (const id of open) {
        const f = fScore.get(id) ?? Infinity;
        if (f < bestF) { bestF = f; current = id; }
      }

      if (current === goalId) {
        const path = [];
        const edgesArr = [];
        const transitions = [];
        let cur = current;
        while (cur) {
          const curNode = this.nodes.get(cur);
          path.push(curNode);
          const used = edgeUsed.get(cur);
          if (used) {
            edgesArr.push(used);
            if (used.transitionType) {
              const prevId = cameFrom.get(cur);
              const prevNode = this.nodes.get(prevId);
              transitions.push({
                atNodeId: cur,
                fromFloor: prevNode?.floorId || 'F1',
                toFloor: curNode?.floorId || 'F1',
                x: curNode.x,
                y: curNode.y,
                type: used.transitionType,
              });
            }
          }
          cur = cameFrom.get(cur);
        }
        path.reverse();
        edgesArr.reverse();
        transitions.reverse();
        return { nodes: path, edgesUsed: edgesArr, transitions, distance: distScore.get(goalId) || 0 };
      }

      open.delete(current);
      const curG = gScore.get(current) ?? Infinity;
      const curDist = distScore.get(current) ?? Infinity;

      for (const edge of (this.adj.get(current) || [])) {
        if (edge.closed || (closedEdges && closedEdges.has(edge.id))) continue;
        if (accessibleOnly && !edge.accessible) continue;
        if (!allowRestricted && edge.restricted) continue;
        if (accessibleOnly && edge.aisleWidth < 1.35) continue;

        let stepCost = edge.cost;
        if (preferWideOverride && edge.aisleWidth < 4.5) stepCost *= 1.35;
        if (penalizedEdges && penalizedEdges.has(edge.id)) stepCost *= 2.4;

        const tentativeG = curG + stepCost;
        if (tentativeG < (gScore.get(edge.to) ?? Infinity)) {
          cameFrom.set(edge.to, current);
          edgeUsed.set(edge.to, edge);
          gScore.set(edge.to, tentativeG);
          distScore.set(edge.to, curDist + edge.dist);
          const nxt = this.nodes.get(edge.to);
          const fp = nxt.floorId === goal.floorId ? 0 : 10;
          const h = Math.hypot(goal.x - nxt.x, goal.y - nxt.y) * 0.90 + fp;
          fScore.set(edge.to, tentativeG + h);
          open.add(edge.to);
        }
      }
    }
    return null;
  }

  simplifyPolyline(pts, excludeIds = new Set(), allowRestricted = false) {
    if (pts.length <= 2) return pts;
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = out[out.length - 1];
      const b = pts[i];
      const c = pts[i + 1];
      if (a[2] !== b[2] || b[2] !== c[2]) {
        out.push(b);
        continue;
      }
      const v1x = b[0] - a[0], v1y = b[1] - a[1];
      const v2x = c[0] - b[0], v2y = c[1] - b[1];
      const len1 = Math.hypot(v1x, v1y);
      const len2 = Math.hypot(v2x, v2y);
      if (len1 < 0.05 || len2 < 0.05) continue;
      const cross = Math.abs((v1x * v2y - v1y * v2x) / (len1 * len2));
      if (cross > 0.04 || this.segmentHitsObstacle(a[0], a[1], c[0], c[1], a[2] || 'F1', excludeIds, allowRestricted, 0.04)) {
        out.push(b);
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  filletCorners(pts, radius = 1.15, excludeIds = new Set(), allowRestricted = false) {
    if (pts.length <= 2) return pts;
    const smooth = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      if (p0[2] !== p1[2] || p1[2] !== p2[2]) {
        smooth.push(p1);
        continue;
      }
      const v1x = p0[0] - p1[0], v1y = p0[1] - p1[1];
      const v2x = p2[0] - p1[0], v2y = p2[1] - p1[1];
      const d1 = Math.hypot(v1x, v1y);
      const d2 = Math.hypot(v2x, v2y);
      let chosenCurve = null;

      for (const scaleR of [1.0, 0.55, 0.3]) {
        const r = Math.min(radius * scaleR, d1 * 0.38, d2 * 0.38);
        if (r < 0.16) break;
        const startPt = [p1[0] + (v1x / d1) * r, p1[1] + (v1y / d1) * r];
        const endPt = [p1[0] + (v2x / d2) * r, p1[1] + (v2y / d2) * r];
        const curvePts = [];
        const steps = 4;
        for (let s = 0; s <= steps; s++) {
          const u = s / steps;
          const inv = 1 - u;
          const x = inv * inv * startPt[0] + 2 * inv * u * p1[0] + u * u * endPt[0];
          const y = inv * inv * startPt[1] + 2 * inv * u * p1[1] + u * u * endPt[1];
          curvePts.push([+x.toFixed(2), +y.toFixed(2), p1[2]]);
        }
        let blocked = false;
        for (let k = 0; k < curvePts.length - 1; k++) {
          if (this.segmentHitsObstacle(curvePts[k][0], curvePts[k][1], curvePts[k + 1][0], curvePts[k + 1][1], p1[2], excludeIds, allowRestricted, 0.04)) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          chosenCurve = curvePts;
          break;
        }
      }

      if (chosenCurve) {
        smooth.push(...chosenCurve);
      } else {
        smooth.push(p1);
      }
    }
    smooth.push(pts[pts.length - 1]);
    return smooth;
  }

  findNearestBoothLandmark(pt, excludeSet = null) {
    let best = null;
    let bestD = 10.5;
    for (const b of this.data.booths) {
      if ((excludeSet && excludeSet.has(b.id)) || b.floorId !== (pt[2] || 'F1')) continue;
      const cx = b.x + b.w / 2;
      const cy = b.y + b.d / 2;
      const d = Math.hypot(cx - pt[0], cy - pt[1]);
      if (d < bestD) { bestD = d; best = b; }
    }
    if (best) return { kind: 'booth', code: best.code, nameAr: best.nameAr || best.publisherAr, nameEn: best.nameEn || best.publisherEn, section: best.section, id: best.id };

    for (const f of this.data.facilities) {
      if ((excludeSet && excludeSet.has(f.id)) || f.floorId !== (pt[2] || 'F1')) continue;
      const d = Math.hypot(f.x - pt[0], f.y - pt[1]);
      if (d < bestD) { bestD = d; best = { kind: 'facility', code: f.code, nameAr: f.nameAr, nameEn: f.nameEn, id: f.id }; }
    }
    return best;
  }

  detectSectionAt(pt) {
    const landmark = this.findNearestBoothLandmark(pt);
    return landmark?.section || null;
  }

  formatTransitionInstruction(trType, floorName, lang) {
    if (trType === 'stairs') return t(lang, 'useStairsToFloor', floorName);
    if (trType === 'escalator') {
      return lang === 'ar'
        ? `استخدم السلم الكهربائي للانتقال إلى ${floorName}`
        : `Take the escalator to ${floorName}`;
    }
    if (trType === 'ramp') {
      return lang === 'ar'
        ? `اسلك المنحدر الميسّر (Ramp) إلى ${floorName}`
        : `Take the accessible ramp to ${floorName}`;
    }
    return t(lang, 'useElevatorToFloor', floorName);
  }

  buildTurnByTurn(simplifiedPts, transitions, fromTarget, toTarget, lang) {
    const steps = [];
    const turnMarkers = [];
    const usedLandmarks = new Set(toTarget?.id ? [toTarget.id] : []);
    const fromItem = fromTarget?.item || fromTarget;
    const fromName = fromItem
      ? (lang === 'ar' ? (fromItem.nameAr || fromItem.publisherAr || fromItem.code) : (fromItem.nameEn || fromItem.publisherEn || fromItem.code))
      : '';
    if (fromName) {
      steps.push({ kind: 'start', icon: 'start', text: t(lang, 'startFrom', fromName), pt: simplifiedPts[0] });
    }

    let currentSec = this.detectSectionAt(simplifiedPts[0]);
    let trCursor = 0;

    for (let i = 0; i < simplifiedPts.length - 1; i++) {
      const a = simplifiedPts[i];
      const b = simplifiedPts[i + 1];

      if (a[2] !== b[2]) {
        const trObj = transitions[trCursor++] || transitions[0] || { type: 'elevator' };
        const tr = trObj.type || 'elevator';
        const floorObj = this.data.venue.floors?.find(f => f.id === b[2]);
        const floorName = floorObj ? (lang === 'ar' ? floorObj.nameAr : floorObj.nameEn) : b[2];
        steps.push({
          kind: 'floor',
          icon: tr,
          transitionType: tr,
          text: this.formatTransitionInstruction(tr, floorName, lang),
          pt: b,
        });
        continue;
      }

      const segDist = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) * this.scale);
      if (segDist >= 2) {
        steps.push({ kind: 'straight', icon: 'straight', dist: segDist, text: t(lang, 'walkForward', segDist), pt: a });
      }

      const nextSec = this.detectSectionAt(b);
      if (nextSec && nextSec !== currentSec && toTarget?.item?.section === nextSec) {
        currentSec = nextSec;
        steps.push({ kind: 'section', icon: 'section', text: t(lang, 'enterSection', nextSec), pt: b });
      }

      if (i < simplifiedPts.length - 2) {
        const c = simplifiedPts[i + 2];
        if (b[2] === c[2]) {
          const v1x = b[0] - a[0], v1y = b[1] - a[1];
          const v2x = c[0] - b[0], v2y = c[1] - b[1];
          const cross = v1x * v2y - v1y * v2x;
          const dot = v1x * v2x + v1y * v2y;
          const angleDeg = Math.atan2(cross, dot) * (180 / Math.PI);
          if (Math.abs(angleDeg) > 25) {
            const lm = this.findNearestBoothLandmark(b, usedLandmarks);
            if (lm) usedLandmarks.add(lm.id);
            const landmarkText = lm
              ? (lm.kind === 'booth' ? t(lang, 'boothPrefix', lm.code) : (lang === 'ar' ? lm.nameAr : lm.nameEn))
              : '';
            const isRight = angleDeg > 0;
            const headingRad = Math.atan2(v2y, v2x);
            turnMarkers.push({
              x: b[0],
              y: b[1],
              floorId: b[2] || 'F1',
              dir: isRight ? 'right' : 'left',
              angleDeg: Math.round(angleDeg),
              headingRad,
            });
            steps.push({
              kind: isRight ? 'right' : 'left',
              icon: isRight ? 'right' : 'left',
              text: isRight ? t(lang, 'turnRightAt', landmarkText) : t(lang, 'turnLeftAt', landmarkText),
              pt: b,
            });
          }
        }
      }
    }

    let side = null;
    if (simplifiedPts.length >= 2 && toTarget) {
      const prev = simplifiedPts[simplifiedPts.length - 2];
      const last = simplifiedPts[simplifiedPts.length - 1];
      const item = toTarget.item || toTarget;
      const tx = (toTarget.kind === 'booth' || toTarget.kind === 'zone') ? item.x + item.w / 2 : item.x;
      const ty = (toTarget.kind === 'booth' || toTarget.kind === 'zone') ? item.y + item.d / 2 : item.y;
      const vx = last[0] - prev[0], vy = last[1] - prev[1];
      const wx = tx - last[0], wy = ty - last[1];
      const cross = vx * wy - vy * wx;
      if (Math.abs(cross) > 0.2) side = cross > 0 ? 'right' : 'left';
    }

    const destLabel = toTarget
      ? (toTarget.kind === 'booth'
        ? `${toTarget.item.code} · ${lang === 'ar' ? (toTarget.item.nameAr || toTarget.item.publisherAr) : (toTarget.item.nameEn || toTarget.item.publisherEn)}`
        : (lang === 'ar' ? (toTarget.item.nameAr || toTarget.item.code) : (toTarget.item.nameEn || toTarget.item.code)))
      : '';
    steps.push({
      kind: 'arrive',
      icon: 'arrive',
      text: t(lang, 'arrivedAt', destLabel, side),
      pt: simplifiedPts[simplifiedPts.length - 1],
    });

    return { steps, turnMarkers };
  }

  computeRouteDetailed(fromTarget, toTarget, lang = 'ar', options = {}) {
    if (!fromTarget || !toTarget) {
      return { route: null, errorReason: 'INVALID_ENDPOINTS' };
    }
    const accessibleOnly = Boolean(options.accessibleOnly);
    const allowRestricted = Boolean(
      options.allowRestricted ||
      toTarget.item?.restricted ||
      toTarget.item?.vipOnly ||
      fromTarget.item?.restricted
    );

    const startDoors = this.getCandidateEntrances(fromTarget, accessibleOnly, allowRestricted);
    const endDoors = this.getCandidateEntrances(toTarget, accessibleOnly, allowRestricted);

    if (startDoors.length === 0 || endDoors.length === 0) {
      return { route: null, errorReason: 'MISSING_ENTRANCE' };
    }

    let bestRes = null;
    let bestStartDoor = startDoors[0];
    let bestEndDoor = endDoors[0];
    let bestTotalDist = Infinity;

    for (const sd of startDoors.slice(0, 4)) {
      for (const ed of endDoors.slice(0, 4)) {
        const res = this.findPathNodes(sd.nodeId, ed.nodeId, {
          accessibleOnly,
          allowRestricted,
          closedEdges: options.closedEdges || null,
          penalizedEdges: options.penalizedEdges || null,
          preferWideOverride: options.preferWideOverride || false,
        });
        if (res && res.distance < bestTotalDist) {
          bestTotalDist = res.distance;
          bestRes = res;
          bestStartDoor = sd;
          bestEndDoor = ed;
        }
      }
    }

    if (!bestRes) {
      // Diagnose exact unreachable reason cleanly for UI & SDK
      if (accessibleOnly) {
        const nonAcc = this.findPathNodes(startDoors[0].nodeId, endDoors[0].nodeId, {
          accessibleOnly: false,
          allowRestricted,
          closedEdges: options.closedEdges || null,
        });
        if (nonAcc) return { route: null, errorReason: 'NO_ACCESSIBLE_PATH' };
      }
      if (options.closedEdges && options.closedEdges.size > 0) {
        const withoutClosures = this.findPathNodes(startDoors[0].nodeId, endDoors[0].nodeId, {
          accessibleOnly,
          allowRestricted,
          closedEdges: null,
        });
        if (withoutClosures) return { route: null, errorReason: 'CORRIDOR_CLOSED' };
      }
      return { route: null, errorReason: 'UNREACHABLE_DESTINATION' };
    }

    const excludeIds = new Set([fromTarget.id, toTarget.id].filter(Boolean));
    const rawPts = bestRes.nodes.map(n => [n.x, n.y, n.floorId || 'F1']);

    // Prepend safe origin entrance connector
    const startEntrance = this.getExactEntrancePoint(fromTarget, bestRes.nodes[0], bestStartDoor);
    const startConn = this.buildSafeConnector(startEntrance, rawPts[0], startEntrance[2], excludeIds, allowRestricted);
    if (startConn.length === 1) {
      rawPts.unshift(startEntrance);
    } else if (startConn.length === 2) {
      rawPts.unshift(startEntrance, startConn[0]);
    }

    // Append safe destination entrance connector
    const endEntrance = this.getExactEntrancePoint(toTarget, bestRes.nodes[bestRes.nodes.length - 1], bestEndDoor);
    const lastPt = rawPts[rawPts.length - 1];
    const endConn = this.buildSafeConnector(lastPt, endEntrance, endEntrance[2], excludeIds, allowRestricted);
    for (const cp of endConn) rawPts.push(cp);

    const simplified = this.simplifyPolyline(rawPts, excludeIds, allowRestricted);
    const smoothPoints = this.filletCorners(simplified, 1.15, excludeIds, allowRestricted);

    let horizUnits = 0;
    let trPenaltyMeters = 0;
    let trIdx = 0;
    for (let i = 0; i < simplified.length - 1; i++) {
      if (simplified[i][2] !== simplified[i + 1][2]) {
        const trType = bestRes.transitions[trIdx++]?.type || 'elevator';
        trPenaltyMeters += TRANSITION_PENALTY_METERS[trType] || 12;
      } else {
        horizUnits += Math.hypot(simplified[i + 1][0] - simplified[i][0], simplified[i + 1][1] - simplified[i][1]);
      }
    }

    const distance = Math.max(2, Math.round(horizUnits * this.scale + trPenaltyMeters));
    const rules = this.data.venue?.routingRules || {};
    const defaultSpeed = accessibleOnly
      ? (rules.accessibleWalkingSpeedMpm || 54)
      : (rules.defaultWalkingSpeedMpm || 78);
    const speedMpm = Math.max(20, Number(options.walkingSpeedMpm || defaultSpeed));
    const durationSeconds = Math.max(15, Math.round((distance / speedMpm) * 60));
    const minutes = Math.max(1, Math.round(distance / speedMpm));

    const { steps, turnMarkers } = this.buildTurnByTurn(simplified, bestRes.transitions, fromTarget, toTarget, lang);
    const geometryCheck = this.validateRouteGeometry(smoothPoints, fromTarget, toTarget, allowRestricted);

    const route = {
      isMultiStop: false,
      accessibleOnly,
      walkingSpeedMpm: speedMpm,
      from: fromTarget,
      to: toTarget,
      points: smoothPoints,
      rawPoints: simplified,
      endEntrance,
      transitions: bestRes.transitions,
      turnMarkers,
      edgesUsedIds: bestRes.edgesUsed.map(e => e.id),
      distance,
      minutes,
      durationSeconds,
      steps,
      geometryValid: geometryCheck.valid,
    };

    return { route, errorReason: null };
  }

  computeRoute(fromTarget, toTarget, lang = 'ar', options = {}) {
    return this.computeRouteDetailed(fromTarget, toTarget, lang, options).route;
  }

  /**
   * Computes Primary Fastest route plus up to 1 meaningful Alternative Route (e.g. Wide Main Corridor
   * or Step-Free Accessible alternative) when distinct corridors exist.
   */
  computeAlternativeRoutes(fromTarget, toTarget, lang = 'ar', options = {}) {
    const primary = this.computeRoute(fromTarget, toTarget, lang, options);
    if (!primary) return [];
    primary.labelAr = primary.accessibleOnly ? 'المسار الميسّر الأسرع' : 'المسار الأسرع';
    primary.labelEn = primary.accessibleOnly ? 'Fastest Accessible' : 'Fastest Route';
    const routes = [primary];

    const primarySet = new Set(primary.edgesUsedIds || []);
    if (primarySet.size >= 2) {
      const alt = this.computeRoute(fromTarget, toTarget, lang, {
        ...options,
        penalizedEdges: primarySet,
        preferWideOverride: true,
      });
      if (alt) {
        const altSet = new Set(alt.edgesUsedIds || []);
        let shared = 0;
        for (const id of altSet) if (primarySet.has(id)) shared++;
        const union = primarySet.size + altSet.size - shared;
        const similarity = union > 0 ? shared / union : 1;
        if (similarity < 0.78 && alt.distance <= primary.distance * 1.85) {
          alt.isAlternative = true;
          alt.labelAr = 'مسار بديل (ممرات رئيسية)';
          alt.labelEn = 'Alternative (Main Corridors)';
          routes.push(alt);
        }
      }
    }

    if (!options.accessibleOnly && primary.transitions?.some(tr => tr.type === 'stairs' || tr.type === 'escalator')) {
      const stepFree = this.computeRoute(fromTarget, toTarget, lang, { ...options, accessibleOnly: true });
      if (stepFree) {
        stepFree.isAlternative = true;
        stepFree.labelAr = 'مسار ميسّر بدون درج ♿';
        stepFree.labelEn = 'Step-Free Accessible ♿';
        routes.push(stepFree);
      }
    }

    return routes.slice(0, 3);
  }

  computeMultiStopRoute(startTarget, stopTargets, roundTrip = false, lang = 'ar', options = {}) {
    if (!startTarget || stopTargets.length === 0) return null;
    const sequence = [startTarget, ...stopTargets];
    if (roundTrip) sequence.push(startTarget);

    let allSmooth = [];
    let totalDistance = 0;
    let totalSeconds = 0;
    const legs = [];
    const allTransitions = [];
    const allTurnMarkers = [];

    for (let i = 0; i < sequence.length - 1; i++) {
      const leg = this.computeRoute(sequence[i], sequence[i + 1], lang, options);
      if (!leg) return null;
      totalDistance += leg.distance;
      totalSeconds += leg.durationSeconds || leg.minutes * 60;
      legs.push(leg);
      if (leg.transitions?.length) allTransitions.push(...leg.transitions);
      if (leg.turnMarkers?.length) allTurnMarkers.push(...leg.turnMarkers);
      if (allSmooth.length > 0) allSmooth = allSmooth.concat(leg.points.slice(1));
      else allSmooth = [...leg.points];
    }
    if (legs.length === 0) return null;

    return {
      isMultiStop: true,
      accessibleOnly: Boolean(options.accessibleOnly),
      from: startTarget,
      to: stopTargets[stopTargets.length - 1],
      stops: stopTargets,
      roundTrip,
      points: allSmooth,
      transitions: allTransitions,
      turnMarkers: allTurnMarkers,
      distance: totalDistance,
      durationSeconds: totalSeconds,
      minutes: Math.max(1, Math.round(totalSeconds / 60)),
      legs,
      steps: legs.map((l, idx) => ({
        kind: 'leg',
        icon: 'stop',
        stopNum: idx + 1,
        text: l.steps[l.steps.length - 1].text,
        pt: l.points[l.points.length - 1],
        dist: l.distance,
      })),
    };
  }

  optimizeVisitOrder(startTarget, stopTargets, roundTrip = false, options = {}) {
    if (stopTargets.length <= 1) return stopTargets;
    const allTargets = [startTarget, ...stopTargets];
    const n = allTargets.length;
    const dist = Array.from({ length: n }, () => new Array(n).fill(0));

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const path = this.findPathNodes(this.getNodeId(allTargets[i]), this.getNodeId(allTargets[j]), options);
        const d = path ? path.distance : 9999;
        dist[i][j] = d;
        dist[j][i] = d;
      }
    }

    const unvisited = new Set(stopTargets.map((_, i) => i + 1));
    const order = [];
    let cur = 0;
    while (unvisited.size > 0) {
      let best = null, bestD = Infinity;
      for (const cand of unvisited) {
        if (dist[cur][cand] < bestD) { bestD = dist[cur][cand]; best = cand; }
      }
      order.push(best);
      unvisited.delete(best);
      cur = best;
    }

    const routeCost = (ord) => {
      let c = dist[0][ord[0]];
      for (let i = 0; i < ord.length - 1; i++) c += dist[ord[i]][ord[i + 1]];
      if (roundTrip) c += dist[ord[ord.length - 1]][0];
      return c;
    };

    let improved = true;
    while (improved) {
      improved = false;
      for (let i = 0; i < order.length - 1; i++) {
        for (let k = i + 1; k < order.length; k++) {
          const candidate = [
            ...order.slice(0, i),
            ...order.slice(i, k + 1).reverse(),
            ...order.slice(k + 1),
          ];
          if (routeCost(candidate) + 0.01 < routeCost(order)) {
            order.splice(0, order.length, ...candidate);
            improved = true;
          }
        }
      }
    }

    return order.map(idx => allTargets[idx]);
  }

  findNearestByType(fromTarget, types, options = {}) {
    const startNodeId = this.getNodeId(fromTarget);
    const typeSet = new Set(Array.isArray(types) ? types : [types]);
    const candidates = this.data.facilities.filter(f => typeSet.has(f.type) && !f.restricted);

    let best = null;
    let bestDist = Infinity;
    for (const fac of candidates) {
      if (options.accessibleOnly && fac.accessible === false) continue;
      const target = { kind: 'facility', id: fac.id, item: fac };
      const path = this.findPathNodes(startNodeId, this.getNodeId(target), options);
      if (path && path.distance < bestDist) {
        bestDist = path.distance;
        best = { facility: fac, distance: Math.max(2, Math.round(path.distance * this.scale)) };
      }
    }
    return best;
  }
}

export { WayfindingEngine as RoutingEngine };
