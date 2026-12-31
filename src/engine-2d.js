import { t } from './i18n.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(node);
  return node;
}

const FACILITY_ICONS = {
  gate: 'M4 3h8v14H4v-2h6V5H4V3zm4 6l-3-3v2H1v2h4v2l3-3z',
  restroom: 'M7 3a2 2 0 110 4 2 2 0 010-4zm6 0a2 2 0 110 4 2 2 0 010-4zM5 8h4v5H8v4H6v-4H5V8zm6 0h4l1 5h-2v4h-2v-4h-2l1-5z',
  prayer: 'M10 2c2 2.5 5 4 5 7v8H5V9c0-3 3-4.5 5-7zm0 4c-1.5 1.5-2.5 2.5-2.5 4v5h5v-5c0-1.5-1-2.5-2.5-4z',
  info: 'M10 2a8 8 0 100 16 8 8 0 000-16zm1 12H9V9h2v5zm0-7H9V5h2v2z',
  cafe: 'M4 5h10v6a4 4 0 01-4 4H8a4 4 0 01-4-4V5zm10 1h2a2 2 0 010 4h-2V6zM3 16h12v1.5H3V16z',
  kids: 'M10 2a3 3 0 110 6 3 3 0 010-6zm-5 9a5 5 0 0110 0v5h-3v-3H8v3H5v-5z',
  stage: 'M10 3a3 3 0 013 3v3a3 3 0 01-6 0V6a3 3 0 013-3zm-5 6h1.5a3.5 3.5 0 007 0H15a5 5 0 01-4.25 4.94V16H13v1.5H7V16h2.25v-2.06A5 5 0 015 9z',
  workshop: 'M3 4h14v9H3V4zm2 2v5h10V6H5zm2 9h6v2H7v-2z',
  signing: 'M14.5 2.5l3 3L7 16H4v-3L14.5 2.5z',
};

export class Map2DEngine {
  constructor(svgEl, scaleBarEl, state, data, onSelect) {
    this.svg = svgEl;
    this.scaleBar = scaleBarEl;
    this.state = state;
    this.data = data;
    this.onSelect = onSelect;

    // World bounds in meters
    this.world = { minX: -8, minY: -8, width: 166, height: 122 };
    this.vb = { x: -8, y: -8, w: 166, h: 122 };
    this.animId = null;

    // Pointer pan/pinch state
    this.pointers = new Map();
    this.isDragging = false;
    this.dragMoved = false;
    this.dragStart = null;
    this.pinchStartDist = null;
    this.pinchStartVB = null;

    this.buildSVG();
    this.bindInteractions();
    this.fitAll(false);
  }

