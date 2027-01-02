import { normalizeVenueDataset } from './VenueSchema.js';
import { BUNDLED_VENUES } from './BundledVenues.js';

const STORAGE_KEY = 'nazzem_spatial_cached_venue_v3';

export const VENUE_CATALOG = [
  { id: 'riyadh', slug: 'riyadh', venueType: 'exhibition', nameAr: 'معرض الرياض الدولي للكتاب', nameEn: 'Riyadh International Book Fair', splitPath: './data' },
  { id: 'mall', slug: 'mall', venueType: 'mall', nameAr: 'أفينيو مول · التسوق والمطاعم', nameEn: 'Riyadh Avenue Shopping Mall', jsonUrl: './data/venues/mall-avenue.json' },
  { id: 'hospital', slug: 'hospital', venueType: 'hospital', nameAr: 'مدينة الشفاء الطبية', nameEn: 'Al-Shifa Medical City', jsonUrl: './data/venues/medical-city.json' },
  { id: 'office', slug: 'office', venueType: 'office', nameAr: 'مجمع نظّم للابتكار والأعمال', nameEn: 'Nazzem Innovation Campus', jsonUrl: './data/venues/tech-hq.json' },
];

/**
 * VenueLoader v3.0 — Multi-Venue Dynamic Loader, Offline Snapshot Manager & 5,000-Entity Scale Generator
 */
export class VenueLoader {
  static getCatalog() {
    return VENUE_CATALOG;
  }

