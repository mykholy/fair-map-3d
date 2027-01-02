/**
 * Map2DEngine — High-Performance Synchronized 2D Vector Architectural Plan (Nazzem Spatial Engine v3.0)
 *
 * Capabilities:
 * - Crisp inline SVG vector rendering with zoom-adaptive `--u` LOD (`far` / `mid` / `near`)
 * - Deferred pointer capture (> 6px drag threshold) so 1-click booth, zone, gate, and facility selection never retargets away from child elements
 * - Calibrated floor background plan overlay, custom Studio walls, walkable corridors, and polygon/rect booths
 * - Clickable 2D facility pins across all venue domains (restrooms, prayer, elevators, stairs, escalators, ramps, medical, cafes, info)
 * - Accessible teal/blue 3-layer route polylines with turn chevrons & clickable floor-transition badges (`F1 → F2`)
 * - Double-click smooth focus, 2D↔3D viewport synchronization, layer visibility toggles, and Studio drag/alignment overlay
 */
import { t } from '../i18n.js';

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
  restaurant: 'M5 2v7a2 2 0 002 2v7h2v-7a2 2 0 002-2V2H9v5H8V2H6v5H5V2zm9 0c-1.7 0-3 1.8-3 4v5h2v7h2V2h-1z',
  kids: 'M10 2a3 3 0 110 6 3 3 0 010-6zm-5 9a5 5 0 0110 0v5h-3v-3H8v3H5v-5z',
  stage: 'M10 3a3 3 0 013 3v3a3 3 0 01-6 0V6a3 3 0 013-3zm-5 6h1.5a3.5 3.5 0 007 0H15a5 5 0 01-4.25 4.94V16H13v1.5H7V16h2.25v-2.06A5 5 0 015 9z',
  workshop: 'M3 4h14v9H3V4zm2 2v5h10V6H5zm2 9h6v2H7v-2z',
  signing: 'M14.5 2.5l3 3L7 16H4v-3L14.5 2.5z',
  medical: 'M8 3h4v5h5v4h-5v5H8v-5H3V8h5V3z',
  elevator: 'M4 3h12v14H4V3zm3 4l3-3 3 3H7zm0 6h6l-3 3-3-3z',
  stairs: 'M3 15h4v-3h4V9h4V6h2v11H3v-2z',
  escalator: 'M14 4h3a2 2 0 010 4h-2.2L8.8 14H3a2 2 0 010-4h4.2L13.2 4H14z',
  ramp: 'M2 15L17 7v8H2zm7-9a1.6 1.6 0 110-3.2A1.6 1.6 0 019 6z',
  security: 'M10 2l6 2.5v4.8c0 4.1-2.6 7.7-6 8.7-3.4-1-6-4.6-6-8.7V4.5L10 2z',
  accessibility: 'M10 2.5a1.8 1.8 0 110 3.6 1.8 1.8 0 010-3.6zM8 7.5h4.5l1.5 3.5h-2l-.9-2H9.5v2.5H13v2H9.5V17h-2V7.5z',
  conference: 'M3 4h14v8H3V4zm3 10h8v2H6v-2z',
  registration: 'M4 4h12v12H4V4zm2 3h8v1.5H6V7zm0 3.5h5V12H6v-1.5z',
  exhibition: 'M3 4h14v12H3V4zm2 2v8h10V6H5z',
  vip: 'M10 2.5l2.3 4.7 5.2.8-3.8 3.6.9 5.2L10 14.3l-4.6 2.5.9-5.2-3.8-3.6 5.2-.8L10 2.5z',
};

export class Map2DEngine {
  constructor(svgEl, scaleBarEl, state, data, callbacks = {}) {
    this.svg = svgEl;
    this.scaleBar = scaleBarEl;
    this.state = state;
    this.data = data;

    if (typeof callbacks === 'function') {
      this.onSelect = callbacks;
      this.onMapPointPick = null;
      this.onStudioDrag = null;
      this.onViewportChange = null;
    } else {
      this.onSelect = callbacks.onSelect;
      this.onMapPointPick = callbacks.onMapPointPick;
      this.onStudioDrag = callbacks.onStudioDrag || null;
      this.onViewportChange = callbacks.onViewportChange || null;
    }

    this.pointers = new Map();
    this.isDragging = false;
    this.dragMoved = false;
    this.dragCaptured = false;
    this.dragStart = null;
    this.studioDragTarget = null;
    this.pinchStartDist = null;
    this.pinchStartVB = null;
    this.animId = null;

    this.updateWorldBounds();
    this.buildSVG();
    this.bindInteractions();
    this.fitAll(false);
  }

  updateWorldBounds() {
    const { width, depth } = this.data.venue.hall;
    this.world = { minX: -10, minY: -10, width: width + 20, height: depth + 22 };
    this.vb = { x: -10, y: -10, w: width + 20, h: depth + 22 };
  }

  rebuildScene(newData) {
    this.data = newData;
    const prevVB = { ...this.vb };
    this.updateWorldBounds();
    if (Number.isFinite(prevVB.w) && prevVB.w > 0) {
      this.vb = prevVB;
    }
    this.buildSVG();
    this.applyLayerVisibility(this.state.layers);
    this.renderHighlight();
    this.renderRoute();
    this.renderFilter();
    this.renderUserLocation();
    this.applyViewBox();
  }

