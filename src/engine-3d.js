import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { t } from './i18n.js';

function createBookshelfTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e7dfd4';
  ctx.fillRect(0, 0, 128, 128);
  const palette = ['#c0392b', '#2980b9', '#27ae60', '#d4a648', '#8e44ad', '#34495e', '#d9825b', '#16a085'];
  for (let row = 0; row < 4; row++) {
    const y = row * 32;
    ctx.fillStyle = '#bfa98e';
    ctx.fillRect(0, y + 26, 128, 6);
    let x = 3;
    while (x < 124) {
      const bw = 6 + ((x * 7 + row * 13) % 7);
      const bh = 16 + ((x * 3 + row * 11) % 9);
      ctx.fillStyle = palette[(x + row * 3) % palette.length];
      ctx.fillRect(x, y + 26 - bh, bw - 1, bh);
      x += bw;
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createFasciaTexture(code, publisherAr, color) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 256, 64);

  // Colored top accent bar + left code badge
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 256, 10);
  ctx.fillRect(0, 10, 74, 54);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 22px "IBM Plex Sans Arabic", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(code, 37, 38);

  ctx.fillStyle = '#14212e';
  ctx.font = '600 17px "IBM Plex Sans Arabic", "Segoe UI", sans-serif';
  ctx.textAlign = 'right';
  const shortPub = publisherAr.length > 22 ? `${publisherAr.slice(0, 21)}…` : publisherAr;
  ctx.fillText(shortPub, 246, 38);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createSectionCubeTexture(letter, color) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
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

