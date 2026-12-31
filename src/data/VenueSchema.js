/**
 * Versioned Venue Data Schema (v2.0) & Backwards-Compatible v1 Adapter
 * Designed for standalone JSON, Map Studio authoring, and Nazzem / Laravel API integration.
 */

export const VENUE_SCHEMA_VERSION = '2.0.0';

export const BOOTH_TEMPLATES = {
  small: { id: 'small', defaultW: 3, defaultD: 3, wallH: 2.65, shelves: 1, chairs: 1, tables: 0, plants: 0, lights: 2 },
  standard: { id: 'standard', defaultW: 3, defaultD: 3, wallH: 2.75, shelves: 2, chairs: 1, tables: 0, plants: 0, lights: 2 },
  medium: { id: 'medium', defaultW: 6, defaultD: 3, wallH: 2.85, shelves: 3, chairs: 2, tables: 1, plants: 1, lights: 3 },
  large: { id: 'large', defaultW: 6, defaultD: 6, wallH: 3.1, shelves: 4, chairs: 4, tables: 2, plants: 2, lights: 4 },
  corner: { id: 'corner', defaultW: 3, defaultD: 3, wallH: 2.8, shelves: 2, chairs: 1, tables: 1, plants: 1, lights: 2 },
  island: { id: 'island', defaultW: 6, defaultD: 6, wallH: 3.2, shelves: 2, chairs: 4, tables: 2, plants: 2, lights: 4 },
  'open-front': { id: 'open-front', defaultW: 6, defaultD: 3, wallH: 2.75, shelves: 2, chairs: 2, tables: 1, plants: 0, lights: 2 },
  premium: { id: 'premium', defaultW: 6, defaultD: 6, wallH: 3.4, shelves: 4, chairs: 4, tables: 2, plants: 3, lights: 4 },
  'custom-gallery': { id: 'custom-gallery', defaultW: 10, defaultD: 8, wallH: 3.5, shelves: 6, chairs: 2, tables: 1, plants: 2, lights: 6, darkGallery: true },
  sponsor: { id: 'sponsor', defaultW: 6, defaultD: 6, wallH: 3.6, shelves: 2, chairs: 4, tables: 2, plants: 3, lights: 4 },
  interactive: { id: 'interactive', defaultW: 6, defaultD: 4, wallH: 3.0, shelves: 1, chairs: 2, tables: 2, plants: 1, lights: 4 },
};

export function inferBoothTemplate(b) {
  if (b.template && BOOTH_TEMPLATES[b.template]) return b.template;
  const openCount = (b.openSides || ['south']).length;
  const area = (b.w || 3) * (b.d || 3);
  if (openCount >= 4) return 'island';
  if (area >= 36) return openCount >= 2 ? 'premium' : 'large';
  if (area >= 18) return openCount >= 2 ? 'open-front' : 'medium';
  if (openCount >= 2) return 'corner';
  return 'standard';
}

/**
 * Normalizes either legacy v1 split payloads ({ venue, booths, facilities, navgraph, books })
 * or unified v2 Nazzem payloads into an authoritative v2 runtime model while keeping all v1 properties intact.
 */
