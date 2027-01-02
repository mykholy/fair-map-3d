/**
 * SelectionHighlighter — Zero-Allocation Pooled 3D Selection, Hover, Search, Filter & Location Markers (Phase 6)
 *
 * Pre-allocates reusable meshes & materials once so repeated hovering, selecting, searching, and filtering
 * create ZERO new WebGL geometries or materials (0 memory leaks!).
 * Features:
 * - Glowing orange selected booth footprint pad + concentric target ring + glossy 3D orange teardrop pin
 * - Subtle hover footprint frame
 * - Pooled search-result highlight rings
 * - Pooled quick-filter beacons & halos
 * - Current user location blue marker
 */
import * as THREE from 'three';

const MAX_POOL_ITEMS = 32;

export class SelectionHighlighter {
  constructor({ assets, tracker, branding = {}, floors = [] }) {
    this.assets = assets;
    this.tracker = tracker;
    this.accentHex = branding.destinationColor || '#ff5a1f';
    this.routeHex = branding.primaryColor || '#1565d8';
    this.defaultFloorId = floors[0]?.id || 'F1';
    this.baseFloorId = floors.some(f => f.id === 'F1') ? 'F1' : this.defaultFloorId;
    this.floorElevMap = new Map(floors.map(f => [f.id, Number(f.elevation || 0)]));
    this.exploded = false;
    this.explodedOffset = 0;

    this._lastSelected = null;
    this._lastHovered = null;
    this._lastSelectedId = null;
    this._lastUserLoc = null;
    this._lastFilterMatches = null;
    this._lastSearchMatches = null;

    this.root = new THREE.Group();
    this.root.name = 'SelectionHighlights';

    this.buildPooledObjects();
  }

  buildPooledObjects() {
    const unitBox = this.assets.getSharedBoxGeometry();
    const unitCyl = this.assets.getSharedCylinderGeometry('hl-cyl', 20);
    const ringGeo = this.tracker.trackGeometry(new THREE.RingGeometry(0.75, 1.0, 32));
    const sphereGeo = this.tracker.trackGeometry(new THREE.SphereGeometry(0.82, 20, 16));
    const coneGeo = this.tracker.trackGeometry(new THREE.ConeGeometry(0.74, 1.55, 20));

    // 1. Selected Footprint Glow Pad + Target Ring + Glossy 3D Orange Teardrop Pin
    this.selGroup = new THREE.Group();
    this.selGroup.visible = false;

    this.selPadMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({
      color: this.accentHex,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }));
    this.selPad = new THREE.Mesh(unitBox, this.selPadMat);

