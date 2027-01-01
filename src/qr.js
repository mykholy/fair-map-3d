/**
 * Nazzem Spatial Engine v3.0 — Universal ISO/IEC 18004 QR System (Phase 4)
 *
 * Features:
 * - Standards-compliant Byte-mode Reed-Solomon QR encoder across Versions 1..20 (up to 858 UTF-8 bytes at ECC Level L)
 * - Zero silent truncation: throws an explicit error if payload exceeds Version 20 capacity
 * - Deterministic BCH (18,6) Version Info generator for all versions >= 7
 * - Round-trip ISO/IEC 18004 Matrix & SVG QR Decoder (`decodeQRMatrix`, `decodeQRSvg`) for automated QA verification
 * - Crisp SVG, high-resolution Canvas PNG download, Print-Ready Signage Card, and Bulk Admin QR Sheet generators
 */

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a, b) {
  return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];
}

function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecCount) {
  const gen = rsGenerator(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const factor = res[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return res.slice(data.length);
}

// ISO/IEC 18004 Version 1..20 specs (ECC Level L):
// [totalCodewords, ecPerBlock, blocksG1, dataPerG1, blocksG2, dataPerG2, alignCoords]
const VERSIONS = [
  null,
  [26, 7, 1, 19, 0, 0, []],
  [44, 10, 1, 34, 0, 0, [6, 18]],
  [70, 15, 1, 55, 0, 0, [6, 22]],
  [100, 20, 1, 80, 0, 0, [6, 26]],
  [134, 26, 1, 108, 0, 0, [6, 30]],
  [172, 18, 2, 68, 0, 0, [6, 34]],
  [196, 20, 2, 78, 0, 0, [6, 22, 38]],
  [242, 24, 2, 97, 0, 0, [6, 24, 42]],
  [292, 30, 2, 116, 0, 0, [6, 26, 46]],
  [346, 18, 2, 68, 2, 69, [6, 28, 50]],
  [404, 20, 4, 81, 0, 0, [6, 30, 54]],
  [466, 24, 2, 92, 2, 93, [6, 32, 58]],
  [532, 26, 4, 107, 0, 0, [6, 34, 62]],
  [581, 30, 3, 115, 1, 116, [6, 26, 46, 66]],
  [655, 22, 5, 87, 1, 88, [6, 26, 48, 70]],
  [733, 24, 5, 98, 1, 99, [6, 26, 50, 74]],
  [815, 28, 1, 107, 5, 108, [6, 30, 54, 78]],
  [901, 30, 5, 120, 1, 121, [6, 30, 56, 82]],
  [991, 28, 3, 113, 4, 114, [6, 30, 58, 86]],
  [1085, 28, 3, 107, 5, 108, [6, 34, 62, 90]],
];

const FORMAT_BITS_L = [
  0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976,
];

function computeVersionInfoBits(ver) {
  let rem = ver << 12;
  for (let i = 17; i >= 12; i--) {
    if ((rem >> i) & 1) {
      rem ^= (0x1f25 << (i - 12));
    }
  }
  return (ver << 12) | (rem & 0xfff);
}

function buildFunctionPatternMask(ver) {
  const [, , , , , , align] = VERSIONS[ver];
  const size = ver * 4 + 17;
  const mat = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

  const setFunc = (r, c, val) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      mat[r][c] = val ? 1 : 0;
      isFunc[r][c] = 1;
    }
  };

  const placeFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(r0 + dr, c0 + dc, inOuter && (onBorder || inCenter));
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  for (const r of align) {
    for (const c of align) {
      if (isFunc[r][c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunc(r + dr, c + dc, dark);
        }
      }
    }
  }

  for (let i = 8; i < size - 8; i++) {
    if (!isFunc[6][i]) setFunc(6, i, i % 2 === 0);
    if (!isFunc[i][6]) setFunc(i, 6, i % 2 === 0);
  }

  setFunc(size - 8, 8, 1);
  for (let i = 0; i < 9; i++) {
    if (!isFunc[8][i]) setFunc(8, i, 0);
    if (!isFunc[i][8]) setFunc(i, 8, 0);
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, 0);
    setFunc(size - 1 - i, 8, 0);
  }

  if (ver >= 7) {
    const vbits = computeVersionInfoBits(ver);
    for (let i = 0; i < 18; i++) {
      const bit = (vbits >> i) & 1;
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setFunc(r, c, bit);
      setFunc(c, r, bit);
    }
  }

  return { mat, isFunc, size };
}

