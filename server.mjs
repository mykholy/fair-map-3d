/**
 * server.mjs — Security-Hardened Static & Optional Backend Reference Server (Nazzem Spatial Engine v3.0)
 *
 * Security controls (Phase 15):
 * - Strict `ROOT + path.sep` canonical path-traversal boundary
 * - Public asset allowlist (`index.html`, `styles.css`, `sw.js`, `src/`, `vendor/`, `data/`):
 *   blocks `/package.json`, `/.git`, `/.env`, `/server.mjs`, `/docs`, `/tests`, `/scripts`, `/deploy`, `/types` with 403
 * - Content-Security-Policy, X-Content-Type-Options: nosniff, Referrer-Policy, and configurable frame-ancestors
 * - Request body limit (2 MB -> 413 Payload Too Large)
 * - Constant-time `crypto.timingSafeEqual` Bearer token verification on administrative `/api/studio/publish`
 * - Server-side-only AI credential handling on `/api/ai/guide`
 */
import http from 'node:http';
import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const ROOT_PREFIX = ROOT.endsWith(sep) ? ROOT : ROOT + sep;
const PORT = Number(process.env.PORT || 4173);
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB JSON API ceiling

const ALLOWED_EXACT_FILES = new Set(['/index.html', '/styles.css', '/sw.js']);
const ALLOWED_DIR_PREFIXES = ['/src/', '/vendor/', '/data/'];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/geo+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.dxf': 'text/plain; charset=utf-8',
};

const FRAME_ANCESTORS = process.env.ALLOWED_FRAME_ANCESTORS || "'self'";
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(), camera=(), payment=()',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "connect-src 'self'",
    "worker-src 'self'",
    `frame-ancestors ${FRAME_ANCESTORS}`,
  ].join('; '),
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

function sendJson(res, status, payload) {
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolveBody, rejectBody) => {
    let bytes = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes > maxBytes) {
        rejectBody(Object.assign(new Error('PAYLOAD_TOO_LARGE'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolveBody(raw ? JSON.parse(raw) : {});
      } catch {
        rejectBody(Object.assign(new Error('INVALID_JSON'), { statusCode: 400 }));
      }
    });
    req.on('error', rejectBody);
  });
}