    this.selRingMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({
      color: this.accentHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    }));
    this.selRing = new THREE.Mesh(ringGeo, this.selRingMat);
    this.selRing.rotation.x = -Math.PI / 2;

    // Glossy 3D Teardrop Pin (matching Reference Screenshots 2, 3, 4!)
    this.pinGroup = new THREE.Group();
    const pinMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({
      color: this.accentHex,
      emissive: new THREE.Color(this.accentHex),
      emissiveIntensity: 0.32,
      roughness: 0.22,
      metalness: 0.1,
    }));
    const head = new THREE.Mesh(sphereGeo, pinMat);
    head.position.y = 1.45;
    const tip = new THREE.Mesh(coneGeo, pinMat);
    tip.rotation.x = Math.PI;
    tip.position.y = 0.62;
    this.pinGroup.add(head, tip);

    this.selGroup.add(this.selPad, this.selRing, this.pinGroup);
    this.root.add(this.selGroup);

    // 2. Hover Footprint Outline Pad
    this.hoverMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }));
    this.hoverPad = new THREE.Mesh(unitBox, this.hoverMat);
    this.hoverPad.visible = false;
    this.root.add(this.hoverPad);

    // 3. Current Location ("You are here") Blue Dot + Halo
    this.meGroup = new THREE.Group();
    this.meGroup.visible = false;
    const meCoreMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({ color: this.routeHex }));
    const meHaloMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    }));
    this.meCore = new THREE.Mesh(unitCyl, meCoreMat);
    this.meCore.scale.set(1.7, 0.32, 1.7);
    this.meHalo = new THREE.Mesh(ringGeo, meHaloMat);
    this.meHalo.rotation.x = -Math.PI / 2;
    this.meHalo.scale.set(2.3, 2.3, 1);
    this.meGroup.add(this.meCore, this.meHalo);
    this.root.add(this.meGroup);

    // 4. Pooled Quick-Filter Beacons & Search-Result Rings (Zero dynamic allocation!)
    this.filterPool = [];
    const fltBeaconMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({
      color: this.routeHex,
      emissive: new THREE.Color(this.routeHex),
      emissiveIntensity: 0.38,
      roughness: 0.3,
    }));
    const fltHaloMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    }));

    for (let i = 0; i < MAX_POOL_ITEMS; i++) {
      const grp = new THREE.Group();
      grp.visible = false;
      const pill = new THREE.Mesh(unitCyl, fltBeaconMat);
      pill.scale.set(1.3, 2.5, 1.3);
      pill.position.y = 1.25;
      const halo = new THREE.Mesh(ringGeo, fltHaloMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.2;
      halo.scale.set(2.4, 2.4, 1);
      grp.add(pill, halo);
      this.filterPool.push({ group: grp, pill, halo });
      this.root.add(grp);
    }

    // 5. Pooled Search-Result Highlight Pads
    this.searchPool = [];
    const srchMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    }));
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(unitBox, srchMat);
      m.visible = false;
      this.searchPool.push(m);
      this.root.add(m);
    }
  }

  getFloorY(floorId) {
    const fId = floorId || this.defaultFloorId;
    const baseElev = this.floorElevMap.has(fId)
      ? this.floorElevMap.get(fId)
      : (fId === 'F2' ? 5.5 : 0);
    const slabTop = fId !== this.baseFloorId ? 0.18 : 0;
    const extra = (this.exploded && fId !== this.baseFloorId) ? this.explodedOffset : 0;
    return baseElev + slabTop + extra;
  }

  setExploded(enabled, extraOffset = 8.0) {
    this.exploded = Boolean(enabled);
    this.explodedOffset = this.exploded ? extraOffset : 0;
    if (this._lastSelected) this.setSelected(this._lastSelected);
    if (this._lastHovered) this.setHovered(this._lastHovered, this._lastSelectedId);
    if (this._lastUserLoc) this.setUserLocation(this._lastUserLoc);
    if (this._lastFilterMatches) this.setFilterMatches(this._lastFilterMatches);
    if (this._lastSearchMatches) this.setSearchMatches(this._lastSearchMatches, this._lastSelectedId);
  }

  setSelected(target) {
    this._lastSelected = target || null;
    this._lastSelectedId = target?.id || null;
    if (!target) {
      this.selGroup.visible = false;
      return;
    }
    const item = target.item;
    const baseY = this.getFloorY(item.floorId);
    const isRect = target.kind === 'booth' || target.kind === 'zone';
    const cx = isRect ? item.x + item.w / 2 : item.x;
    const cz = isRect ? item.y + item.d / 2 : item.y;
    const w = isRect ? item.w + 0.35 : 3.2;
    const d = isRect ? item.d + 0.35 : 3.2;

    this.selPad.position.set(cx, baseY + 0.14, cz);
    this.selPad.scale.set(w, 0.12, d);

    const ringRadius = Math.max(2.0, Math.min(4.8, Math.max(w, d) * 0.56));
    this.selRing.position.set(cx, baseY + 0.21, cz);
    this.selRingBaseScale = ringRadius;
    this.selRing.scale.set(ringRadius, ringRadius, 1);

    this.pinBaseY = baseY + (isRect ? (item.height || 2.8) + 0.55 : 2.6);
    this.pinGroup.position.set(cx, this.pinBaseY, cz);
    this.selGroup.visible = true;
  }

  setHovered(target, selectedId = null) {
    this._lastHovered = target || null;
    this._lastSelectedId = selectedId;
    if (!target || target.id === selectedId) {
      this.hoverPad.visible = false;
      return;
    }
    const item = target.item;
    const baseY = this.getFloorY(item.floorId);
    const isRect = target.kind === 'booth' || target.kind === 'zone';
    const cx = isRect ? item.x + item.w / 2 : item.x;
    const cz = isRect ? item.y + item.d / 2 : item.y;
    const w = isRect ? item.w + 0.28 : 2.8;
    const d = isRect ? item.d + 0.28 : 2.8;
    this.hoverPad.position.set(cx, baseY + 0.13, cz);
    this.hoverPad.scale.set(w, 0.09, d);
    this.hoverPad.visible = true;
  }

  setUserLocation(target) {
    this._lastUserLoc = target || null;
    if (!target) {
      this.meGroup.visible = false;
      return;
    }
    const item = target.item;
    const baseY = this.getFloorY(item.floorId);
    const isRect = target.kind === 'booth' || target.kind === 'zone';
    const cx = isRect ? item.x + item.w / 2 : item.x;
    const cz = isRect ? item.y + item.d / 2 : item.y;
    this.meCore.position.set(cx, baseY + 0.18, cz);
    this.meHalo.position.set(cx, baseY + 0.20, cz);
    this.meGroup.visible = true;
  }

  setFilterMatches(facilities) {
    this._lastFilterMatches = facilities || null;
    this.activeFilterPickables = [];
    for (let i = 0; i < this.filterPool.length; i++) {
      const slot = this.filterPool[i];
      const fac = facilities?.[i];
      if (!fac) {
        slot.group.visible = false;
        slot.pill.userData = {};
      } else {
        const baseY = this.getFloorY(fac.floorId);
        slot.group.position.set(fac.x, baseY, fac.y);
        slot.group.visible = true;
        slot.pill.userData = { target: { kind: 'facility', id: fac.id, item: fac } };
        this.activeFilterPickables.push(slot.pill);
      }
    }
  }

  setSearchMatches(booths, selectedId = null) {
    this._lastSearchMatches = booths || null;
    this._lastSelectedId = selectedId;
    for (let i = 0; i < this.searchPool.length; i++) {
      const mesh = this.searchPool[i];
      const b = booths?.[i];
      if (!b || b.id === selectedId) {
        mesh.visible = false;
      } else {
        const baseY = this.getFloorY(b.floorId);
        mesh.position.set(b.x + b.w / 2, baseY + 0.12, b.y + b.d / 2);
        mesh.scale.set(b.w + 0.2, 0.1, b.d + 0.2);
        mesh.visible = true;
      }
    }
  }

  animate(now) {
    if (this.selGroup.visible) {
      const pulse = 1 + Math.sin(now * 0.0045) * 0.08;
      const rs = (this.selRingBaseScale || 2.4) * pulse;
      this.selRing.scale.set(rs, rs, 1);
      this.pinGroup.position.y = (this.pinBaseY || 3.4) + Math.sin(now * 0.004) * 0.22;
    }
    if (this.meGroup.visible) {
      const mp = 2.1 + Math.sin(now * 0.0035) * 0.35;
      this.meHalo.scale.set(mp, mp, 1);
    }
    const fp = 2.2 + Math.sin(now * 0.005) * 0.35;
    for (const slot of this.filterPool) {
      if (slot.group.visible) slot.halo.scale.set(fp, fp, 1);
    }
  }
}
