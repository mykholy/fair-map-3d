/**
 * SmartLabelManager — Screen-Space Projected Labels, Priority Collision Detection & Clustering (Phase 9)
 *
 * Features:
 * - Dirty camera-matrix & state-version check (ZERO DOM writes or sorting when stationary!)
 * - Priority tiers: Active Destination & Origin (100) > Multi-stop numbers (95) > Selected/Hovered (88) >
 *   Main Gates (72) > Section A-G circular badges at LOD 0 (65) > Facilities & Zones (45) >
 *   Booth Codes & Exhibitor Names at LOD 2..3 (25)
 * - Spatial collision grid + label clustering badge (+N)
 * - Safe-area viewport culling aware of RTL/LTR desktop sidebar & mobile bottom sheet
 */
import * as THREE from 'three';
import { t } from '../i18n.js';

export class SmartLabelManager {
  constructor({ labelLayerEl, state, data }) {
    this.layer = labelLayerEl;
    this.state = state;
    this.data = data;

    const floors = this.data.venue?.floors || [];
    this.defaultFloorId = floors[0]?.id || 'F1';
    this.baseFloorId = floors.some(f => f.id === 'F1') ? 'F1' : this.defaultFloorId;
    this.floorElevMap = new Map(floors.map(f => [f.id, Number(f.elevation || 0)]));
    this.exploded = false;
    this.explodedOffset = 0;

    this.staticItems = [];
    this.boothItems = [];
    this.stopEls = [];
    this.clusterPool = [];

    this.projVec = new THREE.Vector3();
    this.tempVec = new THREE.Vector3();
    this.lastCamSignature = '';
    this.lastStateSignature = '';

    this.buildDOMPool();
  }

  getEffectiveFloorY(floorId) {
    const fId = floorId || this.defaultFloorId;
    const baseElev = this.floorElevMap.has(fId)
      ? this.floorElevMap.get(fId)
      : (fId === 'F2' ? 5.5 : 0);
    const extra = (this.exploded && fId !== this.baseFloorId) ? this.explodedOffset : 0;
    return baseElev + extra;
  }

  setExploded(enabled, extraOffset = 8.0) {
    this.exploded = Boolean(enabled);
    this.explodedOffset = this.exploded ? extraOffset : 0;
    this.invalidate();
  }

