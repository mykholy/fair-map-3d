import { t } from './i18n.js';

export class IndoorRouter {
  constructor(data) {
    this.data = data;
    this.nodes = new Map(data.navgraph.nodes.map(n => [n.id, n]));
    this.adj = new Map();

    for (const n of data.navgraph.nodes) {
      this.adj.set(n.id, []);
    }
    for (const e of data.navgraph.edges) {
      // Slight 5% preference for wide main aisles (>= 4.4m) to reduce congestion
      const cost = e.aisleWidth >= 4.4 ? e.dist * 0.95 : e.dist;
      this.adj.get(e.from)?.push({ to: e.to, dist: e.dist, cost, aisleWidth: e.aisleWidth });
      this.adj.get(e.to)?.push({ to: e.from, dist: e.dist, cost, aisleWidth: e.aisleWidth });
    }
  }

  getNodeId(target) {
    const item = target?.item || target;
    return item?.navNodeId || this.data.navgraph.nodes[0].id;
  }

  // A* shortest path on orthogonal aisle graph
  findPathNodes(startId, goalId) {
    if (startId === goalId) {
      const n = this.nodes.get(startId);
      return n ? { nodes: [n], distance: 0 } : null;
    }

    const goal = this.nodes.get(goalId);
    const start = this.nodes.get(startId);
    if (!start || !goal) return null;

    const open = new Set([startId]);
    const cameFrom = new Map();
    const gScore = new Map([[startId, 0]]);
    const distScore = new Map([[startId, 0]]);
    const fScore = new Map([[startId, Math.hypot(goal.x - start.x, goal.y - start.y) * 0.95]]);

    while (open.size > 0) {
      let current = null;
      let bestF = Infinity;
      for (const id of open) {
        const f = fScore.get(id) ?? Infinity;
        if (f < bestF) { bestF = f; current = id; }
      }
      if (current === goalId) {
        const path = [];
        let cur = current;
        while (cur) {
          path.push(this.nodes.get(cur));
          cur = cameFrom.get(cur);
        }
        path.reverse();
        return { nodes: path, distance: distScore.get(goalId) || 0 };
      }

      open.delete(current);
      const curG = gScore.get(current) ?? Infinity;
      const curDist = distScore.get(current) ?? Infinity;

      for (const edge of (this.adj.get(current) || [])) {
        const tentativeG = curG + edge.cost;
        if (tentativeG < (gScore.get(edge.to) ?? Infinity)) {
          cameFrom.set(edge.to, current);
          gScore.set(edge.to, tentativeG);
          distScore.set(edge.to, curDist + edge.dist);
          const nextNode = this.nodes.get(edge.to);
          const h = Math.hypot(goal.x - nextNode.x, goal.y - nextNode.y) * 0.95;
          fScore.set(edge.to, tentativeG + h);
          open.add(edge.to);
        }
      }
    }
    return null;
  }

