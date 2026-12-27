// Owner authentication: argon2id password hashes (Node's built-in crypto.argon2),
// server-side sessions in MySQL behind an HttpOnly cookie, a per-session CSRF
// token, and sign-in rate limiting. No tokens ever go to localStorage.
import { argon2, randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { query } from './db.js';
import { config } from './config.js';

const argon2Async = promisify(argon2);
// OWASP's argon2id recommendation (19 MiB, 2 passes, 1 lane).
const A2 = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };

export async function hashPassword(password) {
  const nonce = randomBytes(16);
  const tag = await argon2Async('argon2id', { message: password, nonce, ...A2 });
  return `$argon2id$v=19$m=${A2.memory},t=${A2.passes},p=${A2.parallelism}$${nonce.toString('base64url')}$${tag.toString('base64url')}`;
}

export async function verifyPassword(password, phc) {
  const m = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([\w-]+)\$([\w-]+)$/.exec(phc || '');
  if (!m) return false;
  const want = Buffer.from(m[5], 'base64url');
  const tag = await argon2Async('argon2id', {
    message: password, nonce: Buffer.from(m[4], 'base64url'),
    memory: +m[1], passes: +m[2], parallelism: +m[3], tagLength: want.length,
  });
  return tag.length === want.length && timingSafeEqual(tag, want);
}
// Compared against when the email is unknown, so both paths take the same time.
let dummyHash = null;
const dummy = async () => (dummyHash ??= await hashPassword(randomBytes(12).toString('hex')));

export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 12) return 'The password needs at least 12 characters.';
  if (pw.length > 200) return 'The password is too long.';
  return '';
}
export const normEmail = (e) => String(e || '').trim().toLowerCase().slice(0, 254);
export const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

// ---------- cookies ----------
export const COOKIE = config.cookieSecure ? '__Host-sg_session' : 'sg_session';
export function sessionCookie(token, maxAgeS) {
  return [
    `${COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeS}`,
    config.cookieSecure ? 'Secure' : null,
  ].filter(Boolean).join('; ');
}
export const clearCookie = () => sessionCookie('', 0);
export function readCookie(req) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim();
  }
  return '';
}

const sha = (s) => createHash('sha256').update(s).digest('hex');

// ---------- sessions ----------
export async function createSession(userId, req) {
  const token = randomBytes(32).toString('base64url');
  const csrf = randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + config.sessionHours * 3600e3);
  await query('DELETE FROM admin_sessions WHERE expires_at < UTC_TIMESTAMP()');
  await query(
    'INSERT INTO admin_sessions (id, user_id, csrf_token, expires_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?)',
    [sha(token), userId, csrf, expires, clientIp(req).slice(0, 64), String(req.headers['user-agent'] || '').slice(0, 255)],
  );
  return { token, csrf, maxAge: config.sessionHours * 3600 };
}

// The signed-in owner for this request, or null. Slides the idle timeout.
export async function getSession(req) {
  const token = readCookie(req);
  if (!token || token.length > 100) return null;
  const rows = await query(
    `SELECT s.id, s.user_id, s.csrf_token, s.last_seen_at, u.email
       FROM admin_sessions s JOIN admin_users u ON u.id = s.user_id
      WHERE s.id = ? AND s.expires_at > UTC_TIMESTAMP()
        AND s.last_seen_at > UTC_TIMESTAMP() - INTERVAL ? MINUTE`,
    [sha(token), config.sessionIdleMinutes],
  );
  const s = rows[0];
  if (!s) return null;
  if (Date.now() - new Date(s.last_seen_at).getTime() > 60e3) {
    await query('UPDATE admin_sessions SET last_seen_at = UTC_TIMESTAMP() WHERE id = ?', [s.id]);
  }
  return { id: s.id, userId: s.user_id, email: s.email, csrf: s.csrf_token };
}

export async function destroySession(req) {
  const token = readCookie(req);
  if (token) await query('DELETE FROM admin_sessions WHERE id = ?', [sha(token)]);
}

export function csrfOk(session, req) {
  const got = String(req.headers['x-csrf-token'] || '');
  const want = session?.csrf || '';
  return got.length === want.length && want.length > 0 && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

// ---------- client IP + rate limiting ----------
export function clientIp(req) {
  if (config.trustProxy) {
    const xf = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (xf) return xf;
  }
  return req.socket.remoteAddress || '';
}
const WINDOW_MIN = 15, MAX_PER_IP = 10, MAX_PER_EMAIL = 5;
// Seconds to wait if this IP or email has failed too often in the last 15 minutes.
export async function loginBlocked(ip, email) {
  const [r] = await query(
    `SELECT
       SUM(ip = ?) AS by_ip, SUM(email = ?) AS by_email, MIN(attempted_at) AS first
     FROM login_attempts
     WHERE success = 0 AND attempted_at > UTC_TIMESTAMP() - INTERVAL ? MINUTE AND (ip = ? OR email = ?)`,
    [ip, email, WINDOW_MIN, ip, email],
  );
  if (Number(r?.by_ip || 0) >= MAX_PER_IP || Number(r?.by_email || 0) >= MAX_PER_EMAIL) {
    const first = r.first ? new Date(r.first).getTime() : Date.now();
    return Math.max(30, Math.ceil((first + WINDOW_MIN * 60e3 - Date.now()) / 1000));
  }
  return 0;
}
export async function recordAttempt(ip, email, success) {
  await query('INSERT INTO login_attempts (ip, email, success) VALUES (?, ?, ?)', [ip.slice(0, 64), email, success ? 1 : 0]);
  await query('DELETE FROM login_attempts WHERE attempted_at < UTC_TIMESTAMP() - INTERVAL 30 DAY');
}

// Check email + password. Returns the user row or null (same timing either way).
export async function checkCredentials(email, password) {
  const rows = await query('SELECT id, email, password_hash FROM admin_users WHERE email = ?', [email]);
  const u = rows[0];
  const ok = await verifyPassword(String(password || ''), u ? u.password_hash : await dummy());
  return ok && u ? u : null;
}

export const hasOwner = async () => (await query('SELECT COUNT(*) AS c FROM admin_users'))[0].c > 0;

export function setupTokenOk(given) {
  const want = config.setupToken;
  const g = String(given || '');
  return want.length >= 16 && g.length === want.length && timingSafeEqual(Buffer.from(g), Buffer.from(want));
}
