// The JSON API.
//   Public (no session):  GET  /api/health, GET /api/public/portfolio (published only)
//   Auth:                 GET  /api/auth/session, POST /api/auth/login | logout | setup | password
//   Owner only (session cookie + X-CSRF-Token on every write):
//     GET    /api/admin/all
//     POST   /api/admin/projects            PATCH|DELETE /api/admin/projects/:id
//     POST   /api/admin/:collection         PATCH|DELETE /api/admin/:collection/:id
//            (skills, social_links, experience, education)
//     POST   /api/admin/reorder             { table, ids: [...] }
//     PUT    /api/admin/content/:key        { data, publish }
//     POST   /api/admin/content/:key/discard
//     DELETE /api/admin/content/:key/published
//     POST   /api/admin/uploads?folder=...  (raw image body)
//     POST   /api/admin/publish             (asks GitHub to rebuild the public site)
import { query, tx } from './db.js';
import { config } from './config.js';
import {
  createSession, getSession, destroySession, csrfOk, sessionCookie, clearCookie, clientIp,
  loginBlocked, recordAttempt, checkCredentials, normEmail, emailOk, passwordProblem,
  hasOwner, setupTokenOk, hashPassword, verifyPassword,
} from './auth.js';
import { HttpError, projectInput, collectionInput, COLLECTIONS, docInput } from './validate.js';
import { adminAll, publicPortfolio } from './portfolio.js';
import { saveUpload, MAX_UPLOAD } from './uploads.js';

const JSON_LIMIT = 512 * 1024;

function send(res, status, body, headers = {}) {
  const data = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(data);
}

function readBody(req, limit) {
  return new Promise((resolveP, reject) => {
    const len = Number(req.headers['content-length'] || 0);
    if (len > limit) { reject(new HttpError(413, limit === MAX_UPLOAD ? 'Images can be up to 5 MB.' : 'Request too large.')); req.resume(); return; }
    const chunks = []; let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'Request too large.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolveP(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJson(req) {
  if (!/^application\/json\b/.test(req.headers['content-type'] || '')) throw new HttpError(415, 'Expected JSON.');
  const buf = await readBody(req, JSON_LIMIT);
  try { return buf.length ? JSON.parse(buf.toString('utf8')) : {}; } catch { throw new HttpError(400, 'Invalid JSON.'); }
}

// The origin the browser is using (for absolute image URLs in admin responses).
function origin(req) {
  if (config.publicUrl) return config.publicUrl;
  const proto = config.trustProxy ? String(req.headers['x-forwarded-proto'] || 'http').split(',')[0] : 'http';
  return `${proto}://${req.headers.host}`;
}
const origins = (req) => [config.publicUrl, `http://${req.headers.host}`, `https://${req.headers.host}`];

// A write must come from this site: the Origin header (sent by browsers on POST /
// PUT / PATCH / DELETE) has to match the host, on top of the CSRF token.
function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o) return true; // non-browser clients; still need the session + CSRF token
  try {
    const u = new URL(o);
    return u.host === req.headers.host || (config.publicUrl && o === config.publicUrl);
  } catch { return false; }
}

async function requireOwner(req, write) {
  const s = await getSession(req);
  if (!s) throw new HttpError(401, 'Please sign in.');
  if (write) {
    if (!sameOrigin(req)) throw new HttpError(403, 'Cross-site request refused.');
    if (!csrfOk(s, req)) throw new HttpError(403, 'Your session token is missing or out of date. Reload the page.');
  }
  return s;
}