  // Collapse collinear intermediate nodes so turns are crisp
  simplifyPolyline(pts) {
    if (pts.length <= 2) return pts;
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = out[out.length - 1];
      const b = pts[i];
      const c = pts[i + 1];
      const v1x = b[0] - a[0], v1y = b[1] - a[1];
      const v2x = c[0] - b[0], v2y = c[1] - b[1];
      const len1 = Math.hypot(v1x, v1y);
      const len2 = Math.hypot(v2x, v2y);
      if (len1 < 0.05 || len2 < 0.05) continue;
      const cross = Math.abs((v1x * v2y - v1y * v2x) / (len1 * len2));
      if (cross > 0.05) out.push(b);
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  // Smooth 90-degree corners with quadratic Bezier fillets (radius ~1.1m)
  filletCorners(pts, radius = 1.1) {
    if (pts.length <= 2) return pts;
    const smooth = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const v1x = p0[0] - p1[0], v1y = p0[1] - p1[1];
      const v2x = p2[0] - p1[0], v2y = p2[1] - p1[1];
      const d1 = Math.hypot(v1x, v1y);
      const d2 = Math.hypot(v2x, v2y);
      const r = Math.min(radius, d1 * 0.4, d2 * 0.4);
      if (r < 0.15) {
        smooth.push(p1);
        continue;
      }
      const startPt = [p1[0] + (v1x / d1) * r, p1[1] + (v1y / d1) * r];
      const endPt = [p1[0] + (v2x / d2) * r, p1[1] + (v2y / d2) * r];
      const steps = 4;
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const inv = 1 - u;
        const x = inv * inv * startPt[0] + 2 * inv * u * p1[0] + u * u * endPt[0];
        const y = inv * inv * startPt[1] + 2 * inv * u * p1[1] + u * u * endPt[1];
        smooth.push([+x.toFixed(2), +y.toFixed(2)]);
      }
    }
    smooth.push(pts[pts.length - 1]);
    return smooth;
  }

  findNearestBoothLandmark(pt, excludeId = null) {
    let best = null;
    let bestD = 9.0; // within 9m radius
    for (const b of this.data.booths) {
      if (b.id === excludeId) continue;
      const cx = b.x + b.w / 2;
      const cy = b.y + b.d / 2;
      const d = Math.hypot(cx - pt[0], cy - pt[1]);
      if (d < bestD) { bestD = d; best = b; }
    }
    return best;
  }

  buildTurnByTurn(simplifiedPts, fromTarget, toTarget, lang) {
    const steps = [];
    const fromName = fromTarget ? (lang === 'ar' ? (fromTarget.item.nameAr || fromTarget.item.code) : (fromTarget.item.nameEn || fromTarget.item.code)) : '';
    if (fromName) {
      steps.push({ kind: 'start', icon: 'start', text: t(lang, 'startFrom', fromName), pt: simplifiedPts[0] });
    }

    for (let i = 0; i < simplifiedPts.length - 1; i++) {
      const a = simplifiedPts[i];
      const b = simplifiedPts[i + 1];
      const segDist = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]));
      if (segDist >= 2) {
        steps.push({ kind: 'straight', icon: 'straight', dist: segDist, text: t(lang, 'walkForward', segDist), pt: a });
      }

      if (i < simplifiedPts.length - 2) {
        const c = simplifiedPts[i + 2];
        const v1x = b[0] - a[0], v1y = b[1] - a[1];
        const v2x = c[0] - b[0], v2y = c[1] - b[1];
        const cross = v1x * v2y - v1y * v2x;
        const dot = v1x * v2x + v1y * v2y;
        const angleDeg = Math.atan2(cross, dot) * (180 / Math.PI);
        if (Math.abs(angleDeg) > 25) {
          const landmarkBooth = this.findNearestBoothLandmark(b, toTarget?.id);
          const landmarkText = landmarkBooth ? t(lang, 'boothPrefix', landmarkBooth.code) : '';
          // In SVG (y downward): positive cross = clockwise = RIGHT turn; negative cross = LEFT turn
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

    // Arrival side relative to final walking vector
    let side = null;
    if (simplifiedPts.length >= 2 && toTarget) {
      const prev = simplifiedPts[simplifiedPts.length - 2];
      const last = simplifiedPts[simplifiedPts.length - 1];
      const item = toTarget.item;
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
        : (lang === 'ar' ? toTarget.item.nameAr : toTarget.item.nameEn))
      : '';
    steps.push({
      kind: 'arrive',
      icon: 'arrive',
      text: t(lang, 'arrivedAt', destLabel, side),
      pt: simplifiedPts[simplifiedPts.length - 1],
    });

    return steps;
  }

  computeRoute(fromTarget, toTarget, lang = 'ar') {
    const startNodeId = this.getNodeId(fromTarget);
    const endNodeId = this.getNodeId(toTarget);
    const res = this.findPathNodes(startNodeId, endNodeId);
    if (!res) return null;

    const rawPts = res.nodes.map(n => [n.x, n.y]);

    // Prepend gate/facility physical start point if slightly offset from aisle
    const fromItem = fromTarget.item;
    if (fromTarget.kind === 'facility') {
      const d = Math.hypot(fromItem.x - rawPts[0][0], fromItem.y - rawPts[0][1]);
      if (d > 0.5 && d < 12) rawPts.unshift([fromItem.x, fromItem.y]);
    }

    const simplified = this.simplifyPolyline(rawPts);
    const smoothPoints = this.filletCorners(simplified, 1.15);
    let exactDist = 0;
    for (let i = 0; i < simplified.length - 1; i++) {
      exactDist += Math.hypot(simplified[i + 1][0] - simplified[i][0], simplified[i + 1][1] - simplified[i][1]);
    }
    const distance = Math.max(5, Math.round(exactDist));
    const minutes = Math.max(1, Math.round(distance / 75));
    const steps = this.buildTurnByTurn(simplified, fromTarget, toTarget, lang);

    return {
      isMultiStop: false,
      from: fromTarget,
      to: toTarget,
      points: smoothPoints,
      rawPoints: simplified,
      distance,
      minutes,
      steps,
    };
  }

  computeMultiStopRoute(startTarget, stopTargets, roundTrip = false, lang = 'ar') {
    if (!startTarget || stopTargets.length === 0) return null;
    const sequence = [startTarget, ...stopTargets];
    if (roundTrip) sequence.push(startTarget);

    let allSmooth = [];
    let totalDistance = 0;
    const legs = [];

    for (let i = 0; i < sequence.length - 1; i++) {
      const leg = this.computeRoute(sequence[i], sequence[i + 1], lang);
      if (!leg) continue;
      totalDistance += leg.distance;
      legs.push(leg);
      if (allSmooth.length > 0) {
        allSmooth = allSmooth.concat(leg.points.slice(1));
      } else {
        allSmooth = [...leg.points];
      }
    }

    return {
      isMultiStop: true,
      from: startTarget,
      to: stopTargets[stopTargets.length - 1],
      stops: stopTargets,
      roundTrip,
      points: allSmooth,
      distance: totalDistance,
      minutes: Math.max(1, Math.round(totalDistance / 75)),
      legs,
      steps: legs.flatMap((l, idx) => [
        { kind: 'leg', icon: 'stop', stopNum: idx + 1, text: l.steps[l.steps.length - 1].text, pt: l.points[l.points.length - 1], dist: l.distance },
      ]),
    };
  }

  // Nearest Neighbor + 2-Opt Swap TSP Optimization for Visit Planner
  optimizeVisitOrder(startTarget, stopTargets, roundTrip = false) {
    if (stopTargets.length <= 1) return stopTargets;

    const allTargets = [startTarget, ...stopTargets];
    const n = allTargets.length;
    const dist = Array.from({ length: n }, () => new Array(n).fill(0));

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const path = this.findPathNodes(this.getNodeId(allTargets[i]), this.getNodeId(allTargets[j]));
        const d = path ? path.distance : 9999;
        dist[i][j] = d;
        dist[j][i] = d;
      }
    }

    // Nearest Neighbor starting at index 0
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

    // 2-Opt refinement (keeping index 0 fixed at start)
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
          const candidate = [
            ...order.slice(0, i),
            ...order.slice(i, k + 1).reverse(),
            ...order.slice(k + 1),
          ];
          if (routeCost(candidate) + 0.01 < curCost) {
            order.splice(0, order.length, ...candidate);
            improved = true;
          }
        }
      }
    }

    return order.slice(1).map(idx => allTargets[idx]);
  }

  findNearestByType(fromTarget, facilityType) {
    const candidates = this.data.facilities.filter(f => f.type === facilityType);
    let best = null;
    let bestDist = Infinity;
    const startNode = this.getNodeId(fromTarget);
    for (const fac of candidates) {
      const res = this.findPathNodes(startNode, fac.navNodeId);
      if (res && res.distance < bestDist) {
        bestDist = res.distance;
        best = { facility: fac, distance: Math.round(res.distance) };
      }
    }
    return best;
  }
}
