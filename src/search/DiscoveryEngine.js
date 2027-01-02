/**
 * DiscoveryEngine v3.0 — Multi-Domain, Synonym-Aware, Fuzzy Arabic/English Indoor Search (Phase 7)
 *
 * Supports:
 * - Generalized entity codes across all venue types (A-12, M-101, CL-201, OF-104, WC-1, أ-12)
 * - Booths, Shops, Clinics, Rooms, Offices, Tenants/Exhibitors, Products, Services, Books,
 *   Facilities, Categories, Floors, and Custom Metadata
 * - Arabic (MSA, Saudi, Egyptian) & English semantic synonym/alias expansion
 * - Bounded Levenshtein typo tolerance, <mark> highlighting, and <5ms performance on 5,000+ entities
 */

const RECENT_KEY = 'nazzem_spatial_recent_searches_v3';

const ARABIC_LETTER_TO_LATIN = {
  'ا': 'A', 'أ': 'A', 'إ': 'A',
  'ب': 'B',
  'س': 'C',
  'د': 'D',
  'ه': 'E',
  'ف': 'F',
  'ج': 'G',
  'م': 'M',
};

const SYNONYM_GROUPS = [
  ['restroom', 'wc', 'toilet', 'bathroom', 'washroom', 'lavatory', 'دوره مياه', 'دورات المياه', 'دورات مياه', 'حمام', 'حمامات', 'تواليت', 'مرحاض'],
  ['prayer', 'mosque', 'musalla', 'مصلي', 'المصليات', 'مسجد', 'صلاه'],
  ['cafe', 'coffee', 'espresso', 'كافيه', 'مقهي', 'المقاهي', 'قهوه', 'كوفي'],
  ['restaurant', 'food', 'dining', 'foodcourt', 'مطعم', 'مطاعم', 'اكل', 'طعام', 'ردهه المطاعم'],
  ['elevator', 'lift', 'مصعد', 'مصاعد', 'اسانسير', 'اصنصير'],
  ['escalator', 'سلم كهربايي', 'سلالم كهرباييه', 'اسكاليتور'],
  ['stairs', 'staircase', 'درج', 'سلم'],
  ['accessibility', 'ramp', 'wheelchair', 'disabled', 'منحدر', 'رامب', 'كرسي متحرك', 'ذوي الاعاقه', 'ميسر'],
  ['medical', 'clinic', 'hospital', 'emergency', 'first aid', 'pharmacy', 'طبي', 'اسعاف', 'طواري', 'عياده', 'صيدليه', 'دكتور'],
  ['info', 'information', 'help', 'concierge', 'reception', 'معلومات', 'استعلامات', 'استقبال', 'ارشاد', 'نقاط المعلومات'],
  ['gate', 'entrance', 'exit', 'door', 'بوابه', 'مدخل', 'المداخل', 'مخرج', 'خروج', 'دخول'],
  ['kids', 'children', 'play', 'اطفال', 'منطقه الاطفال', 'العاب'],
  ['stage', 'theater', 'auditorium', 'cinema', 'مسرح', 'المسرح الرييسي', 'قاعه محاضرات', 'سينما'],
  ['vip', 'lounge', 'كبار الشخصيات', 'صاله كبار'],
];

const SYNONYM_LOOKUP = new Map();
for (const grp of SYNONYM_GROUPS) {
  const normalizedGrp = grp.map(w => normalizeArabic(w));
  for (const term of normalizedGrp) {
    SYNONYM_LOOKUP.set(term, normalizedGrp);
  }
}

