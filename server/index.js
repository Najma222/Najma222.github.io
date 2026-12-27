// Starfall CMS server: one small Node process (no framework).
//   /api/...     JSON API (server/api.js)
//   /uploads/... uploaded images from UPLOAD_DIR (a persistent volume)
//   everything else: the built site from dist/ (garden, /website/, /admin/)
// Start: npm start   (production: NODE_ENV=production, see docs/RAILWAY.md)
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { brotliCompress, gzip, constants as Z } from 'node:zlib';
import { promisify } from 'node:util';
import { stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { config } from './config.js';
import { handleApi } from './api.js';
import { serveUpload } from './uploads.js';
import { migrate, seed } from './migrate.js';
import { closeDb } from './db.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wasm': 'application/wasm',
};

// The admin page gets a strict Content-Security-Policy: scripts only from this
// site, data only from this API, no framing.
const ADMIN_CSP = [
  "default-src 'self'", "script-src 'self'", "connect-src 'self'",
  "img-src 'self' https: data: blob:", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
].join('; ');

function baseHeaders(isAdmin) {
  const h = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': isAdmin ? 'DENY' : 'SAMEORIGIN',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  };
  if (config.cookieSecure) h['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  if (isAdmin) { h['Content-Security-Policy'] = ADMIN_CSP; h['X-Robots-Tag'] = 'noindex, nofollow'; }
  return h;
}

// Text assets are compressed once (brotli or gzip) and kept in memory.
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.xml', '.webmanifest']);
const zCache = new Map();
const br = promisify(brotliCompress), gz = promisify(gzip);
async function compressed(file, mtime, enc) {
  const key = `${file}|${enc}`;
  const hit = zCache.get(key);
  if (hit && hit.mtime === mtime) return hit.buf;
  const raw = await readFile(file);
  const buf = enc === 'br' ? await br(raw, { params: { [Z.BROTLI_PARAM_QUALITY]: 9 } }) : await gz(raw, { level: 9 });
  zCache.set(key, { mtime, buf });
  return buf;
}

async function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { rel = '/'; }
  let file = resolve(config.distDir, '.' + rel);
  if (file !== config.distDir && !file.startsWith(config.distDir + sep)) { res.writeHead(404).end('Not found'); return; }
  let st = await stat(file).catch(() => null);
  if (st?.isDirectory()) {
    if (!pathname.endsWith('/')) { res.writeHead(301, { Location: pathname + '/' }).end(); return; }
    file = join(file, 'index.html');
    st = await stat(file).catch(() => null);
  }
  const isAdmin = rel.startsWith('/admin/');
  if (!st?.isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...baseHeaders(false) }).end('Not found');
    return;
  }
  const ext = extname(file).toLowerCase();
  const hashed = rel.startsWith('/assets/'); // Vite's content-hashed files
  const headers = {
    'Content-Type': TYPES[ext] || 'application/octet-stream',
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    Vary: 'Accept-Encoding',
    ...baseHeaders(isAdmin),
  };
  const accept = String(req.headers['accept-encoding'] || '');
  const enc = !COMPRESSIBLE.has(ext) || st.size < 1024 ? '' : /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : '';
  if (enc) {
    const buf = await compressed(file, st.mtimeMs, enc);
    res.writeHead(200, { ...headers, 'Content-Encoding': enc, 'Content-Length': buf.length });
    res.end(req.method === 'HEAD' ? undefined : buf);
    return;
  }
  res.writeHead(200, { ...headers, 'Content-Length': st.size });
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(file).pipe(res);
}

const server = createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400).end(); return; }
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
    if (url.pathname.startsWith('/uploads/')) return await serveUpload(req, res, url.pathname);
    return await serveStatic(req, res, url.pathname);
  } catch (e) {
    console.error('[server]', e);
    if (!res.headersSent) res.writeHead(500).end('Server error');
  }
});
server.requestTimeout = 60e3;
server.headersTimeout = 20e3;

async function main() {
  if (!config.databaseUrl) console.warn('[server] DATABASE_URL is not set: the API will answer 500/503 until it is.');
  if (config.isProd && !config.uploadDirSet) console.warn('[server] UPLOAD_DIR is not set: point it at a persistent volume (e.g. /data/uploads).');
  if (config.isProd && !config.publicUrl) console.warn('[server] PUBLIC_URL is not set: image URLs in the public snapshot use the request host.');
  if (config.migrateOnStart && config.databaseUrl) {
    try {
      await migrate({ log: (m) => console.log('[server]', m) });
      // SEED_ON_START=1: the starter content, only into empty tables (one-time on Railway)
      if (process.env.SEED_ON_START === '1') await seed({ log: (m) => console.log('[server]', m) });
    } catch (e) { console.error('[server] migration failed:', e.message); }
  }
  server.listen(config.port, () => console.log(`[server] listening on :${config.port} (dist: ${config.distDir}, uploads: ${config.uploadDir})`));
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { server.close(); closeDb().finally(() => process.exit(0)); });
main();
