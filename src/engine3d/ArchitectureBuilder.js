/**
 * ArchitectureBuilder — Exhibition Hall Architecture, Glazed Curtain Walls, Columns & Ceiling Lights (Phase 3.1 & 4)
 * Uses InstancedMesh & merged static structures to keep hall draw calls <= 12.
 */
import * as THREE from 'three';

function createSectionCubeTexture(letter, color) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(255,255,255,0.52)';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 112, 112);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 72px "IBM Plex Sans Arabic", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class ArchitectureBuilder {
  constructor({ data, assets, tracker }) {
    this.data = data;
    this.assets = assets;
    this.tracker = tracker;

    this.root = new THREE.Group();
    this.root.name = 'VenueArchitecture';
    this.f1Group = new THREE.Group();
    this.f2Group = new THREE.Group();
    this.ceilingGroup = new THREE.Group();
    this.sectionCubesGroup = new THREE.Group();
    this.root.add(this.f1Group, this.f2Group, this.ceilingGroup, this.sectionCubesGroup);

    this.outerMat = null;
    this.floorMat = null;
    this.mullionMat = null;
    this.glassMat = null;
    this.lightDiscMat = null;
  }

  build(isDark = false, floorTexScale = 1.0) {
    const { hall, sections, gates } = this.data.venue;
    const unitBox = this.assets.getSharedBoxGeometry();
    const unitCyl = this.assets.getSharedCylinderGeometry('arch-cyl', 16);

    // 1. Exterior ground plane
    this.outerMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({
      color: isDark ? 0x161c24 : 0xdde3ea,
      roughness: 0.96,
    }));
    const outerGround = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.PlaneGeometry(Math.max(600, hall.width * 3), Math.max(600, hall.depth * 3))),
      this.outerMat
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.set(hall.width / 2, -0.18, hall.depth / 2);
    this.root.add(outerGround);

    // 2. Main Hall Floor Slab with Baked AO + Warm Overhead Light Pools
    this.floorMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({
      map: this.assets.buildFloorTexture(this.data, isDark, floorTexScale),
      roughness: 0.84,
      metalness: 0.04,
    }));
    const floorMesh = new THREE.Mesh(unitBox, this.floorMat);
    floorMesh.scale.set(hall.width, 0.3, hall.depth);
    floorMesh.position.set(hall.width / 2, -0.15, hall.depth / 2);
    floorMesh.receiveShadow = true;
    this.f1Group.add(floorMesh);

    // 3. Rhythmic Glazed Curtain-Wall Perimeter Partitions + Structural Steel Mullions
    const wallH = 5.4;
    this.glassMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({
      color: isDark ? 0x5c7694 : 0x9ab4cc,
      transparent: true,
      opacity: isDark ? 0.22 : 0.26,
      roughness: 0.2,
      metalness: 0.15,
      depthWrite: false,
    }));

    const glassPanels = [
      // North, West, East, and South (split around Main Gate 1)
      [hall.width / 2, wallH / 2, 0, hall.width, wallH, 0.12],
      [0, wallH / 2, hall.depth / 2, 0.12, wallH, hall.depth],
      [hall.width, wallH / 2, hall.depth / 2, 0.12, wallH, hall.depth],
      [(hall.width * 0.25) - 3, wallH / 2, hall.depth, hall.width * 0.5 - 6, wallH, 0.12],
      [(hall.width * 0.75) + 3, wallH / 2, hall.depth, hall.width * 0.5 - 6, wallH, 0.12],
    ];
    const glassInst = new THREE.InstancedMesh(unitBox, this.glassMat, glassPanels.length);
    const dummy = new THREE.Object3D();
    glassPanels.forEach(([x, y, z, w, h, d], idx) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(Math.max(1, w), h, d);
      dummy.updateMatrix();
      glassInst.setMatrixAt(idx, dummy.matrix);
    });
    glassInst.instanceMatrix.needsUpdate = true;
    glassInst.computeBoundingSphere();
    this.f1Group.add(glassInst);

    // Structural perimeter mullions + top cornice beams + interior columns in ONE InstancedMesh!
    this.mullionMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({
      color: isDark ? 0x26313f : 0x3b4959,
      roughness: 0.55,
      metalness: 0.25,
    }));
    const mullionTransforms = [];
    const step = 6;
    for (let x = 0; x <= hall.width; x += step) {
      mullionTransforms.push([x, wallH / 2, 0, 0.24, wallH, 0.28]);
      if (Math.abs(x - hall.width / 2) > 6) {
        mullionTransforms.push([x, wallH / 2, hall.depth, 0.24, wallH, 0.28]);
      }
    }
    for (let z = step; z < hall.depth; z += step) {
      mullionTransforms.push([0, wallH / 2, z, 0.28, wallH, 0.24]);
      mullionTransforms.push([hall.width, wallH / 2, z, 0.28, wallH, 0.24]);
    }
    // Top horizontal perimeter cornice rails
    mullionTransforms.push([hall.width / 2, wallH + 0.15, 0, hall.width + 0.4, 0.3, 0.36]);
    mullionTransforms.push([hall.width / 2, wallH + 0.15, hall.depth, hall.width + 0.4, 0.3, 0.36]);
    mullionTransforms.push([0, wallH + 0.15, hall.depth / 2, 0.36, 0.3, hall.depth + 0.4]);
    mullionTransforms.push([hall.width, wallH + 0.15, hall.depth / 2, 0.36, 0.3, hall.depth + 0.4]);

    // Interior structural columns along major hall spine intersections
    for (const cx of [12, 75, 138]) {
      for (const cz of [12, 51, 95]) {
        if (cx <= hall.width - 10 && cz <= hall.depth - 8) {
          mullionTransforms.push([cx - 2.2, (wallH + 1.5) / 2, cz - 2.2, 0.48, wallH + 1.5, 0.48]);
        }
      }
    }

    const mullionInst = new THREE.InstancedMesh(unitBox, this.mullionMat, mullionTransforms.length);
    mullionTransforms.forEach(([x, y, z, w, h, d], idx) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      mullionInst.setMatrixAt(idx, dummy.matrix);
    });
    mullionInst.instanceMatrix.needsUpdate = true;
    mullionInst.computeBoundingSphere();
    this.f1Group.add(mullionInst);

    // 4. Overhead Soft-Glow Emissive Ceiling Light Discs (visible at overview/section LOD 0..1, hidden at close-up so they never block booths/stage!)
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 64;
    glowCanvas.height = 64;
    const gCtx = glowCanvas.getContext('2d');
    const radG = gCtx.createRadialGradient(32, 32, 3, 32, 32, 31);
    radG.addColorStop(0, 'rgba(255, 248, 228, 0.92)');
    radG.addColorStop(0.45, 'rgba(255, 234, 190, 0.42)');
    radG.addColorStop(1, 'rgba(255, 225, 170, 0)');
    gCtx.fillStyle = radG;
    gCtx.fillRect(0, 0, 64, 64);
    const glowTex = this.tracker.trackTexture(new THREE.CanvasTexture(glowCanvas));

    this.lightDiscMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({
      map: glowTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    const discPlane = this.tracker.trackGeometry(new THREE.PlaneGeometry(1, 1));
    const discCoords = [];
    for (let gx = 16; gx <= hall.width - 14; gx += 18) {
      for (let gy = 14; gy <= hall.depth - 10; gy += 16) {
        discCoords.push([gx, 8.4, gy]);
      }
    }
    const discInst = new THREE.InstancedMesh(discPlane, this.lightDiscMat, Math.max(1, discCoords.length));
    discCoords.forEach(([x, y, z], idx) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(3.2, 3.2, 1);
      dummy.updateMatrix();
      discInst.setMatrixAt(idx, dummy.matrix);
    });
    discInst.instanceMatrix.needsUpdate = true;
    discInst.computeBoundingSphere();
    this.ceilingGroup.add(discInst);

    // 5. Entrance Gates, Ceremonial Green Plaza Carpet & Flanking Flags (Reference Screenshot 2!)
    const gateMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x0b7a43, roughness: 0.45 }));
    const emergencyMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xd9534f, roughness: 0.5 }));
    const plazaMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: isDark ? 0x163828 : 0x1e5c3b, roughness: 0.88 }));

    for (const gate of gates) {
      if (gate.main) {
        // Exterior green entrance carpet plaza
        const plaza = new THREE.Mesh(unitBox, plazaMat);
        plaza.scale.set(13.5, 0.08, 10.5);
        plaza.position.set(gate.x, -0.02, gate.y + 5.2);
        this.f1Group.add(plaza);

        // Canopy portal + 4 turnstile bollards
        const canopy = new THREE.Mesh(unitBox, gateMat);
        canopy.scale.set(12.5, 1.15, 2.2);
        canopy.position.set(gate.x, 4.3, gate.y);
        this.f1Group.add(canopy);

        for (const px of [-5.6, 5.6]) {
          const pillar = new THREE.Mesh(unitBox, gateMat);
          pillar.scale.set(0.85, 4.3, 0.85);
          pillar.position.set(gate.x + px, 2.15, gate.y);
          this.f1Group.add(pillar);
        }

        const bollardMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xcfd8e3, metalness: 0.4, roughness: 0.35 }));
        for (const bx of [-3.3, -1.8, -0.3, 1.2, 2.7]) {
          const bol = new THREE.Mesh(unitBox, bollardMat);
          bol.scale.set(0.18, 1.05, 0.9);
          bol.position.set(gate.x + bx, 0.52, gate.y - 0.8);
          this.f1Group.add(bol);
        }

        // Flanking ceremonial flags
        const flagPalette = [0x9b2c2c, 0xb7791f, 0x0b7a43, 0x1e3a5f];
        [-10.5, -8.5, 8.5, 10.5].forEach((fx, i) => {
          const pole = new THREE.Mesh(unitCyl, this.mullionMat);
          pole.scale.set(0.1, 5.2, 0.1);
          pole.position.set(gate.x + fx, 2.6, gate.y + 4.0 + (i % 2) * 2.4);
          const banner = new THREE.Mesh(
            unitBox,
            this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: flagPalette[i % flagPalette.length], roughness: 0.6 }))
          );
          banner.scale.set(1.1, 1.8, 0.06);
          banner.position.set(gate.x + fx + 0.55, 4.1, gate.y + 4.0 + (i % 2) * 2.4);
          this.f1Group.add(pole, banner);
        });
      } else {
        const mat = gate.emergency ? emergencyMat : gateMat;
        const arch = new THREE.Mesh(unitBox, mat);
        const horiz = gate.side === 'south' || gate.side === 'north';
        arch.scale.set(horiz ? 4.4 : 0.7, 3.3, horiz ? 0.7 : 4.4);
        arch.position.set(gate.x, 1.65, gate.y);
        this.f1Group.add(arch);
      }
    }

    // 6. Overhead 3D Hanging Section Cubes (A–G) — visible at LOD 1, 2, 3
    for (const s of sections) {
      const tex = this.tracker.trackTexture(createSectionCubeTexture(s.id, s.color));
      const faceMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42 }));
      const topMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: s.color, roughness: 0.6 }));
      const cube = new THREE.Mesh(
        unitBox,
        [faceMat, faceMat, topMat, topMat, faceMat, faceMat]
      );
      cube.scale.set(2.7, 2.7, 2.7);
      cube.position.set(s.center[0], 6.9, s.center[1]);
      this.sectionCubesGroup.add(cube);
    }

    // 7. Floor 2 Mezzanine Balcony Wing (F2)
    this.buildMezzanineFloor(isDark);

    return this.root;
  }

  buildMezzanineFloor(isDark) {
    const floors = this.data.venue.floors || [];
    const upperFloors = floors.filter((f, idx) => idx > 0 || f.id === 'F2');
    const f2Zones = this.data.venue.zones.filter(z => z.floorId === 'F2');
    const f2Booths = (this.data.booths || []).filter(b => b.floorId === 'F2');
    if (f2Zones.length === 0 && f2Booths.length === 0 && upperFloors.length === 0) return;
    const unitBox = this.assets.getSharedBoxGeometry();
    const { width, depth } = this.data.venue.hall;

    this.f2SlabMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({
      color: isDark ? 0x223042 : 0xf1f5f9,
      roughness: 0.8,
      transparent: true,
      opacity: 0.88,
    }));

    // Size slab to cover upper-floor zones & units cleanly
    const f2Items = [...f2Zones, ...f2Booths];
    let slabW = Math.min(width - 12, 56);
    let slabD = Math.min(depth - 12, 24);
    let slabCx = width * 0.5;
    let slabCz = 24;
    if (f2Items.length > 0) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const it of f2Items) {
        minX = Math.min(minX, it.x - 4);
        maxX = Math.max(maxX, it.x + (it.w || 6) + 4);
        minY = Math.min(minY, it.y - 4);
        maxY = Math.max(maxY, it.y + (it.d || 6) + 4);
      }
      slabW = Math.max(24, maxX - minX);
      slabD = Math.max(18, maxY - minY);
      slabCx = (minX + maxX) * 0.5;
      slabCz = (minY + maxY) * 0.5;
    }

    const f2Floor = floors.find(f => f.id === 'F2');
    const f2Elev = Number(f2Floor?.elevation ?? 5.5);
    const slab = new THREE.Mesh(unitBox, this.f2SlabMat);
    slab.scale.set(slabW, 0.35, slabD);
    slab.position.set(slabCx, f2Elev, slabCz);
    slab.receiveShadow = true;
    this.f2Group.add(slab);

    // Glass mezzanine safety railing
    const rail = new THREE.Mesh(unitBox, this.glassMat);
    rail.scale.set(slabW, 1.15, 0.12);
    rail.position.set(slabCx, f2Elev + 0.75, slabCz + slabD * 0.5);
    this.f2Group.add(rail);

    this.f2ZonesGroup = new THREE.Group();
    this.f2ZonesGroup.name = 'F2ZonesGroup';
    this.f2Group.add(this.f2ZonesGroup);
    this.zonesGroup = this.f2ZonesGroup;

    for (const z of f2Zones) {
      const zMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: z.color, roughness: 0.6 }));
      const pad = new THREE.Mesh(unitBox, zMat);
      pad.scale.set(z.w, 1.8, z.d);
      pad.position.set(z.x + z.w / 2, f2Elev + 0.18 + 0.9, z.y + z.d / 2);
      pad.userData = { target: { kind: 'zone', id: z.id, item: z } };
      this.f2ZonesGroup.add(pad);
    }

    this.exploded = false;
    this.activeFloorId = 'F1';
    this.setActiveFloor('F1');
  }

  setZonesVisible(visible) {
    if (this.f2ZonesGroup) this.f2ZonesGroup.visible = visible;
    if (this.f1ZonesGroup) this.f1ZonesGroup.visible = visible;
  }

  setExploded(enabled, extraOffset = 8.0) {
    this.exploded = Boolean(enabled);
    this.f2Group.position.y = this.exploded ? extraOffset : 0;
    if (this.f2SlabMat) this.f2SlabMat.opacity = this.exploded ? 0.68 : 0.92;
    this.f2Group.visible = this.exploded || this.activeFloorId === 'F2';
  }

  setActiveFloor(floorId) {
    this.activeFloorId = floorId || 'F1';
    this.f2Group.visible = this.exploded || this.activeFloorId === 'F2';
  }

  applyLOD(lodLevel, preset) {
    this.sectionCubesGroup.visible = lodLevel >= 1;
    this.ceilingGroup.visible = Boolean(preset.showCeilingLights) && lodLevel <= 1;
  }

  applyTheme(isDark, floorTexScale = 1.0) {
    if (this.outerMat) this.outerMat.color.setHex(isDark ? 0x161c24 : 0xdde3ea);
    if (this.mullionMat) this.mullionMat.color.setHex(isDark ? 0x26313f : 0x3b4959);
    if (this.glassMat) {
      this.glassMat.color.setHex(isDark ? 0x5c7694 : 0x9ab4cc);
      this.glassMat.opacity = isDark ? 0.22 : 0.26;
    }
    if (this.lightDiscMat) this.lightDiscMat.color.setHex(isDark ? 0xffe9c2 : 0xffffff);
    if (this.floorMat) {
      const oldMap = this.floorMat.map;
      this.floorMat.map = this.assets.buildFloorTexture(this.data, isDark, floorTexScale);
      this.floorMat.needsUpdate = true;
      if (oldMap) {
        this.tracker.textures.delete(oldMap);
        oldMap.dispose();
      }
    }
  }
}
