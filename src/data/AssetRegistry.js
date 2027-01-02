/**
 * AssetRegistry v3.0 — Multi-Domain Procedural Atlas Builder (up to 6,000+ entities),
 * Shared Geometry Pool & Validated glTF/GLB Lazy Loader (Phases 5, 11, 14)
 */
import * as THREE from 'three';
import { sanitizeUrl } from './VenueSchema.js';

export const ASSET_LICENSES = [
  { id: 'procedural-fascia-atlas', source: 'Nazzem Spatial Procedural Canvas2D', license: 'MIT / Original First-Party' },
  { id: 'procedural-domain-fixtures', source: 'Nazzem Spatial Procedural Canvas2D (Bookshelf / Retail / Clinical)', license: 'MIT / Original First-Party' },
  { id: 'procedural-floor-lightmap', source: 'Nazzem Spatial Procedural Baked Lightmap + AO', license: 'MIT / Original First-Party' },
  { id: 'procedural-manuscript-gallery', source: 'Nazzem Spatial Procedural Canvas2D', license: 'MIT / Original First-Party' },
  { id: 'font-ibm-plex-sans-arabic', source: 'IBM Plex Sans Arabic (OFL-1.1)', license: 'SIL Open Font License 1.1' },
];

const MAX_GLB_BYTES = 10 * 1024 * 1024; // 10 MB asset budget guard

export class AssetRegistry {
  constructor(resourceTracker) {
    this.tracker = resourceTracker;
    this.textures = new Map();
    this.geometries = new Map();
    this.materials = new Map();
    this.gltfCache = new Map();
  }

  getSharedBoxGeometry(key = 'unit-box') {
    if (!this.geometries.has(key)) {
      const geo = new THREE.BoxGeometry(1, 1, 1);
      this.geometries.set(key, this.tracker.trackGeometry(geo));
    }
    return this.geometries.get(key);
  }

  getSharedCylinderGeometry(key = 'unit-cyl', segs = 16) {
    const fullKey = `${key}-${segs}`;
    if (!this.geometries.has(fullKey)) {
      const geo = new THREE.CylinderGeometry(0.5, 0.5, 1, segs);
      this.geometries.set(fullKey, this.tracker.trackGeometry(geo));
    }
    return this.geometries.get(fullKey);
  }