export function encodeQRMatrix(text) {
  const bytes = new TextEncoder().encode(String(text ?? ''));
  let ver = 1;
  const maxVer = VERSIONS.length - 1;
  while (ver <= maxVer) {
    const [, , b1, d1, b2, d2] = VERSIONS[ver];
    const capBytes = b1 * d1 + b2 * d2;
    const headerBits = 4 + (ver >= 10 ? 16 : 8);
    if (bytes.length * 8 + headerBits <= capBytes * 8) break;
    ver++;
  }
  if (ver > maxVer) {
    throw new Error(`QR payload length (${bytes.length} bytes) exceeds maximum supported Version ${maxVer} capacity.`);
  }

  const [, ecPerBlock, b1, d1, b2, d2] = VERSIONS[ver];
  const totalData = b1 * d1 + b2 * d2;

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, ver >= 10 ? 16 : 8);
  for (const b of bytes) pushBits(b, 8);
  for (let i = 0; i < 4 && bits.length < totalData * 8; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCW = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    dataCW.push(val);
  }
  const padBytes = [0xec, 0x11];
  let pi = 0;
  while (dataCW.length < totalData) dataCW.push(padBytes[pi++ % 2]);

  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let i = 0; i < b1; i++) {
    const blk = dataCW.slice(offset, offset + d1);
    offset += d1;
    dataBlocks.push(blk);
    ecBlocks.push(rsEncode(blk, ecPerBlock));
  }
  for (let i = 0; i < b2; i++) {
    const blk = dataCW.slice(offset, offset + d2);
    offset += d2;
    dataBlocks.push(blk);
    ecBlocks.push(rsEncode(blk, ecPerBlock));
  }

  const finalBits = [];
  const maxD = Math.max(d1, d2);
  for (let i = 0; i < maxD; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) {
        for (let b = 7; b >= 0; b--) finalBits.push((blk[i] >> b) & 1);
      }
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const blk of ecBlocks) {
      for (let b = 7; b >= 0; b--) finalBits.push((blk[i] >> b) & 1);
    }
  }

  const { mat, isFunc, size } = buildFunctionPatternMask(ver);

  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (!isFunc[row][c]) {
          const bit = bitIdx < finalBits.length ? finalBits[bitIdx++] : 0;
          const masked = ((row + c) % 2 === 0) ? (bit ^ 1) : bit;
          mat[row][c] = masked;
        }
      }
    }
    upward = !upward;
  }

  const fmt = FORMAT_BITS_L[0];
  const fbit = (i) => (fmt >> i) & 1;
  for (let i = 0; i <= 5; i++) mat[8][i] = fbit(14 - i);
  mat[8][7] = fbit(8);
  mat[8][8] = fbit(7);
  mat[7][8] = fbit(6);
  for (let i = 0; i <= 5; i++) mat[5 - i][8] = fbit(5 - i);
  for (let i = 0; i < 8; i++) mat[8][size - 1 - i] = fbit(i);
  for (let i = 0; i < 7; i++) mat[size - 7 + i][8] = fbit(14 - i);

  return mat;
}

/**
 * Decodes an ISO/IEC 18004 QR matrix (Versions 1..20, Mask 0..7, Byte mode) back into its exact UTF-8 string.
 * Used for deterministic round-trip QR verification in automated E2E & unit tests.
 */