  buildDOMPool() {
    this.layer.innerHTML = '';
    this.staticItems = [];
    this.boothItems = [];

    const makeEl = (cls, color = null) => {
      const div = document.createElement('div');
      div.className = cls;
      if (color) div.style.setProperty('--c', color);
      this.layer.appendChild(div);
      return div;
    };

    // 1. Section Badges (shown at LOD 0 Overview, matching Reference Screenshot 1!)
    for (const s of this.data.venue.sections) {
      const el = makeEl('lbl sec-pill', s.color);
      el.textContent = s.id;
      this.staticItems.push({
        el,
        kind: 'section',
        id: s.id,
        floorId: s.floorId || this.defaultFloorId,
        priority: 65,
        minLod: 0,
        maxLod: 0, // Replaced by 3D hanging cubes at LOD >= 1!
        x: s.center[0],
        z: s.center[1],
        offsetY: 3.4,
        textAr: s.id,
        textEn: s.id,
        w: 34,
        h: 34,
      });
    }

    // 2. Gates & Entrances
    for (const g of this.data.venue.gates) {
      const el = makeEl(`lbl gate ${g.emergency ? 'emerg' : ''}`, g.emergency ? '#d9534f' : '#0b7a43');
      this.staticItems.push({
        el,
        kind: 'gate',
        id: g.id,
        floorId: g.floorId || this.defaultFloorId,
        priority: g.main ? 76 : 54,
        minLod: 0,
        maxLod: 3,
        x: g.x,
        z: g.y,
        offsetY: g.main ? 5.2 : 3.8,
        textAr: g.shortAr,
        textEn: g.shortEn,
        w: 98,
        h: 26,
      });
    }

    // 3. Signature Venue Zones
    for (const z of this.data.venue.zones) {
      const fId = z.floorId || this.defaultFloorId;
      const offsetY = fId !== this.defaultFloorId ? 2.7 : 3.9;
      const el = makeEl('lbl zone', z.color);
      this.staticItems.push({
        el,
        kind: 'zone',
        id: z.id,
        floorId: fId,
        priority: ['stage', 'kids', 'vip', 'companion', 'honor'].includes(z.type) ? 58 : 42,
        minLod: 0,
        maxLod: 3,
        x: z.x + z.w / 2,
        z: z.y + z.d / 2,
        offsetY,
        textAr: z.nameAr,
        textEn: z.nameEn,
        w: 118,
        h: 26,
      });
    }

    // 4. Key Service Kiosks (Info, Prayer, Restroom, Medical, Elevator)
    for (const f of this.data.facilities) {
      if (['gate', 'kids', 'stage', 'workshop', 'signing', 'exhibition', 'vip'].includes(f.type)) continue;
      const fId = f.floorId || this.defaultFloorId;
      const offsetY = fId !== this.defaultFloorId ? 2.5 : 2.8;
      const el = makeEl('lbl fac', '#1565d8');
      this.staticItems.push({
        el,
        kind: 'facility',
        id: f.id,
        floorId: fId,
        priority: f.type === 'info' || f.type === 'elevator' ? 48 : 35,
        minLod: 1,
        maxLod: 3,
        x: f.x,
        z: f.y,
        offsetY,
        textAr: f.nameAr.split('·')[0].trim(),
        textEn: f.nameEn.split('·')[0].trim(),
        w: 108,
        h: 24,
      });
    }

    // 5. Pooled Booth Labels (dynamically assigned to closest visible booths at LOD 2 & LOD 3 — scales to 2,000+ booths without 2,000 DOM nodes!)
    this.boothLabelPool = [];
    for (let i = 0; i < 40; i++) {
      const el = makeEl('lbl code-lbl');
      this.boothLabelPool.push(el);
    }

    // 6. Pooled Cluster Pills (+N)
    for (let i = 0; i < 8; i++) {
      const el = makeEl('lbl cluster-pill');
      this.clusterPool.push(el);
    }

    // 7. Highest-priority Navigation & Selection Chips
    this.meChip = makeEl('lbl chip ent', '#1565d8');
    this.destChip = makeEl('lbl chip dest-chip', '#14212e');
    this.stopContainer = document.createElement('div');
    this.layer.appendChild(this.stopContainer);

    // Pre-sort static items once by priority descending!
    this.staticItems.sort((a, b) => b.priority - a.priority);
    this.syncLanguageText();
  }

  syncLanguageText() {
    const lang = this.state.lang;
    for (const it of this.staticItems) {
      it.el.textContent = lang === 'ar' ? it.textAr : it.textEn;
    }
    this.meChip.textContent = t(lang, 'youAreHere');
    this.invalidate();
  }

  setMultiStopTargets(stops) {
    this.stopContainer.innerHTML = '';
    this.stopEls = [];
    if (!stops || stops.length === 0) return;
    stops.forEach((st, idx) => {
      const [sx, sy] = this.state.getTargetCoords(st);
      const floorId = st.item?.floorId || st.floorId || this.defaultFloorId;
      const offsetY = floorId !== this.defaultFloorId ? 3.1 : 3.6;
      const el = document.createElement('div');
      el.className = 'lbl chip stopn';
      el.textContent = String(idx + 1);
      this.stopContainer.appendChild(el);
      this.stopEls.push({ el, x: sx, z: sy, floorId, offsetY });
    });
    this.invalidate();
  }

  invalidate() {
    this.lastStateSignature = '';
  }

  project(vec3, camera, cw, ch, bounds) {
    this.projVec.copy(vec3).project(camera);
    if (this.projVec.z > 1 || this.projVec.z < -1) return null;
    const x = (this.projVec.x * 0.5 + 0.5) * cw;
    const y = (-this.projVec.y * 0.5 + 0.5) * ch;
    const visible = x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY;
    return { x, y, visible };
  }

