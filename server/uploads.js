// Image uploads: checked by their actual bytes (not the file name or the browser's
// claim), at most 5 MB, stored under UPLOAD_DIR (a persistent volume in
// production) with a server-made name; metadata goes into the `media` table.
import { mkdir, writeFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { query } from './db.js';
import { config } from './config.js';
import { HttpError } from './validate.js';

export const MAX_UPLOAD = 5 * 1024 * 1024;
const TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif' };
const MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif' };

// What the bytes really are (PNG, JPEG, WebP, AVIF), or null. SVG is refused on
// purpose: it can carry script.
export function sniff(b) {
  if (b.length >= 8 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.length >= 12 && b.toString('latin1', 4, 8) === 'ftyp' && /^avi[fs]$/.test(b.toString('latin1', 8, 12))) return 'image/avif';
  return null;
}

const folderOf = (f) => String(f || 'images').toLowerCase().split('/')
  .map((x) => x.replace(/[^a-z0-9-]/g, '').slice(0, 40)).filter(Boolean).slice(0, 3).join('/') || 'images';

export async function saveUpload(buf, { declared, folder, originalName }) {
  if (!buf.length) throw new HttpError(400, 'The file is empty.');
  if (buf.length > MAX_UPLOAD) throw new HttpError(413, 'Images can be up to 5 MB.');
  const real = sniff(buf);
  if (!real) throw new HttpError(415, 'Only PNG, JPEG, WebP or AVIF images can be uploaded.');
  if (declared && TYPES[declared] && declared !== real) throw new HttpError(415, 'The file is not the kind of image its name says.');
  const rel = `${folderOf(folder)}/${new Date().getUTCFullYear()}/${Date.now().toString(36)}-${randomBytes(6).toString('hex')}.${TYPES[real]}`;
  const abs = join(config.uploadDir, ...rel.split('/'));
  await mkdir(join(abs, '..'), { recursive: true });
  await writeFile(abs, buf, { flag: 'wx' });
  await query('INSERT INTO media (path, mime, bytes, original_name) VALUES (?, ?, ?, ?)',
    [rel, real, buf.length, String(originalName || '').slice(0, 255) || null]);
  return `/uploads/${rel}`;
}

// GET /uploads/<path>: only files inside UPLOAD_DIR with an image extension.
export async function serveUpload(req, res, urlPath) {
  let rel;
  try { rel = decodeURIComponent(urlPath.slice('/uploads/'.length)); } catch { rel = ''; }
  const ext = (rel.match(/\.([a-z0-9]+)$/) || [])[1];
  const abs = resolve(config.uploadDir, rel);
  if (!rel || !MIME[ext] || rel.includes('..') || !abs.startsWith(config.uploadDir + sep)) { res.writeHead(404).end(); return; }
  let st;
  try { st = await stat(abs); } catch { res.writeHead(404).end(); return; }
  if (!st.isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, {
    'Content-Type': MIME[ext], 'Content-Length': st.size,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cross-Origin-Resource-Policy': 'cross-origin', // the public site (another origin) shows them
  });
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(abs).pipe(res);
}
