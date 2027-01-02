/**
 * RouteRenderer3D v3.0 — Multi-Floor Segmented Glowing Ribbon, Turn Markers,
 * Floor Transition Shafts & Accessible High-Contrast Palette (Phase 3)
 */
import * as THREE from 'three';

function createNavigationRibbonTexture(accessible = false) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');

  ctx.fillStyle = accessible ? '#e6fffa' : '#e8f1ff';
  ctx.fillRect(0, 0, 256, 64);

  ctx.fillStyle = accessible ? '#0f5132' : '#0d47a1';
  ctx.fillRect(0, 5, 256, 54);

  ctx.fillStyle = accessible ? '#0d9488' : '#1d7bf6';
  ctx.fillRect(0, 9, 256, 46);

  ctx.fillStyle = '#ffffff';
  for (let x = 24; x < 256; x += 64) {
    ctx.beginPath();
    ctx.arc(x, 32, 6.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.roundRect(x + 22, 27.5, 18, 9, 4.5);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

export class RouteRenderer3D {
  constructor({ assets, tracker, floors = [] }) {
    this.assets = assets;
    this.tracker = tracker;
    this.baseFloorId = floors.some(f => f.id === 'F1') ? 'F1' : (floors[0]?.id || 'F1');
    this.floorElevMap = new Map(floors.map(f => [f.id, Number(f.elevation || 0)]));
    this.root = new THREE.Group();
    this.root.name = 'Route3D';

    this.stdTex = this.tracker.trackTexture(createNavigationRibbonTexture(false));
    this.accTex = this.tracker.trackTexture(createNavigationRibbonTexture(true));

    this.ribbonMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({
      map: this.stdTex,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }));
    this.accRibbonMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({
      map: this.accTex,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }));

    this.glowMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    }));
    this.accGlowMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({
      color: 0x14b8a6,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    }));

    this.startMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({ color: 0x0b7a43 }));
    this.turnMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.portalMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }));
    this.turnConeGeo = this.tracker.trackGeometry(new THREE.ConeGeometry(0.42, 0.85, 3));
    this.explodedOffset = 0;
  }

  getElev(floorId) {
    const extra = (this.explodedOffset && floorId && floorId !== this.baseFloorId) ? this.explodedOffset : 0;
    if (this.floorElevMap.has(floorId)) return this.floorElevMap.get(floorId) + 0.22 + extra;
    return (floorId === 'F2' ? 5.72 : 0.22) + extra;
  }

  buildRibbonGeometry(pts3D, width) {
    const positions = [];
    const uvs = [];
    const indices = [];
    let distAcc = 0;

    for (let i = 0; i < pts3D.length; i++) {
      const prev = pts3D[Math.max(0, i - 1)];
      const next = pts3D[Math.min(pts3D.length - 1, i + 1)];
      const tangent = next.clone().sub(prev);
      tangent.y = 0;
      if (tangent.lengthSq() < 1e-6) tangent.set(1, 0, 0);
      tangent.normalize();
      const perp = new THREE.Vector3(-tangent.z, 0, tangent.x).multiplyScalar(width * 0.5);

      if (i > 0) distAcc += pts3D[i].distanceTo(pts3D[i - 1]);

      const left = pts3D[i].clone().add(perp);
      const right = pts3D[i].clone().sub(perp);
      positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
      uvs.push(distAcc / 4.2, 0, distAcc / 4.2, 1);

      if (i < pts3D.length - 1) {
        const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeBoundingSphere();
    return geo;
  }

  render(route) {
    this.tracker.disposeGroupChildren(this.root);
    if (!route || !route.points || route.points.length < 2) return;

    const isAcc = Boolean(route.accessibleOnly);
    const activeRibbonMat = isAcc ? this.accRibbonMat : this.ribbonMat;
    const activeGlowMat = isAcc ? this.accGlowMat : this.glowMat;

    // 1. Split cross-floor routes into clean per-floor contiguous ribbons (no diagonal mid-air ramps!)
    const floorSegments = [];
    let seg = [];
    let curFloor = route.points[0][2] || 'F1';
    for (const p of route.points) {
      const pf = p[2] || 'F1';
      if (pf !== curFloor) {
        if (seg.length >= 2) floorSegments.push({ floorId: curFloor, pts: seg });
        seg = [p];
        curFloor = pf;
      } else {
        seg.push(p);
      }
    }
    if (seg.length >= 2) floorSegments.push({ floorId: curFloor, pts: seg });

    for (const s of floorSegments) {
      const elev = this.getElev(s.floorId);
      const pts3D = s.pts.map(p => new THREE.Vector3(p[0], elev, p[1]));
      const glowPts = pts3D.map(v => new THREE.Vector3(v.x, v.y - 0.05, v.z));

      const glowMesh = new THREE.Mesh(this.buildRibbonGeometry(glowPts, 2.2), activeGlowMat);
      glowMesh.userData.sharedMaterial = true;
      this.root.add(glowMesh);

      const mainMesh = new THREE.Mesh(this.buildRibbonGeometry(pts3D, 1.12), activeRibbonMat);
      mainMesh.userData.sharedMaterial = true;
      this.root.add(mainMesh);
    }

    const unitCyl = this.assets.getSharedCylinderGeometry('rt-start-cyl', 20);

    // 2. Glowing Vertical Floor Transition Shafts (Elevator / Stairs / Escalator / Ramp)
    for (const tr of (route.transitions || [])) {
      const yA = this.getElev(tr.fromFloor || 'F1');
      const yB = this.getElev(tr.toFloor || 'F2');
      const h = Math.abs(yB - yA);
      if (h > 0.3 && Number.isFinite(tr.x) && Number.isFinite(tr.y)) {
        const shaft = new THREE.Mesh(unitCyl, this.portalMat);
        shaft.scale.set(0.75, h, 0.75);
        shaft.position.set(tr.x, Math.min(yA, yB) + h / 2, tr.y);
        shaft.userData = { sharedGeometry: true, sharedMaterial: true };
        this.root.add(shaft);
      }
    }

    // 3. Directional Turn Chevron Markers at Major Turns
    for (const tm of (route.turnMarkers || []).slice(0, 18)) {
      const y = this.getElev(tm.floorId || 'F1') + 0.06;
      const chevron = new THREE.Mesh(this.turnConeGeo, this.turnMat);
      chevron.rotation.x = Math.PI / 2;
      chevron.rotation.z = (tm.headingRad || 0) - Math.PI / 2;
      chevron.scale.set(1, 1, 0.25);
      chevron.position.set(tm.x, y, tm.y);
      chevron.userData = { sharedGeometry: true, sharedMaterial: true };
      this.root.add(chevron);
    }

    // 4. Origin Start Disc
    const first = route.points[0];
    const startY = this.getElev(first[2] || 'F1');
    const startDisc = new THREE.Mesh(unitCyl, this.startMat);
    startDisc.scale.set(1.8, 0.28, 1.8);
    startDisc.position.set(first[0], startY + 0.04, first[1]);
    startDisc.userData = { sharedGeometry: true, sharedMaterial: true };
    this.root.add(startDisc);
  }

  animate(dt) {
    if (this.root.children.length > 0) {
      this.stdTex.offset.x -= dt * 1.15;
      this.accTex.offset.x -= dt * 1.15;
    }
  }
}
