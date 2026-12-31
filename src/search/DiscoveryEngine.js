/**
 * DiscoveryEngine — Normalized, Fuzzy, Typo-Tolerant Arabic/English Indoor Search (Phase 11)
 *
 * Supports:
 * - Booth numbers (A-12, a12, أ-12, E-100), Publishers/Exhibitors, Sections, Facilities, Zones
 * - Conditional Book / Author / ISBN async search (only exposed when book catalog exists)
 * - Bounded Levenshtein edit-distance typo tolerance (e.g. "ميثق" -> "ميثاق", "رياص" -> "رياض")
 * - Safe <mark> substring highlighting
 * - Recent searches persistence & suggested discovery chips
 */

const RECENT_KEY = 'fair_map_3d_recent_searches_v2';

const ARABIC_LETTER_TO_SECTION = {
  'ا': 'A', 'أ': 'A', 'إ': 'A',
  'ب': 'B',
  'س': 'C',
  'د': 'D',
  'ه': 'E',
  'ف': 'F',
  'ج': 'G',
};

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
  const m = cleaned.match(/^([a-gاأإبجدهفس])[-]?(\d{1,4})$/i);
  if (!m) return cleaned.toUpperCase();
  const rawLetter = m[1];
  const sec = /[a-g]/i.test(rawLetter)
    ? rawLetter.toUpperCase()
    : (ARABIC_LETTER_TO_SECTION[rawLetter] || rawLetter.toUpperCase());
  const numVal = parseInt(m[2], 10);
  const padLen = m[2].length >= 3 ? 3 : 2;
  return `${sec}-${String(numVal).padStart(padLen, '0')}`;
}

/**
 * Fast bounded Levenshtein distance (aborts early if > maxDist).
 */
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

/**
 * Highlights normalized token matches safely with <mark>.
 */