  buildSVG() {
    this.svg.innerHTML = '';
    const { hall, sections, zones, mainAisles, walls = [], walkableAreas = [], floors = [] } = this.data.venue;
    const activeFloor = this.state.activeFloor || 'F1';
    const floorObj = floors.find(f => f.id === activeFloor);
    const secColor = new Map((sections || []).map(s => [s.id, s.color]));

    const defs = el('defs', {}, this.svg);
    const pat = el('pattern', { id: 'aisleGrid', width: 6, height: 6, patternUnits: 'userSpaceOnUse' }, defs);
    el('path', { d: 'M 6 0 L 0 0 0 6', fill: 'none', stroke: 'currentColor', 'stroke-opacity': '0.035', 'stroke-width': '0.16' }, pat);

    const poolGrad = el('radialGradient', { id: 'lightPool2d' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#ffffff', 'stop-opacity': '0.075' }, poolGrad);
    el('stop', { offset: '100%', 'stop-color': '#ffffff', 'stop-opacity': '0' }, poolGrad);

    // 1. Ground & Hall Perimeter
    el('rect', { class: 'ground', x: -120, y: -120, width: hall.width + 240, height: hall.depth + 240 }, this.svg);
    el('rect', { class: 'unit', x: -3, y: -3, width: hall.width + 6, height: hall.depth + 6, rx: 2 }, this.svg);
    el('polygon', {
      class: 'hall',
      points: `0,0 ${hall.width},0 ${hall.width},${hall.depth} 0,${hall.depth}`,
    }, this.svg);

    // Optional Studio calibrated background floor plan image
    if (floorObj?.backgroundPlan?.url) {
      const bp = floorObj.backgroundPlan;
      el('image', {
        class: 'bg-plan',
        href: bp.url,
        x: bp.x || 0,
        y: bp.y || 0,
        width: bp.width || hall.width,
        height: bp.height || hall.depth,
        opacity: bp.opacity ?? 0.42,
        preserveAspectRatio: 'none',
      }, this.svg);
    }

    el('rect', { class: 'floor-grid', x: 0, y: 0, width: hall.width, height: hall.depth, fill: 'url(#aisleGrid)' }, this.svg);

    // Subtle circular ceiling light pools
    this.gLightPools = el('g', { class: 'light-pools' }, this.svg);
    for (let gx = 16; gx <= hall.width - 14; gx += 18) {
      for (let gy = 14; gy <= hall.depth - 10; gy += 16) {
        el('circle', { cx: gx, cy: gy, r: 7.5, fill: 'url(#lightPool2d)' }, this.gLightPools);
      }
    }

    // Walkable corridor polygons & Main aisles
    this.gWalkable = el('g', { class: 'walkable-areas' }, this.svg);
    for (const wa of walkableAreas.filter(w => (w.floorId || 'F1') === activeFloor)) {
      if (Array.isArray(wa.polygon) && wa.polygon.length >= 3) {
        el('polygon', {
          class: 'walkable-poly',
          points: wa.polygon.map(pt => `${pt[0]},${pt[1]}`).join(' '),
        }, this.gWalkable);
      } else if (Number.isFinite(wa.x) && Number.isFinite(wa.w)) {
        el('rect', {
          class: 'walkable-poly',
          x: wa.x, y: wa.y, width: wa.w, height: wa.d, rx: 0.4,
        }, this.gWalkable);
      }
    }

    this.gAisles = el('g', { class: 'aisles' }, this.svg);
    for (const a of (mainAisles || [])) {
      if (a.floorId && a.floorId !== activeFloor) continue;
      if (!a.floorId && activeFloor !== 'F1') continue;
      el('line', { class: 'main-aisle', x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2, 'stroke-width': a.width }, this.gAisles);
    }

    // 2. Zones
    this.gZones = el('g', { class: 'zones' }, this.svg);
    this.zoneMap = new Map();
    for (const z of (zones || []).filter(z => (z.floorId || 'F1') === activeFloor)) {
      el('rect', {
        class: `z zone t-${z.type}`,
        x: z.x, y: z.y, width: z.w, height: z.d, rx: 0.55,
        'data-zone-id': z.id,
        style: `--zc:${z.color}`,
      }, this.gZones);
      this.zoneMap.set(z.id, z);
    }

    // 2b. Architectural & Studio Walls
    this.gWalls = el('g', { class: 'walls-layer' }, this.svg);
    for (const w of walls.filter(item => (item.floorId || 'F1') === activeFloor)) {
      el('line', {
        class: 'arch-wall',
        x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2,
        'stroke-width': Math.max(0.24, w.thickness || 0.25),
        'data-wall-id': w.id,
      }, this.gWalls);
    }

    // 3. Booths / Units (supports both <rect> and custom <polygon> geometry; delegated click listener for 5,000-unit scalability!)
    this.gBooths = el('g', { class: 'booths' }, this.svg);
    this.boothMap = new Map();
    for (const b of this.data.booths) {
      if ((b.floorId || 'F1') !== activeFloor) continue;
      const fill = b.color || secColor.get(b.section) || '#6495c4';
      if (Array.isArray(b.polygon) && b.polygon.length >= 3) {
        el('polygon', {
          class: `booth sec-${b.section}`,
          points: b.polygon.map(pt => `${pt[0]},${pt[1]}`).join(' '),
          fill,
          'data-booth-id': b.id,
        }, this.gBooths);
      } else {
        const attrs = {
          class: `booth sec-${b.section}`,
          x: b.x, y: b.y, width: b.w, height: b.d, rx: 0.22,
          fill,
          'data-booth-id': b.id,
        };
        if (b.rotation) {
          attrs.transform = `rotate(${b.rotation} ${(b.x + b.w / 2).toFixed(2)} ${(b.y + b.d / 2).toFixed(2)})`;
        }
        el('rect', attrs, this.gBooths);
      }
      this.boothMap.set(b.id, b);
    }

    // 4. Pooled / Viewport-Culled Booth Codes & Dimensions (g.codes)
    this.gCodes = el('g', { class: 'codes' }, this.svg);

    // 5. Section badges (g.secl)
    this.gSecL = el('g', { class: 'secl' }, this.svg);
    for (const s of (sections || [])) {
      if ((s.floorId || 'F1') !== activeFloor || (s.count !== undefined && s.count === 0)) continue;
      const g = el('g', { class: 'sec-badge', transform: `translate(${s.center[0]}, ${s.center[1]})` }, this.gSecL);
      el('circle', { r: 2.5, fill: s.color, class: 'sec-bg' }, g);
      const txt = el('text', { class: 'sec-txt', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g);
      txt.textContent = s.id;
    }

    // 6. Zone labels (g.zl)
    this.gZoneLabels = el('g', { class: 'zl' }, this.svg);
    this.renderZoneLabels();

    // 7. Clickable 2D Facility Pins (g.facs — non-gate facilities on activeFloor)
    this.gFacilities = el('g', { class: 'facs' }, this.svg);
    this.facMap = new Map();
    this.renderFacilities();

    // 8. Gates (g.gates)
    this.gGates = el('g', { class: 'gates' }, this.svg);
    this.renderGates();

    // 9. Studio NavGraph & Alignment Overlay (hidden unless Map Studio authoring is active)
    this.gStudio = el('g', { class: 'studio-layer' }, this.svg);

    // 10. Quick filter, Route, Highlight, Search & User Location layers
    this.gFilter = el('g', { class: 'flt' }, this.svg);
    this.gSearchHL = el('g', { class: 'srch-hl' }, this.svg);
    this.gRoute = el('g', { class: 'rt' }, this.svg);
    this.gHighlight = el('g', { class: 'hl' }, this.svg);
    this.gMe = el('g', { class: 'me' }, this.svg);

    this.renderUserLocation();
  }

  renderFacilities() {
    if (!this.gFacilities) return;
    this.gFacilities.innerHTML = '';
    this.facMap.clear();
    const activeFloor = this.state.activeFloor || 'F1';
    const gateIds = new Set((this.data.venue.gates || []).map(g => g.id));
    const zonesOnFloor = (this.data.venue.zones || []).filter(z => (z.floorId || 'F1') === activeFloor);

    for (const fac of this.data.facilities) {
      this.facMap.set(fac.id, fac);
      if ((fac.floorId || 'F1') !== activeFloor) continue;
      if (gateIds.has(fac.id)) continue;

      const colocatedZone = zonesOnFloor.some(z => Math.hypot((z.x + z.w / 2) - fac.x, (z.y + z.d / 2) - fac.y) <= 3.5);
      const pinY = colocatedZone ? +(fac.y + 2.1).toFixed(2) : fac.y;

      const g = el('g', {
        class: `fac-pin fac-${fac.type}`,
        transform: `translate(${fac.x}, ${pinY})`,
        'data-facility-id': fac.id,
      }, this.gFacilities);
      el('circle', { r: 1.45, class: 'fac-dot' }, g);
      const iconG = el('g', { transform: 'translate(-0.95, -0.95) scale(0.095)', class: 'fac-ico-g' }, g);
      el('path', { d: FACILITY_ICONS[fac.type] || FACILITY_ICONS.info, fill: '#ffffff' }, iconG);
    }
  }

  /**
   * Viewport-culled booth code renderer: renders crisp codes/dimensions ONLY for booths inside
   * the current viewBox when zoomed to mid/near LOD — keeps 5,000-booth SVG blazing fast!
   */
  renderVisibleCodes(u) {
    if (!this.gCodes) return;
    if (this.state.layers?.labels === false || u > 0.165) {
      if (this.gCodes.childElementCount > 0) this.gCodes.innerHTML = '';
      return;
    }

    const activeFloor = this.state.activeFloor || 'F1';
    const pad = 6;
    const minX = this.vb.x - pad, maxX = this.vb.x + this.vb.w + pad;
    const minY = this.vb.y - pad, maxY = this.vb.y + this.vb.h + pad;
    const showDim = u <= 0.09;
    const lang = this.state.lang;

    const frag = document.createDocumentFragment();
    let count = 0;
    for (const b of this.data.booths) {
      if ((b.floorId || 'F1') !== activeFloor) continue;
      if (b.x + b.w < minX || b.x > maxX || b.y + b.d < minY || b.y > maxY) continue;
      if (++count > 260) break;
      const cx = b.x + b.w / 2;
      const cy = b.y + b.d / 2;
      const g = el('g', { class: 'bcode' });
      const codeTxt = el('text', {
        class: 'code-main',
        x: cx,
        y: showDim ? (b.d >= 5 ? cy - 0.55 : cy - 0.35) : cy,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
      }, g);
      codeTxt.textContent = b.code;

      if (showDim) {
        const dimTxt = el('text', {
          class: 'code-dim',
          x: cx,
          y: b.d >= 5 ? cy + 0.95 : cy + 0.72,
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
        }, g);
        dimTxt.textContent = lang === 'ar' ? b.sizeLabelAr : b.sizeLabelEn;
      }
      frag.appendChild(g);
    }
    this.gCodes.innerHTML = '';
    this.gCodes.appendChild(frag);
  }

  renderZoneLabels() {
    if (!this.gZoneLabels) return;
    this.gZoneLabels.innerHTML = '';
    const lang = this.state.lang;
    const activeFloor = this.state.activeFloor || 'F1';
    const gateIds = new Set((this.data.venue.gates || []).map(g => g.id));
    const nonGateFacs = (this.data.facilities || []).filter(f => (f.floorId || 'F1') === activeFloor && !gateIds.has(f.id));

    for (const z of (this.data.venue.zones || []).filter(z => (z.floorId || 'F1') === activeFloor)) {
      const zx = z.x + z.w / 2;
      const zy = z.y + z.d / 2;
      const hasPinNearCenter = nonGateFacs.some(f => Math.hypot(zx - f.x, zy - f.y) <= 3.5);
      const labelY = hasPinNearCenter ? +(z.y + z.d * 0.32).toFixed(2) : zy;
      const txt = el('text', {
        class: 'zone-txt',
        x: zx,
        y: labelY,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
      }, this.gZoneLabels);
      txt.textContent = lang === 'ar' ? z.nameAr : z.nameEn;
    }
  }

  renderGates() {
    if (!this.gGates) return;
    this.gGates.innerHTML = '';
    const lang = this.state.lang;
    const activeFloor = this.state.activeFloor || 'F1';
    for (const gate of (this.data.venue.gates || []).filter(g => (g.floorId || 'F1') === activeFloor)) {
      const g = el('g', {
        class: `gate-marker ${gate.main ? 'main-gate' : ''} ${gate.emergency ? 'emerg-gate' : ''}`,
        transform: `translate(${gate.x}, ${gate.y})`,
        'data-gate-id': gate.id,
      }, this.gGates);
      el('rect', { x: -2.5, y: -1.5, width: 5.0, height: 3.0, rx: 0.9, class: 'gate-pill' }, g);
      const num = el('text', { class: 'gate-num', x: 0, y: 0.05, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g);
      num.textContent = gate.number;

      const lblY = gate.side === 'south' ? 3.2 : -2.8;
      const lbl = el('text', { class: 'gate-lbl', x: 0, y: lblY, 'text-anchor': 'middle' }, g);
      lbl.textContent = lang === 'ar' ? gate.shortAr : gate.shortEn;
    }
  }

  applyLayerVisibility(layers = this.state.layers) {
    if (!layers) return;
    if (this.gBooths) this.gBooths.style.display = layers.booths === false ? 'none' : '';
    if (this.gFacilities) this.gFacilities.style.display = layers.facilities === false ? 'none' : '';
    if (this.gGates) this.gGates.style.display = layers.facilities === false ? 'none' : '';
    if (this.gZones) this.gZones.style.display = layers.zones === false ? 'none' : '';
    if (this.gZoneLabels) this.gZoneLabels.style.display = (layers.zones === false || layers.labels === false) ? 'none' : '';
    if (this.gSecL) this.gSecL.style.display = layers.labels === false ? 'none' : '';
    if (this.gCodes) this.gCodes.style.display = layers.labels === false ? 'none' : '';
    if (this.gRoute) this.gRoute.style.display = layers.routes === false ? 'none' : '';
  }

  setActiveFloor() {
    this.buildSVG();
    this.applyLayerVisibility(this.state.layers);
    this.renderHighlight();
    this.renderRoute();
    this.renderFilter();
    this.renderUserLocation();
    this.applyViewBox();
  }

  updateLanguage() {
    this.renderZoneLabels();
    this.renderGates();
    this.renderHighlight();
    this.renderRoute();
    this.applyViewBox();
  }

  getViewportState() {
    const cx = +(this.vb.x + this.vb.w / 2).toFixed(2);
    const cy = +(this.vb.y + this.vb.h / 2).toFixed(2);
    const span = +this.vb.w.toFixed(2);
    return {
      cx,
      cy,
      span,
      centerX: cx,
      centerY: cy,
      spanW: span,
      floorId: this.state.activeFloor || 'F1',
    };
  }

  getCurrentViewBoxBounds() {
    return {
      x: Number(this.vb.x) || 0,
      y: Number(this.vb.y) || 0,
      w: Number(this.vb.w) || this.world.width,
      h: Number(this.vb.h) || this.world.height,
    };
  }

  applyViewportState(vp, animate = false) {
    if (!vp) return;
    const cx = Number.isFinite(vp.cx) ? vp.cx : vp.centerX;
    const cy = Number.isFinite(vp.cy) ? vp.cy : vp.centerY;
    const span = Number.isFinite(vp.span) ? vp.span : vp.spanW;
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
    const rect = this.svg.getBoundingClientRect();
    const aspect = (rect.width || window.innerWidth) / Math.max(rect.height || window.innerHeight, 1);
    const w = Math.min(this.world.width * 1.4, Math.max(16, Number(span) || 48));
    const h = w / aspect;
    this.animateViewBox({ x: cx - w / 2, y: cy - h / 2, w, h }, animate ? 320 : 0);
  }

  /**
   * O(1) Incremental Studio Drag Preview: updates only the single dragged SVG node + snap alignment guides
   * without cloning/normalizing the full dataset or rebuilding all 5,000 SVG booths!
   */
  previewEntityDrag(target, newPos, guides = []) {
    if (!target || !newPos) return;
    if (!this._dragElCache) this._dragElCache = new Map();
    if (target.kind === 'booth') {
      let node = this._dragElCache.get(`b:${target.id}`);
      if (!node || !node.isConnected) {
        node = this.gBooths?.querySelector(`[data-booth-id="${CSS.escape(target.id)}"]`) || null;
        if (node) this._dragElCache.set(`b:${target.id}`, node);
      }
      const b = target.item;
      if (node && b) {
        if (node.tagName === 'polygon' && Array.isArray(newPos.polygon) && newPos.polygon.length >= 3) {
          node.setAttribute('points', newPos.polygon.map(pt => `${pt[0]},${pt[1]}`).join(' '));
        } else {
          node.setAttribute('x', String(newPos.x));
          node.setAttribute('y', String(newPos.y));
          if (b.rotation) {
            node.setAttribute('transform', `rotate(${b.rotation} ${(newPos.x + b.w / 2).toFixed(2)} ${(newPos.y + b.d / 2).toFixed(2)})`);
          }
        }
      }
    } else if (target.kind === 'facility') {
      const node = this.gFacilities?.querySelector(`[data-facility-id="${CSS.escape(target.id)}"]`);
      if (node) node.setAttribute('transform', `translate(${newPos.x}, ${newPos.y})`);
      const gateNode = this.gGates?.querySelector(`[data-gate-id="${CSS.escape(target.id)}"]`);
      if (gateNode) gateNode.setAttribute('transform', `translate(${newPos.x}, ${newPos.y})`);
    } else if (target.kind === 'zone') {
      const node = this.gZones?.querySelector(`[data-zone-id="${CSS.escape(target.id)}"]`);
      if (node) {
        node.setAttribute('x', String(newPos.x));
        node.setAttribute('y', String(newPos.y));
      }
    }

    if (this.state.selected?.id === target.id) {
      this.renderHighlight();
    }

    if (this.gStudio) {
      this.gStudio.querySelectorAll('.studio-guide').forEach(n => n.remove());
      for (const g of (guides || [])) {
        el('line', { class: 'studio-guide', x1: g.x1, y1: g.y1, x2: g.x2, y2: g.y2 }, this.gStudio);
      }
    }
  }

  applyViewBox() {
    const rect = this.svg.getBoundingClientRect();
    const cw = Math.max(rect.width || window.innerWidth, 1);
    const ch = Math.max(rect.height || window.innerHeight, 1);
    const aspect = cw / ch;

    const curW = this.vb.w;
    const curH = curW / aspect;
    const cy = this.vb.y + this.vb.h / 2;
    this.vb.h = curH;
    this.vb.y = cy - curH / 2;

    this.svg.setAttribute('viewBox', `${this.vb.x.toFixed(2)} ${this.vb.y.toFixed(2)} ${this.vb.w.toFixed(2)} ${this.vb.h.toFixed(2)}`);

    const u = this.vb.w / cw;
    this.svg.style.setProperty('--u', u.toFixed(4));
    this.svg.classList.toggle('far', u > 0.165);
    this.svg.classList.toggle('mid', u <= 0.165 && u > 0.09);
    this.svg.classList.toggle('near', u <= 0.09);

    this.renderVisibleCodes(u);
    this.renderScaleBar(u);
    this.onViewportChange?.(this.getViewportState());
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
      if (px >= 50 && px <= 135) { chosen = m; break; }
      if (px > 135) { chosen = m; break; }
    }
    const barPx = Math.min(140, Math.max(38, Math.round(chosen / u)));
    const lineEl = this.scaleBar.querySelector('.scale-line');
    const lblEl = this.scaleBar.querySelector('.scale-lbl');
    if (lineEl) lineEl.style.width = `${barPx}px`;
    if (lblEl) lblEl.textContent = `${chosen} ${t(this.state.lang, 'metersUnit')}`;
  }

  animateViewBox(targetVB, duration = 380) {
    if (this.animId) cancelAnimationFrame(this.animId);
    const reduced = Boolean(this.state?.reducedMotion) || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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

  getSidebarShift(viewWidth, ratio = 0.09) {
    const isDesktop = window.innerWidth > 760;
    const panel = document.getElementById('panel');
    if (!isDesktop || panel?.classList.contains('panel-collapsed')) return 0;
    return this.state.lang === 'ar' ? viewWidth * ratio : -viewWidth * ratio;
  }

  fitAll(animate = true) {
    const rect = this.svg.getBoundingClientRect();
    const aspect = (rect.width || window.innerWidth) / Math.max(rect.height || window.innerHeight, 1);
    const { width, depth } = this.data.venue.hall;
    const w = Math.max(this.world.width + 22, (this.world.height + 16) * aspect);
    const h = w / aspect;
    const sidebarShift = this.getSidebarShift(w, 0.09);
    this.animateViewBox({
      x: width / 2 - w / 2 + sidebarShift,
      y: depth / 2 - h / 2,
      w,
      h,
    }, animate ? 420 : 0);
  }

  flyTo(cx, cy, targetWidth = 42) {
    const rect = this.svg.getBoundingClientRect();
    const aspect = (rect.width || window.innerWidth) / Math.max(rect.height || window.innerHeight, 1);
    const w = Math.min(this.world.width * 1.25, Math.max(20, targetWidth));
    const h = w / aspect;
    const sidebarShift = this.getSidebarShift(w, 0.12);
    const mobileBottomShift = window.innerWidth <= 760 ? h * 0.12 : 0;
    this.animateViewBox({ x: cx - w / 2 + sidebarShift, y: cy - h / 2 + mobileBottomShift, w, h }, 420);
  }

  fitPoints(points) {
    if (!points || points.length === 0) return;
    const activeFloor = this.state.activeFloor || 'F1';
    const floorPts = points.filter(p => !p[2] || p[2] === activeFloor);
    const ptsToFit = floorPts.length > 0 ? floorPts : points;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of ptsToFit) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const spanW = Math.max(36, (maxX - minX) * 1.55 + 18);
    const rect = this.svg.getBoundingClientRect();
    const aspect = (rect.width || window.innerWidth) / Math.max(rect.height || window.innerHeight, 1);
    const spanH = Math.max(30, (maxY - minY) * 1.55 + 20);
    this.flyTo(cx, cy, Math.max(spanW, spanH * aspect));
  }

  zoomBy(factor, clientX = null, clientY = null) {
    if (this.animId) { cancelAnimationFrame(this.animId); this.animId = null; }
    const rect = this.svg.getBoundingClientRect();
    const rx = clientX !== null ? (clientX - rect.left) / Math.max(rect.width, 1) : 0.5;
    const ry = clientY !== null ? (clientY - rect.top) / Math.max(rect.height, 1) : 0.5;
    const maxW = Math.max(260, this.world.width * 1.4);
    const newW = Math.min(maxW, Math.max(14, this.vb.w * factor));
    const ratio = newW / this.vb.w;
    const newH = this.vb.h * ratio;
    this.vb = {
      x: this.vb.x + (this.vb.w - newW) * rx,
      y: this.vb.y + (this.vb.h - newH) * ry,
      w: newW,
      h: newH,
    };
    this.applyViewBox();
  }

  clientToWorld(clientX, clientY) {
    const rect = this.svg.getBoundingClientRect();
    const rx = (clientX - rect.left) / Math.max(rect.width, 1);
    const ry = (clientY - rect.top) / Math.max(rect.height, 1);
    return [
      +(this.vb.x + rx * this.vb.w).toFixed(2),
      +(this.vb.y + ry * this.vb.h).toFixed(2),
    ];
  }

  resolveTargetFromElement(domTarget) {
    if (!domTarget?.closest) return null;
    const boothEl = domTarget.closest('[data-booth-id]');
    if (boothEl) {
      const b = this.boothMap.get(boothEl.getAttribute('data-booth-id'));
      if (b) return { kind: 'booth', id: b.id, item: b };
    }
    const facEl = domTarget.closest('[data-facility-id]');
    if (facEl) {
      const f = this.facMap.get(facEl.getAttribute('data-facility-id'));
      if (f) return { kind: 'facility', id: f.id, item: f };
    }
    const gateEl = domTarget.closest('[data-gate-id]');
    if (gateEl) {
      const gid = gateEl.getAttribute('data-gate-id');
      const f = this.facMap.get(gid) || this.data.facilities.find(item => item.id === gid);
      if (f) return { kind: 'facility', id: f.id, item: f };
    }
    const zoneEl = domTarget.closest('[data-zone-id]');
    if (zoneEl) {
      const z = this.zoneMap.get(zoneEl.getAttribute('data-zone-id'));
      if (z) return { kind: 'zone', id: z.id, item: z };
    }
    return null;
  }

  bindInteractions() {
    this.svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.14 : 0.87;
      this.zoomBy(factor, e.clientX, e.clientY);
    }, { passive: false });

    // Delegated 1-click selection for booths, facilities, gates, zones, floor transition badges, & custom map-point picker
    this.svg.addEventListener('click', (e) => {
      if (this.dragMoved) return;

      const trEl = e.target.closest?.('[data-transition-floor]');
      if (trEl) {
        e.stopPropagation();
        const nextFloor = trEl.getAttribute('data-transition-floor');
        if (nextFloor) this.state.setFloor(nextFloor);
        return;
      }

      if (this.state.mapPickMode && this.onMapPointPick) {
        const [wx, wy] = this.clientToWorld(e.clientX, e.clientY);
        this.onMapPointPick(wx, wy, e);
        return;
      }

      const resolved = this.resolveTargetFromElement(e.target);
      if (resolved) {
        this.onSelect?.(resolved, e);
      }
    });

    // Double-click smooth focus
    this.svg.addEventListener('dblclick', (e) => {
      if (e.button !== 0) return;
      const resolved = this.resolveTargetFromElement(e.target);
      if (resolved) {
        this.onSelect?.(resolved, e);
        const [cx, cy] = this.state.getTargetCoords(resolved);
        this.flyTo(cx, cy, 26);
        return;
      }
      const [wx, wy] = this.clientToWorld(e.clientX, e.clientY);
      this.flyTo(wx, wy, Math.max(18, this.vb.w * 0.58));
    });

    this.svg.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
      if (this.animId) { cancelAnimationFrame(this.animId); this.animId = null; }

      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // Studio 2D direct drag-to-move entity support when studioMode & drag enabled
      if (this.state.studioMode && !this.state.mapPickMode && this.onStudioDrag && e.button === 0 && !e.shiftKey) {
        const hit = this.resolveTargetFromElement(e.target);
        if (hit && (hit.kind === 'booth' || hit.kind === 'facility' || hit.kind === 'zone')) {
          const [wx, wy] = this.clientToWorld(e.clientX, e.clientY);
          this.studioDragTarget = {
            target: hit,
            startWorld: [wx, wy],
            origX: hit.item.x,
            origY: hit.item.y,
            moved: false,
          };
        } else {
          this.studioDragTarget = null;
        }
      } else {
        this.studioDragTarget = null;
      }

      if (this.pointers.size === 1) {
        this.isDragging = true;
        this.dragMoved = false;
        this.dragCaptured = false;
        this.dragStart = { x: e.clientX, y: e.clientY, vb: { ...this.vb } };
      } else if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        this.pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.pinchStartVB = { ...this.vb };
        this.studioDragTarget = null;
      }
    });

    this.svg.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 2 && this.pinchStartDist) {
        if (!this.dragCaptured) {
          try { this.svg.setPointerCapture(e.pointerId); } catch {}
          this.dragCaptured = true;
        }
        const pts = [...this.pointers.values()];
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;
        const rect = this.svg.getBoundingClientRect();
        const rx = (midX - rect.left) / Math.max(rect.width, 1);
        const ry = (midY - rect.top) / Math.max(rect.height, 1);
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const factor = this.pinchStartDist / Math.max(dist, 10);
        const maxW = Math.max(260, this.world.width * 1.4);
        const newW = Math.min(maxW, Math.max(14, this.pinchStartVB.w * factor));
        const ratio = newW / this.pinchStartVB.w;
        const newH = this.pinchStartVB.h * ratio;
        this.vb = {
          x: this.pinchStartVB.x + (this.pinchStartVB.w - newW) * rx,
          y: this.pinchStartVB.y + (this.pinchStartVB.h - newH) * ry,
          w: newW,
          h: newH,
        };
        this.dragMoved = true;
        this.applyViewBox();
      } else if (this.isDragging && this.dragStart) {
        const dx = e.clientX - this.dragStart.x;
        const dy = e.clientY - this.dragStart.y;
        const distPx = Math.hypot(dx, dy);

        // Defer pointer capture until movement exceeds 6px threshold so click target is preserved!
        if (distPx <= 6 && !this.dragMoved) return;
        if (!this.dragCaptured) {
          try { this.svg.setPointerCapture(e.pointerId); } catch {}
          this.dragCaptured = true;
        }
        this.dragMoved = true;

        if (this.studioDragTarget && this.onStudioDrag) {
          const [wx, wy] = this.clientToWorld(e.clientX, e.clientY);
          this.studioDragTarget.moved = true;
          this.onStudioDrag('move', this.studioDragTarget.target, {
            x: this.studioDragTarget.origX + (wx - this.studioDragTarget.startWorld[0]),
            y: this.studioDragTarget.origY + (wy - this.studioDragTarget.startWorld[1]),
          });
          return;
        }

        const rect = this.svg.getBoundingClientRect();
        const scaleX = this.dragStart.vb.w / Math.max(rect.width, 1);
        const scaleY = this.dragStart.vb.h / Math.max(rect.height, 1);
        this.vb.x = this.dragStart.vb.x - dx * scaleX;
        this.vb.y = this.dragStart.vb.y - dy * scaleY;
        this.applyViewBox();
      }
    });

    const endPointer = (e) => {
      if (this.dragCaptured) {
        try {
          if (this.svg.hasPointerCapture?.(e.pointerId)) {
            this.svg.releasePointerCapture(e.pointerId);
          }
        } catch {}
      }
      if (this.studioDragTarget?.moved && this.onStudioDrag) {
        this.onStudioDrag('end', this.studioDragTarget.target, null);
      }
      this.studioDragTarget = null;

      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinchStartDist = null;
      if (this.pointers.size === 0) {
        this.isDragging = false;
        this.dragCaptured = false;
        this.dragStart = null;
        if (this.dragMoved) {
          setTimeout(() => { this.dragMoved = false; }, 35);
        }
      }
    };
    this.svg.addEventListener('pointerup', endPointer);
    this.svg.addEventListener('pointercancel', endPointer);

    this.onWindowResize = () => {
      if (this.state.view === '2d') this.applyViewBox();
    };
    window.addEventListener('resize', this.onWindowResize);
  }

  renderHighlight() {
    if (!this.gHighlight) return;
    this.gHighlight.innerHTML = '';
    const sel = this.state.selected;
    if (!sel) return;
    const item = sel.item;
    if ((item.floorId || 'F1') !== (this.state.activeFloor || 'F1')) return;

    if (sel.kind === 'booth' || sel.kind === 'zone') {
      el('rect', {
        class: 'hs-fill',
        x: item.x, y: item.y,
        width: item.w, height: item.d,
        rx: 0.25,
      }, this.gHighlight);
      el('rect', {
        class: 'hs',
        x: item.x - 0.3, y: item.y - 0.3,
        width: item.w + 0.6, height: item.d + 0.6,
        rx: 0.5,
      }, this.gHighlight);

      const cx = item.x + item.w / 2;
      const topY = +(item.y - 0.45).toFixed(2);
      const pin = el('g', { class: 'pin dest', transform: `translate(${cx}, ${topY})` }, this.gHighlight);
      el('path', {
        class: 'pin-body',
        d: 'M0,0 C-1.05,-1.4 -1.9,-2.4 -1.9,-3.5 A1.9,1.9 0 1,1 1.9,-3.5 C1.9,-2.4 1.05,-1.4 0,0 Z',
      }, pin);
      const label = el('text', { class: 'pin-txt', x: 0, y: -3.5, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, pin);
      label.textContent = sel.kind === 'booth' ? item.code : (item.code || '★');
    } else if (sel.kind === 'facility' || sel.kind === 'point') {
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

  renderSearchHighlights(booths) {
    if (!this.gSearchHL) return;
    this.gSearchHL.innerHTML = '';
    if (!booths || booths.length === 0) return;
    const activeFloor = this.state.activeFloor || 'F1';
    for (const b of booths.filter(item => (item.floorId || 'F1') === activeFloor).slice(0, 16)) {
      if (b.id === this.state.selected?.id) continue;
      el('rect', {
        class: 'srch-rect',
        x: b.x - 0.18, y: b.y - 0.18,
        width: b.w + 0.36, height: b.d + 0.36,
        rx: 0.35,
      }, this.gSearchHL);
    }
  }

  renderRoute() {
    if (!this.gRoute) return;
    this.gRoute.innerHTML = '';
    const route = this.state.route;
    if (!route || !route.points || route.points.length < 2) {
      this.gRoute.classList.remove('is-accessible');
      return;
    }

    this.gRoute.classList.toggle('is-accessible', Boolean(route.accessibleOnly));
    const activeFloor = this.state.activeFloor || 'F1';
    const segments = [];
    let currentSeg = [];
    for (const p of route.points) {
      if ((p[2] || 'F1') === activeFloor) {
        currentSeg.push(p);
      } else {
        if (currentSeg.length >= 2) segments.push(currentSeg);
        currentSeg = [];
      }
    }
    if (currentSeg.length >= 2) segments.push(currentSeg);

    for (const seg of segments) {
      const ptStr = seg.map(p => `${p[0]},${p[1]}`).join(' ');
      el('polyline', { class: 'rc', points: ptStr, fill: 'none' }, this.gRoute);
      el('polyline', { class: 'rl', points: ptStr, fill: 'none' }, this.gRoute);
      el('polyline', { class: 'flow', points: ptStr, fill: 'none' }, this.gRoute);
    }

    // Directional Turn Chevron Markers on activeFloor
    if (Array.isArray(route.turnMarkers)) {
      for (const tm of route.turnMarkers) {
        if ((tm.floorId || 'F1') !== activeFloor) continue;
        const rad = Number.isFinite(tm.headingRad) ? tm.headingRad : (tm.angleRad || 0);
        const deg = (rad * 180) / Math.PI;
        const tg = el('g', {
          class: 'rt-turn',
          transform: `translate(${tm.x}, ${tm.y}) rotate(${deg.toFixed(1)})`,
        }, this.gRoute);
        el('polygon', { points: '-0.55,-0.55 0.75,0 -0.55,0.55 -0.2,0', class: 'rt-chevron' }, tg);
      }
    }

    // Clickable Multi-Floor Transition Badges (e.g. F1 → F2)
    if (Array.isArray(route.transitions)) {
      for (const tr of route.transitions) {
        const onFrom = tr.fromFloor === activeFloor;
        const onTo = tr.toFloor === activeFloor;
        if (!onFrom && !onTo) continue;
        const targetFloor = onFrom ? tr.toFloor : tr.fromFloor;
        const badgeText = `${tr.fromFloor} → ${tr.toFloor}`;
        const bg = el('g', {
          class: 'rt-trans-badge',
          transform: `translate(${tr.x}, ${tr.y - 2.2})`,
          'data-transition-floor': targetFloor,
        }, this.gRoute);
        el('rect', { x: -3.4, y: -1.25, width: 6.8, height: 2.5, rx: 1.1, class: 'rt-trans-pill' }, bg);
        const txt = el('text', { x: 0, y: 0.05, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'rt-trans-txt' }, bg);
        txt.textContent = badgeText;
      }
    }

    // Start marker & Exact Entrance Terminal Dot when respective endpoints reside on activeFloor
    const firstPt = route.points[0];
    const lastPt = route.points[route.points.length - 1];
    if ((firstPt[2] || 'F1') === activeFloor) {
      el('circle', { class: 'rt-start', cx: firstPt[0], cy: firstPt[1], r: 1.25 }, this.gRoute);
    }
    if ((lastPt[2] || 'F1') === activeFloor) {
      el('circle', { class: 'rt-end', cx: lastPt[0], cy: lastPt[1], r: 1.05 }, this.gRoute);
    }

    if (route.isMultiStop && route.stops) {
      route.stops.forEach((st, idx) => {
        if ((st.item?.floorId || 'F1') !== activeFloor) return;
        const [sx, sy] = this.state.getTargetCoords(st);
        const g = el('g', { class: 'stopn-svg', transform: `translate(${sx}, ${sy})` }, this.gRoute);
        el('circle', { r: 2.0, class: 'stopn-bg' }, g);
        const txt = el('text', { class: 'stopn-txt', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g);
        txt.textContent = String(idx + 1);
      });
    }
  }

  renderFilter() {
    if (!this.gFilter) return;
    this.gFilter.innerHTML = '';
    const filter = this.state.activeFilter;
    this.svg.classList.toggle('is-filtered', Boolean(filter));
    if (!filter) return;

    const activeFloor = this.state.activeFloor || 'F1';
    const matches = this.data.facilities.filter(f => f.type === filter && (f.floorId || 'F1') === activeFloor);
    for (const fac of matches) {
      const g = el('g', {
        class: 'flt-pin',
        transform: `translate(${fac.x}, ${fac.y})`,
        'data-facility-id': fac.id,
      }, this.gFilter);
      el('circle', { r: 3.3, class: 'halo' }, g);
      el('circle', { r: 2.05, class: 'flt-dot' }, g);
      const iconG = el('g', { transform: 'translate(-1.3, -1.3) scale(0.13)' }, g);
      el('path', { d: FACILITY_ICONS[fac.type] || FACILITY_ICONS.info, fill: '#ffffff' }, iconG);
    }
  }

  renderUserLocation() {
    if (!this.gMe) return;
    this.gMe.innerHTML = '';
    const loc = this.state.userLocation;
    if (!loc || (loc.item?.floorId || 'F1') !== (this.state.activeFloor || 'F1')) return;
    const [x, y] = this.state.getTargetCoords(loc);
    const g = el('g', { class: 'me-dot', transform: `translate(${x}, ${y})` }, this.gMe);
    el('circle', { r: 2.9, class: 'me-ring' }, g);
    el('circle', { r: 1.35, class: 'me-core' }, g);
  }

  /**
   * Renders Navigation Graph Nodes & Edges, Multi-Selection Boxes & Alignment Guides when Map Studio is active.
   */
  renderStudioOverlay(visible, closedEdges = new Set(), studioExtras = {}) {
    if (!this.gStudio) return;
    this.gStudio.innerHTML = '';
    if (!visible && !studioExtras.multiSelected?.length && !studioExtras.guides?.length) return;
    const activeFloor = this.state.activeFloor || 'F1';

    if (visible) {
      const nodeLookup = new Map(this.data.navgraph.nodes.map(n => [n.id, n]));
      for (const e of this.data.navgraph.edges) {
        if ((e.floorId || 'F1') !== activeFloor) continue;
        const a = nodeLookup.get(e.from), b = nodeLookup.get(e.to);
        if (!a || !b || a.floorId !== b.floorId) continue;
        const isClosed = e.closed || closedEdges.has(e.id);
        const line = el('line', {
          class: `studio-edge ${isClosed ? 'closed' : ''} ${e.oneWay ? 'one-way' : ''}`,
          x1: a.x, y1: a.y, x2: b.x, y2: b.y,
          'data-edge-id': e.id,
        }, this.gStudio);
        line.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.state.emit('studioedgeclick', { edgeId: e.id });
        });
      }
      for (const n of this.data.navgraph.nodes) {
        if ((n.floorId || 'F1') !== activeFloor) continue;
        const c = el('circle', {
          class: 'studio-node',
          cx: n.x,
          cy: n.y,
          r: 0.78,
          'data-node-id': n.id,
        }, this.gStudio);
        c.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.state.emit('studionodeclick', { nodeId: n.id });
        });
      }
    }

    // Multi-selection dashed bounding boxes
    if (Array.isArray(studioExtras.multiSelected)) {
      for (const item of studioExtras.multiSelected) {
        if ((item.floorId || 'F1') !== activeFloor) continue;
        el('rect', {
          class: 'studio-multisel',
          x: (item.x || 0) - 0.35,
          y: (item.y || 0) - 0.35,
          width: (item.w || 2) + 0.7,
          height: (item.d || 2) + 0.7,
          rx: 0.4,
        }, this.gStudio);
      }
    }

    // Alignment snap guide lines
    if (Array.isArray(studioExtras.guides)) {
      for (const g of studioExtras.guides) {
        el('line', {
          class: 'studio-guide',
          x1: g.x1, y1: g.y1, x2: g.x2, y2: g.y2,
        }, this.gStudio);
      }
    }
  }

  destroy() {
    if (this.animId) {
      cancelAnimationFrame(this.animId);
      this.animId = null;
    }
    if (this.onWindowResize) {
      window.removeEventListener('resize', this.onWindowResize);
      this.onWindowResize = null;
    }
  }
}
