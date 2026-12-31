/**
 * WayfindingEngine — Professional Indoor A* Navigation & Multi-Stop Optimizer (Phase 7)
 *
 * Supports:
 * - Booth-to-booth, entrance-to-booth, facility-to-facility, and custom map-picked origins
 * - Wheelchair-accessible routing (accessibleOnly = true -> avoids stairs/inaccessible edges & uses elevators)
 * - Restricted VIP/Staff area avoidance (unless user explicitly routes to a VIP destination)
 * - Temporarily closed edges (closedEdgeIds Set editable via Map Studio)
 * - Multi-floor transitions (F1 <-> F2 via elevator or stairs)
 * - Obstacle-safe rounded corner fillets & exact entrance corner endpoint connection
 * - Calibrated metric distances, estimated walk time, section entry callouts & landmark turn-by-turn
 */
import { t } from '../i18n.js';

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
    for (const e of data.navgraph.edges) {
      const baseCost = e.aisleWidth >= 4.4 ? e.dist * 0.94 : e.dist;
      const entryA = { id: e.id, to: e.to, dist: e.dist, cost: baseCost, aisleWidth: e.aisleWidth, accessible: e.accessible !== false, restricted: Boolean(e.restricted), closed: Boolean(e.closed), transitionType: e.transitionType || null };
      const entryB = { ...entryA, to: e.from };
      this.adj.get(e.from)?.push(entryA);
      this.adj.get(e.to)?.push(entryB);
    }
  }

  findNearestNode(x, y, floorId = 'F1') {
    let best = null;
    let bestD = Infinity;
    for (const n of this.nodes.values()) {
      if ((n.floorId || 'F1') !== floorId) continue;
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best || this.data.navgraph.nodes[0];
  }

  getNodeId(target) {
    const item = target?.item || target;
    if (item?.navNodeId && this.nodes.has(item.navNodeId)) return item.navNodeId;
    const floorId = item?.floorId || 'F1';
    const [x, y] = Array.isArray(item?.entry) ? item.entry : [item?.x ?? 75, item?.y ?? 95];
    return this.findNearestNode(x, y, floorId).id;
  }

  /**
   * Computes exact accessible entrance anchor on the booth/zone boundary facing the aisle
   * so routes terminate cleanly at the booth entrance without cutting inside the booth!
   */
  getExactEntrancePoint(target, aisleNode) {
    if (!target) return [aisleNode.x, aisleNode.y, aisleNode.floorId || 'F1'];
    const item = target.item || target;
    const floorId = item.floorId || 'F1';
    if (target.kind === 'booth' || target.kind === 'zone') {
      const open = item.openSides || ['south'];
      let ex = Math.max(item.x + 0.4, Math.min(item.x + item.w - 0.4, aisleNode.x));
      let ey = Math.max(item.y + 0.4, Math.min(item.y + item.d - 0.4, aisleNode.y));
      if (open.includes('south') && aisleNode.y >= item.y + item.d * 0.5) ey = +(item.y + item.d + 0.18).toFixed(2);
      else if (open.includes('north') && aisleNode.y <= item.y + item.d * 0.5) ey = +(item.y - 0.18).toFixed(2);
      else if (open.includes('east') && aisleNode.x >= item.x + item.w * 0.5) ex = +(item.x + item.w + 0.18).toFixed(2);
      else if (open.includes('west') && aisleNode.x <= item.x + item.w * 0.5) ex = +(item.x - 0.18).toFixed(2);
      return [ex, ey, floorId];
    }
    return [item.x, item.y, floorId];
  }

  findPathNodes(startId, goalId, options = {}) {
    const { accessibleOnly = false, allowRestricted = false, closedEdges = null } = options;
    if (startId === goalId) {
      const n = this.nodes.get(startId);
      return n ? { nodes: [n], transitions: [], distance: 0 } : null;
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
    const fScore = new Map([[startId, Math.hypot(goal.x - start.x, goal.y - start.y) * 0.92 + floorPenalty]]);

    while (open.size > 0) {
      let current = null;
      let bestF = Infinity;
      for (const id of open) {
        const f = fScore.get(id) ?? Infinity;
        if (f < bestF) { bestF = f; current = id; }
      }

      if (current === goalId) {
        const path = [];
        const transitions = [];
        let cur = current;
        while (cur) {
          path.push(this.nodes.get(cur));
          const used = edgeUsed.get(cur);
          if (used?.transitionType) transitions.push({ atNodeId: cur, type: used.transitionType });
          cur = cameFrom.get(cur);
        }
        path.reverse();
        transitions.reverse();
        return { nodes: path, transitions, distance: distScore.get(goalId) || 0 };
      }

      open.delete(current);
      const curG = gScore.get(current) ?? Infinity;
      const curDist = distScore.get(current) ?? Infinity;

      for (const edge of (this.adj.get(current) || [])) {
        if (edge.closed || (closedEdges && closedEdges.has(edge.id))) continue;
        if (accessibleOnly && !edge.accessible) continue;
        if (!allowRestricted && edge.restricted) continue;
        if (accessibleOnly && edge.aisleWidth < 1.5) continue;

        const tentativeG = curG + edge.cost;
        if (tentativeG < (gScore.get(edge.to) ?? Infinity)) {
          cameFrom.set(edge.to, current);
          edgeUsed.set(edge.to, edge);
          gScore.set(edge.to, tentativeG);
          distScore.set(edge.to, curDist + edge.dist);
          const nxt = this.nodes.get(edge.to);
          const fp = nxt.floorId === goal.floorId ? 0 : 10;
          const h = Math.hypot(goal.x - nxt.x, goal.y - nxt.y) * 0.92 + fp;
          fScore.set(edge.to, tentativeG + h);
          open.add(edge.to);
        }
      }
    }
    return null;
  }

  simplifyPolyline(pts) {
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
      if (cross > 0.04) out.push(b);
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  pointHitsBooth(x, y, floorId) {
    for (const b of this.data.booths) {
      if (b.floorId !== floorId) continue;
      if (x > b.x - 0.1 && x < b.x + b.w + 0.1 && y > b.y - 0.1 && y < b.y + b.d + 0.1) return true;
    }
    return false;
  }

  filletCorners(pts, radius = 1.15) {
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
      const r = Math.min(radius, d1 * 0.38, d2 * 0.38);
      if (r < 0.18) {
        smooth.push(p1);
        continue;
      }
      const startPt = [p1[0] + (v1x / d1) * r, p1[1] + (v1y / d1) * r];
      const endPt = [p1[0] + (v2x / d2) * r, p1[1] + (v2y / d2) * r];
      const midX = 0.25 * startPt[0] + 0.5 * p1[0] + 0.25 * endPt[0];
      const midY = 0.25 * startPt[1] + 0.5 * p1[1] + 0.25 * endPt[1];
      // Guarantee rounded fillet never cuts into a corner booth!
      if (this.pointHitsBooth(midX, midY, p1[2])) {
        smooth.push(p1);
        continue;
      }
      const steps = 4;
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const inv = 1 - u;
        const x = inv * inv * startPt[0] + 2 * inv * u * p1[0] + u * u * endPt[0];
        const y = inv * inv * startPt[1] + 2 * inv * u * p1[1] + u * u * endPt[1];
        smooth.push([+x.toFixed(2), +y.toFixed(2), p1[2]]);
      }
    }
    smooth.push(pts[pts.length - 1]);
    return smooth;
  }

  findNearestBoothLandmark(pt, excludeSet = null) {
    let best = null;
    let bestD = 9.5;
    for (const b of this.data.booths) {
      if ((excludeSet && excludeSet.has(b.id)) || b.floorId !== (pt[2] || 'F1')) continue;
      const cx = b.x + b.w / 2;
      const cy = b.y + b.d / 2;
      const d = Math.hypot(cx - pt[0], cy - pt[1]);
      if (d < bestD) { bestD = d; best = b; }
    }
    return best;
  }

  detectSectionAt(pt) {
    const landmark = this.findNearestBoothLandmark(pt);
    return landmark?.section || null;
  }

  buildTurnByTurn(simplifiedPts, transitions, fromTarget, toTarget, lang) {
    const steps = [];
    const usedLandmarks = new Set(toTarget?.id ? [toTarget.id] : []);
    const fromItem = fromTarget?.item || fromTarget;
    const fromName = fromItem ? (lang === 'ar' ? (fromItem.nameAr || fromItem.code) : (fromItem.nameEn || fromItem.code)) : '';
    if (fromName) {
      steps.push({ kind: 'start', icon: 'start', text: t(lang, 'startFrom', fromName), pt: simplifiedPts[0] });
    }

    let currentSec = this.detectSectionAt(simplifiedPts[0]);

    for (let i = 0; i < simplifiedPts.length - 1; i++) {
      const a = simplifiedPts[i];
      const b = simplifiedPts[i + 1];

      // Multi-floor transition step!
      if (a[2] !== b[2]) {
        const tr = transitions[0]?.type || 'elevator';
        const key = tr === 'stairs' ? 'useStairsToFloor' : 'useElevatorToFloor';
        const floorObj = this.data.venue.floors?.find(f => f.id === b[2]);
        const floorName = floorObj ? (lang === 'ar' ? floorObj.nameAr : floorObj.nameEn) : b[2];
        steps.push({
          kind: 'floor',
          icon: tr === 'stairs' ? 'stairs' : 'elevator',
          text: t(lang, key, floorName),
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
            const landmarkBooth = this.findNearestBoothLandmark(b, usedLandmarks);
            if (landmarkBooth) usedLandmarks.add(landmarkBooth.id);
            const landmarkText = landmarkBooth ? t(lang, 'boothPrefix', landmarkBooth.code) : '';
            const isRight = angleDeg > 0;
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
        ? `${t(lang, 'boothPrefix', toTarget.item.code)} · ${lang === 'ar' ? toTarget.item.publisherAr : toTarget.item.publisherEn}`
        : (lang === 'ar' ? (toTarget.item.nameAr || toTarget.item.code) : (toTarget.item.nameEn || toTarget.item.code)))
      : '';
    steps.push({
      kind: 'arrive',
      icon: 'arrive',
      text: t(lang, 'arrivedAt', destLabel, side),
      pt: simplifiedPts[simplifiedPts.length - 1],
    });

    return steps;
  }

  computeRoute(fromTarget, toTarget, lang = 'ar', options = {}) {
    if (!fromTarget || !toTarget) return null;
    const startNodeId = this.getNodeId(fromTarget);
    const endNodeId = this.getNodeId(toTarget);
    const allowRestricted = Boolean(toTarget.item?.restricted || toTarget.item?.vipOnly || fromTarget.item?.restricted);

    const res = this.findPathNodes(startNodeId, endNodeId, {
      accessibleOnly: Boolean(options.accessibleOnly),
      allowRestricted,
      closedEdges: options.closedEdges || null,
    });
    if (!res) return null;

    const rawPts = res.nodes.map(n => [n.x, n.y, n.floorId || 'F1']);

    // Prepend exact origin entrance if slightly offset from aisle centerline
    const startEntrance = this.getExactEntrancePoint(fromTarget, res.nodes[0]);
    if (Math.hypot(startEntrance[0] - rawPts[0][0], startEntrance[1] - rawPts[0][1]) > 0.35 &&
        Math.hypot(startEntrance[0] - rawPts[0][0], startEntrance[1] - rawPts[0][1]) < 12) {
      rawPts.unshift(startEntrance);
    }

    // Append exact destination booth/facility entrance corner (never inside booth walls!)
    const endEntrance = this.getExactEntrancePoint(toTarget, res.nodes[res.nodes.length - 1]);
    const lastPt = rawPts[rawPts.length - 1];
    if (Math.hypot(endEntrance[0] - lastPt[0], endEntrance[1] - lastPt[1]) > 0.3 &&
        Math.hypot(endEntrance[0] - lastPt[0], endEntrance[1] - lastPt[1]) < 8) {
      rawPts.push(endEntrance);
    }

    const simplified = this.simplifyPolyline(rawPts);
    const smoothPoints = this.filletCorners(simplified, 1.15);

    let exactDist = 0;
    for (let i = 0; i < simplified.length - 1; i++) {
      if (simplified[i][2] !== simplified[i + 1][2]) exactDist += 12;
      else exactDist += Math.hypot(simplified[i + 1][0] - simplified[i][0], simplified[i + 1][1] - simplified[i][1]);
    }
    const distance = Math.max(4, Math.round(exactDist * this.scale));
    const minutes = Math.max(1, Math.round(distance / 75));
    const steps = this.buildTurnByTurn(simplified, res.transitions, fromTarget, toTarget, lang);

    return {
      isMultiStop: false,
      accessibleOnly: Boolean(options.accessibleOnly),
      from: fromTarget,
      to: toTarget,
      points: smoothPoints,
      rawPoints: simplified,
      endEntrance,
      transitions: res.transitions,
      distance,
      minutes,
      steps,
    };
  }

  computeMultiStopRoute(startTarget, stopTargets, roundTrip = false, lang = 'ar', options = {}) {
    if (!startTarget || stopTargets.length === 0) return null;
    const sequence = [startTarget, ...stopTargets];
    if (roundTrip) sequence.push(startTarget);

    let allSmooth = [];
    let totalDistance = 0;
    const legs = [];

    for (let i = 0; i < sequence.length - 1; i++) {
      const leg = this.computeRoute(sequence[i], sequence[i + 1], lang, options);
      if (!leg) return null;
      totalDistance += leg.distance;
      legs.push(leg);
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
      distance: totalDistance,
      minutes: Math.max(1, Math.round(totalDistance / 75)),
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

    const unvisited = new Set(Array.from({ length: n - 1 }, (_, i) => i + 1));
    const order = [0];
    while (unvisited.size > 0) {
      const cur = order[order.length - 1];
      let best = null, bestD = Infinity;
      for (const cand of unvisited) {
        if (dist[cur][cand] < bestD) { bestD = dist[cur][cand]; best = cand; }
      }
      order.push(best);
      unvisited.delete(best);
    }

    const routeCost = (ord) => {
      let sum = 0;
      for (let i = 0; i < ord.length - 1; i++) sum += dist[ord[i]][ord[i + 1]];
      if (roundTrip) sum += dist[ord[ord.length - 1]][ord[0]];
      return sum;
    };

    let improved = true;
    while (improved) {
      improved = false;
      const curCost = routeCost(order);
      for (let i = 1; i < order.length - 1; i++) {
        for (let k = i + 1; k < order.length; k++) {
          const candidate = [...order.slice(0, i), ...order.slice(i, k + 1).reverse(), ...order.slice(k + 1)];
          if (routeCost(candidate) + 0.01 < curCost) {
            order.splice(0, order.length, ...candidate);
            improved = true;
          }
        }
      }
    }

    return order.slice(1).map(idx => allTargets[idx]);
  }

  findNearestByType(fromTarget, facilityType, options = {}) {
    const candidates = this.data.facilities.filter(f => f.type === facilityType && (!options.accessibleOnly || f.accessible !== false));
    let best = null;
    let bestDist = Infinity;
    const startNode = this.getNodeId(fromTarget);
    for (const fac of candidates) {
      if (fac.restricted && !options.allowRestricted) continue;
      const res = this.findPathNodes(startNode, fac.navNodeId, options);
      if (res && res.distance < bestDist) {
        bestDist = res.distance;
        best = { facility: fac, distance: Math.max(2, Math.round(res.distance * this.scale)) };
      }
    }
    return best;
  }
}