export function highlightText(rawText, rawQuery) {
  const text = String(rawText ?? '');
  const q = String(rawQuery ?? '').trim();
  if (!q || q.length < 1) return escapeHtml(text);

  // Direct case-insensitive substring highlight first
  const escapedQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const directRe = new RegExp(`(${escapedQ})`, 'ig');
  if (directRe.test(text)) {
    return escapeHtml(text).replace(new RegExp(`(${escapeHtml(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'), '<mark>$1</mark>');
  }

  // Normalized Arabic word-level highlight fallback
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
    this.booksEndpoint = options.booksEndpoint ?? '/api/books';
    this.abortController = null;
    this.debounceTimer = null;
    this.setData(data);
  }

  setData(data) {
    this.data = data;
    this.hasBookCatalog = Boolean((Array.isArray(data.books) && data.books.length > 0) || this.booksEndpoint);

    this.boothIndex = data.booths.map((b) => {
      const arStr = `${b.publisherAr} ${b.categoryAr} ${b.code} القسم ${b.section}`;
      const enStr = `${b.publisherEn} ${b.categoryEn} ${b.code} section ${b.section}`;
      const arNorm = normalizeArabic(arStr);
      const enNorm = normalizeArabic(enStr);
      return {
        booth: b,
        codeNorm: b.code.toUpperCase(),
        compactCode: b.code.replace('-', '').toUpperCase(),
        arNorm,
        enNorm,
        tokens: [...new Set(`${arNorm} ${enNorm}`.split(' ').filter(w => w.length >= 3))],
      };
    });

    this.facilityIndex = data.facilities.map((f) => {
      const arNorm = normalizeArabic(`${f.nameAr} ${f.code || ''} ${f.noteAr || ''} ${f.type}`);
      const enNorm = normalizeArabic(`${f.nameEn} ${f.code || ''} ${f.noteEn || ''} ${f.type}`);
      return {
        facility: f,
        arNorm,
        enNorm,
        tokens: [...new Set(`${arNorm} ${enNorm}`.split(' ').filter(w => w.length >= 3))],
      };
    });

    this.sectionIndex = (data.venue.sections || []).map((s) => ({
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

  searchInstant(rawQuery) {
    const qNorm = normalizeArabic(rawQuery);
    if (!qNorm) return { publishers: [], facilities: [], sections: [], exactBooth: null };

    const codeGuess = normalizeBoothCode(rawQuery);
    const compactGuess = codeGuess.replace('-', '');
    const qTokens = qNorm.split(' ').filter(Boolean);

    let exactBooth = null;
    const publishers = [];

    for (const entry of this.boothIndex) {
      let score = 0;
      if (entry.codeNorm === codeGuess) {
        score = 1200;
        exactBooth = entry.booth;
      } else if (entry.compactCode === compactGuess) {
        score = 1050;
        exactBooth = entry.booth;
      } else if (entry.codeNorm.startsWith(codeGuess) && codeGuess.length >= 2) {
        score = 560;
      } else if (entry.arNorm.includes(qNorm) || entry.enNorm.includes(qNorm)) {
        const pubAr = normalizeArabic(entry.booth.publisherAr);
        const pubEn = normalizeArabic(entry.booth.publisherEn);
        score = (pubAr.startsWith(qNorm) || pubEn.startsWith(qNorm)) ? 460 : 250;
      } else if (qTokens.length > 1 && qTokens.every(tk => entry.arNorm.includes(tk) || entry.enNorm.includes(tk))) {
        score = 170;
      } else {
        score = this.fuzzyTokenScore(qTokens, entry.tokens);
      }

      if (score > 0) publishers.push({ score, booth: entry.booth });
    }

    publishers.sort((a, b) => b.score - a.score || a.booth.code.localeCompare(b.booth.code));

    const facilities = [];
    for (const entry of this.facilityIndex) {
      let score = 0;
      if (entry.arNorm.includes(qNorm) || entry.enNorm.includes(qNorm)) score = 300;
      else score = this.fuzzyTokenScore(qTokens, entry.tokens);
      if (score > 0) facilities.push({ score, facility: entry.facility });
    }
    facilities.sort((a, b) => b.score - a.score);

    const sections = this.sectionIndex
      .filter(s => s.arNorm === qNorm || s.enNorm === qNorm || (qNorm.length === 1 && s.section.id.toLowerCase() === qNorm))
      .map(s => s.section);

    return {
      publishers: publishers.map(p => p.booth),
      facilities: facilities.map(f => f.facility),
      sections,
      exactBooth: (publishers.length === 1 && exactBooth) || (exactBooth && codeGuess === exactBooth.code) ? exactBooth : null,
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

    if (!this.hasBookCatalog) {
      onDone?.([]);
      return;
    }

    const trimmed = rawQuery.trim();
    if (!trimmed || trimmed.length < 2) {
      onDone?.([]);
      return;
    }

    onStart?.();
    this.debounceTimer = setTimeout(async () => {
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
        // Static Nginx / Laravel Forge static deployments without a /api/books route return 404:
        // seamlessly fall back to the loaded data/books.json catalog while keeping 5xx server failures reported.
        if ((res.status === 404 || res.status === 403) && Array.isArray(this.data.books)) {
          this.staticBooksFallback = true;
          onDone?.(this.searchLocalBooks(trimmed));
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = await res.json();
        const apiBooks = payload.books || [];
        // Supplement with local fuzzy matches if API only did exact match
        if (apiBooks.length === 0 && Array.isArray(this.data.books)) {
          onDone?.(this.searchLocalBooks(trimmed));
        } else {
          onDone?.(apiBooks);
        }
      } catch (err) {
        if (err.name === 'AbortError') return;
        // Offline mode fallback: if local catalog snapshot is loaded in memory, serve offline results!
        if (typeof navigator !== 'undefined' && navigator.onLine === false && Array.isArray(this.data.books)) {
          onDone?.(this.searchLocalBooks(trimmed));
          return;
        }
        onError?.(err);
      }
    }, 220);
  }

  getRecentSearches() {
    try {
      const raw = localStorage.getItem(RECENT_KEY);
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
      localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 6)));
    } catch {
      // ignore
    }
  }

  clearRecentSearches() {
    try { localStorage.removeItem(RECENT_KEY); } catch { /* ignore */ }
  }
}

export { DiscoveryEngine as HybridSearchEngine };