  /**
   * Packs up to 6,000+ entity fascia signboards into ONE GPU Texture Atlas (<= 4096x4096)!
   */
  buildFasciaAtlas(booths) {
    const count = Math.max(1, booths.length);
    const maxTexSize = count > 1024 ? 4096 : 2048;
    const cols = count > 2048 ? 32 : (count > 256 ? 16 : 8);
    const rows = Math.max(1, Math.ceil(count / cols));
    const cellW = Math.floor(maxTexSize / cols);
    const cellH = Math.min(64, Math.max(20, Math.floor(maxTexSize / rows)));

    const canvas = document.createElement('canvas');
    canvas.width = cols * cellW;
    canvas.height = rows * cellH;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const uvRects = new Float32Array(count * 4);

    booths.forEach((b, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = col * cellW;
      const y = row * cellH;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 1, y + 1, cellW - 2, cellH - 2);

      ctx.fillStyle = '#182433';
      ctx.fillRect(x, y, cellW, Math.max(3, Math.round(cellH * 0.14)));

      const badgeW = Math.round(cellW * 0.31);
      const badgeH = Math.round(cellH * 0.64);
      const badgeX = x + Math.round(cellW * 0.04);
      const badgeY = y + Math.round(cellH * 0.24);
      ctx.fillStyle = b.color || '#1565d8';
      ctx.beginPath();
      ctx.roundRect(badgeX, badgeY, badgeW, badgeH, Math.max(3, Math.round(cellH * 0.12)));
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      const codeFontPx = Math.max(8, Math.round(cellH * 0.31));
      ctx.font = `700 ${codeFontPx}px "IBM Plex Sans Arabic", "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(b.code).slice(0, 8), badgeX + badgeW / 2, badgeY + badgeH / 2 + 1);

      ctx.fillStyle = '#14212e';
      const pubFontPx = Math.max(7, Math.round(cellH * 0.25));
      ctx.font = `600 ${pubFontPx}px "IBM Plex Sans Arabic", "Segoe UI", sans-serif`;
      ctx.textAlign = 'right';
      const title = (b.nameAr || b.publisherAr || b.nameEn || b.publisherEn || b.code);
      const clipped = title.length > 20 ? `${title.slice(0, 19)}…` : title;
      ctx.fillText(clipped, x + cellW - Math.round(cellW * 0.05), badgeY + badgeH / 2 + 1);

      const u0 = x / canvas.width;
      const uScale = cellW / canvas.width;
      const vScale = cellH / canvas.height;
      const v0 = 1.0 - (y + cellH) / canvas.height;

      uvRects[i * 4 + 0] = u0;
      uvRects[i * 4 + 1] = v0;
      uvRects[i * 4 + 2] = uScale;
      uvRects[i * 4 + 3] = vScale;
    });

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this.tracker.trackTexture(tex);
    this.textures.set('fascia-atlas', tex);
    return { texture: tex, uvRects };
  }

  getBookshelfAtlas() {
    if (this.textures.has('bookshelf')) return this.textures.get('bookshelf');
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#182230';
    ctx.fillRect(0, 0, 256, 256);

    const palette = ['#d9825b', '#e8c574', '#5b8cbe', '#c0392b', '#6ca880', '#d4a648', '#f2efe9', '#8e6c50', '#52a898', '#c87a90'];
    for (let row = 0; row < 5; row++) {
      const y = row * 50 + 6;
      const grad = ctx.createLinearGradient(0, y, 0, y + 42);
      grad.addColorStop(0, 'rgba(255, 226, 175, 0.30)');
      grad.addColorStop(1, 'rgba(15, 22, 32, 0.1)');
      ctx.fillStyle = grad;
      ctx.fillRect(6, y, 244, 42);

      ctx.fillStyle = '#0f1722';
      ctx.fillRect(0, y + 42, 256, 8);

      let x = 8;
      while (x < 244) {
        const bw = 6 + ((x * 11 + row * 17) % 8);
        const bh = 26 + ((x * 5 + row * 13) % 14);
        ctx.fillStyle = palette[(x + row * 7) % palette.length];
        ctx.fillRect(x, y + 41 - bh, bw - 1.5, bh);
        x += bw;
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    this.tracker.trackTexture(tex);
    this.textures.set('bookshelf', tex);
    return tex;
  }

  getRetailFixtureAtlas() {
    if (this.textures.has('retail-fixture')) return this.textures.get('retail-fixture');
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, 256, 256);

    for (let row = 0; row < 4; row++) {
      const y = row * 62 + 8;
      const grad = ctx.createLinearGradient(0, y, 0, y + 48);
      grad.addColorStop(0, '#fffbeb');
      grad.addColorStop(1, '#e2e8f0');
      ctx.fillStyle = grad;
      ctx.fillRect(8, y, 240, 48);

      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(6, y + 48, 244, 4);

      const tones = ['#0f172a', '#d97706', '#2563eb', '#0d9488', '#be185d'];
      for (let col = 0; col < 5; col++) {
        ctx.fillStyle = tones[(col + row) % tones.length];
        ctx.roundRect(18 + col * 46, y + 14, 30, 32, 4);
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.tracker.trackTexture(tex);
    this.textures.set('retail-fixture', tex);
    return tex;
  }

  getClinicalOfficeAtlas() {
    if (this.textures.has('clinical-office')) return this.textures.get('clinical-office');
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, 256, 256);

    for (let row = 0; row < 3; row++) {
      const y = row * 82 + 10;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(10, y, 236, 68);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.strokeRect(10, y, 236, 68);
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(10, y, 236, 6);
      for (let d = 1; d < 4; d++) {
        ctx.beginPath();
        ctx.moveTo(10 + d * 59, y);
        ctx.lineTo(10 + d * 59, y + 68);
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.tracker.trackTexture(tex);
    this.textures.set('clinical-office', tex);
    return tex;
  }

  getDomainFixtureAtlas(venueType = 'exhibition') {
    if (venueType === 'mall' || venueType === 'hotel' || venueType === 'airport') {
      return this.getRetailFixtureAtlas();
    }
    if (venueType === 'hospital' || venueType === 'office' || venueType === 'warehouse') {
      return this.getClinicalOfficeAtlas();
    }
    return this.getBookshelfAtlas();
  }

  getManuscriptPanelTexture() {
    if (this.textures.has('manuscript')) return this.textures.get('manuscript');
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 192;
    const ctx = c.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, 192);
    grad.addColorStop(0, '#f3d5a5');
    grad.addColorStop(0.5, '#d9b37c');
    grad.addColorStop(1, '#b68b52');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 192);

    ctx.strokeStyle = '#3b2816';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 120, 184);

    ctx.fillStyle = '#4a3219';
    ctx.fillRect(28, 22, 72, 10);
    ctx.fillStyle = 'rgba(74, 50, 25, 0.55)';
    for (let y = 48; y < 130; y += 10) ctx.fillRect(20, y, 88, 3);
    ctx.fillStyle = '#5c3d1e';
    ctx.fillRect(36, 142, 56, 26);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.tracker.trackTexture(tex);
    this.textures.set('manuscript', tex);
    return tex;
  }

  buildFloorTexture(data, isDark, resolutionScale = 1.0) {
    const { hall, mainAisles, zones } = data.venue;
    const pxPerMeter = Math.max(3, Math.min(12, Math.round(9 * resolutionScale)));
    const c = document.createElement('canvas');
    c.width = Math.min(2048, Math.max(256, Math.round(hall.width * pxPerMeter)));
    c.height = Math.min(2048, Math.max(256, Math.round(hall.depth * pxPerMeter)));
    const sx = c.width / hall.width;
    const sy = c.height / hall.depth;
    const ctx = c.getContext('2d');

    // Crisp Nazzem architectural terrazzo daylight base / deep slate dark base
    ctx.fillStyle = isDark ? '#343840' : '#f2f3ef';
    ctx.fillRect(0, 0, c.width, c.height);

    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.032)' : 'rgba(20,33,46,0.038)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= hall.width; x += 4) {
      ctx.beginPath(); ctx.moveTo(x * sx, 0); ctx.lineTo(x * sx, c.height); ctx.stroke();
    }
    for (let y = 0; y <= hall.depth; y += 4) {
      ctx.beginPath(); ctx.moveTo(0, y * sy); ctx.lineTo(c.width, y * sy); ctx.stroke();
    }

    ctx.strokeStyle = isDark ? 'rgba(255, 245, 225, 0.05)' : 'rgba(20, 33, 46, 0.04)';
    ctx.lineCap = 'round';
    for (const a of (mainAisles || [])) {
      ctx.lineWidth = (a.width || 5) * ((sx + sy) * 0.5);
      ctx.beginPath();
      ctx.moveTo(a.x1 * sx, a.y1 * sy);
      ctx.lineTo(a.x2 * sx, a.y2 * sy);
      ctx.stroke();
    }

    // Baked Contact Ambient Occlusion under units & zones
    ctx.fillStyle = isDark ? 'rgba(8, 12, 18, 0.44)' : 'rgba(15, 25, 36, 0.13)';
    for (const b of data.booths) {
      if ((b.floorId || 'F1') !== 'F1') continue;
      const pad = 0.36;
      ctx.fillRect((b.x - pad) * sx, (b.y - pad) * sy, (b.w + pad * 2) * sx, (b.d + pad * 2) * sy);
    }
    for (const z of (zones || [])) {
      if ((z.floorId || 'F1') !== 'F1') continue;
      const pad = 0.42;
      ctx.fillRect((z.x - pad) * sx, (z.y - pad) * sy, (z.w + pad * 2) * sx, (z.d + pad * 2) * sy);
    }

    const stepX = Math.max(18, Math.round(hall.width / 10));
    const stepY = Math.max(16, Math.round(hall.depth / 8));
    for (let gx = 16; gx <= hall.width - 14; gx += stepX) {
      for (let gy = 14; gy <= hall.depth - 10; gy += stepY) {
        const cx = gx * sx;
        const cy = gy * sy;
        const rad = 8.5 * ((sx + sy) * 0.5);
        const g = ctx.createRadialGradient(cx, cy, rad * 0.05, cx, cy, rad);
        if (isDark) {
          g.addColorStop(0, 'rgba(255, 224, 172, 0.32)');
          g.addColorStop(0.45, 'rgba(255, 210, 150, 0.12)');
          g.addColorStop(1, 'rgba(255, 210, 150, 0)');
        } else {
          g.addColorStop(0, 'rgba(255, 248, 228, 0.48)');
          g.addColorStop(0.5, 'rgba(255, 244, 218, 0.14)');
          g.addColorStop(1, 'rgba(255, 244, 218, 0)');
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this.tracker.trackTexture(tex);
    return tex;
  }

  /**
   * Validated glTF / GLB loader enforcing URL safety, streaming byte-budget cap (even when HEAD/Content-Length
   * is omitted), and ResourceTracker disposal registration.
   */
  async loadGLTF(url, { maxBytes = MAX_GLB_BYTES } = {}) {
    const safe = sanitizeUrl(url);
    if (!safe || !/\.(glb|gltf)(\?.*)?$/i.test(safe)) {
      throw new Error('Invalid or unsupported 3D asset URL (must be .glb or .gltf).');
    }
    if (this.gltfCache.has(safe)) return this.gltfCache.get(safe).clone(true);

    const headRes = await fetch(safe, { method: 'HEAD' }).catch(() => null);
    const declaredLen = Number(headRes?.headers?.get('content-length') || 0);
    if (declaredLen > maxBytes) {
      throw new Error(`GLB asset exceeds ${Math.round(maxBytes / (1024 * 1024))}MB size budget.`);
    }

    const getRes = await fetch(safe);
    if (!getRes.ok) {
      throw new Error(`Failed to fetch 3D asset (HTTP ${getRes.status}).`);
    }
    const getHeaderLen = Number(getRes.headers?.get('content-length') || 0);
    if (getHeaderLen > maxBytes) {
      throw new Error(`GLB asset exceeds ${Math.round(maxBytes / (1024 * 1024))}MB size budget.`);
    }

    let arrayBuffer;
    if (getRes.body && typeof getRes.body.getReader === 'function') {
      const reader = getRes.body.getReader();
      const chunks = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error(`GLB asset stream exceeded ${Math.round(maxBytes / (1024 * 1024))}MB size budget.`);
        }
        chunks.push(value);
      }
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const ch of chunks) {
        merged.set(ch, offset);
        offset += ch.byteLength;
      }
      arrayBuffer = merged.buffer;
    } else {
      arrayBuffer = await getRes.arrayBuffer();
      if (arrayBuffer.byteLength > maxBytes) {
        throw new Error(`GLB asset exceeded ${Math.round(maxBytes / (1024 * 1024))}MB size budget.`);
      }
    }

    const basePath = safe.slice(0, safe.lastIndexOf('/') + 1) || './';
    const scene = await this.parseGLTFBuffer(arrayBuffer, basePath, { maxBytes });
    this.gltfCache.set(safe, scene);
    return scene.clone(true);
  }

  async parseGLTFBuffer(arrayBuffer, basePath = './', { maxBytes = MAX_GLB_BYTES, cacheKey = null, trackResources = true } = {}) {
    if (!arrayBuffer || arrayBuffer.byteLength > maxBytes) {
      throw new Error(`GLB buffer exceeds ${Math.round(maxBytes / (1024 * 1024))}MB size budget.`);
    }
    const { GLTFLoader } = await import('three/addons/GLTFLoader.js');
    const loader = new GLTFLoader();
    const gltf = await loader.parseAsync(arrayBuffer, basePath);
    if (trackResources) {
      gltf.scene.traverse((obj) => {
        if (obj.geometry) this.tracker.trackGeometry(obj.geometry);
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach(m => {
            this.tracker.trackMaterial(m);
            if (m.map) this.tracker.trackTexture(m.map);
          });
        }
      });
    }
    if (cacheKey) this.gltfCache.set(cacheKey, gltf.scene);
    return gltf.scene;
  }
}