  buildSVG() {
    this.svg.innerHTML = '';
    const { hall, sections, zones, gates, mainAisles } = this.data.venue;
    const secColor = new Map(sections.map(s => [s.id, s.color]));

    // Defs (subtle floor pattern & gradients)
    const defs = el('defs', {}, this.svg);
    const pat = el('pattern', { id: 'aisleGrid', width: 6, height: 6, patternUnits: 'userSpaceOnUse' }, defs);
    el('path', { d: 'M 6 0 L 0 0 0 6', fill: 'none', stroke: 'currentColor', 'stroke-opacity': '0.035', 'stroke-width': '0.18' }, pat);

    // 1. Base ground & hall
    el('rect', { class: 'ground', x: -60, y: -60, width: hall.width + 120, height: hall.depth + 120 }, this.svg);
    el('rect', { class: 'unit', x: -3, y: -3, width: hall.width + 6, height: hall.depth + 6, rx: 2 }, this.svg);
    el('polygon', {
      class: 'hall',
      points: `0,0 ${hall.width},0 ${hall.width},${hall.depth} 0,${hall.depth}`,
    }, this.svg);
    el('rect', { class: 'floor-grid', x: 0, y: 0, width: hall.width, height: hall.depth, fill: 'url(#aisleGrid)' }, this.svg);

    // Wide main aisle highlights (>= 4.4m)
    this.gAisles = el('g', { class: 'aisles' }, this.svg);
    for (const a of mainAisles) {
      el('line', {
        class: 'main-aisle',
        x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2,
        'stroke-width': a.width,
      }, this.gAisles);
    }

    // 2. Zones (rect.z.zone.t-*)
    this.gZones = el('g', { class: 'zones' }, this.svg);
    for (const z of zones) {
      const r = el('rect', {
        class: `z zone t-${z.type}`,
        x: z.x, y: z.y, width: z.w, height: z.d, rx: 0.7,
        'data-zone-id': z.id,
        style: `--zc:${z.color}`,
      }, this.gZones);
      r.addEventListener('click', (e) => {
        if (this.dragMoved) return;
        e.stopPropagation();
        this.onSelect({ kind: 'zone', id: z.id, item: z });
      });
    }

    // 3. Booths
    this.gBooths = el('g', { class: 'booths' }, this.svg);
    this.boothRects = new Map();
    for (const b of this.data.booths) {
      const fill = secColor.get(b.section) || '#888';
      const rect = el('rect', {
        class: `booth sec-${b.section}`,
        x: b.x, y: b.y, width: b.w, height: b.d, rx: 0.35,
        fill,
        'data-booth-id': b.id,
      }, this.gBooths);
      rect.addEventListener('click', (e) => {
        if (this.dragMoved) return;
        e.stopPropagation();
        this.onSelect({ kind: 'booth', id: b.id, item: b });
      });
      this.boothRects.set(b.id, rect);
    }

    // 4. Booth codes & dimensions (g.codes)
    this.gCodes = el('g', { class: 'codes' }, this.svg);
    this.renderCodes();

    // 5. Section badges (g.secl)
    this.gSecL = el('g', { class: 'secl' }, this.svg);
    for (const s of sections) {
      const g = el('g', { class: 'sec-badge', transform: `translate(${s.center[0]}, ${s.center[1]})` }, this.gSecL);
      el('circle', { r: 2.5, fill: s.color, class: 'sec-bg' }, g);
      const txt = el('text', { class: 'sec-txt', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g);
      txt.textContent = s.id;
    }

    // 6. Zone labels (g.zl)
    this.gZoneLabels = el('g', { class: 'zl' }, this.svg);
    this.renderZoneLabels();

    // 7. Gates (g.gates)
    this.gGates = el('g', { class: 'gates' }, this.svg);
    this.renderGates();

    // 8. Quick filter layer (g.flt)
    this.gFilter = el('g', { class: 'flt' }, this.svg);

    // 9. Route polylines (g.rt)
    this.gRoute = el('g', { class: 'rt' }, this.svg);

    // 10. Highlight & destination pin (g.hl)
    this.gHighlight = el('g', { class: 'hl' }, this.svg);

    // 11. Live status & user location (g.live, g.me)
    this.gLive = el('g', { class: 'live' }, this.svg);
    this.gMe = el('g', { class: 'me' }, this.svg);

    // Background click clears selection? Keep non-destructive; clicking empty hall does nothing disruptive
    this.renderUserLocation();
  }

  renderCodes() {
    this.gCodes.innerHTML = '';
    const lang = this.state.lang;
    for (const b of this.data.booths) {
      const cx = b.x + b.w / 2;
      const cy = b.y + b.d / 2;
      const g = el('g', { class: 'bcode', 'data-booth-id': b.id }, this.gCodes);
      const codeTxt = el('text', {
        class: 'code-main',
        x: cx,
        y: b.d >= 5 ? cy - 0.5 : cy - 0.2,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
      }, g);
      codeTxt.textContent = b.code;

      const dimTxt = el('text', {
        class: 'code-dim',
        x: cx,
        y: b.d >= 5 ? cy + 1.0 : cy + 0.85,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
      }, g);
      dimTxt.textContent = lang === 'ar' ? b.sizeLabelAr : b.sizeLabelEn;
    }
  }

  renderZoneLabels() {
    this.gZoneLabels.innerHTML = '';
    const lang = this.state.lang;
    for (const z of this.data.venue.zones) {
      const cx = z.x + z.w / 2;
      const cy = z.y + z.d / 2;
      const txt = el('text', {
        class: 'zone-txt',
        x: cx, y: cy,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
      }, this.gZoneLabels);
      txt.textContent = lang === 'ar' ? z.nameAr : z.nameEn;
    }
  }

  renderGates() {
    this.gGates.innerHTML = '';
    const lang = this.state.lang;
    for (const gate of this.data.venue.gates) {
      const g = el('g', {
        class: `gate-marker ${gate.main ? 'main-gate' : ''}`,
        transform: `translate(${gate.x}, ${gate.y})`,
      }, this.gGates);
      el('rect', { x: -2.4, y: -1.5, width: 4.8, height: 3.0, rx: 0.9, class: 'gate-pill' }, g);
      const num = el('text', { class: 'gate-num', x: 0, y: 0.05, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g);
      num.textContent = gate.number;

      const lblY = gate.side === 'south' ? 3.2 : (gate.side === 'west' ? -2.8 : -2.8);
      const lbl = el('text', { class: 'gate-lbl', x: 0, y: lblY, 'text-anchor': 'middle' }, g);
      lbl.textContent = lang === 'ar' ? gate.shortAr : gate.shortEn;

      g.addEventListener('click', (e) => {
        if (this.dragMoved) return;
        e.stopPropagation();
        const fac = this.data.facilities.find(f => f.id === gate.id);
        if (fac) this.onSelect({ kind: 'facility', id: fac.id, item: fac });
      });
    }
  }

  updateLanguage() {
    this.renderCodes();
    this.renderZoneLabels();
    this.renderGates();
    this.renderHighlight();
    this.renderScaleBar();
  }

  applyViewBox() {
    const rect = this.svg.getBoundingClientRect();
    const cw = Math.max(rect.width || window.innerWidth, 1);
    const ch = Math.max(rect.height || window.innerHeight, 1);
    const aspect = cw / ch;

    // Keep viewBox aspect ratio matched to viewport
    const curW = this.vb.w;
    const curH = curW / aspect;
    const cy = this.vb.y + this.vb.h / 2;
    this.vb.h = curH;
    this.vb.y = cy - curH / 2;

    this.svg.setAttribute('viewBox', `${this.vb.x.toFixed(2)} ${this.vb.y.toFixed(2)} ${this.vb.w.toFixed(2)} ${this.vb.h.toFixed(2)}`);

    // Zoom-adaptive --u (world meters per screen pixel) + LOD classes
    const u = this.vb.w / cw;
    this.svg.style.setProperty('--u', u.toFixed(4));
    this.svg.classList.toggle('far', u > 0.16);
    this.svg.classList.toggle('mid', u <= 0.16 && u > 0.085);
    this.svg.classList.toggle('near', u <= 0.085);

    this.renderScaleBar(u);
  }

  renderScaleBar(uOverride) {
    if (!this.scaleBar) return;
    const rect = this.svg.getBoundingClientRect();
    const cw = Math.max(rect.width || window.innerWidth, 1);
    const u = uOverride || (this.vb.w / cw);
    const niceMeters = [2, 5, 10, 20, 50, 100];
    let chosen = 20;
    for (const m of niceMeters) {
      const px = m / u;
      if (px >= 52 && px <= 135) { chosen = m; break; }
      if (px > 135) { chosen = m; break; }
    }
    const barPx = Math.min(140, Math.max(40, Math.round(chosen / u)));
    const lineEl = this.scaleBar.querySelector('.scale-line');
    const lblEl = this.scaleBar.querySelector('.scale-lbl');
    if (lineEl) lineEl.style.width = `${barPx}px`;
    if (lblEl) lblEl.textContent = `${chosen} ${t(this.state.lang, 'metersUnit')}`;
  }

  animateViewBox(targetVB, duration = 420) {
    if (this.animId) cancelAnimationFrame(this.animId);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || duration <= 0) {
      this.vb = { ...targetVB };
      this.applyViewBox();
      return;
    }
    const startVB = { ...this.vb };
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const e = 1 - Math.pow(1 - p, 3);
      this.vb.x = startVB.x + (targetVB.x - startVB.x) * e;
      this.vb.y = startVB.y + (targetVB.y - startVB.y) * e;
      this.vb.w = startVB.w + (targetVB.w - startVB.w) * e;
      this.vb.h = startVB.h + (targetVB.h - startVB.h) * e;
      this.applyViewBox();
      if (p < 1) this.animId = requestAnimationFrame(step);
      else this.animId = null;
    };
    this.animId = requestAnimationFrame(step);
  }

