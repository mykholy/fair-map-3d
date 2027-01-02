/**
 * BoothFactory — Data-Driven Multi-Template Instanced Booth System (Phases 1.2, 2, 3.2 & 3.3)
 *
 * Supports all 11 booth templates ('small', 'standard', 'medium', 'large', 'corner', 'island',
 * 'open-front', 'premium', 'custom-gallery', 'sponsor', 'interactive') while keeping draw calls
 * bounded to 1 (at LOD 0) through <= 10 (at LOD 3 Close-Up) even for 2,000+ booths!
 *
 * Preserves O(1) exact booth picking via `baseBlocksInst` instanceId -> booths[instanceId].
 */
import * as THREE from 'three';
import { BOOTH_TEMPLATES } from '../data/VenueSchema.js';

export class BoothFactory {
  constructor({ data, assets, tracker }) {
    this.data = data;
    this.assets = assets;
    this.tracker = tracker;

    this.root = new THREE.Group();
    this.root.name = 'InstancedBooths';

    this.baseBlocksInst = null; // LOD 0 solid colored blocks -> morphs to floor carpets at LOD 1..3 + O(1) picker!
    this.lod1Group = new THREE.Group(); // Walls & dark-navy upper frieze frames
    this.lod2Group = new THREE.Group(); // Atlas-mapped fascia signboards, dark bookshelves, sales counters
    this.lod3Group = new THREE.Group(); // Close-up chairs, tables, potted plants, track spotlights

    this.root.add(this.lod1Group, this.lod2Group, this.lod3Group);
    this.currentLod = -1;
    this.lastPreset = { showDecor: true };
    this.lastDark = false;
    this.defaultFloorId = 'F1';
    this.baseFloorId = 'F1';
    this.floorDetailGroups = new Map();
    this._lod2Built = false;
    this._lod3Built = false;
    this._pendingDetail = null;
  }

  _registerFloorGroup(floorId, grp) {
    const fId = floorId || this.defaultFloorId;
    if (!this.floorDetailGroups.has(fId)) this.floorDetailGroups.set(fId, []);
    this.floorDetailGroups.get(fId).push(grp);
    grp.position.y = (this.explodedOffset && fId !== this.baseFloorId) ? this.explodedOffset : 0;
  }

