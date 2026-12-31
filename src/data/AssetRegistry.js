/**
 * AssetRegistry — Procedural Atlas Builder, Shared Geometry Pool & Optional glTF/GLB Lazy Loader
 * Consolidates hundreds of individual booth textures into single WebGL Texture Atlases
 * and caches baked floor ambient occlusion + warm ceiling spotlight pools.
 */
import * as THREE from 'three';

export const ASSET_LICENSES = [
  { id: 'procedural-fascia-atlas', source: 'FairMapEngine Procedural Canvas2D', license: 'MIT / Original First-Party' },
  { id: 'procedural-bookshelf-atlas', source: 'FairMapEngine Procedural Canvas2D', license: 'MIT / Original First-Party' },
  { id: 'procedural-floor-lightmap', source: 'FairMapEngine Procedural Baked Lightmap + AO', license: 'MIT / Original First-Party' },
  { id: 'procedural-manuscript-gallery', source: 'FairMapEngine Procedural Canvas2D', license: 'MIT / Original First-Party' },
  { id: 'font-ibm-plex-sans-arabic', source: 'IBM Plex Sans Arabic (OFL-1.1)', license: 'SIL Open Font License 1.1' },
];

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
   * Builds ONE shared Fascia Signboard Texture Atlas for up to 2,048 booths!
   * Instead of N individual CanvasTextures (which breaks batching), all booth signs
   * are packed into a grid on a single 2048x2048 (or 4096x2048) texture, returning
   * per-booth UV [uOffset, vOffset, uScale, vScale] for a single custom-shader InstancedMesh!
   */
  buildFasciaAtlas(booths, maxTexSize = 2048) {
    const count = Math.max(1, booths.length);
    const cols = count > 256 ? 16 : 8;
    const rows = Math.max(1, Math.ceil(count / cols));
    const cellW = Math.floor(maxTexSize / cols);
    const cellH = Math.min(64, Math.max(24, Math.floor(maxTexSize / rows)));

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

      // White crisp fascia background + dark navy top architectural trim
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 1, y + 1, cellW - 2, cellH - 2);

      ctx.fillStyle = '#182433';
      ctx.fillRect(x, y, cellW, Math.max(3, Math.round(cellH * 0.14)));

      // Section-colored pill badge on left side with booth code
      const badgeW = Math.round(cellW * 0.30);
      const badgeH = Math.round(cellH * 0.64);
      const badgeX = x + Math.round(cellW * 0.04);
      const badgeY = y + Math.round(cellH * 0.24);
      ctx.fillStyle = b.color || '#1565d8';
      ctx.beginPath();
      ctx.roundRect(badgeX, badgeY, badgeW, badgeH, Math.max(3, Math.round(cellH * 0.12)));
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      const codeFontPx = Math.max(9, Math.round(cellH * 0.33));
      ctx.font = `700 ${codeFontPx}px "IBM Plex Sans Arabic", "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.code, badgeX + badgeW / 2, badgeY + badgeH / 2 + 1);

      // Publisher Arabic/English title
      ctx.fillStyle = '#14212e';
      const pubFontPx = Math.max(8, Math.round(cellH * 0.26));
      ctx.font = `600 ${pubFontPx}px "IBM Plex Sans Arabic", "Segoe UI", sans-serif`;
      ctx.textAlign = 'right';
      const title = (b.publisherAr || b.publisherEn || b.code);
      const clipped = title.length > 21 ? `${title.slice(0, 20)}…` : title;
      ctx.fillText(clipped, x + cellW - Math.round(cellW * 0.05), badgeY + badgeH / 2 + 1);

      // UV coordinates (Note: Canvas y=0 is top, WebGL v=1 is top when flipY=true)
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

  /**
   * Dark-navy book fair bookshelf texture matching reference screenshots 2 & 3
   * (deep charcoal/navy shelf casing with multi-tier colorful vertical book spines + warm shelf underlight).
   */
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
      // Warm LED strip glow at top of each shelf bay
      const grad = ctx.createLinearGradient(0, y, 0, y + 42);
      grad.addColorStop(0, 'rgba(255, 226, 175, 0.28)');
      grad.addColorStop(1, 'rgba(15, 22, 32, 0.1)');
      ctx.fillStyle = grad;
      ctx.fillRect(6, y, 244, 42);

      // Shelf plank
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

  /**
   * Illuminated historic manuscript / exhibition display panel texture (matching Screenshot 4 المعرض المصاحب).
   */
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

    // Simulated calligraphy header & manuscript lines
    ctx.fillStyle = '#4a3219';
    ctx.fillRect(28, 22, 72, 10);
    ctx.fillStyle = 'rgba(74, 50, 25, 0.55)';
    for (let y = 48; y < 130; y += 10) {
      ctx.fillRect(20, y, 88, 3);
    }
    // Book motif at bottom
    ctx.fillStyle = '#5c3d1e';
    ctx.fillRect(36, 142, 56, 26);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.tracker.trackTexture(tex);
    this.textures.set('manuscript', tex);
    return tex;
  }

  /**
   * Baked Hall Floor Texture with subtle tile grid, aisle carpet toning, contact AO under booths,
   * and warm circular overhead spotlight pools (matching Reference Screenshots 1 & 2!).
   */
  buildFloorTexture(data, isDark, resolutionScale = 1.0) {
    const { hall, mainAisles, zones } = data.venue;
    const pxPerMeter = Math.max(4, Math.min(12, Math.round(9 * resolutionScale)));
    const c = document.createElement('canvas');
    c.width = Math.min(2048, Math.round(hall.width * pxPerMeter));
    c.height = Math.min(2048, Math.round(hall.depth * pxPerMeter));
    const sx = c.width / hall.width;
    const sy = c.height / hall.depth;
    const ctx = c.getContext('2d');

    // Warm architectural stone/slate base
    ctx.fillStyle = isDark ? '#3a3d42' : '#eef1f4';
    ctx.fillRect(0, 0, c.width, c.height);

    // Subtle tile grid
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.032)' : 'rgba(20,33,46,0.042)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= hall.width; x += 4) {
      ctx.beginPath(); ctx.moveTo(x * sx, 0); ctx.lineTo(x * sx, c.height); ctx.stroke();
    }
    for (let y = 0; y <= hall.depth; y += 4) {
      ctx.beginPath(); ctx.moveTo(0, y * sy); ctx.lineTo(c.width, y * sy); ctx.stroke();
    }

    // Main aisle subtle toning
    ctx.strokeStyle = isDark ? 'rgba(255, 245, 225, 0.045)' : 'rgba(20, 33, 46, 0.045)';
    ctx.lineCap = 'round';
    for (const a of mainAisles) {
      ctx.lineWidth = a.width * ((sx + sy) * 0.5);
      ctx.beginPath();
      ctx.moveTo(a.x1 * sx, a.y1 * sy);
      ctx.lineTo(a.x2 * sx, a.y2 * sy);
      ctx.stroke();
    }

    // Baked Soft Ambient Occlusion shadows underneath every booth & zone footprint!
    ctx.fillStyle = isDark ? 'rgba(8, 12, 18, 0.44)' : 'rgba(15, 25, 36, 0.14)';
    for (const b of data.booths) {
      const pad = 0.38;
      ctx.fillRect((b.x - pad) * sx, (b.y - pad) * sy, (b.w + pad * 2) * sx, (b.d + pad * 2) * sy);
    }
    for (const z of zones) {
      const pad = 0.45;
      ctx.fillRect((z.x - pad) * sx, (z.y - pad) * sy, (z.w + pad * 2) * sx, (z.d + pad * 2) * sy);
    }

    // Baked Warm Overhead Ceiling Light Pools along main aisles & concourses (Reference Screenshot 1!)
    const stepX = 18;
    const stepY = 16;
    for (let gx = 16; gx <= hall.width - 14; gx += stepX) {
      for (let gy = 14; gy <= hall.depth - 10; gy += stepY) {
        const cx = gx * sx;
        const cy = gy * sy;
        const rad = 8.5 * ((sx + sy) * 0.5);
        const g = ctx.createRadialGradient(cx, cy, rad * 0.05, cx, cy, rad);
        if (isDark) {
          g.addColorStop(0, 'rgba(255, 224, 172, 0.34)');
          g.addColorStop(0.45, 'rgba(255, 210, 150, 0.13)');
          g.addColorStop(1, 'rgba(255, 210, 150, 0)');
        } else {
          g.addColorStop(0, 'rgba(255, 244, 218, 0.42)');
          g.addColorStop(0.5, 'rgba(255, 240, 210, 0.12)');
          g.addColorStop(1, 'rgba(255, 240, 210, 0)');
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
   * Extensible glTF / GLB loader hook with caching for external custom 3D models referenced in VenueSchema.
   */
  async loadGLTF(url) {
    if (this.gltfCache.has(url)) return this.gltfCache.get(url).clone(true);
    const { GLTFLoader } = await import('three/addons/GLTFLoader.js');
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    this.gltfCache.set(url, gltf.scene);
    return gltf.scene.clone(true);
  }
}
