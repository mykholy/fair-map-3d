/**
 * Nazzem Spatial Engine — Versioned Venue Data Schema (v3.0.0)
 * Backward-compatible with Fair Map 3D v1/v2 payloads while supporting multi-industry
 * indoor environments (exhibitions, shopping malls, hospitals, airports, universities,
 * museums, hotels, offices, convention centers, warehouses).
 */

export const VENUE_SCHEMA_VERSION = '3.0.0';

export const SUPPORTED_VENUE_TYPES = [
  'exhibition',
  'mall',
  'hospital',
  'airport',
  'university',
  'museum',
  'hotel',
  'office',
  'convention',
  'warehouse',
];

export const VENUE_TYPES = SUPPORTED_VENUE_TYPES;

export const BOOTH_TEMPLATES = {
  // Exhibition & Trade Fair templates (v2 compatible)
  small: { id: 'small', domain: 'exhibition', defaultW: 3, defaultD: 3, wallH: 2.65, shelves: 1, chairs: 1, tables: 0, plants: 0, lights: 2 },
  standard: { id: 'standard', domain: 'exhibition', defaultW: 3, defaultD: 3, wallH: 2.75, shelves: 2, chairs: 1, tables: 0, plants: 0, lights: 2 },
  medium: { id: 'medium', domain: 'exhibition', defaultW: 6, defaultD: 3, wallH: 2.85, shelves: 3, chairs: 2, tables: 1, plants: 1, lights: 3 },
  large: { id: 'large', domain: 'exhibition', defaultW: 6, defaultD: 6, wallH: 3.1, shelves: 4, chairs: 4, tables: 2, plants: 2, lights: 4 },
  corner: { id: 'corner', domain: 'exhibition', defaultW: 3, defaultD: 3, wallH: 2.8, shelves: 2, chairs: 1, tables: 1, plants: 1, lights: 2 },
  island: { id: 'island', domain: 'exhibition', defaultW: 6, defaultD: 6, wallH: 3.2, shelves: 2, chairs: 4, tables: 2, plants: 2, lights: 4 },
  'open-front': { id: 'open-front', domain: 'exhibition', defaultW: 6, defaultD: 3, wallH: 2.75, shelves: 2, chairs: 2, tables: 1, plants: 0, lights: 2 },
  premium: { id: 'premium', domain: 'exhibition', defaultW: 6, defaultD: 6, wallH: 3.4, shelves: 4, chairs: 4, tables: 2, plants: 3, lights: 4 },
  'custom-gallery': { id: 'custom-gallery', domain: 'museum', defaultW: 10, defaultD: 8, wallH: 3.5, shelves: 6, chairs: 2, tables: 1, plants: 2, lights: 6, darkGallery: true },
  sponsor: { id: 'sponsor', domain: 'exhibition', defaultW: 6, defaultD: 6, wallH: 3.6, shelves: 2, chairs: 4, tables: 2, plants: 3, lights: 4 },
  interactive: { id: 'interactive', domain: 'exhibition', defaultW: 6, defaultD: 4, wallH: 3.0, shelves: 1, chairs: 2, tables: 2, plants: 1, lights: 4 },

  // Multi-Industry Spatial Templates (v3: Mall, Hospital, Office, University, Airport)
  'retail-store': { id: 'retail-store', domain: 'mall', defaultW: 8, defaultD: 6, wallH: 3.4, shelves: 3, chairs: 1, tables: 1, plants: 1, lights: 4, glassFront: true },
  'anchor-store': { id: 'anchor-store', domain: 'mall', defaultW: 16, defaultD: 12, wallH: 3.8, shelves: 6, chairs: 4, tables: 2, plants: 3, lights: 6, glassFront: true },
  'kiosk-island': { id: 'kiosk-island', domain: 'mall', defaultW: 4, defaultD: 4, wallH: 2.4, shelves: 1, chairs: 2, tables: 1, plants: 1, lights: 2 },
  'clinic-room': { id: 'clinic-room', domain: 'hospital', defaultW: 6, defaultD: 5, wallH: 3.1, shelves: 1, chairs: 3, tables: 1, plants: 0, lights: 3 },
  'ward-suite': { id: 'ward-suite', domain: 'hospital', defaultW: 10, defaultD: 8, wallH: 3.2, shelves: 2, chairs: 4, tables: 2, plants: 1, lights: 4 },
  'office-pod': { id: 'office-pod', domain: 'office', defaultW: 5, defaultD: 4, wallH: 2.9, shelves: 1, chairs: 3, tables: 1, plants: 1, lights: 2, glassFront: true },
  'conference-room': { id: 'conference-room', domain: 'office', defaultW: 10, defaultD: 6, wallH: 3.2, shelves: 1, chairs: 6, tables: 2, plants: 2, lights: 4, glassFront: true },
  'dining-unit': { id: 'dining-unit', domain: 'mall', defaultW: 8, defaultD: 6, wallH: 3.2, shelves: 1, chairs: 6, tables: 3, plants: 2, lights: 4 },
};

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(?:0|1|0?\.\d+)\s*\))$/;

export function stripDangerousKeys(value) {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(stripDangerousKeys);
  const clean = {};
  for (const [k, v] of Object.entries(value)) {
    if (DANGEROUS_KEYS.has(k)) continue;
    clean[k] = stripDangerousKeys(v);
  }
  return clean;
}

export function sanitizeColor(value, fallback = '#6495c4') {
  const str = String(value || '').trim();
  return SAFE_COLOR_RE.test(str) ? str : fallback;
}

export function sanitizeUrl(value) {
  if (!value || typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|mailto:|tel:|\/|\.\/)/i.test(trimmed) && !/[\s"<>`]/.test(trimmed)) {
    return trimmed;
  }
  return '';
}

const SAFE_RASTER_DATA_URL_RE = /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;
const MAX_RASTER_DATA_URL_CHARS = 8 * 1024 * 1024;

export function sanitizeImageUrl(value) {
  if (!value || typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length <= MAX_RASTER_DATA_URL_CHARS && SAFE_RASTER_DATA_URL_RE.test(trimmed)) {
    return trimmed;
  }
  return sanitizeUrl(trimmed);
}

export function sanitizeId(value, fallback = '') {
  const str = String(value ?? '').trim();
  if (!str) return fallback;
  return str.replace(/[^\w\u0600-\u06FF.:-]+/g, '-').slice(0, 80) || fallback;
}

export const MAX_QR_ID_LENGTH = 64;

function hashDeterministicQrToken(input) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const s = String(input || '');
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (c + i);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return (h1.toString(36).padStart(7, '0') + h2.toString(36).padStart(7, '0')).slice(0, 12);
}

function sanitizeQrTokenRaw(value) {
  const str = String(value ?? '').trim();
  if (!str) return '';
  return str.replace(/[^\w\u0600-\u06FF.:-]+/g, '-');
}

export function reserveStoredQrId(usedQrIds, kind, entityId, existingQrId = '', ownerToken = '') {
  if (!usedQrIds) return;
  const rawExisting = sanitizeQrTokenRaw(existingQrId);
  if (!rawExisting || rawExisting.length > MAX_QR_ID_LENGTH) return;
  const ownerKey = ownerToken || `${kind}:${entityId}`;
  if (usedQrIds instanceof Map) {
    const upper = rawExisting.toUpperCase();
    if (!usedQrIds.has(upper)) usedQrIds.set(upper, ownerKey);
  } else if (typeof usedQrIds.add === 'function') {
    usedQrIds.add(rawExisting);
  }
}