  fitAll(animate = true) {
    const rect = this.svg.getBoundingClientRect();
    const aspect = (rect.width || window.innerWidth) / Math.max(rect.height || window.innerHeight, 1);
    const padX = 24;
    const w = Math.max(this.world.width + padX, (this.world.height + 16) * aspect);
    const h = w / aspect;
    // Slight offset to account for floating sidebar on desktop
    const isDesktop = window.innerWidth >= 760;
    const sidebarShift = isDesktop ? (this.state.lang === 'ar' ? 16 : -16) : 0;
    const target = {
      x: 75 - w / 2 + sidebarShift,
      y: 52 - h / 2,
      w,
      h,
    };
    this.animateViewBox(target, animate ? 450 : 0);
  }

  flyTo(cx, cy, targetWidth = 46) {
    const rect = this.svg.getBoundingClientRect();
    const aspect = (rect.width || window.innerWidth) / Math.max(rect.height || window.innerHeight, 1);
    const w = Math.min(170, Math.max(24, targetWidth));
    const h = w / aspect;
    const isDesktop = window.innerWidth >= 760;
    const sidebarShift = isDesktop ? (this.state.lang === 'ar' ? w * 0.14 : -w * 0.14) : 0;
    this.animateViewBox({ x: cx - w / 2 + sidebarShift, y: cy - h / 2, w, h }, 480);
  }

