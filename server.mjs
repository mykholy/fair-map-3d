import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const PORT = Number(process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
};

function normalizeArabic(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

const booksCatalog = JSON.parse(await readFile(join(ROOT, 'data', 'books.json'), 'utf8'));

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  // Async Books Search API (/api/books?q=...)
  if (url.pathname === '/api/books') {
    const q = normalizeArabic(url.searchParams.get('q') || '');
    if (url.searchParams.get('fail') === '1') {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Book service temporarily unavailable' }));
      return;
    }
    const matches = q
      ? booksCatalog.filter(b => {
          const hay = normalizeArabic(`${b.titleAr} ${b.titleEn} ${b.authorAr} ${b.authorEn} ${b.isbn} ${b.booths.join(' ')}`);
          return hay.includes(q);
        })
      : [];
    // Slight realistic async latency to demonstrate progressive UI loading
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ query: q, count: matches.length, books: matches }));
    }, 160);
    return;
  }

  // Static files
  let relPath = decodeURIComponent(url.pathname);
  if (relPath === '/' || relPath === '/map' || relPath === '/map/') relPath = '/index.html';
  const filePath = resolve(join(ROOT, relPath));
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  try {
    const buf = await readFile(filePath);
    const mime = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-cache' });
    res.end(buf);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`fair-map-3d server running on http://localhost:${PORT}`);
});