/**
 * Allocates a permanent, collision-free QR identifier bounded strictly to `<= 64` chars
 * (well below the 80-char URL parameter sanitizer limit) and idempotent across repeated normalizations.
 */
export function allocatePermanentQrId(venueId, kind, entityId, existingQrId = '', usedQrIds = null, ownerToken = '') {
  const ownerKey = ownerToken || `${kind}:${entityId}`;
  const isTakenByOther = (token) => {
    if (!usedQrIds) return false;
    if (usedQrIds instanceof Map) {
      const curOwner = usedQrIds.get(token.toUpperCase());
      return curOwner !== undefined && curOwner !== ownerKey;
    }
    return usedQrIds.has(token) || usedQrIds.has(token.toUpperCase());
  };
  const claimToken = (token) => {
    if (!usedQrIds) return;
    if (usedQrIds instanceof Map) {
      usedQrIds.set(token.toUpperCase(), ownerKey);
    } else {
      usedQrIds.add(token);
    }
  };

  const rawExisting = sanitizeQrTokenRaw(existingQrId);
  if (rawExisting && rawExisting.length <= MAX_QR_ID_LENGTH && !isTakenByOther(rawExisting)) {
    claimToken(rawExisting);
    return rawExisting;
  }

  const rawDefault = sanitizeQrTokenRaw(`qr-${venueId || 'venue'}-${entityId || kind || 'item'}`);
  if (rawDefault && rawDefault.length <= MAX_QR_ID_LENGTH && !isTakenByOther(rawDefault)) {
    claimToken(rawDefault);
    return rawDefault;
  }

  const digest = hashDeterministicQrToken(`${venueId}:${kind}:${entityId}:${rawExisting}`);
  const prefixBase = (rawExisting || rawDefault || 'qr-item').slice(0, MAX_QR_ID_LENGTH - 1 - digest.length).replace(/[-:.]+$/, '') || 'qr';
  let cand = `${prefixBase}-${digest}`;
  let collisionIdx = 2;
  while (isTakenByOther(cand)) {
    const sfx = `-${collisionIdx++}`;
    const trimmed = prefixBase.slice(0, Math.max(2, MAX_QR_ID_LENGTH - 1 - digest.length - sfx.length)).replace(/[-:.]+$/, '') || 'qr';
    cand = `${trimmed}-${digest}${sfx}`;
  }
  claimToken(cand);
  return cand;
}

export function inferBoothTemplate(b, venueType = 'exhibition') {
  if (b.template && BOOTH_TEMPLATES[b.template]) return b.template;
  const openCount = (b.openSides || ['south']).length;
  const area = (b.w || 3) * (b.d || 3);
  if (venueType === 'mall') {
    if (openCount >= 4) return 'kiosk-island';
    return area >= 100 ? 'anchor-store' : 'retail-store';
  }
  if (venueType === 'hospital') {
    return area >= 55 ? 'ward-suite' : 'clinic-room';
  }
  if (venueType === 'office' || venueType === 'university') {
    return area >= 45 ? 'conference-room' : 'office-pod';
  }
  if (openCount >= 4) return 'island';
  if (area >= 36) return openCount >= 2 ? 'premium' : 'large';
  if (area >= 18) return openCount >= 2 ? 'open-front' : 'medium';
  if (openCount >= 2) return 'corner';
  return 'standard';
}

export function buildDefaultEntrances(x, y, w, d, openSides, explicitEntry, navNodeId) {
  const sides = Array.isArray(openSides) && openSides.length ? openSides : ['south'];
  return sides.map((side, i) => {
    let ex = +(x + w / 2).toFixed(2);
    let ey = +(y + d + 1.2).toFixed(2);
    if (side === 'north') { ex = +(x + w / 2).toFixed(2); ey = +(y - 1.2).toFixed(2); }
    else if (side === 'east') { ex = +(x + w + 1.2).toFixed(2); ey = +(y + d / 2).toFixed(2); }
    else if (side === 'west') { ex = +(x - 1.2).toFixed(2); ey = +(y + d / 2).toFixed(2); }
    if (i === 0 && Array.isArray(explicitEntry) && explicitEntry.length === 2 &&
        Number.isFinite(Number(explicitEntry[0])) && Number.isFinite(Number(explicitEntry[1]))) {
      const candX = Number(explicitEntry[0]);
      const candY = Number(explicitEntry[1]);
      const nearBox = candX >= x - 4.5 && candX <= x + w + 4.5 && candY >= y - 4.5 && candY <= y + d + 4.5;
      const matchesSide = (
        (side === 'north' && candY <= y + 0.6) ||
        (side === 'south' && candY >= y + d - 0.6) ||
        (side === 'west' && candX <= x + 0.6) ||
        (side === 'east' && candX >= x + w - 0.6)
      );
      if (nearBox && matchesSide) {
        ex = candX;
        ey = candY;
      }
    }
    return {
      id: `ent-${side}-${i + 1}`,
      x: ex,
      y: ey,
      side,
      accessible: true,
      primary: i === 0,
      navNodeId: i === 0 ? (navNodeId ? sanitizeId(navNodeId) : null) : null,
      generated: true,
    };
  });
}

function isGeneratedEntranceRecord(e) {
  if (!e || typeof e !== 'object') return true;
  if (e.authored === true) return false;
  return e.generated === true;
}

function normalizeEntrances(rawEntrances, x, y, w, d, openSides, explicitEntry, navNodeId) {
  if (Array.isArray(rawEntrances) && rawEntrances.length > 0) {
    const hasAuthored = rawEntrances.some(e => !isGeneratedEntranceRecord(e));
    if (hasAuthored) {
      return rawEntrances.map((e, i) => {
        const isGen = isGeneratedEntranceRecord(e);
        const out = {
          id: sanitizeId(e.id, `ent-${i + 1}`),
          x: Number.isFinite(Number(e.x)) ? Number(e.x) : +(x + w / 2).toFixed(2),
          y: Number.isFinite(Number(e.y)) ? Number(e.y) : +(y + d + 1.2).toFixed(2),
          side: ['north', 'south', 'east', 'west'].includes(e.side) ? e.side : 'south',
          accessible: e.accessible !== false,
          primary: i === 0 ? e.primary !== false : Boolean(e.primary),
          navNodeId: e.navNodeId ? sanitizeId(e.navNodeId) : null,
          ...(isGen ? { generated: true } : { authored: true }),
        };
        if (e.label) out.label = String(e.label);
        if (e.labelAr) out.labelAr = String(e.labelAr);
        if (e.labelEn) out.labelEn = String(e.labelEn);
        return out;
      });
    }
    // All previous entrances were explicitly marked generated: regenerate cleanly when geometry/openSides change!
  }
  return buildDefaultEntrances(x, y, w, d, openSides, explicitEntry, navNodeId);
}

const VALID_AVAILABILITY_VALUES = [
  'open',
  'available',
  'occupied',
  'busy',
  'restricted',
  'closed',
  'temporarily_closed',
  'reserved',
];

/**
 * Normalizes v1/v2 split payloads or unified v3 Nazzem payloads into an authoritative
 * v3.1 runtime dataset while preserving 100% of v2 properties (`booths`, `facilities`, `venue.zones`, `venue.gates`).
 */