  update(camera, camTarget, lodLevel, preset, force = false) {
    if (this.state.view !== '3d') return;

    const e = camera.matrixWorldInverse.elements;
    const camSig = `${e[0].toFixed(3)},${e[5].toFixed(3)},${e[10].toFixed(3)},${e[12].toFixed(2)},${e[13].toFixed(2)},${e[14].toFixed(2)}`;
    const stateSig = `${lodLevel}|${this.state.activeFloor}|${this.exploded ? this.explodedOffset : 0}|${this.state.lang}|${this.state.selected?.id || ''}|${this.state.userLocation?.id || ''}|${Boolean(this.state.route)}|${this.state.activeFilter || ''}|${preset.labelBudget}`;

    if (!force && camSig === this.lastCamSignature && stateSig === this.lastStateSignature) {
      return; // Zero DOM work when stationary!
    }
    this.lastCamSignature = camSig;
    this.lastStateSignature = stateSig;

    const cw = this.layer.clientWidth || window.innerWidth;
    const ch = this.layer.clientHeight || window.innerHeight;
    const isMobile = cw <= 760;
    const isRtl = this.state.lang === 'ar';

    const bounds = isMobile
      ? { minX: 54, maxX: cw - 54, minY: 66, maxY: ch - 210 }
      : {
          minX: isRtl ? 86 : 395,
          maxX: isRtl ? cw - 395 : cw - 86,
          minY: 46,
          maxY: ch - 96,
        };

    const placed = [];
    const collides = (x, y, w, h) => {
      for (const b of placed) {
        if (Math.abs(x - b.x) < (w + b.w) * 0.48 && Math.abs(y - b.y) < (h + b.h) * 0.52) return true;
      }
      return false;
    };

    const place = (el, x, y, w, h) => {
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      el.classList.add('on');
      placed.push({ x, y, w, h });
    };

    // 1. Highest Priority: Selected / Destination Chip
    if (this.state.selected) {
      const [sx, sy] = this.state.getTargetCoords(this.state.selected);
      const selFloor = this.state.selected.item?.floorId || this.state.selected.floorId || this.defaultFloorId;
      const elev = this.getEffectiveFloorY(selFloor) + (this.state.selected.item?.height || 2.75) + 0.55;
      const p = this.project(this.tempVec.set(sx, elev, sy), camera, cw, ch, bounds);
      if (p && p.visible) {
        this.destChip.textContent = this.state.getTargetShortName(this.state.selected);
        place(this.destChip, p.x, p.y, 78, 28);
      } else {
        this.destChip.classList.remove('on');
      }
    } else {
      this.destChip.classList.remove('on');
    }

    // 2. Current User Location ("أنت هنا" / "You are here")
    if (this.state.userLocation) {
      const [ux, uy] = this.state.getTargetCoords(this.state.userLocation);
      const usrFloor = this.state.userLocation.item?.floorId || this.state.userLocation.floorId || this.defaultFloorId;
      const elev = this.getEffectiveFloorY(usrFloor) + 2.75;
      const p = this.project(this.tempVec.set(ux, elev, uy), camera, cw, ch, bounds);
      if (p && p.visible && !collides(p.x, p.y, 74, 26)) {
        this.meChip.textContent = t(this.state.lang, 'youAreHere');
        place(this.meChip, p.x, p.y, 74, 26);
      } else {
        this.meChip.classList.remove('on');
      }
    } else {
      this.meChip.classList.remove('on');
    }

    // 3. Multi-stop numbered badges
    for (const st of this.stopEls) {
      const elev = this.getEffectiveFloorY(st.floorId) + st.offsetY;
      const p = this.project(this.tempVec.set(st.x, elev, st.z), camera, cw, ch, bounds);
      if (p && p.visible) place(st.el, p.x, p.y, 28, 28);
      else st.el.classList.remove('on');
    }

    // 4. Static Sections, Gates, Zones & Facilities with LOD + Budget + Clustering
    let shownCount = 0;
    const budget = preset.labelBudget || 32;
    const activeFloor = this.state.activeFloor || this.defaultFloorId;
    const clusteredCulled = [];

    for (const it of this.staticItems) {
      const floorMatch = this.exploded || it.floorId === activeFloor;
      if (!floorMatch || lodLevel < it.minLod || lodLevel > it.maxLod || shownCount >= budget) {
        it.el.classList.remove('on');
        continue;
      }
      const elev = this.getEffectiveFloorY(it.floorId) + it.offsetY;
      const p = this.project(this.tempVec.set(it.x, elev, it.z), camera, cw, ch, bounds);
      if (!p || !p.visible) {
        it.el.classList.remove('on');
        continue;
      }
      const activeText = this.state.lang === 'ar' ? it.textAr : it.textEn;
      const dynW = Math.max(it.w, activeText.length * 7.2 + 28);
      if (collides(p.x, p.y, dynW, it.h + 4)) {
        it.el.classList.remove('on');
        clusteredCulled.push(p);
        continue;
      }
      place(it.el, p.x, p.y, dynW, it.h + 4);
      shownCount++;
    }

    // Render subtle cluster count pills (+N) when >= 3 labels collide in the same screen region
    for (const cEl of this.clusterPool) cEl.classList.remove('on');
    if (clusteredCulled.length >= 3 && lodLevel <= 1) {
      const cell = 140;
      const buckets = new Map();
      for (const pt of clusteredCulled) {
        const key = `${Math.floor(pt.x / cell)}:${Math.floor(pt.y / cell)}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(pt);
      }
      let ci = 0;
      for (const pts of buckets.values()) {
        if (pts.length >= 2 && ci < this.clusterPool.length) {
          const avgX = pts.reduce((s, p) => s + p.x, 0) / pts.length;
          const avgY = pts.reduce((s, p) => s + p.y, 0) / pts.length;
          if (!collides(avgX, avgY, 40, 22)) {
            const cEl = this.clusterPool[ci++];
            cEl.textContent = `+${pts.length}`;
            place(cEl, avgX, avgY, 40, 22);
          }
        }
      }
    }

    // 5. Dynamic Booth Code & Exhibitor Labels at LOD 2 & LOD 3 (nearest to camera target on active floor or exploded!)
    for (const bEl of this.boothLabelPool) bEl.classList.remove('on');
    if (lodLevel >= 2) {
      const tx = camTarget.x, tz = camTarget.z;
      const maxRadiusSq = lodLevel === 3 ? 28 * 28 : 42 * 42;
      const candidates = [];
      for (const b of this.data.booths) {
        const bFloor = b.floorId || this.defaultFloorId;
        if (!this.exploded && bFloor !== activeFloor) continue;
        if (b.id === this.state.selected?.id) continue;
        const cx = b.x + b.w * 0.5;
        const cz = b.y + b.d * 0.5;
        const dSq = (cx - tx) * (cx - tx) + (cz - tz) * (cz - tz);
        if (dSq <= maxRadiusSq) candidates.push({ b, bFloor, cx, cz, dSq });
      }
      candidates.sort((a, b) => a.dSq - b.dSq);

      const maxBoothLabels = Math.min(this.boothLabelPool.length, Math.max(8, budget - shownCount));
      let bi = 0;
      for (const cand of candidates) {
        if (bi >= maxBoothLabels) break;
        const elev = this.getEffectiveFloorY(cand.bFloor) + (cand.b.height || 2.75) + 0.45;
        const p = this.project(this.tempVec.set(cand.cx, elev, cand.cz), camera, cw, ch, bounds);
        if (!p || !p.visible) continue;
        const showPub = lodLevel >= 3;
        const pub = this.state.lang === 'ar' ? cand.b.publisherAr : cand.b.publisherEn;
        const shortPub = pub.length > 16 ? `${pub.slice(0, 15)}…` : pub;
        const text = showPub ? `${cand.b.code} · ${shortPub}` : cand.b.code;
        const w = showPub ? 132 : 52;
        if (collides(p.x, p.y, w, 22)) continue;

        const el = this.boothLabelPool[bi++];
        el.textContent = text;
        place(el, p.x, p.y, w, 22);
      }
    }
  }
}