export function decodeQRMatrix(mat) {
  if (!Array.isArray(mat) || mat.length < 21) throw new Error('Invalid QR matrix');
  const size = mat.length;
  const ver = Math.round((size - 17) / 4);
  if (ver < 1 || ver >= VERSIONS.length) throw new Error(`Unsupported QR version: ${ver}`);

  // Read format bits to identify active mask pattern (0..7)
  let fmtRead = 0;
  for (let i = 0; i <= 5; i++) fmtRead = (fmtRead << 1) | (mat[8][i] & 1);
  fmtRead = (fmtRead << 1) | (mat[8][7] & 1);
  fmtRead = (fmtRead << 1) | (mat[8][8] & 1);
  fmtRead = (fmtRead << 1) | (mat[7][8] & 1);
  for (let i = 5; i >= 0; i--) fmtRead = (fmtRead << 1) | (mat[i][8] & 1);
  const unmaskedFmt = fmtRead ^ 0x5412;
  const maskId = (unmaskedFmt >> 10) & 0b111;

  const maskFn = (r, c) => {
    switch (maskId) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  };

  const { isFunc } = buildFunctionPatternMask(ver);
  const rawBits = [];
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (!isFunc[row][c]) {
          const bit = mat[row][c] & 1;
          rawBits.push(maskFn(row, c) ? (bit ^ 1) : bit);
        }
      }
    }
    upward = !upward;
  }

  const codewords = [];
  for (let i = 0; i + 7 < rawBits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | rawBits[i + j];
    codewords.push(val);
  }

  const [, , b1, d1, b2, d2] = VERSIONS[ver];
  const totalBlocks = b1 + b2;
  const blocks = Array.from({ length: totalBlocks }, (_, idx) => new Uint8Array(idx < b1 ? d1 : d2));
  const maxD = Math.max(d1, d2);
  let cwIdx = 0;
  for (let i = 0; i < maxD; i++) {
    for (let bIdx = 0; bIdx < totalBlocks; bIdx++) {
      if (i < blocks[bIdx].length && cwIdx < codewords.length) {
        blocks[bIdx][i] = codewords[cwIdx++];
      }
    }
  }

  const dataBits = [];
  for (const blk of blocks) {
    for (const byte of blk) {
      for (let b = 7; b >= 0; b--) dataBits.push((byte >> b) & 1);
    }
  }

  const readBits = (start, len) => {
    let v = 0;
    for (let i = 0; i < len; i++) v = (v << 1) | (dataBits[start + i] || 0);
    return v;
  };

  const mode = readBits(0, 4);
  if (mode !== 0b0100) throw new Error(`Expected Byte mode (4), got ${mode}`);
  const lenBits = ver >= 10 ? 16 : 8;
  const byteLen = readBits(4, lenBits);
  const out = new Uint8Array(byteLen);
  let cursor = 4 + lenBits;
  for (let i = 0; i < byteLen; i++) {
    out[i] = readBits(cursor, 8);
    cursor += 8;
  }
  return new TextDecoder().decode(out);
}

/**
 * Parses a QR `<svg>` generated by `generateQRSvg` back into its module matrix and decodes its UTF-8 text.
 */
export function decodeQRSvg(svgMarkup) {
  const vbMatch = String(svgMarkup).match(/viewBox="0 0 (\d+) \1"/);
  if (!vbMatch) throw new Error('Missing QR SVG viewBox');
  const total = Number(vbMatch[1]);
  const quiet = 3;
  const n = total - quiet * 2;
  const mat = Array.from({ length: n }, () => new Int8Array(n).fill(0));
  const pathRe = /M(\d+),(\d+)h1v1h-1z/g;
  let m;
  while ((m = pathRe.exec(svgMarkup)) !== null) {
    const c = Number(m[1]) - quiet;
    const r = Number(m[2]) - quiet;
    if (r >= 0 && r < n && c >= 0 && c < n) mat[r][c] = 1;
  }
  return decodeQRMatrix(mat);
}

export function generateQRSvg(text, pixelSize = 148) {
  const mat = encodeQRMatrix(text);
  const n = mat.length;
  const quiet = 3;
  const total = n + quiet * 2;
  let path = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c] === 1) {
        path += `M${c + quiet},${r + quiet}h1v1h-1z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${pixelSize}" height="${pixelSize}" role="img" aria-label="QR Code"><rect width="${total}" height="${total}" fill="#ffffff" rx="2"/><path d="${path}" fill="#14212e"/></svg>`;
}