export function normalizeVenueDataset(rawInput) {
  const raw = stripDangerousKeys(rawInput || {});
  const venueMeta = raw.venue || raw;
  const venueId = sanitizeId(venueMeta.id || venueMeta.slug, 'riyadh');
  const venueSlug = sanitizeId(venueMeta.slug || venueMeta.id, venueId);
  const venueType = SUPPORTED_VENUE_TYPES.includes(venueMeta.venueType) ? venueMeta.venueType : 'exhibition';
  const hall = {
    width: Math.max(20, Number(venueMeta.hall?.width || 150)),
    depth: Math.max(20, Number(venueMeta.hall?.depth || 104)),
    wallHeight: Math.max(3, Number(venueMeta.hall?.wallHeight || 7.5)),
    northAngleDeg: Number(venueMeta.hall?.northAngleDeg || 0),
    originX: Number(venueMeta.hall?.originX || 0),
    originY: Number(venueMeta.hall?.originY || 0),
  };
  const scaleMetersPerUnit = Number(raw.coordinateScale ?? venueMeta.coordinateScale ?? 1.0);
  const scaleCalibrated = (raw.scaleCalibrated === false || venueMeta.scaleCalibrated === false)
    ? false
    : (Number.isFinite(scaleMetersPerUnit) && scaleMetersPerUnit > 0);

  const buildings = Array.isArray(venueMeta.buildings) && venueMeta.buildings.length
    ? venueMeta.buildings.map((bld, idx) => ({
        id: sanitizeId(bld.id, `B${idx + 1}`),
        nameAr: String(bld.nameAr || 'المبنى الرئيسي'),
        nameEn: String(bld.nameEn || 'Main Building'),
      }))
    : [{ id: 'B1', nameAr: 'المبنى الرئيسي', nameEn: 'Main Building' }];

  const floors = Array.isArray(venueMeta.floors) && venueMeta.floors.length
    ? venueMeta.floors.map((fl, idx) => {
        const bg = fl.backgroundPlan;
        const bgHeight = bg ? Number(bg.height ?? bg.depth ?? hall.depth) : 0;
        return {
          ...fl,
          id: sanitizeId(fl.id, `F${idx + 1}`),
          buildingId: sanitizeId(fl.buildingId, buildings[0].id),
          level: Number(fl.level ?? idx),
          elevation: Number(fl.elevation ?? idx * 5.5),
          nameAr: String(fl.nameAr || `الطابق ${idx + 1}`),
          nameEn: String(fl.nameEn || `Floor ${idx + 1}`),
          backgroundPlan: bg ? {
            url: sanitizeImageUrl(bg.url),
            x: Number.isFinite(Number(bg.x)) ? Number(bg.x) : 0,
            y: Number.isFinite(Number(bg.y)) ? Number(bg.y) : 0,
            opacity: Number(bg.opacity ?? 0.45),
            width: Math.max(1, Number(bg.width || hall.width)),
            height: Math.max(1, bgHeight || hall.depth),
            depth: Math.max(1, Number(bg.depth ?? bg.height ?? hall.depth)),
            calibrated: bg.calibrated !== false,
          } : null,
        };
      })
    : [
        { id: 'F1', buildingId: buildings[0].id, level: 0, nameAr: 'الطابق الأرضي · القاعة الرئيسية', nameEn: 'Ground Floor · Main Hall', elevation: 0, backgroundPlan: null },
        { id: 'F2', buildingId: buildings[0].id, level: 1, nameAr: 'الميزانين · قاعات المؤتمرات', nameEn: 'Mezzanine · Conference Suites', elevation: 5.5, backgroundPlan: null },
      ];

  const validFloorIds = new Set(floors.map(f => f.id));
  const defaultFloorId = floors[0].id;
  const ensureFloor = (fid) => {
    if (!fid) return defaultFloorId;
    const clean = sanitizeId(fid);
    return (clean && validFloorIds.has(clean)) ? clean : defaultFloorId;
  };

  const sections = (venueMeta.sections || []).map((s, idx) => ({
    ...s,
    id: sanitizeId(s.id, `S${idx + 1}`),
    floorId: ensureFloor(s.floorId),
    buildingId: sanitizeId(s.buildingId, buildings[0].id),
    color: sanitizeColor(s.color, '#6495c4'),
    nameAr: String(s.nameAr || s.id || ''),
    nameEn: String(s.nameEn || s.id || ''),
    count: s.count ?? 0,
  }));
  const secMap = new Map(sections.map(s => [s.id, s]));

  const defaultUnitKind = venueType === 'mall'
    ? 'shop'
    : (venueType === 'hospital' ? 'clinic' : (venueType === 'office' ? 'office' : 'booth'));

  const usedQrIds = new Map();
  const rawUnits = raw.booths || raw.units || venueMeta.booths || venueMeta.units || [];
  const rawZones = venueMeta.zones || [];
  const rawGates = venueMeta.gates || [];
  const rawFacilities = raw.facilities || venueMeta.facilities || [];
  const rawGateIdSet = new Set(rawGates.map((g, idx) => sanitizeId(g.id, `gate-${idx + 1}`)));

  rawUnits.forEach((b, idx) => {
    const bId = sanitizeId(b.id || b.code, `U-${idx + 1}`);
    reserveStoredQrId(usedQrIds, 'booth', bId, b.qrId, `booth#${idx}:${bId}`);
  });
  rawZones.forEach((z, idx) => {
    const zId = sanitizeId(z.id, `zone-${idx + 1}`);
    reserveStoredQrId(usedQrIds, 'zone', zId, z.qrId, `zone#${idx}:${zId}`);
  });
  rawGates.forEach((g, idx) => {
    const gId = sanitizeId(g.id, `gate-${idx + 1}`);
    reserveStoredQrId(usedQrIds, 'gate', gId, g.qrId, `gate#${idx}:${gId}`);
  });
  rawFacilities.forEach((f, idx) => {
    const fId = sanitizeId(f.id, `fac-${idx + 1}`);
    if (f.type === 'gate' && rawGateIdSet.has(fId)) return;
    reserveStoredQrId(usedQrIds, 'facility', fId, f.qrId, `facility#${idx}:${fId}`);
  });

  const booths = rawUnits.map((b, idx) => {
    const id = sanitizeId(b.id || b.code, `U-${idx + 1}`);
    const code = String(b.code || id).trim();
    const w = Math.max(1, Number(b.w || 3));
    const d = Math.max(1, Number(b.d || 3));
    const x = Number(b.x || 0);
    const y = Number(b.y || 0);
    const floorId = ensureFloor(b.floorId);
    const template = inferBoothTemplate(b, venueType);
    const openSides = Array.isArray(b.openSides) && b.openSides.length ? b.openSides : ['south'];
    const entrances = normalizeEntrances(b.entrances, x, y, w, d, openSides, b.entry, b.navNodeId);
    const primaryEnt = entrances.find(e => e.primary) || entrances[0];
    const entry = [primaryEnt.x, primaryEnt.y];

    const nameAr = String(b.nameAr || b.publisherAr || b.tenantAr || code);
    const nameEn = String(b.nameEn || b.publisherEn || b.tenantEn || nameAr);
    const categoryAr = String(b.categoryAr || (venueType === 'mall' ? 'متجر' : (venueType === 'hospital' ? 'عيادة تخصصية' : 'دور النشر')));
    const categoryEn = String(b.categoryEn || (venueType === 'mall' ? 'Retail Store' : (venueType === 'hospital' ? 'Specialty Clinic' : 'Publishers')));
    const sectionId = sanitizeId(b.section, sections[0]?.id || 'A');

    return {
      ...b,
      id,
      qrId: allocatePermanentQrId(venueId, 'booth', id, b.qrId, usedQrIds, `booth#${idx}:${id}`),
      code,
      index: idx,
      entityType: b.entityType || defaultUnitKind,
      floorId,
      buildingId: sanitizeId(b.buildingId, buildings[0].id),
      section: sectionId,
      rotation: Number(b.rotation || 0),
      x,
      y,
      w,
      d,
      height: Number(b.height || BOOTH_TEMPLATES[template]?.wallH || 2.8),
      area: +(w * d).toFixed(1),
      polygon: Array.isArray(b.polygon) && b.polygon.length >= 3
        ? b.polygon.map(pt => [Number(pt[0]), Number(pt[1])])
        : null,
      template,
      openSides,
      entry,
      entrances,
      navNodeId: primaryEnt.navNodeId || (b.navNodeId ? sanitizeId(b.navNodeId) : null),
      sizeLabelAr: b.sizeLabelAr || `${w}×${d} م`,
      sizeLabelEn: b.sizeLabelEn || `${w}×${d} m`,
      exhibitorId: sanitizeId(b.exhibitorId, `ex-${id}`),
      nameAr,
      nameEn,
      publisherAr: String(b.publisherAr || nameAr),
      publisherEn: String(b.publisherEn || nameEn),
      category: sanitizeId(b.category || b.entityType || defaultUnitKind),
      categoryAr,
      categoryEn,
      countryAr: String(b.countryAr || ''),
      countryEn: String(b.countryEn || ''),
      descriptionAr: String(b.descriptionAr || ''),
      descriptionEn: String(b.descriptionEn || ''),
      logo: sanitizeImageUrl(b.logo),
      images: Array.isArray(b.images)
        ? b.images.map(img => ({
            url: sanitizeImageUrl(typeof img === 'string' ? img : img?.url),
            captionAr: String(img?.captionAr || ''),
            captionEn: String(img?.captionEn || ''),
          })).filter(img => img.url)
        : [],
      hoursAr: String(b.hoursAr || venueMeta.defaultHoursAr || '10:00 ص – 10:00 م'),
      hoursEn: String(b.hoursEn || venueMeta.defaultHoursEn || '10:00 AM – 10:00 PM'),
      website: sanitizeUrl(b.website),
      contact: {
        phone: String(b.contact?.phone || b.phone || ''),
        email: String(b.contact?.email || b.email || ''),
        whatsapp: String(b.contact?.whatsapp || ''),
      },
      accessibility: {
        wheelchair: b.accessibility?.wheelchair !== false,
        hearingLoop: Boolean(b.accessibility?.hearingLoop),
        braille: Boolean(b.accessibility?.braille),
        notesAr: String(b.accessibility?.notesAr || ''),
        notesEn: String(b.accessibility?.notesEn || ''),
      },
      tenant: {
        nameAr: String(b.tenant?.nameAr || nameAr),
        nameEn: String(b.tenant?.nameEn || nameEn),
        countryAr: String(b.tenant?.countryAr || b.countryAr || ''),
        countryEn: String(b.tenant?.countryEn || b.countryEn || ''),
        brand: String(b.tenant?.brand || ''),
        manager: String(b.tenant?.manager || ''),
        licenseCode: String(b.tenant?.licenseCode || ''),
      },
      availability: VALID_AVAILABILITY_VALUES.includes(b.availability)
        ? b.availability
        : 'open',
      customMetadata: b.customMetadata && typeof b.customMetadata === 'object' ? b.customMetadata : {},
      relatedIds: Array.isArray(b.relatedIds) ? b.relatedIds.map(r => sanitizeId(r)).filter(Boolean) : [],
      products: Array.isArray(b.products) ? b.products : [],
      services: Array.isArray(b.services) ? b.services : [],
      color: sanitizeColor(b.color || secMap.get(sectionId)?.color, '#6495c4'),
    };
  });

  // Refresh section counts & centroids accurately
  for (const s of sections) {
    const sb = booths.filter(b => b.section === s.id && b.floorId === s.floorId);
    s.count = sb.length;
    if (sb.length > 0 && (!s.center || s.autoCenter)) {
      const cx = sb.reduce((acc, b) => acc + b.x + b.w / 2, 0) / sb.length;
      const cy = sb.reduce((acc, b) => acc + b.y + b.d / 2, 0) / sb.length;
      s.center = [+cx.toFixed(1), +cy.toFixed(1)];
    } else if (!Array.isArray(s.center)) {
      s.center = [+(hall.width / 2).toFixed(1), +(hall.depth / 2).toFixed(1)];
    }
  }

  const zones = (venueMeta.zones || []).map((z, idx) => {
    const id = sanitizeId(z.id, `zone-${idx + 1}`);
    const x = Number(z.x || 0), y = Number(z.y || 0);
    const w = Math.max(1, Number(z.w || 6)), d = Math.max(1, Number(z.d || 6));
    const entrances = normalizeEntrances(z.entrances, x, y, w, d, z.openSides || ['south'], z.entry, z.navNodeId);
    return {
      ...z,
      id,
      qrId: allocatePermanentQrId(venueId, 'zone', id, z.qrId, usedQrIds, `zone#${idx}:${id}`),
      code: String(z.code || id.toUpperCase()),
      entityType: z.entityType || 'room',
      floorId: ensureFloor(z.floorId),
      buildingId: sanitizeId(z.buildingId, buildings[0].id),
      x,
      y,
      w,
      d,
      color: sanitizeColor(z.color, '#6495c4'),
      entrances,
      entry: [entrances[0].x, entrances[0].y],
      restricted: Boolean(z.restricted || z.type === 'admin' || z.type === 'operations'),
      vipOnly: Boolean(z.vipOnly || z.type === 'vip'),
      walkable: Boolean(z.walkable || z.type === 'cafe' || z.type === 'reading' || z.type === 'foodcourt'),
      descriptionAr: String(z.descriptionAr || z.noteAr || ''),
      descriptionEn: String(z.descriptionEn || z.noteEn || ''),
      hoursAr: String(z.hoursAr || venueMeta.defaultHoursAr || '10:00 ص – 10:00 م'),
      hoursEn: String(z.hoursEn || venueMeta.defaultHoursEn || '10:00 AM – 10:00 PM'),
      availability: VALID_AVAILABILITY_VALUES.includes(z.availability) ? z.availability : 'open',
    };
  });

  const gates = (venueMeta.gates || []).map((g, idx) => {
    const id = sanitizeId(g.id, `gate-${idx + 1}`);
    const gateKind = g.gateKind || (g.main ? 'main' : (g.emergency ? 'emergency' : 'secondary'));
    return {
      ...g,
      id,
      qrId: allocatePermanentQrId(venueId, 'gate', id, g.qrId, usedQrIds, `gate#${idx}:${id}`),
      code: String(g.code || `G${g.number || idx + 1}`),
      number: String(g.number || idx + 1),
      entityType: gateKind === 'emergency' ? 'exit' : 'entrance',
      floorId: ensureFloor(g.floorId),
      buildingId: sanitizeId(g.buildingId, buildings[0].id),
      x: Number(g.x || 0),
      y: Number(g.y || 0),
      gateKind,
      accessible: g.accessible !== false,
    };
  });
  const gateQrById = new Map(gates.map(g => [g.id, g.qrId]));

  const facilities = (raw.facilities || venueMeta.facilities || []).map((f, idx) => {
    const id = sanitizeId(f.id, `fac-${idx + 1}`);
    const mirroredGateQr = (f.type === 'gate' || !f.qrId || f.qrId === gateQrById.get(id)) ? gateQrById.get(id) : null;
    const qrId = mirroredGateQr || allocatePermanentQrId(venueId, 'facility', id, f.qrId, usedQrIds, `facility#${idx}:${id}`);
    return {
      ...f,
      id,
      qrId,
      code: String(f.code || id.toUpperCase()),
      entityType: f.type === 'gate' ? 'entrance' : 'facility',
      floorId: ensureFloor(f.floorId),
      buildingId: sanitizeId(f.buildingId, buildings[0].id),
      x: Number(f.x || 0),
      y: Number(f.y || 0),
      restricted: Boolean(f.restricted || (f.noteEn && /VIP|Staff/i.test(f.noteEn))),
      accessible: f.accessible !== false,
      descriptionAr: String(f.descriptionAr || f.noteAr || ''),
      descriptionEn: String(f.descriptionEn || f.noteEn || ''),
      hoursAr: String(f.hoursAr || venueMeta.defaultHoursAr || 'طوال ساعات العمل'),
      hoursEn: String(f.hoursEn || venueMeta.defaultHoursEn || 'All Operating Hours'),
      availability: VALID_AVAILABILITY_VALUES.includes(f.availability) ? f.availability : 'open',
    };
  });

  // Ensure every gate also resolves cleanly as a selectable facility/entrance if not duplicated
  const facIds = new Set(facilities.map(f => f.id));
  for (const g of gates) {
    if (!facIds.has(g.id)) {
      facilities.push({
        id: g.id,
        qrId: g.qrId,
        code: g.code,
        type: 'gate',
        entityType: g.entityType,
        floorId: g.floorId,
        buildingId: g.buildingId,
        nameAr: g.nameAr,
        nameEn: g.nameEn,
        shortAr: g.shortAr || g.nameAr,
        shortEn: g.shortEn || g.nameEn,
        x: g.x,
        y: g.y,
        entry: g.entry || [g.x, g.y],
        navNodeId: g.navNodeId || null,
        accessible: g.accessible !== false,
        restricted: false,
        availability: 'open',
      });
      facIds.add(g.id);
    }
  }

  const walls = Array.isArray(venueMeta.walls)
    ? venueMeta.walls.map((w, idx) => ({
        id: sanitizeId(w.id, `wall-${idx + 1}`),
        floorId: ensureFloor(w.floorId),
        x1: Number(w.x1 || 0),
        y1: Number(w.y1 || 0),
        x2: Number(w.x2 || 0),
        y2: Number(w.y2 || 0),
        thickness: Math.max(0.1, Number(w.thickness || 0.25)),
        height: Math.max(1.5, Number(w.height || 3.2)),
        color: sanitizeColor(w.color, '#334155'),
      }))
    : [];

  const walkableAreas = Array.isArray(venueMeta.walkableAreas)
    ? venueMeta.walkableAreas.map((wa, idx) => ({
        id: sanitizeId(wa.id, `walk-${idx + 1}`),
        floorId: ensureFloor(wa.floorId),
        x: Number(wa.x || 0),
        y: Number(wa.y || 0),
        w: Math.max(1, Number(wa.w || 4)),
        d: Math.max(1, Number(wa.d || 4)),
        polygon: Array.isArray(wa.polygon) ? wa.polygon : null,
      }))
    : [];

  const restrictedAreas = (venueMeta.restrictedAreas || zones
    .filter(z => z.restricted)
    .map(z => ({
      id: `ra-${z.id}`,
      floorId: z.floorId,
      x: z.x,
      y: z.y,
      w: z.w,
      d: z.d,
      reasonAr: z.noteAr || 'منطقة مقيدة للمصرح لهم',
      reasonEn: z.noteEn || 'Restricted authorized area',
    }))).map((ra, idx) => ({
      ...ra,
      id: sanitizeId(ra.id, `ra-${idx + 1}`),
      floorId: ensureFloor(ra.floorId),
    }));

  const navgraph = raw.navgraph || venueMeta.navgraph || { nodes: [], edges: [] };
  const normalizedNodes = (navgraph.nodes || []).map((n, idx) => ({
    ...n,
    id: sanitizeId(n.id, `N_${idx + 1}`),
    x: Number(n.x || 0),
    y: Number(n.y || 0),
    floorId: ensureFloor(n.floorId),
    accessible: n.accessible !== false,
  }));

  const normalizedEdges = (navgraph.edges || []).map((e, idx) => {
    const rawTr = e.transitionType || (['elevator', 'stairs', 'escalator', 'ramp'].includes(e.type) ? e.type : null);
    const tr = ['elevator', 'stairs', 'escalator', 'ramp'].includes(rawTr) ? rawTr : null;
    const defaultAcc = tr === 'stairs' || tr === 'escalator' ? false : (e.accessible !== false);
    return {
      ...e,
      id: sanitizeId(e.id, `E_${idx + 1}`),
      from: sanitizeId(e.from),
      to: sanitizeId(e.to),
      dist: Math.max(0.05, Number(e.dist ?? e.weight ?? 1)),
      aisleWidth: Number(e.aisleWidth || 4.0),
      floorId: ensureFloor(e.floorId),
      accessible: Boolean(defaultAcc && e.accessible !== false),
      restricted: Boolean(e.restricted),
      closed: Boolean(e.closed),
      oneWay: Boolean(e.oneWay),
      direction: e.direction === 'reverse' ? 'reverse' : 'forward',
      transitionType: tr,
      corridorNameAr: String(e.corridorNameAr || ''),
      corridorNameEn: String(e.corridorNameEn || ''),
    };
  });

  const defaultGate = gates.find(g => g.main && !g.emergency) || gates.find(g => !g.emergency) || facilities[0];
  const defaultOriginId = sanitizeId(venueMeta.defaultOriginId, defaultGate?.id || 'gate-1');

  const books = Array.isArray(raw.books) ? raw.books : (Array.isArray(venueMeta.books) ? venueMeta.books : null);
  const announcements = Array.isArray(venueMeta.announcements)
    ? venueMeta.announcements.map((a, idx) => ({
        id: sanitizeId(a.id, `ann-${idx + 1}`),
        severity: ['info', 'warning', 'event'].includes(a.severity) ? a.severity : 'info',
        textAr: String(a.textAr || ''),
        textEn: String(a.textEn || ''),
        targetId: a.targetId ? sanitizeId(a.targetId) : null,
      })).filter(a => a.textAr || a.textEn)
    : [];

  // Unified entity directory across all selectable POIs
  const entities = [
    ...booths.map(b => ({ kind: 'booth', entityType: b.entityType, id: b.id, qrId: b.qrId, code: b.code, floorId: b.floorId, item: b })),
    ...facilities.map(f => ({ kind: 'facility', entityType: f.entityType, id: f.id, qrId: f.qrId, code: f.code, floorId: f.floorId, item: f })),
    ...zones.map(z => ({ kind: 'zone', entityType: z.entityType, id: z.id, qrId: z.qrId, code: z.code, floorId: z.floorId, item: z })),
  ];

  const resolvedRevision = Math.max(
    1,
    Number.isFinite(Number(raw.revision)) ? Number(raw.revision) : 1,
    Number.isFinite(Number(venueMeta.revision)) ? Number(venueMeta.revision) : 1
  );

  return {
    schemaVersion: VENUE_SCHEMA_VERSION,
    coordinateScale: scaleMetersPerUnit,
    revision: resolvedRevision,
    venue: {
      ...venueMeta,
      id: venueId,
      slug: venueSlug,
      venueType,
      revision: resolvedRevision,
      scaleCalibrated,
      nameAr: String(venueMeta.nameAr || 'معرض الرياض الدولي للكتاب'),
      nameEn: String(venueMeta.nameEn || 'Riyadh International Book Fair'),
      subtitleAr: String(venueMeta.subtitleAr || 'الخريطة المكانية الذكية · نظّم'),
      subtitleEn: String(venueMeta.subtitleEn || 'Nazzem Spatial Interactive Map'),
      defaultOriginId,
      hall,
      buildings,
      floors,
      sections,
      zones,
      gates,
      walls,
      walkableAreas,
      restrictedAreas,
      announcements,
      mainAisles: venueMeta.mainAisles || [],
      routingRules: {
        defaultWalkingSpeedMpm: Number(venueMeta.routingRules?.defaultWalkingSpeedMpm || 78),
        accessibleWalkingSpeedMpm: Number(venueMeta.routingRules?.accessibleWalkingSpeedMpm || 54),
        preferWideCorridors: venueMeta.routingRules?.preferWideCorridors !== false,
        autoRouteOnSelect: venueMeta.routingRules?.autoRouteOnSelect !== false,
      },
      lighting: venueMeta.lighting || {
        warmSpotlights: true,
        ambientIntensityLight: 0.90,
        ambientIntensityDark: 0.48,
        sunIntensityLight: 1.06,
        sunIntensityDark: 0.64,
      },
      branding: {
        primaryColor: sanitizeColor(venueMeta.branding?.primaryColor, '#1565d8'),
        destinationColor: sanitizeColor(venueMeta.branding?.destinationColor, '#ff5a1f'),
        entranceColor: sanitizeColor(venueMeta.branding?.entranceColor, '#0b7a43'),
        accessibleColor: sanitizeColor(venueMeta.branding?.accessibleColor, '#0d9488'),
        logoUrl: sanitizeImageUrl(venueMeta.branding?.logoUrl),
        brandBadgeAr: String(venueMeta.branding?.brandBadgeAr || 'نظّم Spatial'),
        brandBadgeEn: String(venueMeta.branding?.brandBadgeEn || 'Nazzem Spatial'),
        hidePoweredBy: Boolean(venueMeta.branding?.hidePoweredBy),
      },
    },
    booths,
    facilities,
    entities,
    navgraph: {
      nodes: normalizedNodes,
      edges: normalizedEdges,
    },
    books,
  };
}