  build({ deferDetail = false } = {}) {
    const booths = this.data.booths;
    const count = booths.length;
    const unitBox = this.assets.getSharedBoxGeometry();
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    const floors = this.data.venue?.floors || [];
    this.defaultFloorId = floors[0]?.id || 'F1';
    this.baseFloorId = floors.some(f => f.id === 'F1') ? 'F1' : this.defaultFloorId;
    this.floorElevMap = new Map(floors.map(f => [f.id, Number(f.elevation || 0)]));
    this.floorDetailGroups = new Map();
    this.boothIndexById = new Map();
    this.spatialChunks = [];
    this.explodedOffset = 0;
    this._lod2Built = false;
    this._lod3Built = false;
    this._pendingDetail = null;

    // Build custom architectural walls BEFORE early return so wall-only Studio venues render in 3D (Finding #74)
    const customWalls = this.data.venue?.walls || [];
    if (customWalls.length > 0) {
      const cwMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 }));
      const wallsByFloor = new Map();
      for (const w of customWalls) {
        const fId = w.floorId || this.defaultFloorId;
        if (!wallsByFloor.has(fId)) wallsByFloor.set(fId, []);
        wallsByFloor.get(fId).push(w);
      }
      this.customWallsInst = null;
      for (const [fId, fWalls] of wallsByFloor.entries()) {
        const cwGrp = new THREE.Group();
        cwGrp.name = `CustomWalls_${fId}`;
        const cwInst = new THREE.InstancedMesh(unitBox, cwMat, fWalls.length);
        cwInst.castShadow = true;
        cwInst.receiveShadow = true;
        fWalls.forEach((w, i) => {
          const elev = this.floorElevMap.get(fId) ?? (fId === 'F2' ? 5.5 : 0);
          const len = Math.max(0.2, Math.hypot(w.x2 - w.x1, w.y2 - w.y1));
          const ang = Math.atan2(w.y2 - w.y1, w.x2 - w.x1);
          const h = w.height || 3.2;
          dummy.position.set((w.x1 + w.x2) * 0.5, elev + h * 0.5, (w.y1 + w.y2) * 0.5);
          dummy.rotation.set(0, -ang, 0);
          dummy.scale.set(len, h, w.thickness || 0.25);
          dummy.updateMatrix();
          cwInst.setMatrixAt(i, dummy.matrix);
          cwInst.setColorAt(i, color.set(w.color || '#334155'));
        });
        cwInst.instanceMatrix.needsUpdate = true;
        cwInst.computeBoundingSphere();
        if (cwInst.instanceColor) cwInst.instanceColor.needsUpdate = true;
        if (!this.customWallsInst) this.customWallsInst = cwInst;
        cwGrp.add(cwInst);
        this.root.add(cwGrp);
        this._registerFloorGroup(fId, cwGrp);
      }
    }

    if (count === 0) {
      this._lod2Built = true;
      this._lod3Built = true;
      return this.root;
    }

    const getElev = (b) => this.floorElevMap.get(b.floorId || this.defaultFloorId) ?? ((b.floorId === 'F2') ? 5.5 : 0);
    booths.forEach((b, idx) => this.boothIndexById.set(b.id, idx));

    // -------------------------------------------------------------------------
    // 1. BASE BLOCKS / CARPETS + O(1) PICKING INSTANCED MESH (1 Draw Call!)
    // -------------------------------------------------------------------------
    this.baseMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.04,
    }));
    this.baseBlocksInst = new THREE.InstancedMesh(unitBox, this.baseMat, count);
    this.baseBlocksInst.receiveShadow = true;
    this.baseBlocksInst.castShadow = false;
    this.baseBlocksInst.name = 'BoothBasePicker';

    booths.forEach((b, idx) => {
      const elev = getElev(b);
      const cx = b.x + b.w / 2;
      const cz = b.y + b.d / 2;
      dummy.position.set(cx, elev + 0.72, cz);
      dummy.rotation.set(0, (b.rotation || 0) * (Math.PI / 180), 0);
      dummy.scale.set(Math.max(0.5, b.w - 0.12), 1.44, Math.max(0.5, b.d - 0.12));
      dummy.updateMatrix();
      this.baseBlocksInst.setMatrixAt(idx, dummy.matrix);

      const tpl = BOOTH_TEMPLATES[b.template] || BOOTH_TEMPLATES.standard;
      if (tpl.darkGallery) {
        color.set('#1f2630');
      } else {
        color.set(b.color || '#6495c4');
      }
      this.baseBlocksInst.setColorAt(idx, color);
    });
    this.baseBlocksInst.instanceMatrix.needsUpdate = true;
    if (this.baseBlocksInst.instanceColor) this.baseBlocksInst.instanceColor.needsUpdate = true;
    this.baseBlocksInst.computeBoundingSphere();
    this.root.add(this.baseBlocksInst);

    // Collect instance transforms for LOD 1, LOD 2, and LOD 3 batches (partitioned by floorId for Exploded View!)
    const wallItems = [];
    const rimItems = [];
    const fasciaItems = [];
    const shelfItems = [];
    const counterItems = [];
    const tableItems = [];
    const chairItems = [];
    const plantItems = [];
    const spotItems = [];

    const wallT = 0.13;
    const fasciaH = 0.56;

    booths.forEach((b, idx) => {
      const floorId = b.floorId || this.defaultFloorId;
      const elev = getElev(b);
      const tpl = BOOTH_TEMPLATES[b.template] || BOOTH_TEMPLATES.standard;
      const wallH = b.height || tpl.wallH || 2.75;
      const cx = b.x + b.w / 2;
      const cz = b.y + b.d / 2;
      const open = new Set(b.openSides || ['south']);
      const wallColorHex = tpl.darkGallery ? '#181e27' : (b.template === 'sponsor' ? '#fdf8ee' : '#f6f8fb');
      const rimColorHex = tpl.darkGallery ? '#d4a648' : (b.template === 'sponsor' || b.template === 'premium' ? b.color : '#1b2838');

      // Closed perimeter walls
      const walls = [];
      if (!open.has('north')) walls.push([cx, elev + wallH / 2, b.y + wallT / 2, b.w, wallH, wallT]);
      if (!open.has('south')) walls.push([cx, elev + wallH / 2, b.y + b.d - wallT / 2, b.w, wallH, wallT]);
      if (!open.has('west')) walls.push([b.x + wallT / 2, elev + wallH / 2, cz, wallT, wallH, b.d]);
      if (!open.has('east')) walls.push([b.x + b.w - wallT / 2, elev + wallH / 2, cz, wallT, wallH, b.d]);

      // Island booths: add crisp central spine partition
      if (b.template === 'island') {
        walls.push([cx, elev + (wallH * 0.78) / 2, cz, b.w * 0.55, wallH * 0.78, 0.22]);
      }

      for (const [wx, wy, wz, ww, wh, wd] of walls) {
        wallItems.push({ floorId, pos: [wx, wy, wz], scale: [ww, wh, wd], color: wallColorHex });
        rimItems.push({ floorId, pos: [wx, elev + wh + 0.09, wz], scale: [ww + 0.03, 0.18, wd + 0.03], color: rimColorHex });
      }

      // Corner structural frame columns + Fascia Signboard along primary open aisle side
      const frontSide = open.has('south') ? 'south' : (open.has('north') ? 'north' : 'east');
      const isNS = frontSide === 'south' || frontSide === 'north';
      const fz = frontSide === 'south' ? b.y + b.d - 0.09 : (frontSide === 'north' ? b.y + 0.09 : cz);
      const fx = isNS ? cx : (frontSide === 'east' ? b.x + b.w - 0.09 : b.x + 0.09);

      if (isNS) {
        rimItems.push({ floorId, pos: [b.x + 0.09, elev + wallH / 2, fz], scale: [0.14, wallH + 0.18, 0.14], color: rimColorHex });
        rimItems.push({ floorId, pos: [b.x + b.w - 0.09, elev + wallH / 2, fz], scale: [0.14, wallH + 0.18, 0.14], color: rimColorHex });
        rimItems.push({ floorId, pos: [cx, elev + wallH - fasciaH / 2 + 0.16, fz], scale: [b.w, fasciaH, 0.11], color: '#ffffff' });
        fasciaItems.push({
          floorId,
          boothIdx: idx,
          pos: [cx, elev + wallH - fasciaH / 2 + 0.16, frontSide === 'south' ? fz + 0.065 : fz - 0.065],
          rotY: frontSide === 'south' ? 0 : Math.PI,
          scale: [b.w - 0.04, fasciaH - 0.02, 1],
        });
      } else {
        rimItems.push({ floorId, pos: [fx, elev + wallH / 2, b.y + 0.09], scale: [0.14, wallH + 0.18, 0.14], color: rimColorHex });
        rimItems.push({ floorId, pos: [fx, elev + wallH / 2, b.y + b.d - 0.09], scale: [0.14, wallH + 0.18, 0.14], color: rimColorHex });
        rimItems.push({ floorId, pos: [fx, elev + wallH - fasciaH / 2 + 0.16, cz], scale: [0.11, fasciaH, b.d], color: '#ffffff' });
        fasciaItems.push({
          floorId,
          boothIdx: idx,
          pos: [frontSide === 'east' ? fx + 0.065 : fx - 0.065, elev + wallH - fasciaH / 2 + 0.16, cz],
          rotY: frontSide === 'east' ? Math.PI / 2 : -Math.PI / 2,
          scale: [b.d - 0.04, fasciaH - 0.02, 1],
        });
      }

      // Sponsor / Premium overhead crown arch
      if (b.template === 'sponsor' || b.template === 'premium') {
        rimItems.push({ floorId, pos: [cx, elev + wallH + 0.35, cz], scale: [b.w - 0.4, 0.14, 0.22], color: b.color });
      }

      // LOD 2: Dark-Navy Multi-Tier Bookshelves & Reception Sales Counter
      const backZ = frontSide === 'south' ? b.y + 0.32 : b.y + b.d - 0.32;
      if (b.template === 'island') {
        shelfItems.push({ floorId, pos: [cx, elev + 1.05, cz - 0.2], rotY: 0, scale: [b.w * 0.52, 2.0, 0.32] });
        shelfItems.push({ floorId, pos: [cx, elev + 1.05, cz + 0.2], rotY: Math.PI, scale: [b.w * 0.52, 2.0, 0.32] });
      } else {
        shelfItems.push({ floorId, pos: [cx, elev + 1.08, backZ], rotY: 0, scale: [Math.max(1.2, b.w - 0.55), 2.1, 0.32] });
        if (b.d >= 4 && !open.has('west')) {
          shelfItems.push({ floorId, pos: [b.x + 0.32, elev + 1.08, cz], rotY: Math.PI / 2, scale: [b.d - 0.9, 2.1, 0.32] });
        }
        if (b.d >= 5 && !open.has('east')) {
          shelfItems.push({ floorId, pos: [b.x + b.w - 0.32, elev + 1.08, cz], rotY: -Math.PI / 2, scale: [b.d - 0.9, 2.1, 0.32] });
        }
      }

      // Reception podium / sales counter
      const deskZ = frontSide === 'south' ? cz + b.d * 0.2 : cz - b.d * 0.2;
      const deskX = b.w >= 5 ? cx - b.w * 0.22 : cx + b.w * 0.16;
      counterItems.push({ floorId, pos: [deskX, elev + 0.48, deskZ], scale: [Math.min(1.45, b.w * 0.38), 0.96, 0.55], color: '#1b2838' });
      counterItems.push({ floorId, pos: [deskX, elev + 1.04, deskZ], scale: [0.36, 0.22, 0.24], color: '#f1f5f9' });

      // LOD 3 Close-Up Details: Tables, Chairs, Potted Plants & Miniature Track Spotlights
      chairItems.push({ floorId, pos: [deskX, elev + 0.34, frontSide === 'south' ? deskZ - 0.55 : deskZ + 0.55], color: '#2b394a' });

      if (tpl.tables >= 1 && b.w >= 5) {
        const tx = cx + b.w * 0.18;
        const tz = cz;
        tableItems.push({ floorId, pos: [tx, elev + 0.38, tz], scale: [1.1, 0.76, 1.1] });
        chairItems.push({ floorId, pos: [tx - 0.72, elev + 0.34, tz], color: b.color });
        chairItems.push({ floorId, pos: [tx + 0.72, elev + 0.34, tz], color: b.color });
      }

      if (tpl.plants >= 1) {
        const px = b.x + b.w - 0.38;
        const pz = frontSide === 'south' ? b.y + b.d - 0.38 : b.y + 0.38;
        plantItems.push({ floorId, pos: [px, elev, pz] });
      }

      for (const sx of [cx - b.w * 0.28, cx + b.w * 0.28]) {
        spotItems.push({ floorId, pos: [sx, elev + wallH + 0.24, fz] });
      }
    });

    // -------------------------------------------------------------------------
    // 2. BUILD LOD 1 INSTANCED MESHES PARTITIONED BY FLOOR (Walls + Frieze Rims)
    // -------------------------------------------------------------------------
    const wallMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.76 }));
    const rimMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }));
    const lod1Floors = new Set([...wallItems.map(i => i.floorId), ...rimItems.map(i => i.floorId)]);

    for (const fId of lod1Floors) {
      const floorGrp = new THREE.Group();
      floorGrp.name = `BoothLOD1_${fId}`;
      const fWalls = wallItems.filter(i => i.floorId === fId);
      const fRims = rimItems.filter(i => i.floorId === fId);

      if (fWalls.length > 0) {
        const wallInst = new THREE.InstancedMesh(unitBox, wallMat, fWalls.length);
        wallInst.castShadow = true;
        wallInst.receiveShadow = true;
        fWalls.forEach((it, i) => {
          dummy.position.set(...it.pos);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(...it.scale);
          dummy.updateMatrix();
          wallInst.setMatrixAt(i, dummy.matrix);
          wallInst.setColorAt(i, color.set(it.color));
        });
        wallInst.instanceMatrix.needsUpdate = true;
        wallInst.computeBoundingSphere();
        if (wallInst.instanceColor) wallInst.instanceColor.needsUpdate = true;
        floorGrp.add(wallInst);
      }

      if (fRims.length > 0) {
        const rimInst = new THREE.InstancedMesh(unitBox, rimMat, fRims.length);
        rimInst.castShadow = true;
        fRims.forEach((it, i) => {
          dummy.position.set(...it.pos);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(...it.scale);
          dummy.updateMatrix();
          rimInst.setMatrixAt(i, dummy.matrix);
          rimInst.setColorAt(i, color.set(it.color));
        });
        rimInst.instanceMatrix.needsUpdate = true;
        rimInst.computeBoundingSphere();
        if (rimInst.instanceColor) rimInst.instanceColor.needsUpdate = true;
        floorGrp.add(rimInst);
      }

      this.lod1Group.add(floorGrp);
      this._registerFloorGroup(fId, floorGrp);
    }

    this._pendingDetail = {
      booths,
      fasciaItems,
      shelfItems,
      counterItems,
      tableItems,
      chairItems,
      plantItems,
      spotItems,
    };

    this.bannerCount = fasciaItems.length;
    if (!deferDetail) {
      this.ensureDetailBuilt(3);
    }
    this.applyLOD(0, this.lastPreset, false);
    return this.root;
  }

  /**
   * Progressively or on-demand builds LOD 2 (atlas fascias, shelves, counters) and LOD 3 (spatial furniture chunks),
   * partitioned per floor so exploded multi-floor view elevates all upper-floor details in O(floors).
   */
  ensureDetailBuilt(minLod = 3) {
    if (!this._pendingDetail) return;
    const unitBox = this.assets.getSharedBoxGeometry();
    const unitCyl = this.assets.getSharedCylinderGeometry('booth-cyl', 12);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const {
      booths,
      fasciaItems,
      shelfItems,
      counterItems,
      tableItems,
      chairItems,
      plantItems,
      spotItems,
    } = this._pendingDetail;

    if (minLod >= 2 && !this._lod2Built) {
      const { texture: fasciaTex, uvRects } = this.assets.buildFasciaAtlas(booths);
      const fasciaMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({
        map: fasciaTex,
        roughness: 0.42,
        side: THREE.DoubleSide,
      }));
      fasciaMat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec4 aAtlasUV;\nvarying vec4 vAtlasUV;')
          .replace('#include <uv_vertex>', '#include <uv_vertex>\nvAtlasUV = aAtlasUV;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec4 vAtlasUV;')
          .replace('#include <map_fragment>', `
            #ifdef USE_MAP
              vec2 atlasUv = vMapUv * vAtlasUV.zw + vAtlasUV.xy;
              vec4 sampledDiffuseColor = texture2D( map, atlasUv );
              diffuseColor *= sampledDiffuseColor;
            #endif
          `);
      };
      fasciaMat.customProgramCacheKey = () => 'fascia-atlas-v2';

      const venueType = this.data.venue?.venueType || 'exhibition';
      const shelfMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({
        map: this.assets.getDomainFixtureAtlas(venueType),
        roughness: 0.80,
      }));
      const counterMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 }));

      const lod2Floors = new Set([
        ...fasciaItems.map(i => i.floorId),
        ...shelfItems.map(i => i.floorId),
        ...counterItems.map(i => i.floorId),
      ]);

      for (const fId of lod2Floors) {
        const floorGrp = new THREE.Group();
        floorGrp.name = `BoothLOD2_${fId}`;
        const fFascias = fasciaItems.filter(i => i.floorId === fId);
        const fShelves = shelfItems.filter(i => i.floorId === fId);
        const fCounters = counterItems.filter(i => i.floorId === fId);

        if (fFascias.length > 0) {
          const fasciaGeo = this.tracker.trackGeometry(new THREE.PlaneGeometry(1, 1));
          const atlasAttr = new THREE.InstancedBufferAttribute(new Float32Array(fFascias.length * 4), 4);
          fFascias.forEach((it, i) => {
            const base = it.boothIdx * 4;
            atlasAttr.setXYZW(i, uvRects[base], uvRects[base + 1], uvRects[base + 2], uvRects[base + 3]);
          });
          fasciaGeo.setAttribute('aAtlasUV', atlasAttr);

          const fasciaInst = new THREE.InstancedMesh(fasciaGeo, fasciaMat, fFascias.length);
          fasciaInst.castShadow = true;
          fFascias.forEach((it, i) => {
            dummy.position.set(...it.pos);
            dummy.rotation.set(0, it.rotY, 0);
            dummy.scale.set(...it.scale);
            dummy.updateMatrix();
            fasciaInst.setMatrixAt(i, dummy.matrix);
          });
          fasciaInst.instanceMatrix.needsUpdate = true;
          fasciaInst.computeBoundingSphere();
          floorGrp.add(fasciaInst);
        }

        if (fShelves.length > 0) {
          const shelfInst = new THREE.InstancedMesh(unitBox, shelfMat, fShelves.length);
          shelfInst.castShadow = true;
          fShelves.forEach((it, i) => {
            dummy.position.set(...it.pos);
            dummy.rotation.set(0, it.rotY, 0);
            dummy.scale.set(...it.scale);
            dummy.updateMatrix();
            shelfInst.setMatrixAt(i, dummy.matrix);
          });
          shelfInst.instanceMatrix.needsUpdate = true;
          shelfInst.computeBoundingSphere();
          floorGrp.add(shelfInst);
        }

        if (fCounters.length > 0) {
          const counterInst = new THREE.InstancedMesh(unitBox, counterMat, fCounters.length);
          counterInst.castShadow = true;
          fCounters.forEach((it, i) => {
            dummy.position.set(...it.pos);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(...it.scale);
            dummy.updateMatrix();
            counterInst.setMatrixAt(i, dummy.matrix);
            counterInst.setColorAt(i, color.set(it.color));
          });
          counterInst.instanceMatrix.needsUpdate = true;
          counterInst.computeBoundingSphere();
          if (counterInst.instanceColor) counterInst.instanceColor.needsUpdate = true;
          floorGrp.add(counterInst);
        }

        this.lod2Group.add(floorGrp);
        this._registerFloorGroup(fId, floorGrp);
      }

      this._lod2Built = true;
    }

    if (minLod >= 3 && !this._lod3Built) {
      const CHUNK_SIZE = 48;
      const chunkMap = new Map();
      const ensureChunk = (floorId, wx, wz) => {
        const gx = Math.floor(wx / CHUNK_SIZE);
        const gz = Math.floor(wz / CHUNK_SIZE);
        const key = `${floorId}:${gx}:${gz}`;
        if (!chunkMap.has(key)) {
          chunkMap.set(key, {
            key,
            floorId,
            cx: (gx + 0.5) * CHUNK_SIZE,
            cz: (gz + 0.5) * CHUNK_SIZE,
            tables: [],
            chairs: [],
            plants: [],
            spots: [],
          });
        }
        return chunkMap.get(key);
      };

      for (const it of tableItems) ensureChunk(it.floorId, it.pos[0], it.pos[2]).tables.push(it);
      for (const it of chairItems) ensureChunk(it.floorId, it.pos[0], it.pos[2]).chairs.push(it);
      for (const it of plantItems) ensureChunk(it.floorId, it.pos[0], it.pos[2]).plants.push(it);
      for (const it of spotItems) ensureChunk(it.floorId, it.pos[0], it.pos[2]).spots.push(it);

      const tblMat = tableItems.length > 0 ? this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xd9b88f, roughness: 0.6 })) : null;
      const chMat = chairItems.length > 0 ? this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68 })) : null;
      const potMat = plantItems.length > 0 ? this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x3b2f26, roughness: 0.7 })) : null;
      const foliageMat = plantItems.length > 0 ? this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x2f7d4a, roughness: 0.75 })) : null;
      const foliageGeo = plantItems.length > 0 ? this.tracker.trackGeometry(new THREE.SphereGeometry(0.36, 10, 8)) : null;
      const spotMat = spotItems.length > 0 ? this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4 })) : null;

      for (const ch of chunkMap.values()) {
        const grp = new THREE.Group();
        grp.name = `DecorChunk_${ch.key}`;

        if (ch.tables.length > 0) {
          const tblInst = new THREE.InstancedMesh(unitCyl, tblMat, ch.tables.length);
          ch.tables.forEach((it, i) => {
            dummy.position.set(...it.pos);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(...it.scale);
            dummy.updateMatrix();
            tblInst.setMatrixAt(i, dummy.matrix);
          });
          tblInst.instanceMatrix.needsUpdate = true;
          tblInst.computeBoundingSphere();
          grp.add(tblInst);
        }

        if (ch.chairs.length > 0) {
          const chInst = new THREE.InstancedMesh(unitCyl, chMat, ch.chairs.length);
          ch.chairs.forEach((it, i) => {
            dummy.position.set(...it.pos);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(0.46, 0.68, 0.46);
            dummy.updateMatrix();
            chInst.setMatrixAt(i, dummy.matrix);
            chInst.setColorAt(i, color.set(it.color));
          });
          chInst.instanceMatrix.needsUpdate = true;
          chInst.computeBoundingSphere();
          if (chInst.instanceColor) chInst.instanceColor.needsUpdate = true;
          grp.add(chInst);
        }

        if (ch.plants.length > 0) {
          const potInst = new THREE.InstancedMesh(unitCyl, potMat, ch.plants.length);
          const folInst = new THREE.InstancedMesh(foliageGeo, foliageMat, ch.plants.length);
          ch.plants.forEach((it, i) => {
            dummy.position.set(it.pos[0], it.pos[1] + 0.24, it.pos[2]);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(0.38, 0.48, 0.38);
            dummy.updateMatrix();
            potInst.setMatrixAt(i, dummy.matrix);

            dummy.position.set(it.pos[0], it.pos[1] + 0.72, it.pos[2]);
            dummy.scale.set(1, 1.25, 1);
            dummy.updateMatrix();
            folInst.setMatrixAt(i, dummy.matrix);
          });
          potInst.instanceMatrix.needsUpdate = true;
          potInst.computeBoundingSphere();
          folInst.instanceMatrix.needsUpdate = true;
          folInst.computeBoundingSphere();
          grp.add(potInst, folInst);
        }

        if (ch.spots.length > 0) {
          const spotInst = new THREE.InstancedMesh(unitBox, spotMat, ch.spots.length);
          ch.spots.forEach((it, i) => {
            dummy.position.set(...it.pos);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(0.14, 0.14, 0.22);
            dummy.updateMatrix();
            spotInst.setMatrixAt(i, dummy.matrix);
          });
          spotInst.instanceMatrix.needsUpdate = true;
          spotInst.computeBoundingSphere();
          grp.add(spotInst);
        }

        this.lod3Group.add(grp);
        this.spatialChunks.push({ key: ch.key, floorId: ch.floorId, cx: ch.cx, cz: ch.cz, group: grp });
        this._registerFloorGroup(ch.floorId, grp);
      }

      this._lod3Built = true;
      this._pendingDetail = null;
    }
  }

  /**
   * Culls LOD 3 detailed furniture spatial chunks beyond `nearRadius` meters from the camera target,
   * reducing close-up triangle count by >90% on 2,000..5,000-unit venues!
   */
  updateNearCameraChunks(targetVec3, lodLevel = this.currentLod, nearRadius = 58) {
    if (!this.spatialChunks || this.spatialChunks.length === 0) return;
    if (lodLevel < 3 || !this.lod3Group.visible) return;
    const tx = targetVec3?.x ?? 0;
    const tz = targetVec3?.z ?? 0;
    const rSq = nearRadius * nearRadius;
    for (let i = 0; i < this.spatialChunks.length; i++) {
      const ch = this.spatialChunks[i];
      const dx = ch.cx - tx;
      const dz = ch.cz - tz;
      ch.group.visible = (dx * dx + dz * dz) <= rSq;
    }
  }

  /**
   * O(1) incremental booth base-block transform update during Studio live pointer drag (no full scene rebuild!).
   */
  previewBoothDrag(boothId, newX, newY) {
    if (!this.baseBlocksInst || !this.boothIndexById?.has(boothId)) return false;
    const idx = this.boothIndexById.get(boothId);
    const b = this.data.booths[idx];
    if (!b) return false;
    const fId = b.floorId || this.defaultFloorId;
    const baseElev = this.floorElevMap?.get(fId) ?? ((fId === 'F2') ? 5.5 : 0);
    const extraElev = (this.explodedOffset && fId !== this.baseFloorId) ? this.explodedOffset : 0;
    const isOverview = this.currentLod === 0;
    const h = isOverview ? 1.45 : 0.08;
    const dummy = new THREE.Object3D();
    dummy.position.set(newX + b.w / 2, baseElev + extraElev + h / 2, newY + b.d / 2);
    dummy.rotation.set(0, (b.rotation || 0) * (Math.PI / 180), 0);
    dummy.scale.set(Math.max(0.5, b.w - 0.12), h, Math.max(0.5, b.d - 0.12));
    dummy.updateMatrix();
    this.baseBlocksInst.setMatrixAt(idx, dummy.matrix);
    this.baseBlocksInst.instanceMatrix.needsUpdate = true;
    return true;
  }

  setExploded(enabled, extraOffset = 8.0) {
    this.explodedOffset = enabled ? extraOffset : 0;
    for (const [fId, groups] of this.floorDetailGroups.entries()) {
      const yOff = (enabled && fId !== this.baseFloorId) ? extraOffset : 0;
      for (const g of groups) g.position.y = yOff;
    }
    const prevLod = this.currentLod;
    this.currentLod = -1;
    this.applyLOD(Math.max(0, prevLod), this.lastPreset || { showDecor: true }, Boolean(this.lastDark));
  }

  /**
   * Switches booth geometry detail across LOD 0..3 without rebuilding meshes!
   */
  applyLOD(lodLevel, preset, isDark = false) {
    if (preset) this.lastPreset = preset;
    const activePreset = this.lastPreset || { showDecor: true };
    if (lodLevel >= 2 && (!this._lod2Built || (lodLevel >= 3 && !this._lod3Built))) {
      this.ensureDetailBuilt(lodLevel);
    }
    if (!this.baseBlocksInst) {
      this.currentLod = lodLevel;
      return;
    }
    const booths = this.data.booths;
    const wasOverview = this.currentLod === 0;
    const isOverview = lodLevel === 0;

    if (this.currentLod === -1 || wasOverview !== isOverview || this.lastDark !== isDark) {
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();
      const white = new THREE.Color(isDark ? '#2a3442' : '#f8fafc');

      booths.forEach((b, idx) => {
        const fId = b.floorId || this.defaultFloorId;
        const baseElev = this.floorElevMap?.get(fId) ?? ((fId === 'F2') ? 5.5 : 0);
        const extraElev = (this.explodedOffset && fId !== this.baseFloorId) ? this.explodedOffset : 0;
        const elev = baseElev + extraElev;
        const cx = b.x + b.w / 2;
        const cz = b.y + b.d / 2;
        const h = isOverview ? 1.45 : 0.08;
        dummy.position.set(cx, elev + h / 2, cz);
        dummy.rotation.set(0, (b.rotation || 0) * (Math.PI / 180), 0);
        dummy.scale.set(Math.max(0.5, b.w - 0.12), h, Math.max(0.5, b.d - 0.12));
        dummy.updateMatrix();
        this.baseBlocksInst.setMatrixAt(idx, dummy.matrix);

        const tpl = BOOTH_TEMPLATES[b.template] || BOOTH_TEMPLATES.standard;
        if (isOverview) {
          color.set(b.color || '#6495c4');
        } else if (tpl.darkGallery) {
          color.set('#141920');
        } else {
          color.set(b.color || '#6495c4').lerp(white, 0.72);
        }
        this.baseBlocksInst.setColorAt(idx, color);
      });
      this.baseBlocksInst.instanceMatrix.needsUpdate = true;
      this.baseBlocksInst.computeBoundingSphere();
      if (this.baseBlocksInst.instanceColor) this.baseBlocksInst.instanceColor.needsUpdate = true;
      this.lastDark = isDark;
    }

    this.lod1Group.visible = lodLevel >= 1;
    this.lod2Group.visible = lodLevel >= 2;
    this.lod3Group.visible = lodLevel >= 3 && Boolean(activePreset.showDecor);
    this.currentLod = lodLevel;
  }
}