export function normalizeArabic(text) {
  if (!text) return '';
  return String(text)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeBoothCode(raw) {
  if (!raw) return '';
  const cleaned = normalizeArabic(raw).replace(/\s+/g, '').replace(/_/g, '-');
  const m = cleaned.match(/^([a-z\u0621-\u064A]{1,5})[-]?(\d{1,5})$/i);
  if (!m) return cleaned.toUpperCase();
  const rawPrefix = m[1];
  const prefix = /^[a-z]+$/i.test(rawPrefix)
    ? rawPrefix.toUpperCase()
    : [...rawPrefix].map(ch => ARABIC_LETTER_TO_LATIN[ch] || ch).join('').toUpperCase();
  const numVal = parseInt(m[2], 10);
  const padLen = m[2].length >= 3 ? m[2].length : 2;
  return `${prefix}-${String(numVal).padStart(padLen, '0')}`;
}

export const normalizeEntityCode = normalizeBoothCode;

export function expandQueryAliases(qNorm) {
  const expanded = new Set([qNorm]);
  for (const [term, group] of SYNONYM_LOOKUP.entries()) {
    if (qNorm === term || (term.length >= 4 && qNorm.includes(term))) {
      for (const alias of group) expanded.add(alias);
    }
  }
  return [...expanded];
}

export function boundedEditDistance(a, b, maxDist = 2) {
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  const prev = new Uint16Array(lb + 1);
  const curr = new Uint16Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    prev.set(curr);
  }
  return prev[lb];
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function highlightText(rawText, rawQuery) {
  const text = String(rawText ?? '');
  const q = String(rawQuery ?? '').trim();
  if (!q || q.length < 1) return escapeHtml(text);

  const escapedQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const directRe = new RegExp(`(${escapedQ})`, 'ig');
  if (directRe.test(text)) {
    return escapeHtml(text).replace(
      new RegExp(`(${escapeHtml(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'),
      '<mark>$1</mark>'
    );
  }

  const qNorm = normalizeArabic(q);
  if (qNorm.length < 2) return escapeHtml(text);
  const words = text.split(/(\s+)/);
  return words.map((part) => {
    if (/^\s+$/.test(part)) return part;
    const pNorm = normalizeArabic(part);
    if (pNorm && (pNorm.includes(qNorm) || (qNorm.length >= 4 && boundedEditDistance(pNorm, qNorm, 1) <= 1))) {
      return `<mark>${escapeHtml(part)}</mark>`;
    }
    return escapeHtml(part);
  }).join('');
}

export class DiscoveryEngine {
  constructor(data, options = {}) {
    this._explicitBooksEndpoint = options.booksEndpoint !== undefined ? options.booksEndpoint : undefined;
    this.booksEndpoint = options.booksEndpoint ?? './api/books';
    this.abortController = null;
    this.debounceTimer = null;
    this.staticBooksFallback = false;
    this._searchEpoch = 0;
    this.setData(data);
  }

  setData(data) {
    const prevData = this.data;
    const prevEndpoint = this.booksEndpoint;
    this.data = data;
    const venueType = data.venue?.venueType || 'exhibition';
    const hasLocalBooks = Array.isArray(data.books) && data.books.length > 0;
    const explicitEndpoint = this._explicitBooksEndpoint !== undefined
      ? Boolean(this._explicitBooksEndpoint)
      : Boolean(data.venue?.booksEndpoint);
    if (this._explicitBooksEndpoint === undefined) {
      this.booksEndpoint = data.venue?.booksEndpoint || (venueType === 'exhibition' ? './api/books' : null);
    }
    if (prevData !== data || this.booksEndpoint !== prevEndpoint) {
      this.staticBooksFallback = false;
      this.abort();
    }
    const isExhibitionWithBooks = hasLocalBooks || explicitEndpoint || (venueType === 'exhibition' && Boolean(this.booksEndpoint));
    this.hasBookCatalog = Boolean(isExhibitionWithBooks);

    const floorNames = new Map((data.venue?.floors || []).map(f => [f.id, `${f.id} ${f.nameAr} ${f.nameEn}`]));

    this.boothIndex = data.booths.map((b) => {
      const metaVals = b.customMetadata ? Object.values(b.customMetadata).join(' ') : '';
      const prods = [...(b.products || []), ...(b.services || [])].join(' ');
      const flStr = floorNames.get(b.floorId) || b.floorId || '';
      const arStr = `${b.nameAr || ''} ${b.publisherAr || ''} ${b.categoryAr || ''} ${b.descriptionAr || ''} ${b.code} ${b.entityType || ''} القسم ${b.section} ${prods} ${metaVals} ${flStr}`;
      const enStr = `${b.nameEn || ''} ${b.publisherEn || ''} ${b.categoryEn || ''} ${b.descriptionEn || ''} ${b.code} ${b.entityType || ''} section ${b.section} ${prods} ${metaVals} ${flStr}`;
      const arNorm = normalizeArabic(arStr);
      const enNorm = normalizeArabic(enStr);
      return {
        booth: b,
        codeNorm: b.code.toUpperCase(),
        compactCode: b.code.replace(/[-_]/g, '').toUpperCase(),
        titleArNorm: normalizeArabic(b.nameAr || b.publisherAr),
        titleEnNorm: normalizeArabic(b.nameEn || b.publisherEn),
        arNorm,
        enNorm,
        tokens: [...new Set(`${arNorm} ${enNorm}`.split(' ').filter(w => w.length >= 3))],
      };
    });

    const zoneAsFacilities = (data.venue?.zones || []).map(z => ({
      ...z,
      _isZone: true,
      type: z.type || 'room',
    }));

    this.facilityIndex = [...data.facilities, ...zoneAsFacilities].map((f) => {
      const flStr = floorNames.get(f.floorId) || f.floorId || '';
      const typeAliases = SYNONYM_LOOKUP.get(normalizeArabic(f.type))?.join(' ') || '';
      const arNorm = normalizeArabic(`${f.nameAr} ${f.code || ''} ${f.noteAr || ''} ${f.descriptionAr || ''} ${f.type} ${typeAliases} ${flStr}`);
      const enNorm = normalizeArabic(`${f.nameEn} ${f.code || ''} ${f.noteEn || ''} ${f.descriptionEn || ''} ${f.type} ${typeAliases} ${flStr}`);
      return {
        facility: f,
        codeNorm: String(f.code || f.id).toUpperCase(),
        arNorm,
        enNorm,
        tokens: [...new Set(`${arNorm} ${enNorm}`.split(' ').filter(w => w.length >= 3))],
      };
    });

    this.sectionIndex = (data.venue?.sections || []).map((s) => ({
      section: s,
      arNorm: normalizeArabic(`${s.nameAr} قسم ${s.id}`),
      enNorm: normalizeArabic(`${s.nameEn} section ${s.id}`),
    }));
  }

  fuzzyTokenScore(queryTokens, entryTokens) {
    let total = 0;
    for (const qt of queryTokens) {
      if (qt.length < 4) continue;
      const maxDist = qt.length >= 7 ? 2 : 1;
      let matched = false;
      for (const et of entryTokens) {
        if (boundedEditDistance(qt, et, maxDist) <= maxDist) {
          total += 85;
          matched = true;
          break;
        }
      }
      if (!matched) return 0;
    }
    return total;
  }

  searchInstant(rawQuery, { categoryFilter = null, floorFilter = null } = {}) {
    const qNorm = normalizeArabic(rawQuery);
    if (!qNorm) return { publishers: [], facilities: [], sections: [], exactBooth: null };

    const aliases = expandQueryAliases(qNorm);
    const codeGuess = normalizeBoothCode(rawQuery);
    const compactGuess = codeGuess.replace(/[-_]/g, '');
    const qTokens = qNorm.split(' ').filter(Boolean);

    let exactBooth = null;
    const publishers = [];
    let directHits = 0;

    for (const entry of this.boothIndex) {
      const b = entry.booth;
      if (floorFilter && b.floorId !== floorFilter) continue;
      if (categoryFilter && b.category !== categoryFilter && b.section !== categoryFilter) continue;

      let score = 0;
      if (entry.codeNorm === codeGuess || b.id.toUpperCase() === codeGuess) {
        score = 1250;
        exactBooth = b;
        directHits++;
      } else if (entry.compactCode === compactGuess && compactGuess.length >= 2) {
        score = 1100;
        exactBooth = b;
        directHits++;
      } else if (entry.codeNorm.startsWith(codeGuess) && codeGuess.length >= 2) {
        score = 580;
        directHits++;
      } else if (aliases.some(al => entry.arNorm.includes(al) || entry.enNorm.includes(al))) {
        score = (entry.titleArNorm.startsWith(qNorm) || entry.titleEnNorm.startsWith(qNorm)) ? 480 : 260;
        directHits++;
      } else if (qTokens.length > 1 && qTokens.every(tk => entry.arNorm.includes(tk) || entry.enNorm.includes(tk))) {
        score = 180;
        directHits++;
      } else if (directHits < 45) {
        // Skip Levenshtein scan once 45+ direct matches exist to keep 5,000-entity search < 3ms
        score = this.fuzzyTokenScore(qTokens, entry.tokens);
      }

      if (score > 0) publishers.push({ score, booth: b });
    }

    publishers.sort((a, b) => b.score - a.score || a.booth.code.localeCompare(b.booth.code));

    const facilities = [];
    for (const entry of this.facilityIndex) {
      const f = entry.facility;
      if (floorFilter && f.floorId !== floorFilter) continue;
      let score = 0;
      if (entry.codeNorm === codeGuess) score = 900;
      else if (aliases.some(al => entry.arNorm.includes(al) || entry.enNorm.includes(al))) score = 340;
      else score = this.fuzzyTokenScore(qTokens, entry.tokens);
      if (score > 0) facilities.push({ score, facility: f });
    }
    facilities.sort((a, b) => b.score - a.score);

    const sections = this.sectionIndex
      .filter(s => s.arNorm === qNorm || s.enNorm === qNorm || (qNorm.length <= 3 && s.section.id.toLowerCase() === qNorm))
      .map(s => s.section);

    return {
      publishers: publishers.map(p => p.booth),
      facilities: facilities.map(f => f.facility),
      sections,
      exactBooth: (publishers.length === 1 && exactBooth) || (exactBooth && (codeGuess === exactBooth.code.toUpperCase() || compactGuess === exactBooth.code.replace(/[-_]/g, '').toUpperCase()))
        ? exactBooth
        : null,
    };
  }

  searchLocalBooks(rawQuery) {
    if (!Array.isArray(this.data.books)) return [];
    const qNorm = normalizeArabic(rawQuery);
    const qTokens = qNorm.split(' ').filter(Boolean);
    return this.data.books.filter((b) => {
      const hay = normalizeArabic(`${b.titleAr} ${b.titleEn} ${b.authorAr} ${b.authorEn} ${b.isbn} ${(b.booths || []).join(' ')}`);
      if (hay.includes(qNorm)) return true;
      const hayTokens = hay.split(' ').filter(w => w.length >= 3);
      return this.fuzzyTokenScore(qTokens, hayTokens) > 0;
    });
  }

  abort() {
    this._searchEpoch = (this._searchEpoch || 0) + 1;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
  }

  searchBooksAsync(rawQuery, { onStart, onDone, onError }) {
    this.abort();
    const reqEpoch = this._searchEpoch;

    if (!this.hasBookCatalog) {
      onDone?.([]);
      return;
    }

    const trimmed = String(rawQuery || '').trim();
    if (!trimmed || trimmed.length < 2) {
      onDone?.([]);
      return;
    }

    onStart?.();
    this.debounceTimer = setTimeout(async () => {
      if (reqEpoch !== this._searchEpoch) return;
      this.abortController = new AbortController();
      try {
        if (!this.booksEndpoint || this.staticBooksFallback) {
          onDone?.(this.searchLocalBooks(trimmed));
          return;
        }
        const res = await fetch(`${this.booksEndpoint}?q=${encodeURIComponent(trimmed)}`, {
          signal: this.abortController.signal,
          headers: { Accept: 'application/json' },
        });
        if (reqEpoch !== this._searchEpoch) return;
        if ((res.status === 404 || res.status === 403) && Array.isArray(this.data.books)) {
          this.staticBooksFallback = true;
          onDone?.(this.searchLocalBooks(trimmed));
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = await res.json();
        if (reqEpoch !== this._searchEpoch) return;
        const apiBooks = payload.books || [];
        if (apiBooks.length === 0 && Array.isArray(this.data.books)) {
          onDone?.(this.searchLocalBooks(trimmed));
        } else {
          onDone?.(apiBooks);
        }
      } catch (err) {
        if (reqEpoch !== this._searchEpoch || err.name === 'AbortError') return;
        if (typeof navigator !== 'undefined' && navigator.onLine === false && Array.isArray(this.data.books)) {
          onDone?.(this.searchLocalBooks(trimmed));
          return;
        }
        onError?.(err);
      }
    }, 200);
  }

  _getRecentStorageKey() {
    const vid = this.data?.venue?.id || 'default';
    return `${RECENT_KEY}:${vid}`;
  }

  getRecentSearches() {
    try {
      const raw = localStorage.getItem(this._getRecentStorageKey());
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  saveRecentSearch(query) {
    const q = String(query || '').trim();
    if (q.length < 2) return;
    try {
      const list = this.getRecentSearches().filter(item => item.toLowerCase() !== q.toLowerCase());
      list.unshift(q);
      localStorage.setItem(this._getRecentStorageKey(), JSON.stringify(list.slice(0, 6)));
    } catch { /* ignore */ }
  }

  clearRecentSearches() {
    try { localStorage.removeItem(this._getRecentStorageKey()); } catch { /* ignore */ }
  }
}

export { DiscoveryEngine as HybridSearchEngine };