function createFloorTexture(venue, isDark) {
  const c = document.createElement('canvas');
  c.width = 1500;
  c.height = 1040;
  const ctx = c.getContext('2d');
  const scale = 10; // 10px per meter

  ctx.fillStyle = isDark ? '#18222e' : '#fdfdfb';
  ctx.fillRect(0, 0, c.width, c.height);

  // Subtle architectural tile grid
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.035)' : 'rgba(20,33,46,0.04)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= 150; x += 5) {
    ctx.beginPath(); ctx.moveTo(x * scale, 0); ctx.lineTo(x * scale, 1040); ctx.stroke();
  }
  for (let y = 0; y <= 104; y += 5) {
    ctx.beginPath(); ctx.moveTo(0, y * scale); ctx.lineTo(1500, y * scale); ctx.stroke();
  }

  // Main wide aisles carpet tint
  ctx.strokeStyle = isDark ? 'rgba(90,162,255,0.09)' : 'rgba(20,33,46,0.055)';
  ctx.lineCap = 'round';
  for (const a of venue.mainAisles) {
    ctx.lineWidth = a.width * scale;
    ctx.beginPath();
    ctx.moveTo(a.x1 * scale, a.y1 * scale);
    ctx.lineTo(a.x2 * scale, a.y2 * scale);
    ctx.stroke();
  }

  // Subtle dashed centerline on central spine
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(20,33,46,0.08)';
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 12]);
  ctx.beginPath(); ctx.moveTo(750, 120); ctx.lineTo(750, 950); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(120, 510); ctx.lineTo(1380, 510); ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createRouteFlowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 32;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1a73e8';
  ctx.fillRect(0, 0, 128, 32);

  // Dark blue casing borders
  ctx.fillStyle = '#0d47a1';
  ctx.fillRect(0, 0, 128, 4);
  ctx.fillRect(0, 28, 128, 4);

  // Crisp white directional chevrons
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  for (let x = 16; x < 128; x += 42) {
    ctx.beginPath();
    ctx.moveTo(x, 8);
    ctx.lineTo(x + 14, 16);
    ctx.lineTo(x, 24);
    ctx.lineTo(x + 6, 16);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export class Map3DEngine {
  constructor(canvasEl, labelLayerEl, compassEl, state, data, onSelect) {
    this.canvas = canvasEl;
    this.labelLayer = labelLayerEl;
    this.compassEl = compassEl;
    this.state = state;
    this.data = data;
    this.onSelect = onSelect;

    this.scene = new THREE.Scene();
    this.renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    // Telemetry attributes matching architecture
    this.canvas.dataset.engine = 'three.js r170';
    this.canvas.dataset.customBooths = String(data.booths.length);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 500);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.maxPolarAngle = Math.PI * 0.44;
    this.controls.minPolarAngle = 0.05;
    this.controls.minDistance = 16;
    this.controls.maxDistance = 185;
    this.controls.target.set(75, 0, 52);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pickables = [];

    this.animatingCam = null;
    this.needsRender = true;
    this.loopId = null;
    this.lastTime = performance.now();

    // Dynamic groups
    this.routeGroup = new THREE.Group();
    this.highlightGroup = new THREE.Group();
    this.filterGroup = new THREE.Group();
    this.meGroup = new THREE.Group();
    this.scene.add(this.routeGroup, this.highlightGroup, this.filterGroup, this.meGroup);

    this.routeFlowTex = createRouteFlowTexture();
    this.labelNodes = [];

    this.setupLighting();
    this.buildVenueAndBooths();
    this.buildProjectedLabels();
    this.applyTheme();
    this.bindEvents();
    this.resize();
    this.fitAll(false);
    this.renderUserLocation();
  }

  setupLighting() {
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xcfd8e3, 0.85);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfffaf0, 1.05);
    this.sun.position.set(115, 95, 110);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 280;
    this.sun.shadow.camera.left = -95;
    this.sun.shadow.camera.right = 95;
    this.sun.shadow.camera.top = 80;
    this.sun.shadow.camera.bottom = -80;
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.sun);

    this.fillLight = new THREE.DirectionalLight(0xdce8f8, 0.35);
    this.fillLight.position.set(-40, 60, -30);
    this.scene.add(this.fillLight);
  }

  buildVenueAndBooths() {
    const { hall, sections, zones, gates } = this.data.venue;
    const secColor = new Map(sections.map(s => [s.id, s.color]));

    // Outer ground plane
    const outerMat = new THREE.MeshStandardMaterial({ color: 0xe6eaee, roughness: 0.95 });
    this.outerGround = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), outerMat);
    this.outerGround.rotation.x = -Math.PI / 2;
    this.outerGround.position.set(75, -0.15, 52);
    this.outerGround.receiveShadow = true;
    this.scene.add(this.outerGround);

    // Hall slab with architectural aisle markings
    const floorGeo = new THREE.BoxGeometry(hall.width, 0.3, hall.depth);
    this.floorMat = new THREE.MeshStandardMaterial({
      map: createFloorTexture(this.data.venue, this.state.resolvedTheme === 'dark'),
      roughness: 0.88,
      metalness: 0.02,
    });
    this.floorMesh = new THREE.Mesh(floorGeo, this.floorMat);
    this.floorMesh.position.set(hall.width / 2, -0.15, hall.depth / 2);
    this.floorMesh.receiveShadow = true;
    this.scene.add(this.floorMesh);

    // Low perimeter hall curb wall
    this.wallMat = new THREE.MeshStandardMaterial({ color: 0x263544, roughness: 0.7 });
    const curbH = 1.1, curbT = 0.5;
    const perims = [
      [hall.width / 2, curbH / 2, -curbT / 2, hall.width + curbT * 2, curbH, curbT],
      [hall.width / 2, curbH / 2, hall.depth + curbT / 2, hall.width + curbT * 2, curbH, curbT],
      [-curbT / 2, curbH / 2, hall.depth / 2, curbT, curbH, hall.depth],
      [hall.width + curbT / 2, curbH / 2, hall.depth / 2, curbT, curbH, hall.depth],
    ];
    for (const [x, y, z, w, h, d] of perims) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.wallMat);
      m.position.set(x, y, z);
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // --- PROCEDURAL OPEN-TOP 3D BOOTHS (Instanced floors/desks/shelves + walls + CanvasTexture signboards) ---
    const booths = this.data.booths;
    const shelfTex = createBookshelfTexture();
    const whiteWallMat = new THREE.MeshStandardMaterial({ color: 0xf7f8fa, roughness: 0.75 });
    const deskMat = new THREE.MeshStandardMaterial({ color: 0xd7c4ad, roughness: 0.6 });
    const shelfMat = new THREE.MeshStandardMaterial({ map: shelfTex, roughness: 0.85 });

    // InstancedMeshes for desks and bookshelves (massive draw-call reduction!)
    const deskGeo = new THREE.BoxGeometry(1.1, 0.95, 0.55);
    const deskInst = new THREE.InstancedMesh(deskGeo, deskMat, booths.length);
    deskInst.castShadow = true;
    deskInst.receiveShadow = true;

    const shelfGeo = new THREE.BoxGeometry(1, 2.05, 0.35);
    const shelfInst = new THREE.InstancedMesh(shelfGeo, shelfMat, booths.length * 2);
    shelfInst.castShadow = true;

    const dummy = new THREE.Object3D();
    let shelfIdx = 0;
    let bannerCount = 0;

    const wallH = 2.65;
    const wallT = 0.14;
    const fasciaH = 0.58;

    const secTrimMats = new Map();
    for (const s of sections) {
      secTrimMats.set(s.id, new THREE.MeshStandardMaterial({ color: s.color, roughness: 0.55 }));
    }

    booths.forEach((b, idx) => {
      const cx = b.x + b.w / 2;
      const cz = b.y + b.d / 2;
      const colorHex = secColor.get(b.section) || '#888888';
      const trimMat = secTrimMats.get(b.section);

      // Clickable invisible pick volume per booth for effortless raycasting
      const pickMesh = new THREE.Mesh(
        new THREE.BoxGeometry(b.w, wallH, b.d),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      pickMesh.position.set(cx, wallH / 2, cz);
      pickMesh.userData = { target: { kind: 'booth', id: b.id, item: b } };
      this.scene.add(pickMesh);
      this.pickables.push(pickMesh);

      // Colored carpet floor pad inside each open-top booth
      const padMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(colorHex).lerp(new THREE.Color('#ffffff'), 0.65),
        roughness: 0.9,
      });
      const pad = new THREE.Mesh(new THREE.BoxGeometry(b.w - 0.1, 0.08, b.d - 0.1), padMat);
      pad.position.set(cx, 0.04, cz);
      pad.receiveShadow = true;
      this.scene.add(pad);

      // Build open-top walls ONLY on closed sides!
      const open = new Set(b.openSides || ['south']);
      const wallsToBuild = [];
      if (!open.has('north')) wallsToBuild.push([cx, wallH / 2, b.y + wallT / 2, b.w, wallH, wallT, 'north']);
      if (!open.has('south')) wallsToBuild.push([cx, wallH / 2, b.y + b.d - wallT / 2, b.w, wallH, wallT, 'south']);
      if (!open.has('west')) wallsToBuild.push([b.x + wallT / 2, wallH / 2, cz, wallT, wallH, b.d, 'west']);
      if (!open.has('east')) wallsToBuild.push([b.x + b.w - wallT / 2, wallH / 2, cz, wallT, wallH, b.d, 'east']);

      for (const [wx, wy, wz, ww, wh, wd] of wallsToBuild) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(ww, wh, wd), whiteWallMat);
        wall.position.set(wx, wy, wz);
        wall.castShadow = true;
        wall.receiveShadow = true;
        this.scene.add(wall);

        // Section-colored top cap along wall rim
        const cap = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.02, 0.18, wd + 0.02), trimMat);
        cap.position.set(wx, wallH + 0.09, wz);
        this.scene.add(cap);
      }

      // Corner columns on open front side supporting the overhead fascia signboard
      const frontSide = open.has('south') ? 'south' : 'north';
      const fz = frontSide === 'south' ? b.y + b.d - 0.1 : b.y + 0.1;
      for (const px of [b.x + 0.1, b.x + b.w - 0.1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, wallH, 0.14), trimMat);
        post.position.set(px, wallH / 2, fz);
        post.castShadow = true;
        this.scene.add(post);
      }

      // Physical 3D Fascia Signboard with crisp CanvasTexture (booth code + Arabic publisher name)
      const fasciaTex = createFasciaTexture(b.code, b.publisherAr, colorHex);
      const fasciaFaceMat = new THREE.MeshStandardMaterial({ map: fasciaTex, roughness: 0.45 });
      const fasciaMats = [trimMat, trimMat, trimMat, trimMat, fasciaFaceMat, fasciaFaceMat];
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(b.w, fasciaH, 0.14), fasciaMats);
      fascia.position.set(cx, wallH - fasciaH / 2 + 0.18, fz);
      fascia.castShadow = true;
      this.scene.add(fascia);
      bannerCount++;

      // Place interior reception desk via InstancedMesh
      dummy.position.set(cx, 0.48, frontSide === 'south' ? cz + b.d * 0.16 : cz - b.d * 0.16);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(Math.min(1.4, b.w * 0.36), 1, 1);
      dummy.updateMatrix();
      deskInst.setMatrixAt(idx, dummy.matrix);

      // Place interior bookshelves against back wall via InstancedMesh
      const backZ = frontSide === 'south' ? b.y + 0.35 : b.y + b.d - 0.35;
      dummy.position.set(cx, 1.05, backZ);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(Math.max(1.2, b.w - 0.5), 1, 1);
      dummy.updateMatrix();
      shelfInst.setMatrixAt(shelfIdx++, dummy.matrix);

      if (b.d >= 5) {
        dummy.position.set(b.x + 0.35, 1.05, cz);
        dummy.rotation.set(0, Math.PI / 2, 0);
        dummy.scale.set(b.d - 1.0, 1, 1);
        dummy.updateMatrix();
        shelfInst.setMatrixAt(shelfIdx++, dummy.matrix);
      } else {
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        shelfInst.setMatrixAt(shelfIdx++, dummy.matrix);
      }
    });

    deskInst.instanceMatrix.needsUpdate = true;
    shelfInst.instanceMatrix.needsUpdate = true;
    this.scene.add(deskInst, shelfInst);
    this.canvas.dataset.boothBannerCount = String(bannerCount);

    // --- OVERHEAD 3D HANGING SECTION CUBES (A-G) ---
    const cableMat = new THREE.MeshBasicMaterial({ color: 0x9aa7b4 });
    for (const s of sections) {
      const cubeTex = createSectionCubeTexture(s.id, s.color);
      const faceMat = new THREE.MeshStandardMaterial({ map: cubeTex, roughness: 0.4 });
      const topMat = new THREE.MeshStandardMaterial({ color: s.color, roughness: 0.6 });
      const cube = new THREE.Mesh(
        new THREE.BoxGeometry(2.8, 2.8, 2.8),
        [faceMat, faceMat, topMat, topMat, faceMat, faceMat]
      );
      cube.position.set(s.center[0], 7.8, s.center[1]);
      cube.castShadow = true;
      this.scene.add(cube);

      // Subtle suspension cables upward
      for (const dx of [-1.1, 1.1]) {
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 4.5, 4), cableMat);
        cable.position.set(s.center[0] + dx, 11.4, s.center[1]);
        this.scene.add(cable);
      }
    }

    // --- CUSTOM 3D SIGNATURE VENUE ZONES ---
    for (const z of zones) {
      this.buildZone3D(z);
    }

    // --- ENTRANCE GATE 1 ARCH & WELCOME FLAGS ---
    for (const gate of gates) {
      if (gate.main) {
        const archMat = new THREE.MeshStandardMaterial({ color: 0x0b7a43, roughness: 0.45 });
        const leftP = new THREE.Mesh(new THREE.BoxGeometry(0.7, 4.6, 0.7), archMat);
        leftP.position.set(gate.x - 4.2, 2.3, gate.y - 0.5);
        const rightP = leftP.clone();
        rightP.position.set(gate.x + 4.2, 2.3, gate.y - 0.5);
        const beam = new THREE.Mesh(new THREE.BoxGeometry(9.4, 1.1, 0.9), archMat);
        beam.position.set(gate.x, 4.6, gate.y - 0.5);
        this.scene.add(leftP, rightP, beam);

        // Welcome flags flanking Gate 1
        const flagColors = [0x0b7a43, 0xd9825b, 0x1565d8];
        [-7, -5.8, 5.8, 7].forEach((fx, i) => {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 5.2, 6), cableMat);
          pole.position.set(gate.x + fx, 2.6, gate.y + 0.5);
          const flag = new THREE.Mesh(
            new THREE.BoxGeometry(0.85, 1.9, 0.06),
            new THREE.MeshStandardMaterial({ color: flagColors[i % flagColors.length], roughness: 0.5 })
          );
          flag.position.set(gate.x + fx + 0.45, 4.0, gate.y + 0.5);
          this.scene.add(pole, flag);
        });
      } else {
        const marker = new THREE.Mesh(
          new THREE.BoxGeometry(gate.side === 'south' ? 4.2 : 0.6, 3.2, gate.side === 'south' ? 0.6 : 4.2),
          new THREE.MeshStandardMaterial({ color: 0x0b7a43, roughness: 0.55 })
        );
        marker.position.set(gate.x, 1.6, gate.y);
        this.scene.add(marker);
      }
    }
  }

  buildZone3D(z) {
    const cx = z.x + z.w / 2;
    const cz = z.y + z.d / 2;

    // Floor pad
    const baseMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(z.color).lerp(new THREE.Color('#ffffff'), 0.55),
      roughness: 0.85,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(z.w, 0.14, z.d), baseMat);
    base.position.set(cx, 0.07, cz);
    base.receiveShadow = true;
    base.userData = { target: { kind: 'zone', id: z.id, item: z } };
    this.scene.add(base);
    this.pickables.push(base);

    const accentMat = new THREE.MeshStandardMaterial({ color: z.color, roughness: 0.55 });

    if (z.type === 'stage') {
      // Main Stage: raised platform + canopy + tiered red auditorium seating!
      const stage = new THREE.Mesh(new THREE.BoxGeometry(12, 0.9, 6), new THREE.MeshStandardMaterial({ color: 0x2c3e50, roughness: 0.6 }));
      stage.position.set(z.x + 7, 0.45, cz);
      stage.castShadow = true;
      this.scene.add(stage);

      const canopy = new THREE.Mesh(new THREE.BoxGeometry(13, 0.4, 6.6), accentMat);
      canopy.position.set(z.x + 7, 4.4, cz);
      canopy.castShadow = true;
      this.scene.add(canopy);

      // Tiered auditorium seats
      const seatMat = new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.6 });
      for (let r = 0; r < 5; r++) {
        const tier = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.45 + r * 0.25, z.d - 1.2), seatMat);
        tier.position.set(z.x + 17 + r * 3.8, (0.45 + r * 0.25) / 2, cz);
        tier.castShadow = true;
        this.scene.add(tier);
      }
    } else if (z.type === 'kids') {
      // Kids Area: colorful playful partitions & activity blocks
      const colors = [0xf5b041, 0x58d68d, 0x5dade2, 0xec7063, 0xaf7ac5];
      for (let i = 0; i < 6; i++) {
        const block = new THREE.Mesh(
          new THREE.BoxGeometry(2.4, 1.5 + (i % 2) * 0.7, 0.35),
          new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.5 })
        );
        block.position.set(z.x + 4 + i * 5.2, 0.9, cz + (i % 2 === 0 ? -1.4 : 1.4));
        block.rotation.y = (i % 2 === 0 ? 0.2 : -0.2);
        block.castShadow = true;
        this.scene.add(block);
      }
    } else if (z.type === 'cafe') {
      // Café: counter + tiny round bistro tables
      const counter = new THREE.Mesh(new THREE.BoxGeometry(z.w > z.d ? z.w * 0.55 : 1.4, 1.1, z.w > z.d ? 1.2 : z.d * 0.55), accentMat);
      counter.position.set(cx, 0.55, cz);
      counter.castShadow = true;
      this.scene.add(counter);

      const tblMat = new THREE.MeshStandardMaterial({ color: 0xf4ece4, roughness: 0.6 });
      for (let i = -1; i <= 1; i++) {
        const tbl = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.75, 12), tblMat);
        tbl.position.set(cx + (z.w > z.d ? i * 3.4 : 2.1), 0.38, cz + (z.w > z.d ? 1.5 : i * 3.4));
        this.scene.add(tbl);
      }
    } else {
      // Open-walled architectural pavilion for VIP, Workshops, Signing, Studio, Reading, Admin
      const h = z.type === 'vip' ? 2.8 : 2.2;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(z.w - 0.3, h, z.d - 0.3), new THREE.MeshStandardMaterial({
        color: new THREE.Color(z.color).lerp(new THREE.Color('#ffffff'), 0.72),
        roughness: 0.75,
      }));
      wall.position.set(cx, h / 2, cz);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.scene.add(wall);

      const rim = new THREE.Mesh(new THREE.BoxGeometry(z.w - 0.1, 0.25, z.d - 0.1), accentMat);
      rim.position.set(cx, h + 0.12, cz);
      this.scene.add(rim);
    }
  }

  // --- HTML PROJECTED LABELS OVER WEBGL (.label-layer) ---
  buildProjectedLabels() {
    this.labelLayer.innerHTML = '';
    this.labelNodes = [];

    const addLabel = ({ kind, id, priority, worldPos, textAr, textEn, color, extraClass = '' }) => {
      const div = document.createElement('div');
      div.className = `lbl ${kind} ${extraClass}`;
      if (color) div.style.setProperty('--c', color);
      div.dataset.id = id;
      div.textContent = this.state.lang === 'ar' ? textAr : textEn;
      this.labelLayer.appendChild(div);
      this.labelNodes.push({ el: div, kind, id, priority, worldPos, textAr, textEn });
    };

    // Zones
    for (const z of this.data.venue.zones) {
      addLabel({
        kind: 'zone',
        id: z.id,
        priority: 30,
        worldPos: new THREE.Vector3(z.x + z.w / 2, 4.2, z.y + z.d / 2),
        textAr: z.nameAr,
        textEn: z.nameEn,
        color: z.color,
      });
    }

    // Gates
    for (const g of this.data.venue.gates) {
      addLabel({
        kind: 'gate',
        id: g.id,
        priority: g.main ? 60 : 40,
        worldPos: new THREE.Vector3(g.x, g.main ? 5.8 : 4.0, g.y),
        textAr: g.shortAr,
        textEn: g.shortEn,
        color: '#0b7a43',
      });
    }

    // Dynamic overlay chips (You are here + Destination)
    this.meChip = document.createElement('div');
    this.meChip.className = 'lbl chip ent';
    this.meChip.style.setProperty('--c', '#1565d8');
    this.labelLayer.appendChild(this.meChip);

    this.destChip = document.createElement('div');
    this.destChip.className = 'lbl chip dest-chip';
    this.destChip.style.setProperty('--c', '#ff5a1f');
    this.labelLayer.appendChild(this.destChip);

    this.stopChipsGroup = document.createElement('div');
    this.labelLayer.appendChild(this.stopChipsGroup);
  }

  updateLanguage() {
    for (const n of this.labelNodes) {
      n.el.textContent = this.state.lang === 'ar' ? n.textAr : n.textEn;
    }
    this.meChip.textContent = t(this.state.lang, 'youAreHere');
    this.projectLabels();
  }

  projectPoint(vec3, cw, ch) {
    const v = vec3.clone().project(this.camera);
    if (v.z > 1) return null;
    const x = (v.x * 0.5 + 0.5) * cw;
    const y = (-v.y * 0.5 + 0.5) * ch;
    const isRtl = this.state.lang === 'ar';
    const minX = isRtl ? 90 : 395;
    const maxX = isRtl ? cw - 395 : cw - 90;
    const visible = x > minX && x < maxX && y > 48 && y < ch - 115;
    return { x, y, visible };
  }

  projectLabels() {
    if (this.state.view !== '3d') return;
    const cw = this.canvas.clientWidth || window.innerWidth;
    const ch = this.canvas.clientHeight || window.innerHeight;
    const placed = [];
    const hasRoute = Boolean(this.state.route);

    const overlaps = (x, y, w = 88, h = 26) => {
      for (const b of placed) {
        if (Math.abs(x - b.x) < (w + b.w) * 0.45 && Math.abs(y - b.y) < (h + b.h) * 0.45) return true;
      }
      return false;
    };

    // 1. User location ("You are here") chip
    if (this.state.userLocation) {
      const [ux, uy] = this.state.getTargetCoords(this.state.userLocation);
      const p = this.projectPoint(new THREE.Vector3(ux, 3.2, uy), cw, ch);
      if (p && p.visible) {
        this.meChip.textContent = t(this.state.lang, 'youAreHere');
        this.meChip.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
        this.meChip.classList.add('on');
        placed.push({ x: p.x, y: p.y, w: 74, h: 26 });
      } else {
        this.meChip.classList.remove('on');
      }
    } else {
      this.meChip.classList.remove('on');
    }

    // 2. Selected destination chip
    if (this.state.selected) {
      const [sx, sy] = this.state.getTargetCoords(this.state.selected);
      const p = this.projectPoint(new THREE.Vector3(sx, 4.4, sy), cw, ch);
      if (p && p.visible) {
        this.destChip.textContent = this.state.getTargetShortName(this.state.selected);
        this.destChip.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
        this.destChip.classList.add('on');
        placed.push({ x: p.x, y: p.y, w: 76, h: 28 });
      } else {
        this.destChip.classList.remove('on');
      }
    } else {
      this.destChip.classList.remove('on');
    }

    // 3. Multi-stop numbered chips
    if (this.stopChipData) {
      for (const sc of this.stopChipData) {
        const p = this.projectPoint(sc.pos, cw, ch);
        if (p && p.visible) {
          sc.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
          sc.el.classList.add('on');
          placed.push({ x: p.x, y: p.y, w: 28, h: 28 });
        } else {
          sc.el.classList.remove('on');
        }
      }
    }

    // 4. Priority-sorted static zone & gate labels (fade non-essential when route is active)
    const sorted = [...this.labelNodes].sort((a, b) => b.priority - a.priority);
    for (const node of sorted) {
      const p = this.projectPoint(node.worldPos, cw, ch);
      if (!p || !p.visible || (hasRoute && node.priority < 50)) {
        node.el.classList.remove('on');
        continue;
      }
      if (overlaps(p.x, p.y, 110, 26)) {
        node.el.classList.remove('on');
        continue;
      }
      node.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
      node.el.classList.add('on');
      placed.push({ x: p.x, y: p.y, w: 110, h: 26 });
    }
  }

  applyTheme() {
    const dark = this.state.resolvedTheme === 'dark';
    const bgHex = dark ? 0x0b121b : 0xe6eaee;
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.Fog(bgHex, 150, 320);
    if (this.outerGround) this.outerGround.material.color.setHex(bgHex);
    if (this.floorMat) {
      if (this.floorMat.map) this.floorMat.map.dispose();
      this.floorMat.map = createFloorTexture(this.data.venue, dark);
      this.floorMat.needsUpdate = true;
    }
    if (this.wallMat) this.wallMat.color.setHex(dark ? 0x455a70 : 0x263544);
    this.hemi.intensity = dark ? 0.52 : 0.88;
    this.sun.intensity = dark ? 0.78 : 1.05;
    this.requestRender();
  }

  // --- CAMERA CONTROLS (Smooth flyTo, 30° Yaw Rotate, Top View, Reset North) ---
  animateCamera(toPos, toTarget, duration = 560) {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || duration <= 0) {
      this.camera.position.copy(toPos);
      this.controls.target.copy(toTarget);
      this.controls.update();
      this.animatingCam = null;
      this.requestRender();
      return;
    }
    this.animatingCam = {
      startPos: this.camera.position.clone(),
      startTarget: this.controls.target.clone(),
      endPos: toPos.clone(),
      endTarget: toTarget.clone(),
      t0: performance.now(),
      duration,
    };
    this.ensureLoop();
  }

  fitAll(animate = true) {
    const target = new THREE.Vector3(75, 0, 52);
    const pos = new THREE.Vector3(75, 86, 152);
    this.animateCamera(pos, target, animate ? 620 : 0);
  }

  flyTo(cx, cy, distance = 36) {
    const target = new THREE.Vector3(cx, 1.0, cy);
    // Keep current azimuth angle for natural continuity
    const offset = this.camera.position.clone().sub(this.controls.target);
    const az = Math.atan2(offset.x, offset.z);
    const polar = Math.min(Math.max(0.75, 0.45), 1.05);
    const pos = new THREE.Vector3(
      cx + Math.sin(az) * Math.sin(polar) * distance,
      Math.cos(polar) * distance,
      cy + Math.cos(az) * Math.sin(polar) * distance
    );
    this.animateCamera(pos, target, 580);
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
    const span = Math.max(30, Math.hypot(maxX - minX, maxY - minY) * 1.15);
    this.flyTo(cx, cy, Math.min(130, span));
  }

  rotateBy(deltaRad) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    sph.theta += deltaRad;
    const nextPos = new THREE.Vector3().setFromSpherical(sph).add(this.controls.target);
    this.animateCamera(nextPos, this.controls.target, 320);
  }

  setTopView() {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const dist = Math.max(45, offset.length());
    const nextPos = new THREE.Vector3(this.controls.target.x, dist, this.controls.target.z + 0.01);
    this.animateCamera(nextPos, this.controls.target, 480);
  }

  resetNorth() {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    sph.theta = 0;
    sph.phi = Math.max(0.55, Math.min(1.05, sph.phi));
    const nextPos = new THREE.Vector3().setFromSpherical(sph).add(this.controls.target);
    this.animateCamera(nextPos, this.controls.target, 420);
  }

  zoomBy(factor) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const dist = Math.min(180, Math.max(16, offset.length() * factor));
    offset.setLength(dist);
    this.animateCamera(this.controls.target.clone().add(offset), this.controls.target, 260);
  }

  updateCompass() {
    if (!this.compassEl) return;
    const az = this.controls.getAzimuthalAngle();
    const span = this.compassEl.querySelector('span');
    if (span) span.style.transform = `rotate(${(-az).toFixed(4)}rad)`;
  }

  // --- DYNAMIC OVERLAYS (Highlight, Animated 3D Route Ribbon, Filter Halos, User Dot) ---
  renderHighlight() {
    this.highlightGroup.clear();
    const sel = this.state.selected;
    if (!sel) {
      this.projectLabels();
      this.requestRender();
      return;
    }

    const item = sel.item;
    const mat = new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
    if (sel.kind === 'booth' || sel.kind === 'zone') {
      const cx = item.x + item.w / 2;
      const cz = item.y + item.d / 2;
      // Glowing outline frame hugging booth perimeter
      const frame = new THREE.Mesh(new THREE.RingGeometry(Math.max(item.w, item.d) * 0.56, Math.max(item.w, item.d) * 0.68, 4), mat);
      frame.rotation.x = -Math.PI / 2;
      frame.rotation.z = Math.PI / 4;
      frame.position.set(cx, 0.2, cz);
      frame.name = 'pulseRing';
      this.highlightGroup.add(frame);

      // Floating beacon diamond above booth
      const beacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.65, 0),
        new THREE.MeshStandardMaterial({ color: 0xff5a1f, emissive: 0xff5a1f, emissiveIntensity: 0.55 })
      );
      beacon.position.set(cx, 4.1, cz);
      beacon.name = 'beacon';
      this.highlightGroup.add(beacon);
    } else if (sel.kind === 'facility') {
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.4, 2.2, 24), mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(item.x, 0.22, item.y);
      ring.name = 'pulseRing';
      this.highlightGroup.add(ring);
    }

    this.projectLabels();
    this.ensureLoop();
  }

  renderRoute() {
    this.routeGroup.clear();
    this.stopChipsGroup.innerHTML = '';
    this.stopChipData = [];

    const route = this.state.route;
    if (!route || !route.points || route.points.length < 2) {
      this.projectLabels();
      this.requestRender();
      return;
    }

    // Build flat 3D ribbon mesh elevated at y=0.22m with flowing chevron UV texture
    const pts = route.points.map(([x, y]) => new THREE.Vector3(x, 0.24, y));
    const width = 1.05;
    const positions = [];
    const uvs = [];
    const indices = [];

    let distAcc = 0;
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const tangent = next.clone().sub(prev);
      if (tangent.lengthSq() < 1e-6) tangent.set(1, 0, 0);
      tangent.normalize();
      const perp = new THREE.Vector3(-tangent.z, 0, tangent.x).multiplyScalar(width / 2);

      if (i > 0) distAcc += pts[i].distanceTo(pts[i - 1]);

      const left = pts[i].clone().add(perp);
      const right = pts[i].clone().sub(perp);
      positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
      uvs.push(distAcc / 4.0, 0, distAcc / 4.0, 1);

      if (i < pts.length - 1) {
        const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = new THREE.MeshBasicMaterial({ map: this.routeFlowTex, side: THREE.DoubleSide });
    const ribbon = new THREE.Mesh(geo, mat);
    this.routeGroup.add(ribbon);

    // Start marker sphere
    const startSphere = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 0.9, 0.35, 16),
      new THREE.MeshBasicMaterial({ color: 0x0b7a43 })
    );
    startSphere.position.set(pts[0].x, 0.2, pts[0].z);
    this.routeGroup.add(startSphere);

    // Numbered stop chips for Visit Plan route
    if (route.isMultiStop && route.stops) {
      route.stops.forEach((st, idx) => {
        const [sx, sy] = this.state.getTargetCoords(st);
        const chip = document.createElement('div');
        chip.className = 'lbl chip stopn';
        chip.textContent = String(idx + 1);
        this.stopChipsGroup.appendChild(chip);
        this.stopChipData.push({ el: chip, pos: new THREE.Vector3(sx, 3.6, sy) });
      });
    }

    this.projectLabels();
    this.ensureLoop();
  }

  renderFilter() {
    this.filterGroup.clear();
    const filter = this.state.activeFilter;
    if (!filter) {
      this.requestRender();
      return;
    }
    const matches = this.data.facilities.filter(f => f.type === filter);
    for (const fac of matches) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.5, 2.5, 24),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(fac.x, 0.26, fac.y);
      ring.name = 'filterHalo';
      this.filterGroup.add(ring);

      const pill = new THREE.Mesh(
        new THREE.CylinderGeometry(0.9, 0.9, 2.8, 16),
        new THREE.MeshStandardMaterial({ color: 0x1565d8, emissive: 0x1565d8, emissiveIntensity: 0.35 })
      );
      pill.position.set(fac.x, 1.4, fac.y);
      pill.userData = { target: { kind: 'facility', id: fac.id, item: fac } };
      this.filterGroup.add(pill);
    }
    this.ensureLoop();
  }

  renderUserLocation() {
    this.meGroup.clear();
    const loc = this.state.userLocation;
    if (!loc) return;
    const [x, y] = this.state.getTargetCoords(loc);
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 0.9, 0.4, 20),
      new THREE.MeshBasicMaterial({ color: 0x1565d8 })
    );
    core.position.set(x, 0.25, y);
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(1.2, 2.0, 24),
      new THREE.MeshBasicMaterial({ color: 0x5aa2ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(x, 0.22, y);
    this.meGroup.add(core, halo);
    this.projectLabels();
    this.requestRender();
  }

  // --- ON-DEMAND RENDERING LOOP (Zero GPU waste when idle!) ---
  hasContinuousAnimation() {
    if (this.state.view !== '3d') return false;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return Boolean(this.animatingCam);
    return Boolean(this.animatingCam || this.state.route || this.state.selected || this.state.activeFilter);
  }

  requestRender() {
    this.needsRender = true;
    this.ensureLoop();
  }

  ensureLoop() {
    if (this.loopId !== null) return;
    this.lastTime = performance.now();
    this.loopId = requestAnimationFrame((now) => this.tick(now));
  }

  tick(now) {
    this.loopId = null;
    if (this.state.view !== '3d') return;

    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    let keepGoing = false;

    // 1. Camera flyTo animation
    if (this.animatingCam) {
      const p = Math.min(1, (now - this.animatingCam.t0) / this.animatingCam.duration);
      const e = 1 - Math.pow(1 - p, 3);
      this.camera.position.lerpVectors(this.animatingCam.startPos, this.animatingCam.endPos, e);
      this.controls.target.lerpVectors(this.animatingCam.startTarget, this.animatingCam.endTarget, e);
      if (p >= 1) this.animatingCam = null;
      this.needsRender = true;
      keepGoing = true;
    }

    // 2. OrbitControls damping
    if (this.controls.update()) {
      this.needsRender = true;
      keepGoing = true;
    }

    // Clamp pan target inside venue bounds
    this.controls.target.x = Math.max(5, Math.min(145, this.controls.target.x));
    this.controls.target.z = Math.max(5, Math.min(100, this.controls.target.z));

    // 3. Animate route flow texture & pulsing highlight/filter
    if (this.state.route) {
      this.routeFlowTex.offset.x -= dt * 1.35;
      this.needsRender = true;
      keepGoing = true;
    }
    if (this.state.selected) {
      const s = 1 + Math.sin(now * 0.005) * 0.1;
      for (const ch of this.highlightGroup.children) {
        if (ch.name === 'pulseRing') ch.scale.set(s, s, 1);
        if (ch.name === 'beacon') {
          ch.rotation.y += dt * 1.8;
          ch.position.y = 4.1 + Math.sin(now * 0.004) * 0.35;
        }
      }
      this.needsRender = true;
      keepGoing = true;
    }
    if (this.state.activeFilter) {
      const s = 1 + Math.sin(now * 0.006) * 0.18;
      for (const ch of this.filterGroup.children) {
        if (ch.name === 'filterHalo') ch.scale.set(s, s, 1);
      }
      this.needsRender = true;
      keepGoing = true;
    }

    if (this.needsRender) {
      this.renderer.render(this.scene, this.camera);
      this.updateCompass();
      this.projectLabels();
      this.needsRender = false;
    }

    if (keepGoing || this.hasContinuousAnimation()) {
      this.loopId = requestAnimationFrame((tNext) => this.tick(tNext));
    }
  }

  resize() {
    const w = this.canvas.parentElement?.clientWidth || window.innerWidth;
    const h = this.canvas.parentElement?.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.requestRender();
  }

  bindEvents() {
    this.controls.addEventListener('change', () => {
      this.needsRender = true;
      this.ensureLoop();
    });

    // Click vs drag raycasting for selecting 3D booths & zones
    let downPt = null;
    this.canvas.addEventListener('pointerdown', (e) => {
      downPt = { x: e.clientX, y: e.clientY };
    });
    this.canvas.addEventListener('pointerup', (e) => {
      if (!downPt) return;
      if (Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 5) return;
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects([...this.pickables, ...this.filterGroup.children], false);
      if (hits.length > 0 && hits[0].object.userData?.target) {
        this.onSelect(hits[0].object.userData.target);
      }
    });

    window.addEventListener('resize', () => this.resize());
  }
}