export function normalizeVenueDataset(raw) {
  const venueMeta = raw.venue || raw;
  const hall = venueMeta.hall || { width: 150, depth: 104, wallHeight: 7.5 };
  const scaleMetersPerUnit = Number(venueMeta.coordinateScale || 1.0);

  const floors = venueMeta.floors?.length
    ? venueMeta.floors
    : [
        { id: 'F1', level: 0, nameAr: 'الطابق الأرضي · القاعة الرئيسية', nameEn: 'Ground Floor · Main Hall', elevation: 0 },
        { id: 'F2', level: 1, nameAr: 'الميزانين · قاعات المؤتمرات', nameEn: 'Mezzanine · Conference Suites', elevation: 5.5 },
      ];

  const sections = (venueMeta.sections || []).map(s => ({
    ...s,
    floorId: s.floorId || 'F1',
    count: s.count ?? 0,
  }));
  const secMap = new Map(sections.map(s => [s.id, s]));

  const booths = (raw.booths || venueMeta.booths || []).map((b, idx) => {
    const w = Number(b.w || 3);
    const d = Number(b.d || 3);
    const template = inferBoothTemplate(b);
    const openSides = Array.isArray(b.openSides) && b.openSides.length ? b.openSides : ['south'];
    const entry = Array.isArray(b.entry) && b.entry.length === 2
      ? b.entry
      : [+(b.x + w / 2).toFixed(2), openSides.includes('north') ? +(b.y - 1.5).toFixed(2) : +(b.y + d + 1.5).toFixed(2)];
    return {
      ...b,
      index: idx,
      floorId: b.floorId || 'F1',
      rotation: Number(b.rotation || 0),
      w,
      d,
      height: Number(b.height || BOOTH_TEMPLATES[template].wallH),
      area: +(w * d).toFixed(1),
      template,
      openSides,
      entry,
      sizeLabelAr: b.sizeLabelAr || `${w}×${d} م`,
      sizeLabelEn: b.sizeLabelEn || `${w}×${d} m`,
      exhibitorId: b.exhibitorId || `ex-${b.id}`,
      color: b.color || secMap.get(b.section)?.color || '#6495c4',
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
    }
  }

  const zones = (venueMeta.zones || []).map(z => ({
    ...z,
    floorId: z.floorId || 'F1',
    restricted: Boolean(z.restricted || z.type === 'admin'),
    vipOnly: Boolean(z.vipOnly || z.type === 'vip'),
  }));

  const gates = (venueMeta.gates || []).map(g => ({
    ...g,
    floorId: g.floorId || 'F1',
    gateKind: g.gateKind || (g.main ? 'main' : (g.emergency ? 'emergency' : 'secondary')),
  }));

  const facilities = (raw.facilities || venueMeta.facilities || []).map(f => ({
    ...f,
    floorId: f.floorId || 'F1',
    restricted: Boolean(f.restricted || (f.noteEn && /VIP|Staff/i.test(f.noteEn))),
    accessible: f.accessible !== false,
  }));

  const restrictedAreas = venueMeta.restrictedAreas || zones
    .filter(z => z.restricted)
    .map(z => ({ id: `ra-${z.id}`, floorId: z.floorId, x: z.x, y: z.y, w: z.w, d: z.d, reasonAr: z.noteAr || 'منطقة مقيدة', reasonEn: z.noteEn || 'Restricted area' }));

  const navgraph = raw.navgraph || venueMeta.navgraph || { nodes: [], edges: [] };
  const normalizedNodes = (navgraph.nodes || []).map(n => ({
    ...n,
    floorId: n.floorId || 'F1',
    accessible: n.accessible !== false,
  }));
  const normalizedEdges = (navgraph.edges || []).map(e => ({
    ...e,
    dist: Number(e.dist ?? e.weight ?? 1),
    floorId: e.floorId || 'F1',
    accessible: e.accessible !== false,
    restricted: Boolean(e.restricted),
    closed: Boolean(e.closed),
    transitionType: e.transitionType || null, // 'elevator' | 'stairs' | 'escalator' | null
  }));

  const books = Array.isArray(raw.books) ? raw.books : (Array.isArray(venueMeta.books) ? venueMeta.books : null);

  return {
    schemaVersion: VENUE_SCHEMA_VERSION,
    coordinateScale: scaleMetersPerUnit,
    venue: {
      ...venueMeta,
      hall,
      floors,
      sections,
      zones,
      gates,
      restrictedAreas,
      mainAisles: venueMeta.mainAisles || [],
      lighting: venueMeta.lighting || {
        warmSpotlights: true,
        ambientIntensityLight: 0.86,
        ambientIntensityDark: 0.48,
        sunIntensityLight: 1.05,
        sunIntensityDark: 0.62,
      },
      branding: venueMeta.branding || {
        primaryColor: '#1565d8',
        destinationColor: '#ff5a1f',
        entranceColor: '#0b7a43',
      },
    },
    booths,
    facilities,
    navgraph: {
      nodes: normalizedNodes,
      edges: normalizedEdges,
    },
    books,
  };
}

/**
 * Validates a normalized dataset for Map Studio & CI quality checks.
 * Returns { valid, overlaps, outOfBounds, disconnectedNodes, warnings }.
 */
export function validateVenueDataset(dataset) {
  const overlaps = [];
  const outOfBounds = [];
  const disconnectedNodes = [];
  const warnings = [];
  const { width, depth } = dataset.venue.hall;

  const booths = dataset.booths;
  for (let i = 0; i < booths.length; i++) {
    const a = booths[i];
    if (a.x < 0 || a.y < 0 || a.x + a.w > width || a.y + a.d > depth) {
      outOfBounds.push({ id: a.id, x: a.x, y: a.y, w: a.w, d: a.d });
    }
    for (let j = i + 1; j < booths.length; j++) {
      const b = booths[j];
      if (a.floorId !== b.floorId) continue;
      const hit = a.x + 0.01 < b.x + b.w && a.x + a.w - 0.01 > b.x && a.y + 0.01 < b.y + b.d && a.y + a.d - 0.01 > b.y;
      if (hit) overlaps.push({ a: a.id, b: b.id });
    }
  }

  // Graph connectivity check via BFS from first node on each floor
  const adj = new Map();
  for (const n of dataset.navgraph.nodes) adj.set(n.id, []);
  for (const e of dataset.navgraph.edges) {
    if (adj.has(e.from) && adj.has(e.to)) {
      adj.get(e.from).push(e.to);
      adj.get(e.to).push(e.from);
    }
  }

  if (dataset.navgraph.nodes.length > 0) {
    const visited = new Set();
    const startId = dataset.navgraph.nodes[0].id;
    const queue = [startId];
    visited.add(startId);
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
  } else {
    warnings.push('Navigation graph has zero nodes.');
  }

  return {
    valid: overlaps.length === 0 && outOfBounds.length === 0 && disconnectedNodes.length === 0,
    overlaps,
    outOfBounds,
    disconnectedNodes,
    warnings,
  };
}