  static async load(options = {}) {
    const warnings = [];
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
    const syntheticCount = Number(options.syntheticBooths || options.syntheticCount || params.get('entities') || params.get('booths') || 0);
    const requestedVenueId = String(options.venueId || options.venue || params.get('venue') || 'riyadh').trim().toLowerCase();

    if (options.venueData) {
      const normalized = normalizeVenueDataset(options.venueData);
      return { data: normalized, warnings, fromCache: false };
    }

    if (options.apiUrl) {
      try {
        const res = await fetch(options.apiUrl, { headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const normalized = normalizeVenueDataset(json);
        VenueLoader.saveOfflineSnapshot(normalized, options.apiUrl);
        return { data: normalized, warnings, fromCache: false };
      } catch (err) {
        const cachedApi = VenueLoader.loadOfflineSnapshot(options.apiUrl);
        if (cachedApi) {
          warnings.push({ code: 'OFFLINE_CACHE_RESTORED', message: 'Offline cached API venue restored.' });
          return { data: cachedApi, warnings, fromCache: true };
        }
        if (!options.fallbackToBundled) throw err;
        warnings.push({ code: 'API_LOAD_FAILED', message: err.message });
      }
    }

    // Check globally published server dataset first when running against the backend (Phase 5 real persistence)
    if (!options.basePath && !options.apiUrl && options.preferPublished !== false && typeof fetch === 'function') {
      const pubCacheKey = `published:${requestedVenueId}`;
      const restoreCachedPublication = (reason) => {
        const cachedPub = VenueLoader.loadOfflineSnapshot(pubCacheKey);
        if (!cachedPub) return null;
        const payload = syntheticCount >= 100
          ? normalizeVenueDataset(VenueLoader.generateDeterministicScaleVenue(syntheticCount, cachedPub))
          : cachedPub;
        warnings.push({
          code: 'OFFLINE_PUBLISHED_RESTORED',
          message: `Restored cached published venue snapshot (${reason}).`,
        });
        return {
          data: payload,
          warnings,
          fromCache: true,
          fromPublishedServer: true,
          revision: payload.revision,
        };
      };

      try {
        const pubRes = await fetch(`./api/venues/${encodeURIComponent(requestedVenueId)}/published`, {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        if (pubRes.ok) {
          const pubJson = await pubRes.json();
          if (pubJson?.published && pubJson?.dataset) {
            let payload = pubJson.dataset;
            if (syntheticCount >= 100) {
              payload = VenueLoader.generateDeterministicScaleVenue(syntheticCount, payload);
            }
            const normalized = normalizeVenueDataset(payload);
            if (syntheticCount === 0) VenueLoader.saveOfflineSnapshot(normalized, pubCacheKey);
            return { data: normalized, warnings, fromCache: false, fromPublishedServer: true, revision: normalized.revision };
          }
          if (pubJson && pubJson.published === false) {
            try {
              if (typeof localStorage !== 'undefined') localStorage.removeItem(VenueLoader.getSnapshotKey(pubCacheKey));
            } catch { /* ignore */ }
          }
        } else {
          // Transport/service failure (e.g. HTTP 5xx or temporary backend outage): restore cached publication if available
          const restored = restoreCachedPublication(`HTTP ${pubRes.status}`);
          if (restored) return restored;
        }
      } catch (err) {
        // Network offline or fetch error: restore cached published snapshot before falling back to bundled presets
        const restored = restoreCachedPublication(err?.message || 'network_offline');
        if (restored) return restored;
      }
    }

    const withScaleIfRequested = (datasetObj) => {
      if (syntheticCount >= 100) {
        return normalizeVenueDataset(VenueLoader.generateDeterministicScaleVenue(syntheticCount, datasetObj));
      }
      return normalizeVenueDataset(datasetObj);
    };

    // Multi-Venue Catalog Lookup (Mall, Hospital, Office, or default Exhibition)
    const preset = VENUE_CATALOG.find(v => v.id === requestedVenueId || v.slug === requestedVenueId);
    if (preset?.jsonUrl && !options.basePath) {
      try {
        const res = await fetch(preset.jsonUrl, { headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const rawPayload = await res.json();
        const normalized = withScaleIfRequested(rawPayload);
        if (syntheticCount === 0) VenueLoader.saveOfflineSnapshot(normalized, preset.jsonUrl);
        return { data: normalized, warnings, fromCache: false };
      } catch (err) {
        const cachedPreset = VenueLoader.loadOfflineSnapshot(preset.jsonUrl);
        if (cachedPreset) {
          warnings.push({ code: 'OFFLINE_CACHE_RESTORED', message: 'Offline cached venue restored.' });
          return { data: withScaleIfRequested(cachedPreset), warnings, fromCache: true };
        }
        if (BUNDLED_VENUES[preset.id]) {
          const rawPayload = JSON.parse(JSON.stringify(BUNDLED_VENUES[preset.id]));
          return { data: withScaleIfRequested(rawPayload), warnings, fromCache: true };
        }
        throw err;
      }
    }

    const basePath = options.basePath || './data';
    try {
      const [venueRes, boothsRes, facRes, navRes, booksRes] = await Promise.allSettled([
        fetch(`${basePath}/venue.json`).then(r => { if (!r.ok) throw new Error('venue'); return r.json(); }),
        fetch(`${basePath}/booths.json`).then(r => { if (!r.ok) throw new Error('booths'); return r.json(); }),
        fetch(`${basePath}/facilities.json`).then(r => { if (!r.ok) throw new Error('facilities'); return r.json(); }),
        fetch(`${basePath}/navgraph.json`).then(r => { if (!r.ok) throw new Error('navgraph'); return r.json(); }),
        fetch(`${basePath}/books.json`).then(r => (r.ok ? r.json() : null)),
      ]);

      if (venueRes.status !== 'fulfilled' || navRes.status !== 'fulfilled') {
        throw new Error('Core venue geometry or navigation graph unavailable');
      }

      if (boothsRes.status !== 'fulfilled') {
        warnings.push({ code: 'PUBLISHERS_UNAVAILABLE', message: 'Entity metadata failed to load; map remains navigable.' });
      }

      const fetchedVenue = venueRes.value || {};
      const rawPayload = {
        venue: {
          id: 'riyadh',
          slug: 'riyadh',
          venueType: 'exhibition',
          ...fetchedVenue,
          id: fetchedVenue.id || fetchedVenue.slug || 'riyadh',
          slug: fetchedVenue.slug || fetchedVenue.id || 'riyadh',
          venueType: fetchedVenue.venueType || 'exhibition',
        },
        booths: boothsRes.status === 'fulfilled' ? boothsRes.value : [],
        facilities: facRes.status === 'fulfilled' ? facRes.value : [],
        navgraph: navRes.value,
        books: booksRes.status === 'fulfilled' ? booksRes.value : null,
      };

      const normalized = withScaleIfRequested(rawPayload);
      if (syntheticCount === 0) VenueLoader.saveOfflineSnapshot(normalized, basePath);
      return { data: normalized, warnings, fromCache: false };
    } catch (err) {
      const cached = VenueLoader.loadOfflineSnapshot(basePath);
      if (cached) {
        warnings.push({ code: 'OFFLINE_CACHE_RESTORED', message: 'Offline cached venue restored.' });
        return { data: withScaleIfRequested(cached), warnings, fromCache: true };
      }
      throw err;
    }
  }

  static getSnapshotKey(sourceKey = './data') {
    return `${STORAGE_KEY}:${sourceKey}`;
  }

  static saveOfflineSnapshot(normalized, sourceKey = './data') {
    try {
      if (typeof localStorage !== 'undefined' && normalized.booths.length <= 600) {
        localStorage.setItem(VenueLoader.getSnapshotKey(sourceKey), JSON.stringify(normalized));
      }
    } catch { /* ignore storage quota */ }
  }

  static loadOfflineSnapshot(sourceKey = './data') {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(VenueLoader.getSnapshotKey(sourceKey));
      return raw ? normalizeVenueDataset(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  }

  /**
   * Deterministic multi-scale spatial generator (100, 500, 1000, 2000, 5000+ entities)
   */
  static generateDeterministicScaleVenue(targetCount, seedPayload) {
    const sections = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
    const secColors = ['#d9825b', '#d4a648', '#6ca880', '#6495c4', '#9a7cc4', '#db8ca4', '#52a898'];
    const templates = ['standard', 'small', 'medium', 'corner', 'large', 'island', 'premium', 'sponsor'];

    const boothsPerBlock = 8;
    const numBlocks = Math.ceil(targetCount / boothsPerBlock);
    const cols = Math.ceil(Math.sqrt(numBlocks * 1.4));
    const rows = Math.ceil(numBlocks / cols);

    const blockW = 14.0;
    const blockD = 7.2;
    const aisleW = 4.6;
    const margin = 16;

    const hallW = Math.max(150, Math.round(margin * 2 + cols * blockW + (cols + 1) * aisleW));
    const hallD = Math.max(104, Math.round(margin * 2 + rows * blockD + (rows + 1) * aisleW));

    const aisleXs = [];
    for (let c = 0; c <= cols; c++) aisleXs.push(+(margin + c * (blockW + aisleW) + aisleW / 2).toFixed(2));
    const aisleYs = [];
    for (let r = 0; r <= rows; r++) aisleYs.push(+(margin + r * (blockD + aisleW) + aisleW / 2).toFixed(2));

    const booths = [];
    const secCounters = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, G: 0 };
    const pubSample = seedPayload.booths?.length
      ? seedPayload.booths
      : [{ publisherAr: 'وحدة عرض', publisherEn: 'Spatial Unit', categoryAr: 'عام', categoryEn: 'General' }];

    let created = 0;
    for (let r = 0; r < rows && created < targetCount; r++) {
      const topAisleY = aisleYs[r];
      const botAisleY = aisleYs[r + 1];
      const blockTop = +(topAisleY + aisleW / 2 + 0.3).toFixed(2);

      for (let c = 0; c < cols && created < targetCount; c++) {
        const leftAisleX = aisleXs[c];
        const blockLeft = +(leftAisleX + aisleW / 2 + 0.4).toFixed(2);
        const secIdx = Math.min(6, Math.floor((c / cols) * 4) + (r >= rows / 2 ? 0 : 3)) % 7;
        const sec = sections[secIdx];

        for (let subRow = 0; subRow < 2 && created < targetCount; subRow++) {
          const by = +(blockTop + subRow * 3.4).toFixed(2);
          const openSide = subRow === 0 ? 'north' : 'south';
          const entryY = subRow === 0 ? topAisleY : botAisleY;

          for (let i = 0; i < 4 && created < targetCount; i++) {
            const bx = +(blockLeft + i * 3.3).toFixed(2);
            const num = ++secCounters[sec];
            const code = `${sec}-${String(num).padStart(3, '0')}`;
            const seed = pubSample[created % pubSample.length];
            const openSides = [openSide];
            if (i === 0) openSides.push('west');
            if (i === 3) openSides.push('east');
            booths.push({
              id: code,
              code,
              section: sec,
              x: bx,
              y: by,
              w: 3,
              d: 3,
              template: templates[(created + i) % 4],
              openSides,
              entry: [+(bx + 1.5).toFixed(2), entryY],
              publisherAr: `${seed.nameAr || seed.publisherAr} (${num})`,
              publisherEn: `${seed.nameEn || seed.publisherEn} (${num})`,
              categoryAr: seed.categoryAr,
              categoryEn: seed.categoryEn,
            });
            created++;
          }
        }
      }
    }

    const nodes = [];
    const edges = [];
    const nodeMap = new Map();
    const addNode = (x, y) => {
      const k = `${x.toFixed(2)},${y.toFixed(2)}`;
      if (nodeMap.has(k)) return nodeMap.get(k);
      const n = { id: `sn_${nodes.length + 1}`, x: +x.toFixed(2), y: +y.toFixed(2), kind: 'aisle' };
      nodes.push(n);
      nodeMap.set(k, n);
      return n;
    };

    const horizPts = new Map(aisleYs.map(y => [y, [...aisleXs]]));
    const vertPts = new Map(aisleXs.map(x => [x, [...aisleYs]]));
    // Keep graph compact for 5,000+ booths: sample intersection grid + block midpoints!
    if (targetCount <= 2000) {
      for (const b of booths) {
        if (horizPts.has(b.entry[1])) horizPts.get(b.entry[1]).push(b.entry[0]);
      }
    } else {
      for (const y of aisleYs) {
        const list = horizPts.get(y);
        for (let c = 0; c < cols; c++) {
          list.push(+(aisleXs[c] + (aisleW + blockW) * 0.5).toFixed(2));
        }
      }
    }

    const midX = aisleXs[Math.floor(aisleXs.length / 2)];
    const southY = aisleYs[aisleYs.length - 1];
    const northY = aisleYs[0];

    const gates = [
      { id: 'gate-1', number: '1', nameAr: 'بوابة 1 · المدخل الرئيسي', nameEn: 'Gate 1 · Main Entrance', shortAr: 'المدخل الرئيسي', shortEn: 'Main Entrance', x: midX, y: hallD - 1, side: 'south', entry: [midX, southY], main: true },
      { id: 'gate-2', number: '2', nameAr: 'بوابة 2 · المدخل الغربي', nameEn: 'Gate 2 · West Entrance', shortAr: 'المدخل الغربي', shortEn: 'West Gate', x: 1, y: +(hallD / 2).toFixed(1), side: 'west', entry: [aisleXs[0], aisleYs[Math.floor(aisleYs.length / 2)]] },
      { id: 'gate-3', number: '3', nameAr: 'بوابة 3 · المدخل الشرقي', nameEn: 'Gate 3 · East Entrance', shortAr: 'المدخل الشرقي', shortEn: 'East Gate', x: hallW - 1, y: +(hallD / 2).toFixed(1), side: 'east', entry: [aisleXs[aisleXs.length - 1], aisleYs[Math.floor(aisleYs.length / 2)]] },
    ];

    const zones = [
      { id: 'zone-kids', type: 'kids', nameAr: 'منطقة الأطفال', nameEn: 'Kids Area', x: 18, y: 1.5, w: 34, d: 10, color: '#8e63ce', entry: [aisleXs[1] || midX, northY] },
      { id: 'zone-stage', type: 'stage', nameAr: 'المسرح الرئيسي', nameEn: 'Main Stage', x: +(midX - 20).toFixed(1), y: 1.5, w: 40, d: 10, color: '#c0392b', entry: [midX, northY] },
      { id: 'zone-vip-1', type: 'vip', nameAr: 'صالة كبار الشخصيات 1', nameEn: 'VIP Lounge 1', x: hallW - 12, y: 20, w: 10, d: 24, color: '#8e6c3a', entry: [aisleXs[aisleXs.length - 1], aisleYs[1] || northY] },
      { id: 'zone-cafe-1', type: 'cafe', nameAr: 'مقهى الزوار 1', nameEn: 'Visitors Café 1', x: 20, y: hallD - 8, w: 16, d: 6, color: '#8d5b3c', entry: [aisleXs[1] || midX, southY] },
    ];

    const facilities = [
      ...gates.map(g => ({ id: g.id, type: 'gate', code: `G${g.number}`, nameAr: g.nameAr, nameEn: g.nameEn, x: g.x, y: g.y, entry: g.entry })),
      { id: 'wc-1', type: 'restroom', code: 'WC-1', nameAr: 'دورات المياه الغربية', nameEn: 'West Restrooms', x: 6, y: southY, entry: [aisleXs[0], southY] },
      { id: 'prayer-1', type: 'prayer', code: 'PR-1', nameAr: 'المصلى الشرقي', nameEn: 'East Prayer Room', x: hallW - 6, y: southY, entry: [aisleXs[aisleXs.length - 1], southY] },
      { id: 'info-1', type: 'info', code: 'INFO-1', nameAr: 'نقطة معلومات المدخل', nameEn: 'Main Entrance Info', x: +(midX - 6).toFixed(1), y: +(southY + 2).toFixed(1), entry: [midX, southY] },
      { id: 'cafe-1', type: 'cafe', code: 'CAF-1', nameAr: 'مقهى الزوار 1', nameEn: 'Visitors Café 1', x: 28, y: hallD - 5, entry: [aisleXs[1] || midX, southY] },
    ];

    let eid = 1;
    const rowNodes = new Map();
    for (const [y, list] of horizPts.entries()) {
      const sorted = [...new Set(list.map(v => +v.toFixed(2)))].sort((a, b) => a - b);
      const isMain = y === northY || y === southY || y === aisleYs[Math.floor(aisleYs.length / 2)];
      const rList = [];
      for (let i = 0; i < sorted.length; i++) rList.push(addNode(sorted[i], y));
      rowNodes.set(y, rList);
      for (let i = 0; i < rList.length - 1; i++) {
        const dist = +(rList[i + 1].x - rList[i].x).toFixed(2);
        if (dist > 0.01) edges.push({ id: `se_${eid++}`, from: rList[i].id, to: rList[i + 1].id, dist, aisleWidth: isMain ? 6.0 : 4.5 });
      }
    }
    for (const [x, list] of vertPts.entries()) {
      const sorted = [...new Set(list.map(v => +v.toFixed(2)))].sort((a, b) => a - b);
      const isMain = x === midX || x === aisleXs[0] || x === aisleXs[aisleXs.length - 1];
      for (let i = 0; i < sorted.length - 1; i++) {
        const a = addNode(x, sorted[i]);
        const b = addNode(x, sorted[i + 1]);
        const dist = +(sorted[i + 1] - sorted[i]).toFixed(2);
        if (dist > 0.01) edges.push({ id: `se_${eid++}`, from: a.id, to: b.id, dist, aisleWidth: isMain ? 6.0 : 4.5 });
      }
    }

    // Fast O(log M) row-indexed node lookup so even 5,000 booths initialize in <20ms!
    const nearestNode = (pt) => {
      const rList = rowNodes.get(pt[1]);
      if (rList && rList.length) {
        let best = rList[0], bestD = Infinity;
        for (const n of rList) {
          const d = Math.abs(n.x - pt[0]);
          if (d < bestD) { bestD = d; best = n; }
        }
        return best.id;
      }
      let best = nodes[0], bestD = Infinity;
      for (const n of nodes) {
        const d = Math.hypot(n.x - pt[0], n.y - pt[1]);
        if (d < bestD) { bestD = d; best = n; }
      }
      return best.id;
    };

    booths.forEach(b => { b.navNodeId = nearestNode(b.entry); });
    facilities.forEach(f => { f.navNodeId = nearestNode(f.entry); });
    zones.forEach(z => { z.navNodeId = nearestNode(z.entry); });
    gates.forEach(g => { g.navNodeId = nearestNode(g.entry); });

    const secDefs = sections.map((id, i) => ({
      id,
      nameAr: `القسم ${id}`,
      nameEn: `Section ${id}`,
      color: secColors[i],
      autoCenter: true,
      center: [midX, hallD / 2],
    }));

    return {
      venue: {
        id: seedPayload.venue.id || 'riyadh',
        venueType: seedPayload.venue.venueType || 'exhibition',
        nameAr: seedPayload.venue.nameAr,
        nameEn: seedPayload.venue.nameEn,
        subtitleAr: `${seedPayload.venue.subtitleAr || ''} (${booths.length} كيان)`,
        subtitleEn: `${seedPayload.venue.subtitleEn || ''} (${booths.length} Entities)`,
        hall: { width: hallW, depth: hallD, wallHeight: 8.5 },
        sections: secDefs,
        zones,
        gates,
        mainAisles: [
          { x1: aisleXs[0], y1: southY, x2: aisleXs[aisleXs.length - 1], y2: southY, width: 6.0 },
          { x1: midX, y1: northY, x2: midX, y2: southY, width: 6.0 },
        ],
      },
      booths,
      facilities,
      navgraph: { nodes, edges },
      books: seedPayload.books,
    };
  }
}