function isSimpleValidPolygon(poly) {
  if (!Array.isArray(poly) || poly.length < 3) return false;
  let area2 = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    if (!Number.isFinite(x1) || !Number.isFinite(y1)) return false;
    area2 += x1 * y2 - x2 * y1;
  }
  return Math.abs(area2) > 0.2;
}

function segmentCrossesBox(x1, y1, x2, y2, minX, minY, maxX, maxY) {
  if ((x1 < minX && x2 < minX) || (x1 > maxX && x2 > maxX) || (y1 < minY && y2 < minY) || (y1 > maxY && y2 > maxY)) {
    return false;
  }
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-8) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  return (
    clip(-dx, x1 - minX) &&
    clip(dx, maxX - x1) &&
    clip(-dy, y1 - minY) &&
    clip(dy, maxY - y1) &&
    t0 <= t1
  );
}

/**
 * Comprehensive Spatial & Topological Validator (Phase 5, Phase 9 & CI QA)
 */
export function validateVenueDataset(dataset, options = {}) {
  const overlaps = [];
  const outOfBounds = [];
  const invalidPolygons = [];
  const missingEntrances = [];
  const duplicateIds = [];
  const disconnectedNodes = [];
  const unreachableDestinations = [];
  const invalidFloorConnections = [];
  const edgesCrossingObstacles = [];
  const warnings = [];

  const missingScaleCalibration = (
    !Number.isFinite(dataset.coordinateScale) ||
    dataset.coordinateScale <= 0 ||
    dataset.venue?.scaleCalibrated === false
  );
  if (missingScaleCalibration) warnings.push('Missing or uncalibrated coordinateScale.');

  const { width, depth } = dataset.venue.hall;
  const floorSet = new Set((dataset.venue.floors || []).map(f => f.id));

  // 1. Duplicate IDs & codes check
  const seenIds = new Set();
  const seenCodesByFloor = new Set();
  for (const b of dataset.booths) {
    if (seenIds.has(b.id)) duplicateIds.push(b.id);
    seenIds.add(b.id);
    const floorCode = `${b.floorId}:${String(b.code).toUpperCase()}`;
    if (seenCodesByFloor.has(floorCode)) duplicateIds.push(b.code);
    seenCodesByFloor.add(floorCode);

    if (!Array.isArray(b.entrances) || b.entrances.length === 0) {
      missingEntrances.push(b.id);
    }
    if (b.polygon && !isSimpleValidPolygon(b.polygon)) {
      invalidPolygons.push(b.id);
    }
  }
  for (const f of dataset.facilities) {
    if (seenIds.has(f.id)) duplicateIds.push(f.id);
    seenIds.add(f.id);
  }

  // 2. Out-of-bounds & AABB overlap check
  const booths = dataset.booths;
  const boothsByFloor = new Map();
  for (let i = 0; i < booths.length; i++) {
    const a = booths[i];
    const bf = a.floorId || 'F1';
    if (!boothsByFloor.has(bf)) boothsByFloor.set(bf, []);
    boothsByFloor.get(bf).push(a);

    if (a.x < 0 || a.y < 0 || a.x + a.w > width || a.y + a.d > depth) {
      outOfBounds.push({ id: a.id, x: a.x, y: a.y, w: a.w, d: a.d });
    }
    for (let j = i + 1; j < booths.length; j++) {
      const b = booths[j];
      if (a.floorId !== b.floorId) continue;
      const hit = a.x + 0.02 < b.x + b.w && a.x + a.w - 0.02 > b.x && a.y + 0.02 < b.y + b.d && a.y + a.d - 0.02 > b.y;
      if (hit) overlaps.push({ a: a.id, b: b.id });
    }
  }

  // 3. Directed & cross-floor navigation graph topology + wall & booth obstacle-crossing check
  const nodeMap = new Map(dataset.navgraph.nodes.map(n => [n.id, n]));
  const adj = new Map();
  for (const n of dataset.navgraph.nodes) adj.set(n.id, []);

  const wallsByFloor = new Map();
  for (const w of (dataset.venue?.walls || [])) {
    const f = w.floorId || 'F1';
    if (!wallsByFloor.has(f)) wallsByFloor.set(f, []);
    const pad = (w.thickness || 0.25) * 0.5;
    wallsByFloor.get(f).push({
      id: w.id,
      minX: Math.min(w.x1, w.x2) - pad,
      minY: Math.min(w.y1, w.y2) - pad,
      maxX: Math.max(w.x1, w.x2) + pad,
      maxY: Math.max(w.y1, w.y2) + pad,
    });
  }

  for (const e of dataset.navgraph.edges) {
    const na = nodeMap.get(e.from);
    const nb = nodeMap.get(e.to);
    if (!na || !nb) {
      invalidFloorConnections.push({ edgeId: e.id, reason: 'missing_endpoint_node' });
      continue;
    }
    if (!floorSet.has(na.floorId) || !floorSet.has(nb.floorId)) {
      invalidFloorConnections.push({ edgeId: e.id, reason: 'unknown_floor' });
    }
    if (na.floorId !== nb.floorId && !e.transitionType) {
      invalidFloorConnections.push({ edgeId: e.id, reason: 'cross_floor_missing_transition_type' });
    }
    let crossesObstacle = false;
    if (na.floorId === nb.floorId && !e.transitionType) {
      for (const wBox of (wallsByFloor.get(na.floorId) || [])) {
        if (segmentCrossesBox(na.x, na.y, nb.x, nb.y, wBox.minX, wBox.minY, wBox.maxX, wBox.maxY)) {
          edgesCrossingObstacles.push({ edgeId: e.id, obstacleId: wBox.id, obstacleKind: 'wall' });
          crossesObstacle = true;
          break;
        }
      }
      if (!crossesObstacle) {
        for (const b of (boothsByFloor.get(na.floorId) || [])) {
          const boundToEndpoint = (
            b.navNodeId === e.from ||
            b.navNodeId === e.to ||
            (Array.isArray(b.entrances) && b.entrances.some(ent => ent.navNodeId === e.from || ent.navNodeId === e.to))
          );
          if (boundToEndpoint) continue;
          const minX = b.x + 0.15;
          const minY = b.y + 0.15;
          const maxX = b.x + b.w - 0.15;
          const maxY = b.y + b.d - 0.15;
          if (maxX > minX && maxY > minY && segmentCrossesBox(na.x, na.y, nb.x, nb.y, minX, minY, maxX, maxY)) {
            edgesCrossingObstacles.push({ edgeId: e.id, obstacleId: b.id, obstacleKind: 'booth' });
            crossesObstacle = true;
            break;
          }
        }
      }
    }
    if (e.closed || crossesObstacle) continue;
    if (e.oneWay) {
      if (e.direction === 'reverse') adj.get(e.to)?.push(e.from);
      else adj.get(e.from)?.push(e.to);
    } else {
      adj.get(e.from)?.push(e.to);
      adj.get(e.to)?.push(e.from);
    }
  }

  const visited = new Set();
  if (dataset.navgraph.nodes.length > 0) {
    const safeScale = (Number.isFinite(dataset.coordinateScale) && dataset.coordinateScale > 0) ? dataset.coordinateScale : 1.0;

    // Seed reachability from defaultOrigin AND every non-emergency public entrance gate so multi-gate divided wings validate cleanly (R3 #5)
    const resolveSeedNodeId = (seedItem) => {
      if (!seedItem) return null;
      if (seedItem.navNodeId && nodeMap.has(seedItem.navNodeId)) return seedItem.navNodeId;
      const sx = Number(seedItem.entry?.[0] ?? seedItem.x);
      const sy = Number(seedItem.entry?.[1] ?? seedItem.y);
      const sFl = seedItem.floorId || 'F1';
      let bestId = null, bestD = Infinity;
      for (const n of dataset.navgraph.nodes) {
        if ((n.floorId || 'F1') !== sFl) continue;
        const d = Math.hypot(n.x - sx, n.y - sy);
        if (d < bestD) { bestD = d; bestId = n.id; }
      }
      return bestId;
    };

    const queue = [];
    const addSeedNode = (nid) => {
      if (nid && nodeMap.has(nid) && !visited.has(nid)) {
        visited.add(nid);
        queue.push(nid);
      }
    };

    const defaultOrigin = dataset.facilities.find(f => f.id === dataset.venue.defaultOriginId) || dataset.facilities[0];
    addSeedNode(resolveSeedNodeId(defaultOrigin));
    for (const g of (dataset.venue?.gates || [])) {
      if (g.emergency) continue;
      addSeedNode(resolveSeedNodeId(g));
    }
    for (const f of (dataset.facilities || [])) {
      if (f.type !== 'gate' || f.emergency) continue;
      addSeedNode(resolveSeedNodeId(f));
    }
    if (queue.length === 0) {
      addSeedNode(dataset.navgraph.nodes[0].id);
    }

    while (queue.length > 0) {
      const cur = queue.shift();
      for (const nxt of (adj.get(cur) || [])) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    for (const n of dataset.navgraph.nodes) {
      if (!visited.has(n.id)) disconnectedNodes.push(n.id);
    }

    const floorEdgesMap = new Map();
    for (const e of dataset.navgraph.edges) {
      if (e.transitionType) continue;
      const nA = nodeMap.get(e.from);
      const nB = nodeMap.get(e.to);
      if (!nA || !nB || nA.floorId !== nB.floorId) continue;
      const fl = nA.floorId || 'F1';
      if (!floorEdgesMap.has(fl)) floorEdgesMap.set(fl, []);
      floorEdgesMap.get(fl).push({ ...e, nA, nB });
    }

    const segmentBlockedForConnector = (x1, y1, x2, y2, floorId, excludeBoothId) => {
      if (Math.hypot(x2 - x1, y2 - y1) * safeScale <= 0.02) return false;
      const fl = floorId || 'F1';
      for (const wBox of (wallsByFloor.get(fl) || [])) {
        if (segmentCrossesBox(x1, y1, x2, y2, wBox.minX, wBox.minY, wBox.maxX, wBox.maxY)) {
          return true;
        }
      }
      for (const ob of (boothsByFloor.get(fl) || [])) {
        if (ob.id === excludeBoothId) continue;
        const inset = 0.02 / safeScale;
        const minX = ob.x + inset;
        const minY = ob.y + inset;
        const maxX = ob.x + ob.w - inset;
        const maxY = ob.y + ob.d - inset;
        if (maxX > minX && maxY > minY && segmentCrossesBox(x1, y1, x2, y2, minX, minY, maxX, maxY)) {
          return true;
        }
      }
      // Enforce closed / one-way / restricted corridor edges along connector span (node -> doorway)
      const fEdges = floorEdgesMap.get(fl) || [];
      const sdx = x2 - x1, sdy = y2 - y1;
      const segLen = Math.hypot(sdx, sdy);
      const minOv = 0.25 / safeScale;
      const degenEps = 1e-5 / safeScale;
      if (segLen > degenEps && fEdges.length > 0) {
        const edgeAllows = (ge, cosT) => {
          if (ge.closed || ge.restricted) return false;
          if (ge.oneWay) {
            if (ge.direction === 'reverse' && cosT > 0) return false;
            if (ge.direction !== 'reverse' && cosT < 0) return false;
          }
          return true;
        };
        const overlapOnSeg = (ge) => {
          const edx = ge.nB.x - ge.nA.x, edy = ge.nB.y - ge.nA.y;
          const eLen = Math.hypot(edx, edy);
          if (eLen <= degenEps) return null;
          const effMinOv = Math.min(minOv, eLen * 0.45, segLen * 0.45);
          const eux = edx / eLen, euy = edy / eLen;
          const cosT = (sdx * eux + sdy * euy) / segLen;
          if (Math.abs(cosT) < 0.85) return null;
          const halfW = Math.min(1.5 / safeScale, Math.max(0.6 / safeScale, (ge.aisleWidth || 4) * 0.3));
          if (Math.abs((x1 - ge.nA.x) * euy - (y1 - ge.nA.y) * eux) > halfW) return null;
          if (Math.abs((x2 - ge.nA.x) * euy - (y2 - ge.nA.y) * eux) > halfW) return null;
          const sux = sdx / segLen, suy = sdy / segLen;
          const sA = (ge.nA.x - x1) * sux + (ge.nA.y - y1) * suy;
          const sB = (ge.nB.x - x1) * sux + (ge.nB.y - y1) * suy;
          const spanStart = Math.max(0, Math.min(sA, sB));
          const spanEnd = Math.min(segLen, Math.max(sA, sB));
          if (spanEnd - spanStart <= effMinOv) return null;
          return { cosT, spanStart, spanEnd };
        };
        const eps = Math.max(1e-4, 0.02 / safeScale);
        for (let i = 0; i < fEdges.length; i++) {
          const ge = fEdges[i];
          if (!ge.closed && !ge.oneWay && !ge.restricted) continue;
          const ov = overlapOnSeg(ge);
          if (!ov || edgeAllows(ge, ov.cosT)) continue;
          const spans = [];
          for (let j = 0; j < fEdges.length; j++) {
            if (j === i) continue;
            const sOv = overlapOnSeg(fEdges[j]);
            if (sOv && edgeAllows(fEdges[j], sOv.cosT)) spans.push([sOv.spanStart, sOv.spanEnd]);
          }
          const sorted = spans
            .map(([a, b]) => [Math.max(ov.spanStart, a), Math.min(ov.spanEnd, b)])
            .filter(([a, b]) => b > a)
            .sort((u, v) => u[0] - v[0]);
          let covered = sorted.length > 0 && sorted[0][0] <= ov.spanStart + eps ? sorted[0][1] : -1;
          for (let k = 1; covered >= 0 && k < sorted.length; k++) {
            if (sorted[k][0] > covered + eps) { covered = -1; break; }
            if (sorted[k][1] > covered) covered = sorted[k][1];
          }
          if (covered < ov.spanEnd - eps) return true;
        }
      }
      return false;
    };

    const projectBoothEntranceEndpoint = (b, aisleNode, chosenDoor) => {
      const open = chosenDoor?.side ? [chosenDoor.side] : (b.openSides || ['south']);
      const padX = Math.min(0.4 / safeScale, (b.w || 1) * 0.25);
      const padY = Math.min(0.4 / safeScale, (b.d || 1) * 0.25);
      const out = 0.22 / safeScale;
      let ex = Math.max(b.x + padX, Math.min(b.x + b.w - padX, chosenDoor?.x ?? aisleNode.x));
      let ey = Math.max(b.y + padY, Math.min(b.y + b.d - padY, chosenDoor?.y ?? aisleNode.y));
      if (open.includes('south')) ey = +(b.y + b.d + out).toFixed(2);
      else if (open.includes('north')) ey = +(b.y - out).toFixed(2);
      else if (open.includes('east')) ex = +(b.x + b.w + out).toFixed(2);
      else if (open.includes('west')) ex = +(b.x - out).toFixed(2);
      return [ex, ey];
    };

    const connectorReachableFromNode = (nodeX, nodeY, doorX, doorY, floorId, boothId) => {
      const distMeters = Math.hypot(doorX - nodeX, doorY - nodeY) * safeScale;
      if (distMeters <= 0.3) return true;
      if (distMeters > 28) return false;
      if (!segmentBlockedForConnector(nodeX, nodeY, doorX, doorY, floorId, boothId)) {
        return true;
      }
      // Orthogonal L-jog 1: (nodeX, nodeY) -> (doorX, nodeY) -> (doorX, doorY)
      if (!segmentBlockedForConnector(nodeX, nodeY, doorX, nodeY, floorId, boothId) &&
          !segmentBlockedForConnector(doorX, nodeY, doorX, doorY, floorId, boothId)) {
        return true;
      }
      // Orthogonal L-jog 2: (nodeX, nodeY) -> (nodeX, doorY) -> (doorX, doorY)
      if (!segmentBlockedForConnector(nodeX, nodeY, nodeX, doorY, floorId, boothId) &&
          !segmentBlockedForConnector(nodeX, doorY, doorX, doorY, floorId, boothId)) {
        return true;
      }
      return false;
    };

    const findClosestReachable = (b, ent, floorId) => {
      let bestReachable = null, bestReachableD = Infinity;
      let bestAny = null, bestAnyD = Infinity;
      for (const n of dataset.navgraph.nodes) {
        if (n.floorId !== floorId) continue;
        const dist = Math.hypot(n.x - ent.x, n.y - ent.y);
        if (dist < bestAnyD) { bestAnyD = dist; bestAny = n; }
        if (dist < bestReachableD && visited.has(n.id)) {
          const [px, py] = projectBoothEntranceEndpoint(b, n, ent);
          if (connectorReachableFromNode(n.x, n.y, px, py, floorId, b.id)) {
            bestReachableD = dist;
            bestReachable = n;
          }
        }
      }
      return (bestReachable || bestAny)?.id || null;
    };

    for (const b of dataset.booths) {
      const entList = Array.isArray(b.entrances) && b.entrances.length > 0
        ? b.entrances
        : [{ x: b.entry?.[0] ?? b.x, y: b.entry?.[1] ?? b.y, side: (b.openSides || ['south'])[0], navNodeId: b.navNodeId }];
      let hasReachableDoor = false;
      for (const ent of entList) {
        const nid = (ent.navNodeId && nodeMap.has(ent.navNodeId))
          ? ent.navNodeId
          : ((b.navNodeId && nodeMap.has(b.navNodeId)) ? b.navNodeId : findClosestReachable(b, ent, b.floorId));
        const nObj = nid ? nodeMap.get(nid) : null;
        if (nObj && visited.has(nid)) {
          const [projX, projY] = projectBoothEntranceEndpoint(b, nObj, ent);
          if (connectorReachableFromNode(nObj.x, nObj.y, projX, projY, b.floorId, b.id)) {
            hasReachableDoor = true;
            break;
          }
        }
      }
      if (!hasReachableDoor) {
        unreachableDestinations.push(b.id);
      }
    }
  } else {
    warnings.push('Navigation graph has zero nodes.');
  }

  const blockOnObstacleEdges = options.allowObstacleEdges !== true;
  const blockOnUnreachable = options.allowUnreachableDestinations !== true;
  const valid = (
    overlaps.length === 0 &&
    outOfBounds.length === 0 &&
    invalidPolygons.length === 0 &&
    missingEntrances.length === 0 &&
    duplicateIds.length === 0 &&
    disconnectedNodes.length === 0 &&
    (!blockOnUnreachable || unreachableDestinations.length === 0) &&
    invalidFloorConnections.length === 0 &&
    (!blockOnObstacleEdges || edgesCrossingObstacles.length === 0) &&
    !missingScaleCalibration
  );

  return {
    valid,
    overlaps,
    outOfBounds,
    invalidPolygons,
    missingEntrances,
    duplicateIds,
    disconnectedNodes,
    unreachableDestinations,
    invalidFloorConnections,
    edgesCrossingObstacles,
    missingScaleCalibration,
    warnings,
  };
}
