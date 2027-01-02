/**
 * FacilityFactory — Signature 3D Architectural Ensembles for Special Venue Zones & Service Kiosks (Phase 3.4)
 *
 * Original models inspired by visual hierarchy of reference screenshots:
 * - Main Stage & Theater (enclosed dark hall, glowing screen, speaker stacks, VIP gold + crimson auditorium seating)
 * - VIP Lounges 1 & 2 (wood/frosted-glass partitions, dark charcoal rug with orange geometric ring inlay, round lounge tables, armchairs, potted plants)
 * - Companion Manuscripts Exhibition (dark charcoal gallery walls + illuminated historic manuscript panels)
 * - Kids Area (purple entrance arch, sky/lavender play mats, circular activity rug, mini puppet stage)
 * - Guest of Honour, Saudi Author & Cultural Sponsor ceremonial pavilions
 * - Workshops 1 & 2 (5x5 chair grids + presenter podium), Book Signing, Cafés & Dining, Info/Medical/Security/Accessibility kiosks, Elevator & Stairs
 */
import * as THREE from 'three';

function createSignBannerTexture(titleAr, titleEn, bgHex, borderHex = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 112);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 42px "IBM Plex Sans Arabic", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(titleAr, 256, 52);

  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = '600 22px "IBM Plex Sans Arabic", "Segoe UI", sans-serif';
  ctx.fillText(titleEn, 256, 94);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class FacilityFactory {
  constructor({ data, assets, tracker }) {
    this.data = data;
    this.assets = assets;
    this.tracker = tracker;

    this.root = new THREE.Group();
    this.root.name = 'SpecialFacilities';
    this.zonesGroup = new THREE.Group();
    this.zonesGroup.name = 'F1ZonesEnsembles';
    this.servicesGroup = new THREE.Group();
    this.servicesGroup.name = 'ServiceKiosks';
    this.detailGroup = new THREE.Group(); // Zone furniture & plants visible at LOD >= 1/2
    this.zonesGroup.add(this.detailGroup);
    this.root.add(this.zonesGroup, this.servicesGroup);
    this.pickables = [];
    this.zonePickables = [];
    this.servicePickables = [];
  }

  build() {
    const unitBox = this.assets.getSharedBoxGeometry();
    const unitCyl = this.assets.getSharedCylinderGeometry('fac-cyl', 16);

    // Collect batched decorative furniture across ALL special facilities (tables, chairs, plants)
    const tables = [];
    const chairs = [];
    const plants = [];

    for (const z of this.data.venue.zones) {
      if (z.floorId === 'F2') continue; // Built in mezzanine group
      this.buildZoneEnsemble(z, unitBox, unitCyl, tables, chairs, plants);
    }

    // Freestanding service kiosks (Info points, Medical, Security, Accessibility, Elevator, Stairs)
    for (const f of this.data.facilities) {
      if (f.floorId === 'F2') continue;
      if (['info', 'medical', 'security', 'accessibility', 'elevator', 'stairs'].includes(f.type)) {
        this.buildServiceKiosk(f, unitBox, unitCyl);
      }
    }

    // Batch all facility tables, chairs & plants into 4 shared InstancedMeshes!
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    if (tables.length > 0) {
      const tblMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 }));
      const tblInst = new THREE.InstancedMesh(unitCyl, tblMat, tables.length);
      tables.forEach((t, i) => {
        dummy.position.set(...t.pos);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(...t.scale);
        dummy.updateMatrix();
        tblInst.setMatrixAt(i, dummy.matrix);
        tblInst.setColorAt(i, col.set(t.color || '#a67b5b'));
      });
      tblInst.instanceMatrix.needsUpdate = true;
      tblInst.computeBoundingSphere();
      if (tblInst.instanceColor) tblInst.instanceColor.needsUpdate = true;
      this.detailGroup.add(tblInst);
    }

    if (chairs.length > 0) {
      const chMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 }));
      const chInst = new THREE.InstancedMesh(unitBox, chMat, chairs.length);
      chairs.forEach((c, i) => {
        dummy.position.set(...c.pos);
        dummy.rotation.set(0, c.rotY || 0, 0);
        dummy.scale.set(...(c.scale || [0.52, 0.62, 0.52]));
        dummy.updateMatrix();
        chInst.setMatrixAt(i, dummy.matrix);
        chInst.setColorAt(i, col.set(c.color || '#222b36'));
      });
      chInst.instanceMatrix.needsUpdate = true;
      chInst.computeBoundingSphere();
      if (chInst.instanceColor) chInst.instanceColor.needsUpdate = true;
      this.detailGroup.add(chInst);
    }

    if (plants.length > 0) {
      const potMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x2c241d, roughness: 0.7 }));
      const leafMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x357a46, roughness: 0.72 }));
      const potInst = new THREE.InstancedMesh(unitCyl, potMat, plants.length);
      const leafInst = new THREE.InstancedMesh(
        this.tracker.trackGeometry(new THREE.SphereGeometry(0.45, 10, 8)),
        leafMat,
        plants.length
      );
      plants.forEach((p, i) => {
        dummy.position.set(p[0], 0.28, p[2]);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.45, 0.56, 0.45);
        dummy.updateMatrix();
        potInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(p[0], 0.86, p[2]);
        dummy.scale.set(1.0, 1.2, 1.0);
        dummy.updateMatrix();
        leafInst.setMatrixAt(i, dummy.matrix);
      });
      potInst.instanceMatrix.needsUpdate = true;
      potInst.computeBoundingSphere();
      leafInst.instanceMatrix.needsUpdate = true;
      leafInst.computeBoundingSphere();
      this.detailGroup.add(potInst, leafInst);
    }

    return this.root;
  }

  buildZoneEnsemble(z, unitBox, unitCyl, tables, chairs, plants) {
    const cx = z.x + z.w / 2;
    const cz = z.y + z.d / 2;

    const addBox = (w, h, d, x, y, zPos, hex, opts = {}) => {
      const mat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({
        color: hex,
        roughness: opts.roughness ?? 0.7,
        metalness: opts.metalness ?? 0.05,
        emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
        emissiveIntensity: opts.emissiveIntensity ?? 0,
      }));
      const m = new THREE.Mesh(unitBox, mat);
      m.scale.set(w, h, d);
      m.position.set(x, y, zPos);
      if (opts.castShadow) m.castShadow = true;
      m.receiveShadow = true;
      this.zonesGroup.add(m);
      return m;
    };

    const planeGeo = this.tracker.trackGeometry(new THREE.PlaneGeometry(1, 1));
    const addSignBanner = (titleAr, titleEn, bgHex, borderHex, w, h, x, y, zPos) => {
      addBox(w, h, 0.22, x, y, zPos, parseInt(bgHex.replace('#', ''), 16));
      const signTex = this.tracker.trackTexture(createSignBannerTexture(titleAr, titleEn, bgHex, borderHex));
      const face = new THREE.Mesh(planeGeo, this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 })));
      face.scale.set(w - 0.06, h - 0.06, 1);
      face.position.set(x, y, zPos + 0.12);
      this.zonesGroup.add(face);
    };

    // Base clickable footprint
    const isDarkFloor = z.type === 'stage' || z.type === 'companion';
    const floorHex = isDarkFloor
      ? 0x151b24
      : (z.type === 'vip' ? 0xd8d0c5 : new THREE.Color(z.color).lerp(new THREE.Color('#ffffff'), 0.62).getHex());
    const base = addBox(z.w, 0.12, z.d, cx, 0.06, cz, floorHex);
    base.userData = { target: { kind: 'zone', id: z.id, item: z } };
    this.pickables.push(base);
    this.zonePickables.push(base);

    if (z.type === 'stage') {
      // --- MAIN STAGE & THEATER (Reference Screenshot 1!) ---
      // Dark perimeter theater enclosure walls (open to south concourse)
      addBox(z.w, 3.6, 0.28, cx, 1.8, z.y + 0.14, 0x1e2533, { castShadow: true });
      addBox(0.28, 3.6, z.d, z.x + 0.14, 1.8, cz, 0x1e2533, { castShadow: true });
      addBox(0.28, 3.6, z.d, z.x + z.w - 0.14, 1.8, cz, 0x1e2533, { castShadow: true });

      // Elevated stage deck + glowing LED projection screen + speaker stacks
      addBox(16, 0.85, 2.8, cx, 0.48, z.y + 1.8, 0x262f3d, { castShadow: true });
      addBox(12, 2.5, 0.18, cx, 2.1, z.y + 0.45, 0xfff3d6, { emissive: 0xffd28a, emissiveIntensity: 0.65 });
      addBox(1.1, 2.4, 0.9, cx - 7.2, 1.6, z.y + 1.8, 0x11161f);
      addBox(1.1, 2.4, 0.9, cx + 7.2, 1.6, z.y + 1.8, 0x11161f);

      // Overhead navy "المسرح الرئيسي / Main Stage" sign banner
      addSignBanner(z.nameAr, 'Main Stage', '#1e2c4a', '#d4a648', 11, 1.35, cx, 3.8, z.y + z.d - 0.2);

      // 2 Front rows of golden-amber VIP armchairs + 4 rows of crimson theater seats
      for (let row = 0; row < 6; row++) {
        const rz = z.y + 3.8 + row * 0.82;
        const isVip = row < 2;
        for (let col = -9; col <= 9; col++) {
          if (col === -3 || col === 3) continue; // aisles
          chairs.push({
            pos: [cx + col * 1.15, 0.42 + row * 0.06, rz],
            scale: [0.78, 0.65, 0.62],
            color: isVip ? '#d4a648' : '#a92323',
          });
        }
      }
    } else if (z.type === 'vip') {
      // --- VIP LOUNGES 1 & 2 (Reference Screenshot 3!) ---
      // Warm wood-framed partition walls with frosted panels
      const woodHex = 0x6b482b;
      addBox(z.w, 2.8, 0.2, cx, 1.4, z.y + 0.1, woodHex, { castShadow: true });
      addBox(z.w, 2.8, 0.2, cx, 1.4, z.y + z.d - 0.1, woodHex, { castShadow: true });
      addBox(0.2, 2.8, z.d, z.x + 0.1, 1.4, cz, woodHex, { castShadow: true });

      // Dark charcoal centerpiece carpet with iconic orange geometric ring inlay!
      addBox(z.w * 0.68, 0.04, z.d * 0.64, cx, 0.14, cz, 0x1d2024);
      const ringGeo = this.tracker.trackGeometry(new THREE.RingGeometry(1.15, 1.65, 28));
      const ringMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xe07a38, side: THREE.DoubleSide }));
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(cx, 0.17, cz);
      this.zonesGroup.add(ring);

      // White architectural divider screens
      addBox(0.18, 1.7, 3.2, cx, 0.95, cz - 2.6, 0xf3efe8);
      addBox(0.18, 1.7, 3.2, cx, 0.95, cz + 2.6, 0xf3efe8);

      // Clustered round wooden lounge tables + 4 dark armchairs + lush potted plants
      const offsets = [[-1.9, -4.8], [1.9, -4.8], [-1.9, 0], [1.9, 0], [-1.9, 4.8], [1.9, 4.8]];
      for (const [ox, oz] of offsets) {
        const tx = cx + ox, tz = cz + oz;
        tables.push({ pos: [tx, 0.36, tz], scale: [1.1, 0.52, 1.1], color: '#9a6b3e' });
        for (const [dx, dz] of [[-0.8, 0], [0.8, 0], [0, -0.8], [0, 0.8]]) {
          chairs.push({ pos: [tx + dx, 0.36, tz + dz], scale: [0.54, 0.58, 0.54], color: '#1b1f26' });
        }
      }
      plants.push([z.x + 1.1, 0, z.y + 1.2], [z.x + z.w - 1.1, 0, z.y + 1.2], [z.x + z.w - 1.1, 0, z.y + z.d - 1.2]);
    } else if (z.type === 'companion') {
      // --- COMPANION MANUSCRIPTS EXHIBITION (Reference Screenshot 4!) ---
      addBox(z.w, 3.1, 0.22, cx, 1.55, z.y + 0.11, 0x11151c, { castShadow: true });
      addBox(z.w, 3.1, 0.22, cx, 1.55, z.y + z.d - 0.11, 0x11151c, { castShadow: true });
      addBox(0.22, 3.1, z.d, z.x + z.w - 0.11, 1.55, cz, 0x11151c, { castShadow: true });
      // Interior gallery divider wall
      addBox(z.w * 0.58, 2.5, 0.2, cx - 0.8, 1.25, cz, 0x161b24, { castShadow: true });

      // Warm illuminated historic manuscript display panels along gallery walls!
      const msMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({
        map: this.assets.getManuscriptPanelTexture(),
        emissive: new THREE.Color(0xd8a862),
        emissiveIntensity: 0.25,
        roughness: 0.45,
      }));
      const panelSpots = [
        [z.x + 1.6, 1.55, z.y + 0.3, 0], [z.x + 3.4, 1.55, z.y + 0.3, 0], [z.x + 5.2, 1.55, z.y + 0.3, 0], [z.x + 7.0, 1.55, z.y + 0.3, 0],
        [z.x + 1.6, 1.55, z.y + z.d - 0.3, Math.PI], [z.x + 3.8, 1.55, z.y + z.d - 0.3, Math.PI], [z.x + 6.0, 1.55, z.y + z.d - 0.3, Math.PI],
        [cx - 2.0, 1.4, cz + 0.2, 0], [cx - 0.4, 1.4, cz + 0.2, 0],
      ];
      for (const [px, py, pz, ry] of panelSpots) {
        const p = new THREE.Mesh(unitBox, msMat);
        p.scale.set(1.25, 1.85, 0.08);
        p.position.set(px, py, pz);
        p.rotation.y = ry;
        this.zonesGroup.add(p);
      }
    } else if (z.type === 'kids') {
      // --- KIDS AREA (Purple entrance arch, colorful play rugs, mini theater & activity clusters) ---
      addSignBanner('منطقة الأطفال', 'Kids Area', '#7b4ecb', '#ffd166', 9.5, 1.5, cx, 3.3, z.y + z.d - 0.2);
      addBox(0.45, 3.2, 0.45, cx - 4.5, 1.6, z.y + z.d - 0.2, 0x7b4ecb);
      addBox(0.45, 3.2, 0.45, cx + 4.5, 1.6, z.y + z.d - 0.2, 0x7b4ecb);

      // Circular lavender play rug
      const rug = new THREE.Mesh(unitCyl, this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xe4d7f8, roughness: 0.9 })));
      rug.scale.set(8.5, 0.06, 6.2);
      rug.position.set(cx - 5, 0.14, cz);
      this.zonesGroup.add(rug);

      // Mini puppet stage with crimson curtains
      addBox(6.5, 0.55, 2.4, z.x + z.w - 4.8, 0.35, z.y + 1.8, 0x4a3b69);
      addBox(6.5, 2.4, 0.2, z.x + z.w - 4.8, 1.4, z.y + 0.7, 0xc0392b);

      const kidColors = ['#f5b041', '#58d68d', '#5dade2', '#ec7063'];
      for (let i = 0; i < 4; i++) {
        const tx = z.x + 5.5 + i * 5.2;
        tables.push({ pos: [tx, 0.32, cz], scale: [1.3, 0.46, 1.3], color: kidColors[i] });
        chairs.push({ pos: [tx - 0.85, 0.28, cz], scale: [0.42, 0.42, 0.42], color: kidColors[(i + 1) % 4] });
        chairs.push({ pos: [tx + 0.85, 0.28, cz], scale: [0.42, 0.42, 0.42], color: kidColors[(i + 2) % 4] });
      }
    } else if (z.type === 'honor' || z.type === 'author' || z.type === 'sponsor') {
      // --- GUEST OF HONOUR, SAUDI AUTHOR & SPONSOR CEREMONIAL PAVILIONS ---
      const accent = z.type === 'sponsor' ? '#b7892b' : '#1b7f4b';
      addBox(z.w, 0.24, z.d, cx, 3.35, cz, accent, { castShadow: true });
      for (const [px, pz] of [[z.x + 0.3, z.y + 0.3], [z.x + z.w - 0.3, z.y + 0.3], [z.x + 0.3, z.y + z.d - 0.3], [z.x + z.w - 0.3, z.y + z.d - 0.3]]) {
        addBox(0.32, 3.35, 0.32, px, 1.68, pz, 0xd4a648, { castShadow: true });
      }
      addSignBanner(z.nameAr, z.nameEn, accent, '#e8c574', Math.min(9, z.w - 1), 1.1, cx, 3.7, z.y + z.d - 0.2);

      // Central circular showcase podium
      tables.push({ pos: [cx, 0.52, cz], scale: [2.2, 0.92, 2.2], color: '#f8fafc' });
      plants.push([z.x + 0.9, 0, z.y + z.d - 0.9], [z.x + z.w - 0.9, 0, z.y + z.d - 0.9]);
    } else if (z.type === 'workshop') {
      // --- WORKSHOPS 1 & 2 (Open-top pavilion + presenter desk + 4x4 chair grid) ---
      addBox(z.w, 2.3, 0.18, cx, 1.15, z.y + 0.1, 0xd8c3a5);
      addBox(z.w, 2.3, 0.18, cx, 1.15, z.y + z.d - 0.1, 0xd8c3a5);
      addBox(0.18, 2.3, z.d, z.x + z.w - 0.1, 1.15, cz, 0xd8c3a5);
      addBox(1.1, 0.95, 2.6, z.x + z.w - 1.5, 0.48, cz, 0xd4782a);
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          chairs.push({
            pos: [z.x + 1.6 + r * 1.35, 0.34, z.y + 2.6 + c * 2.8],
            scale: [0.55, 0.56, 0.55],
            color: '#283240',
          });
        }
      }
    } else if (z.type === 'cafe' || z.type === 'restaurant') {
      // --- CAFÉS & DINING COURT ---
      const barW = z.w > z.d ? z.w * 0.45 : 1.3;
      const barD = z.w > z.d ? 1.2 : z.d * 0.45;
      addBox(barW, 1.1, barD, cx, 0.55, z.y + (z.w > z.d ? 1.1 : z.d / 2), z.color, { castShadow: true });
      const count = z.w > 12 ? 3 : 2;
      for (let i = 0; i < count; i++) {
        const tx = z.w > z.d ? (z.x + 3.2 + i * 4.4) : (cx - 1.5);
        const tz = z.w > z.d ? (cz + 0.9) : (z.y + 2.5 + i * 3.6);
        tables.push({ pos: [tx, 0.38, tz], scale: [1.15, 0.72, 1.15], color: '#f5efe6' });
        chairs.push({ pos: [tx - 0.85, 0.34, tz], color: '#3b2e25' });
        chairs.push({ pos: [tx + 0.85, 0.34, tz], color: '#3b2e25' });
      }
    } else {
      // Signing, Studio, Reading Oasis, Media Center, Registration, Admin
      const h = 2.2;
      addBox(z.w - 0.3, h, 0.2, cx, h / 2, z.y + 0.2, z.color, { castShadow: true });
      addBox(z.w * 0.5, 0.95, 1.1, cx, 0.48, cz, z.color);
      if (z.type === 'reading' || z.type === 'signing') {
        tables.push({ pos: [cx, 0.38, cz + 1.8], scale: [1.4, 0.65, 1.4], color: '#e6ded2' });
        plants.push([z.x + 1.0, 0, z.y + z.d - 1.0]);
      }
    }
  }

  buildServiceKiosk(f, unitBox, unitCyl) {
    const colorMap = {
      info: 0x1565d8,
      medical: 0xd9383a,
      security: 0x2c3e50,
      accessibility: 0x0d7a8c,
      elevator: 0x3b82f6,
      stairs: 0x64748b,
    };
    const hex = colorMap[f.type] || 0x1565d8;
    const mat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.45 }));

    if (f.type === 'elevator') {
      // Translucent glass elevator shaft linking F1 <-> F2!
      const shaftMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({
        color: 0x60a5fa,
        transparent: true,
        opacity: 0.38,
        roughness: 0.2,
      }));
      const shaft = new THREE.Mesh(unitBox, shaftMat);
      shaft.scale.set(2.4, 6.2, 2.4);
      shaft.position.set(f.x, 3.1, f.y);
      shaft.userData = { target: { kind: 'facility', id: f.id, item: f } };
      this.servicesGroup.add(shaft);
      this.pickables.push(shaft);
      this.servicePickables.push(shaft);
    } else if (f.type === 'stairs') {
      // Stepped architectural staircase flight up toward F2 Mezzanine
      const stepGroup = new THREE.Group();
      for (let s = 0; s < 7; s++) {
        const st = new THREE.Mesh(unitBox, mat);
        st.scale.set(2.2, 0.65 + s * 0.65, 0.7);
        st.position.set(f.x, (0.65 + s * 0.65) / 2, f.y + 2.2 - s * 0.65);
        st.userData = { target: { kind: 'facility', id: f.id, item: f } };
        stepGroup.add(st);
        if (s === 3) {
          this.pickables.push(st);
          this.servicePickables.push(st);
        }
      }
      this.servicesGroup.add(stepGroup);
    } else {
      // Circular curved reception desk kiosk + lighted totem
      const desk = new THREE.Mesh(unitCyl, mat);
      desk.scale.set(2.1, 1.05, 2.1);
      desk.position.set(f.x, 0.52, f.y);
      desk.userData = { target: { kind: 'facility', id: f.id, item: f } };
      this.servicesGroup.add(desk);
      this.pickables.push(desk);
      this.servicePickables.push(desk);

      const top = new THREE.Mesh(unitCyl, this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })));
      top.scale.set(2.25, 0.12, 2.25);
      top.position.set(f.x, 1.08, f.y);
      this.servicesGroup.add(top);
    }
  }

  setFacilitiesVisible(visible) {
    this.servicesGroup.visible = Boolean(visible);
  }

  setZonesVisible(visible) {
    this.zonesGroup.visible = Boolean(visible);
  }

  getActivePickables() {
    if (!this.root.visible) return [];
    const active = [];
    if (this.zonesGroup.visible) active.push(...this.zonePickables);
    if (this.servicesGroup.visible) active.push(...this.servicePickables);
    return active;
  }

  applyLOD(lodLevel, preset) {
    this.detailGroup.visible = lodLevel >= 1 && Boolean(preset.showDecor);
  }
}