const COLUMNS = (obj) => Object.keys(obj);
async function insertRow(conn, table, fields) {
  const cols = COLUMNS(fields);
  const [r] = await conn.query(`INSERT INTO ${table} (${cols.map((c) => `\`${c}\``).join(',')}) VALUES (${cols.map(() => '?').join(',')})`, cols.map((c) => fields[c]));
  return r.insertId;
}
async function updateRow(conn, table, id, fields) {
  const cols = COLUMNS(fields);
  if (!cols.length) return 1;
  const [r] = await conn.query(`UPDATE ${table} SET ${cols.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id = ?`, [...cols.map((c) => fields[c]), id]);
  return r.affectedRows;
}
async function setGallery(conn, projectId, urls) {
  await conn.query('DELETE FROM project_images WHERE project_id = ?', [projectId]);
  for (let i = 0; i < urls.length; i++) {
    await conn.query('INSERT INTO project_images (project_id, url, sort_order) VALUES (?, ?, ?)', [projectId, urls[i], (i + 1) * 10]);
  }
}
const idOf = (s) => { const n = Number(s); if (!Number.isInteger(n) || n <= 0) throw new HttpError(404, 'Not found'); return n; };
const dup = (e) => e?.code === 'ER_DUP_ENTRY';

let lastPublish = 0;

export async function handleApi(req, res, url) {
  const p = url.pathname, m = req.method;
  try {
    // ---------- public ----------
    if (p === '/api/health' && m === 'GET') {
      let dbOk = false;
      try { await query('SELECT 1'); dbOk = true; } catch { /* reported below */ }
      return send(res, dbOk ? 200 : 503, { ok: dbOk, db: dbOk });
    }
    if (p === '/api/public/portfolio' && m === 'GET') {
      const data = await publicPortfolio(origin(req));
      return send(res, 200, data, { 'Cache-Control': 'public, max-age=60', 'Access-Control-Allow-Origin': '*' });
    }

    // ---------- auth ----------
    if (p === '/api/auth/session' && m === 'GET') {
      const s = await getSession(req);
      if (s) return send(res, 200, { signedIn: true, email: s.email, csrf: s.csrf });
      const setup = !(await hasOwner());
      // 200, not 401: "not signed in" is a normal answer here (no console error)
      return send(res, 200, { signedIn: false, setup, setupEnabled: setup && config.setupToken.length >= 16 });
    }
    if (p === '/api/auth/login' && m === 'POST') {
      if (!sameOrigin(req)) throw new HttpError(403, 'Cross-site request refused.');
      const b = await readJson(req);
      const email = normEmail(b.email), ip = clientIp(req);
      const wait = await loginBlocked(ip, email);
      if (wait) return send(res, 429, { error: `Too many attempts. Try again in ${Math.ceil(wait / 60)} minute(s).` }, { 'Retry-After': String(wait) });
      const user = emailOk(email) ? await checkCredentials(email, b.password) : null;
      await recordAttempt(ip, email, !!user);
      if (!user) return send(res, 401, { error: 'Sign-in failed. Check the email and password.' });
      await query('UPDATE admin_users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?', [user.id]);
      const s = await createSession(user.id, req);
      return send(res, 200, { email: user.email, csrf: s.csrf }, { 'Set-Cookie': sessionCookie(s.token, s.maxAge) });
    }
    if (p === '/api/auth/logout' && m === 'POST') {
      if (!sameOrigin(req)) throw new HttpError(403, 'Cross-site request refused.');
      await destroySession(req);
      return send(res, 200, { ok: true }, { 'Set-Cookie': clearCookie() });
    }
    // One-time owner setup: only while there is no owner AND ADMIN_SETUP_TOKEN is set.
    if (p === '/api/auth/setup' && m === 'POST') {
      if (!sameOrigin(req)) throw new HttpError(403, 'Cross-site request refused.');
      const b = await readJson(req);
      const ip = clientIp(req);
      if (await hasOwner()) throw new HttpError(409, 'The owner account already exists. Sign in instead.');
      const wait = await loginBlocked(ip, 'setup');
      if (wait) return send(res, 429, { error: 'Too many attempts. Try again later.' }, { 'Retry-After': String(wait) });
      if (!setupTokenOk(b.token)) { await recordAttempt(ip, 'setup', false); throw new HttpError(403, 'The setup token is wrong (or setup is not enabled on the server).'); }
      const email = normEmail(b.email);
      if (!emailOk(email)) throw new HttpError(400, 'Enter a valid email address.');
      const problem = passwordProblem(b.password);
      if (problem) throw new HttpError(400, problem);
      const hash = await hashPassword(b.password);
      let id;
      try {
        id = await tx(async (c) => {
          const [[{ n }]] = await c.query('SELECT COUNT(*) AS n FROM admin_users FOR UPDATE');
          if (n > 0) throw new HttpError(409, 'The owner account already exists.');
          return insertRow(c, 'admin_users', { email, password_hash: hash });
        });
      } catch (e) { if (dup(e)) throw new HttpError(409, 'The owner account already exists.'); throw e; }
      const s = await createSession(id, req);
      return send(res, 200, { email, csrf: s.csrf }, { 'Set-Cookie': sessionCookie(s.token, s.maxAge) });
    }
    if (p === '/api/auth/password' && m === 'POST') {
      const s = await requireOwner(req, true);
      const b = await readJson(req);
      const [u] = await query('SELECT password_hash FROM admin_users WHERE id = ?', [s.userId]);
      if (!u || !(await verifyPassword(String(b.current || ''), u.password_hash))) throw new HttpError(403, 'The current password is not right.');
      const problem = passwordProblem(b.next);
      if (problem) throw new HttpError(400, problem);
      await query('UPDATE admin_users SET password_hash = ? WHERE id = ?', [await hashPassword(b.next), s.userId]);
      await query('DELETE FROM admin_sessions WHERE user_id = ? AND id <> ?', [s.userId, s.id]); // sign out everywhere else
      return send(res, 200, { ok: true });
    }

    // ---------- owner only ----------
    if (p.startsWith('/api/admin/')) {
      const write = m !== 'GET';
      await requireOwner(req, write);
      const parts = p.slice('/api/admin/'.length).split('/');

      if (p === '/api/admin/all' && m === 'GET') return send(res, 200, await adminAll(origin(req)));

      if (parts[0] === 'projects') {
        if (parts.length === 1 && m === 'POST') {
          const { fields, gallery } = projectInput(await readJson(req), { origins: origins(req) });
          try {
            const id = await tx(async (c) => { const id = await insertRow(c, 'projects', fields); if (gallery) await setGallery(c, id, gallery); return id; });
            return send(res, 201, { id });
          } catch (e) { if (dup(e)) throw new HttpError(409, 'That slug is already used by another project.'); throw e; }
        }
        if (parts.length === 2) {
          const id = idOf(parts[1]);
          if (m === 'PATCH') {
            const { fields, gallery } = projectInput(await readJson(req), { partial: true, origins: origins(req) });
            try {
              const n = await tx(async (c) => { const n = await updateRow(c, 'projects', id, fields); if (n && gallery) await setGallery(c, id, gallery); return n; });
              if (!n) throw new HttpError(404, 'That project no longer exists.');
              return send(res, 200, { ok: true });
            } catch (e) { if (dup(e)) throw new HttpError(409, 'That slug is already used by another project.'); throw e; }
          }
          if (m === 'DELETE') {
            const r = await query('DELETE FROM projects WHERE id = ?', [id]); // gallery rows go with it (FK cascade)
            if (!r.affectedRows) throw new HttpError(404, 'That project no longer exists.');
            return send(res, 200, { ok: true });
          }
        }
      }

      if (COLLECTIONS[parts[0]]) {
        const table = parts[0];
        if (parts.length === 1 && m === 'POST') {
          const fields = collectionInput(table, await readJson(req));
          const id = await tx((c) => insertRow(c, table, fields));
          return send(res, 201, { id });
        }
        if (parts.length === 2) {
          const id = idOf(parts[1]);
          if (m === 'PATCH') {
            const fields = collectionInput(table, await readJson(req), { partial: true });
            const n = await tx((c) => updateRow(c, table, id, fields));
            if (!n) throw new HttpError(404, 'Not found');
            return send(res, 200, { ok: true });
          }
          if (m === 'DELETE') {
            const r = await query(`DELETE FROM ${table} WHERE id = ?`, [id]);
            if (!r.affectedRows) throw new HttpError(404, 'Not found');
            return send(res, 200, { ok: true });
          }
        }
      }

      if (p === '/api/admin/reorder' && m === 'POST') {
        const b = await readJson(req);
        if (!['projects', ...Object.keys(COLLECTIONS)].includes(b.table)) throw new HttpError(400, 'Unknown table');
        if (!Array.isArray(b.ids) || b.ids.length > 500) throw new HttpError(400, 'Expected a list of ids');
        const ids = b.ids.map(idOf);
        await tx(async (c) => { for (let i = 0; i < ids.length; i++) await c.query(`UPDATE ${b.table} SET sort_order = ? WHERE id = ?`, [(i + 1) * 10, ids[i]]); });
        return send(res, 200, { ok: true });
      }

      if (parts[0] === 'content' && ['profile', 'contact', 'site'].includes(parts[1])) {
        const key = parts[1];
        if (parts.length === 2 && m === 'PUT') {
          const b = await readJson(req);
          const data = JSON.stringify(docInput(key, b.data, origins(req)));
          if (data.length > 200000) throw new HttpError(413, 'This content is too large.');
          await tx(async (c) => {
            for (const stage of b.publish ? ['draft', 'published'] : ['draft']) {
              await c.query('INSERT INTO site_content (content_key, stage, data) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data)', [key, stage, data]);
            }
          });
          return send(res, 200, { ok: true });
        }
        if (parts[2] === 'discard' && m === 'POST') {
          await query(`INSERT INTO site_content (content_key, stage, data)
                         SELECT content_key, 'draft', data FROM site_content WHERE content_key = ? AND stage = 'published'
                       ON DUPLICATE KEY UPDATE data = VALUES(data)`, [key]);
          return send(res, 200, { ok: true });
        }
        if (parts[2] === 'published' && m === 'DELETE') {
          await query("DELETE FROM site_content WHERE content_key = ? AND stage = 'published'", [key]);
          return send(res, 200, { ok: true });
        }
      }

      if (p === '/api/admin/uploads' && m === 'POST') {
        const buf = await readBody(req, MAX_UPLOAD);
        const path = await saveUpload(buf, {
          declared: String(req.headers['content-type'] || '').split(';')[0],
          folder: url.searchParams.get('folder'), originalName: req.headers['x-file-name'] ? decodeURIComponent(String(req.headers['x-file-name'])) : '',
        });
        return send(res, 201, { path, url: `${origin(req)}${path}` });
      }

      if (p === '/api/admin/publish' && m === 'POST') {
        if (!config.githubToken || !config.githubRepo) throw new HttpError(501, 'Automatic publishing is not set up on the server (GITHUB_TOKEN / GITHUB_REPO).');
        if (Date.now() - lastPublish < 30e3) throw new HttpError(429, 'A rebuild was just requested. Give it a minute.');
        const r = await fetch(`https://api.github.com/repos/${config.githubRepo}/dispatches`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${config.githubToken}`, Accept: 'application/vnd.github+json', 'User-Agent': 'starfall-cms' },
          body: JSON.stringify({ event_type: 'publish-site' }),
        });
        if (!r.ok) throw new HttpError(502, `GitHub answered ${r.status}.`);
        lastPublish = Date.now();
        await query("INSERT INTO site_settings (setting_key, value) VALUES ('last_publish', JSON_OBJECT('at', UTC_TIMESTAMP())) ON DUPLICATE KEY UPDATE value = VALUES(value)");
        return send(res, 200, { ok: true });
      }
    }
    return send(res, 404, { error: 'Not found' });
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message });
    if (e?.code === 'ER_CHECK_CONSTRAINT_VIOLATED') return send(res, 400, { error: 'Some values are not allowed.' });
    console.error(`[api] ${m} ${p}:`, e?.code || '', e?.message || e);
    return send(res, 500, { error: 'Something went wrong on the server.' });
  }
}