  fitPoints(points) {
    if (!points || points.length === 0) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of points) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const spanW = Math.max(36, (maxX - minX) * 1.55 + 16);
    const rect = this.svg.getBoundingClientRect();
    const aspect = (rect.width || window.innerWidth) / Math.max(rect.height || window.innerHeight, 1);
    const spanH = Math.max(28, (maxY - minY) * 1.55 + 16);
    const w = Math.max(spanW, spanH * aspect);
    this.flyTo(cx, cy, w);
  }

  zoomBy(factor, clientX = null, clientY = null) {
    const rect = this.svg.getBoundingClientRect();
    const rx = clientX !== null ? (clientX - rect.left) / rect.width : 0.5;
    const ry = clientY !== null ? (clientY - rect.top) / rect.height : 0.5;
    const newW = Math.min(240, Math.max(18, this.vb.w * factor));
    const ratio = newW / this.vb.w;
    const newH = this.vb.h * ratio;
    const newX = this.vb.x + (this.vb.w - newW) * rx;
    const newY = this.vb.y + (this.vb.h - newH) * ry;
    this.vb = { x: newX, y: newY, w: newW, h: newH };
    this.applyViewBox();
  }

  bindInteractions() {
    this.svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.14 : 0.88;
      this.zoomBy(factor, e.clientX, e.clientY);
    }, { passive: false });

    this.svg.addEventListener('pointerdown', (e) => {
      this.svg.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.isDragging = true;
        this.dragMoved = false;
        this.dragStart = { x: e.clientX, y: e.clientY, vb: { ...this.vb } };
      } else if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        this.pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.pinchStartVB = { ...this.vb };
      }
    });

    this.svg.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 2 && this.pinchStartDist) {
        const pts = [...this.pointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const factor = this.pinchStartDist / Math.max(dist, 10);
        const newW = Math.min(240, Math.max(18, this.pinchStartVB.w * factor));
        const ratio = newW / this.pinchStartVB.w;
        const newH = this.pinchStartVB.h * ratio;
        this.vb = {
          x: this.pinchStartVB.x + (this.pinchStartVB.w - newW) * 0.5,
          y: this.pinchStartVB.y + (this.pinchStartVB.h - newH) * 0.5,
          w: newW,
          h: newH,
        };
        this.dragMoved = true;
        this.applyViewBox();
      } else if (this.isDragging && this.dragStart) {
        const dx = e.clientX - this.dragStart.x;
        const dy = e.clientY - this.dragStart.y;
        if (Math.hypot(dx, dy) > 4) this.dragMoved = true;
        const rect = this.svg.getBoundingClientRect();
        const scaleX = this.dragStart.vb.w / Math.max(rect.width, 1);
        const scaleY = this.dragStart.vb.h / Math.max(rect.height, 1);
        this.vb.x = this.dragStart.vb.x - dx * scaleX;
        this.vb.y = this.dragStart.vb.y - dy * scaleY;
        this.applyViewBox();
      }
    });

    const endPointer = (e) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinchStartDist = null;
      if (this.pointers.size === 0) {
        this.isDragging = false;
        this.dragStart = null;
        setTimeout(() => { this.dragMoved = false; }, 20);
      }
    };
    this.svg.addEventListener('pointerup', endPointer);
    this.svg.addEventListener('pointercancel', endPointer);

    window.addEventListener('resize', () => {
      if (this.state.view === '2d') this.applyViewBox();
    });
  }

  renderHighlight() {
    this.gHighlight.innerHTML = '';
    const sel = this.state.selected;
    if (!sel) return;

    const item = sel.item;
    if (sel.kind === 'booth' || sel.kind === 'zone') {
      el('rect', {
        class: 'hs',
        x: item.x - 0.35, y: item.y - 0.35,
        width: item.w + 0.7, height: item.d + 0.7,
        rx: 0.6,
      }, this.gHighlight);

      // Compact teardrop destination pin anchored at top edge so booth code remains readable
      const cx = item.x + item.w / 2;
      const topY = item.y;
      const pin = el('g', { class: 'pin dest', transform: `translate(${cx}, ${topY})` }, this.gHighlight);
      el('path', {
        class: 'pin-body',
        d: 'M0,0 C-1.05,-1.4 -1.9,-2.4 -1.9,-3.5 A1.9,1.9 0 1,1 1.9,-3.5 C1.9,-2.4 1.05,-1.4 0,0 Z',
      }, pin);
      const label = el('text', { class: 'pin-txt', x: 0, y: -3.5, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, pin);
      label.textContent = sel.kind === 'booth' ? item.code : '★';
    } else if (sel.kind === 'facility') {
      const pin = el('g', { class: 'pin dest', transform: `translate(${item.x}, ${item.y})` }, this.gHighlight);
      el('circle', { r: 2.0, class: 'hs-circle' }, pin);
      el('path', {
        class: 'pin-body',
        d: 'M0,0 C-1.05,-1.4 -1.9,-2.4 -1.9,-3.5 A1.9,1.9 0 1,1 1.9,-3.5 C1.9,-2.4 1.05,-1.4 0,0 Z',
      }, pin);
      const label = el('text', { class: 'pin-txt', x: 0, y: -3.5, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, pin);
      label.textContent = item.code || '•';
    }
  }

  renderRoute() {
    this.gRoute.innerHTML = '';
    const route = this.state.route;
    if (!route || !route.points || route.points.length < 2) return;

    const ptStr = route.points.map(p => `${p[0]},${p[1]}`).join(' ');
    // 3 stacked polylines matching original: casing (.rc), core (.rl), animated white dashed flow (.flow)
    el('polyline', { class: 'rc', points: ptStr, fill: 'none' }, this.gRoute);
    el('polyline', { class: 'rl', points: ptStr, fill: 'none' }, this.gRoute);
    el('polyline', { class: 'flow', points: ptStr, fill: 'none' }, this.gRoute);

    // Start circle
    const startPt = route.points[0];
    el('circle', { class: 'rt-start', cx: startPt[0], cy: startPt[1], r: 1.3 }, this.gRoute);

    // Numbered stop markers if multi-stop visit route
    if (route.isMultiStop && route.stops) {
      route.stops.forEach((st, idx) => {
        const [sx, sy] = this.state.getTargetCoords(st);
        const g = el('g', { class: 'stopn-svg', transform: `translate(${sx}, ${sy})` }, this.gRoute);
        el('circle', { r: 2.0, class: 'stopn-bg' }, g);
        const txt = el('text', { class: 'stopn-txt', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g);
        txt.textContent = String(idx + 1);
      });
    }
  }

  renderFilter() {
    this.gFilter.innerHTML = '';
    const filter = this.state.activeFilter;
    this.svg.classList.toggle('is-filtered', Boolean(filter));
    if (!filter) return;

    const matches = this.data.facilities.filter(f => f.type === filter);
    for (const fac of matches) {
      const g = el('g', {
        class: 'flt-pin',
        transform: `translate(${fac.x}, ${fac.y})`,
      }, this.gFilter);
      el('circle', { r: 3.4, class: 'halo' }, g);
      el('circle', { r: 2.1, class: 'flt-dot' }, g);
      const iconG = el('g', { transform: 'translate(-1.3, -1.3) scale(0.13)' }, g);
      el('path', { d: FACILITY_ICONS[fac.type] || FACILITY_ICONS.info, fill: '#ffffff' }, iconG);
      g.addEventListener('click', (e) => {
        if (this.dragMoved) return;
        e.stopPropagation();
        this.onSelect({ kind: 'facility', id: fac.id, item: fac });
      });
    }
  }

  renderUserLocation() {
    this.gMe.innerHTML = '';
    const loc = this.state.userLocation;
    if (!loc) return;
    const [x, y] = this.state.getTargetCoords(loc);
    const g = el('g', { class: 'me-dot', transform: `translate(${x}, ${y})` }, this.gMe);
    el('circle', { r: 3.0, class: 'me-ring' }, g);
    el('circle', { r: 1.4, class: 'me-core' }, g);
  }
}