export function generateQRPngDataUrl(text, pixelSize = 512) {
  if (typeof document === 'undefined') return '';
  const mat = encodeQRMatrix(text);
  const n = mat.length;
  const quiet = 4;
  const total = n + quiet * 2;
  const canvas = document.createElement('canvas');
  canvas.width = pixelSize;
  canvas.height = pixelSize;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, pixelSize, pixelSize);

  const cell = pixelSize / total;
  ctx.fillStyle = '#14212e';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c] === 1) {
        ctx.fillRect(
          Math.floor((c + quiet) * cell),
          Math.floor((r + quiet) * cell),
          Math.ceil(cell),
          Math.ceil(cell)
        );
      }
    }
  }
  return canvas.toDataURL('image/png');
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generatePrintableQRCardHtml({ title, subtitle, code, floorName, url, isCheckpoint = false, venueName = 'Nazzem Spatial' }) {
  const qrSvg = generateQRSvg(url, 240);
  const badgeLabel = isCheckpoint ? 'نقطة بداية · أنت هنا · YOU ARE HERE' : (code || 'POI');
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${escapeXml(title)} — QR Card</title>
  <style>
    body { font-family: system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif; background:#f1f5f9; margin:0; padding:24px; display:flex; justify-content:center; }
    .qr-card { background:#fff; border:2px solid #0f172a; border-radius:20px; width:380px; padding:28px 24px; text-align:center; box-shadow:0 10px 30px rgba(0,0,0,0.08); }
    .venue { font-size:12px; font-weight:700; color:#475569; letter-spacing:0.04em; text-transform:uppercase; margin-bottom:8px; }
    .badge { display:inline-block; background:${isCheckpoint ? '#0b7a43' : '#ff5a1f'}; color:#fff; font-weight:700; font-size:13px; padding:5px 14px; border-radius:999px; margin-bottom:10px; }
    h1 { font-size:20px; margin:6px 0; color:#0f172a; }
    .sub { font-size:13px; color:#475569; margin:0 0 16px; }
    .qr-wrap { display:inline-block; padding:12px; border:1px solid #e2e8f0; border-radius:14px; background:#fff; }
    .hint { font-size:12px; color:#334155; margin-top:14px; line-height:1.5; }
    .url { font-size:10px; color:#64748b; word-break:break-all; margin-top:8px; direction:ltr; }
    @media print { body { background:#fff; padding:0; } .qr-card { box-shadow:none; page-break-inside:avoid; } .no-print { display:none; } }
  </style>
</head>
<body>
  <div class="qr-card">
    <div class="venue">${escapeXml(venueName)}</div>
    <div class="badge">${escapeXml(badgeLabel)}</div>
    <h1>${escapeXml(title)}</h1>
    <p class="sub">${escapeXml(subtitle || '')}${floorName ? ` · ${escapeXml(floorName)}` : ''}</p>
    <div class="qr-wrap">${qrSvg}</div>
    <div class="hint">${isCheckpoint ? 'امسح الرمز لتحديد موقعك الحالي وبدء الملاحة الذكية' : 'امسح الرمز لفتح الموقع والمسار المباشر على جوالك'}<br/>Scan to open indoor navigation on your phone</div>
    <div class="url">${escapeXml(url)}</div>
    <button class="no-print" onclick="window.print()" style="margin-top:16px;padding:8px 18px;border-radius:8px;border:0;background:#1565d8;color:#fff;font-weight:700;cursor:pointer;">🖨️ طباعة البطاقة · Print</button>
  </div>
</body>
</html>`;
}

export function generateBulkQRPrintableHtml(items, venueName = 'Nazzem Spatial') {
  const cardsHtml = items.map((item) => `
    <div class="bulk-card">
      <div class="v">${escapeXml(venueName)}</div>
      <div class="b ${item.isCheckpoint ? 'cp' : ''}">${escapeXml(item.isCheckpoint ? `CHECKPOINT · ${item.code}` : item.code)}</div>
      <h2>${escapeXml(item.title)}</h2>
      <div class="f">${escapeXml(item.floorName || '')}</div>
      <div class="q">${generateQRSvg(item.url, 156)}</div>
      <div class="u">${escapeXml(item.url)}</div>
    </div>
  `).join('');

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${escapeXml(venueName)} — Bulk QR Signage Sheet (${items.length})</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin:20px; background:#f8fafc; color:#0f172a; }
    .bar { display:flex; justify-content:space-between; align-items:center; margin-bottom:18px; padding:12px 16px; background:#fff; border-radius:12px; border:1px solid #cbd5e1; }
    .grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(230px, 1fr)); gap:16px; }
    .bulk-card { background:#fff; border:1.5px solid #1e293b; border-radius:14px; padding:14px; text-align:center; page-break-inside:avoid; }
    .v { font-size:10px; color:#64748b; font-weight:700; text-transform:uppercase; }
    .b { display:inline-block; margin:6px 0; padding:3px 10px; border-radius:999px; background:#ff5a1f; color:#fff; font-size:11px; font-weight:700; }
    .b.cp { background:#0b7a43; }
    h2 { font-size:14px; margin:4px 0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .f { font-size:11px; color:#475569; margin-bottom:8px; }
    .u { font-size:9px; color:#64748b; word-break:break-all; direction:ltr; margin-top:6px; }
    @media print { body { background:#fff; margin:0; } .bar { display:none; } }
  </style>
</head>
<body>
  <div class="bar">
    <strong>${escapeXml(venueName)} — بطاقات QR للطباعة (${items.length})</strong>
    <button onclick="window.print()" style="padding:8px 16px;border:0;border-radius:8px;background:#1565d8;color:#fff;font-weight:700;cursor:pointer;">🖨️ طباعة الكل · Print All</button>
  </div>
  <div class="grid">${cardsHtml}</div>
</body>
</html>`;
}