function verifyAdminToken(authHeader) {
  const configured = process.env.STUDIO_ADMIN_TOKEN || '';
  if (!configured || !authHeader || !authHeader.startsWith('Bearer ')) return false;
  const provided = authHeader.slice(7).trim();
  const a = Buffer.from(configured, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const booksCatalog = JSON.parse(await readFile(join(ROOT, 'data', 'books.json'), 'utf8'));
const inMemoryPublishedVersions = [];

const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, `http://localhost:${PORT}`);
  } catch {
    sendJson(res, 400, { error: 'Malformed request URL' });
    return;
  }

  if (url.pathname === '/map' || url.pathname === '/map/') {
    url.pathname = '/index.html';
  } else if (url.pathname.startsWith('/map/')) {
    url.pathname = url.pathname.slice(4);
  }

  // 1. Health check endpoint (/api/health)
  if (url.pathname === '/api/health' && req.method === 'GET') {
    sendJson(res, 200, {
      status: 'ok',
      engine: 'nazzem-spatial-engine',
      version: '3.0.0',
      aiServerConfigured: Boolean(process.env.NAZZEM_AI_API_KEY),
      uptimeSec: Math.round(process.uptime()),
    });
    return;
  }

  // 2. Multi-industry Venue Registry (/api/venues)
  if (url.pathname === '/api/venues' && req.method === 'GET') {
    sendJson(res, 200, {
      venues: [
        { id: 'riyadh', venueType: 'exhibition', nameAr: 'معرض الرياض الدولي للكتاب', nameEn: 'Riyadh International Book Fair', floors: 2 },
        { id: 'mall', venueType: 'mall', nameAr: 'أفنيو مول التجاري', nameEn: 'Nazzem Avenue Mall', floors: 2 },
        { id: 'hospital', venueType: 'hospital', nameAr: 'مدينة نَظِّم الطبية', nameEn: 'Nazzem Medical City', floors: 2 },
        { id: 'office', venueType: 'office', nameAr: 'مقر التقنية والابتكار', nameEn: 'Nazzem Tech Innovation HQ', floors: 2 },
      ],
    });
    return;
  }

  // 3. Async Books Search API (/api/books?q=...)
  if (url.pathname === '/api/books' && req.method === 'GET') {
    const q = normalizeArabic(url.searchParams.get('q') || '').slice(0, 120);
    if (url.searchParams.get('fail') === '1') {
      sendJson(res, 503, { error: 'Book service temporarily unavailable' });
      return;
    }
    const matches = q
      ? booksCatalog.filter(b => {
          const hay = normalizeArabic(`${b.titleAr} ${b.titleEn} ${b.authorAr} ${b.authorEn} ${b.isbn} ${b.booths.join(' ')}`);
          return hay.includes(q);
        })
      : [];
    setTimeout(() => {
      sendJson(res, 200, { query: q, count: matches.length, books: matches });
    }, 80);
    return;
  }

  // 4. Server-side AI Guide Proxy (/api/ai/guide) — keeps LLM credentials strictly server-side
  if (url.pathname === '/api/ai/guide' && req.method === 'POST') {
    try {
      await readJsonBody(req, 32 * 1024);
      if (!process.env.NAZZEM_AI_API_KEY) {
        sendJson(res, 200, {
          provider: 'local-deterministic',
          llmConfigured: false,
          note: 'No server LLM key configured; client deterministic spatial intent resolver handles execution locally.',
        });
        return;
      }
      sendJson(res, 200, { provider: 'local-deterministic', llmConfigured: true });
    } catch (err) {
      sendJson(res, err.statusCode || 400, { error: err.message });
    }
    return;
  }

  // 5. Authorized Studio Map Publishing Endpoint (/api/studio/publish)
  if (url.pathname === '/api/studio/publish' && req.method === 'POST') {
    if (!verifyAdminToken(req.headers.authorization || '')) {
      sendJson(res, 401, { error: 'UNAUTHORIZED: Valid Bearer STUDIO_ADMIN_TOKEN required to publish server-side.' });
      return;
    }
    try {
      const body = await readJsonBody(req, MAX_BODY_BYTES);
      if (!body?.dataset?.venue) {
        sendJson(res, 400, { error: 'INVALID_VENUE_PAYLOAD' });
        return;
      }
      const record = {
        versionId: `srv-${Date.now()}`,
        label: String(body.label || 'Published Version').slice(0, 120),
        publishedAt: new Date().toISOString(),
      };
      inMemoryPublishedVersions.unshift(record);
      sendJson(res, 200, { ok: true, version: record });
    } catch (err) {
      sendJson(res, err.statusCode || 400, { error: err.message });
    }
    return;
  }

  // 6. Strict Public Static File Allowlist & Path-Traversal Guard
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, SECURITY_HEADERS);
    res.end('Method Not Allowed');
    return;
  }

  let relPath;
  try {
    relPath = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400, SECURITY_HEADERS);
    res.end('Bad Request');
    return;
  }

  if (relPath === '/' || relPath === '/map' || relPath === '/map/') {
    relPath = '/index.html';
  }

  // Block null bytes, hidden dotfiles (/.git, /.env), and any path outside the public static allowlist
  if (
    relPath.includes('\0') ||
    relPath.split('/').some(seg => seg.startsWith('.')) ||
    (!ALLOWED_EXACT_FILES.has(relPath) && !ALLOWED_DIR_PREFIXES.some(prefix => relPath.startsWith(prefix)))
  ) {
    res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const filePath = resolve(join(ROOT, '.' + relPath));
  if (!filePath.startsWith(ROOT_PREFIX)) {
    res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  try {
    const buf = await readFile(filePath);
    const mime = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': mime,
      'Cache-Control': 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : buf);
  } catch {
    res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Nazzem Spatial Engine v3.0 server running on http://localhost:${PORT}`);
});
