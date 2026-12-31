const ARABIC_LETTER_TO_SECTION = {
  'ا': 'A', 'أ': 'A', 'إ': 'A',
  'ب': 'B',
  'ج': 'C', 'س': 'C',
  'د': 'D',
  'ه': 'E',
  'ف': 'F',
  'ج': 'G',
};

export function normalizeArabic(text) {
  if (!text) return '';
  return String(text)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // strip diacritics & tatweel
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
  // Match e.g. "a12", "a-12", "a012", "أ12", "أ-12"
  const m = cleaned.match(/^([a-gاأإبجدهف])[-]?(\d{1,3})$/i);
  if (!m) return cleaned.toUpperCase();
  const rawLetter = m[1];
  const sec = /[a-g]/i.test(rawLetter)
    ? rawLetter.toUpperCase()
    : (ARABIC_LETTER_TO_SECTION[rawLetter] || rawLetter.toUpperCase());
  const num = String(parseInt(m[2], 10)).padStart(2, '0');
  return `${sec}-${num}`;
}

export class HybridSearchEngine {
  constructor(data) {
    this.data = data;
    this.abortController = null;
    this.debounceTimer = null;

    // Pre-build normalized client-side index for 0ms instant search
    this.boothIndex = data.booths.map(b => ({
      booth: b,
      codeNorm: b.code.toUpperCase(),
      compactCode: b.code.replace('-', '').toUpperCase(),
      arNorm: normalizeArabic(`${b.publisherAr} ${b.categoryAr} ${b.code}`),
      enNorm: normalizeArabic(`${b.publisherEn} ${b.categoryEn} ${b.code}`),
    }));

    this.facilityIndex = data.facilities.map(f => ({
      facility: f,
      arNorm: normalizeArabic(`${f.nameAr} ${f.code || ''} ${f.noteAr || ''} ${f.type}`),
      enNorm: normalizeArabic(`${f.nameEn} ${f.code || ''} ${f.noteEn || ''} ${f.type}`),
    }));
  }

  searchInstant(rawQuery) {
    const qNorm = normalizeArabic(rawQuery);
    if (!qNorm) return { publishers: [], facilities: [], exactBooth: null };

    const codeGuess = normalizeBoothCode(rawQuery);
    const compactGuess = codeGuess.replace('-', '');

    let exactBooth = null;
    const publishers = [];

    for (const entry of this.boothIndex) {
      let score = 0;
      if (entry.codeNorm === codeGuess) {
        score = 1000;
        exactBooth = entry.booth;
      } else if (entry.compactCode === compactGuess) {
        score = 900;
        exactBooth = entry.booth;
      } else if (entry.codeNorm.startsWith(codeGuess)) {
        score = 500;
      } else if (entry.arNorm.includes(qNorm) || entry.enNorm.includes(qNorm)) {
        // Boost prefix match on publisher name
        const pubAr = normalizeArabic(entry.booth.publisherAr);
        const pubEn = normalizeArabic(entry.booth.publisherEn);
        score = (pubAr.startsWith(qNorm) || pubEn.startsWith(qNorm)) ? 400 : 200;
      } else {
        // Token-wise match
        const tokens = qNorm.split(' ').filter(Boolean);
        if (tokens.length > 1 && tokens.every(tk => entry.arNorm.includes(tk) || entry.enNorm.includes(tk))) {
          score = 120;
        }
      }
      if (score > 0) publishers.push({ score, booth: entry.booth });
    }

    publishers.sort((a, b) => b.score - a.score || a.booth.code.localeCompare(b.booth.code));

    const facilities = [];
    for (const entry of this.facilityIndex) {
      if (entry.arNorm.includes(qNorm) || entry.enNorm.includes(qNorm)) {
        facilities.push(entry.facility);
      }
    }

    return {
      publishers: publishers.map(p => p.booth),
      facilities,
      exactBooth: publishers.length === 1 && exactBooth ? exactBooth : (exactBooth && codeGuess === exactBooth.code ? exactBooth : null),
    };
  }

  searchBooksAsync(rawQuery, { onStart, onDone, onError }) {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    if (this.abortController) this.abortController.abort();

    const trimmed = rawQuery.trim();
    if (!trimmed || trimmed.length < 2) {
      onDone([]);
      return;
    }

    onStart?.();
    this.debounceTimer = setTimeout(async () => {
      this.abortController = new AbortController();
      try {
        const res = await fetch(`/api/books?q=${encodeURIComponent(trimmed)}`, {
          signal: this.abortController.signal,
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = await res.json();
        onDone?.(payload.books || []);
      } catch (err) {
        if (err.name === 'AbortError') return;
        onError?.(err);
      }
    }, 250);
  }
}
