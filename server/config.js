// Server settings, all from environment variables (Railway "Variables", or a local
// .env file that is never committed). Nothing secret has a default.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Local development: read KEY=value lines from .env (git-ignored) if present.
// Real environment variables always win.
for (const f of ['.env.local', '.env']) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

const env = (k, d = '') => (process.env[k] ?? d).trim();
const isProd = env('NODE_ENV') === 'production';

export const config = {
  isProd,
  port: Number(env('PORT', '8787')),
  // mysql://user:password@host:3306/database  (Railway: ${{MySQL.MYSQL_URL}})
  databaseUrl: env('DATABASE_URL') || env('MYSQL_URL'),
  // The public address of this server, e.g. https://cms.example.com (no trailing /).
  // Used to turn uploaded image paths into absolute URLs for the public snapshot.
  publicUrl: env('PUBLIC_URL').replace(/\/+$/, ''),
  // Where uploaded images are stored. On Railway: a Volume mounted at /data, so
  // UPLOAD_DIR=/data/uploads. Never the app folder (redeploys would wipe it).
  uploadDir: resolve(env('UPLOAD_DIR', isProd ? '' : 'data/uploads') || '/data/uploads'),
  uploadDirSet: !!env('UPLOAD_DIR'),
  // Built site (vite build) served by this server: garden, /website/, /admin/.
  distDir: resolve(env('DIST_DIR', 'dist')),
  // Behind Railway's proxy the client IP is in X-Forwarded-For.
  trustProxy: env('TRUST_PROXY', isProd ? '1' : '0') === '1',
  // Secure cookies (HTTPS only). Default on in production.
  cookieSecure: env('COOKIE_SECURE', isProd ? '1' : '0') === '1',
  // One-time owner setup from the browser (only while no owner exists). Remove the
  // variable after the owner account is created.
  setupToken: env('ADMIN_SETUP_TOKEN'),
  // Optional: "Publish to live site" asks GitHub to rebuild the public site.
  githubToken: env('GITHUB_TOKEN'),
  githubRepo: env('GITHUB_REPO'),
  migrateOnStart: env('MIGRATE_ON_START', '1') === '1',
  sessionHours: Number(env('SESSION_HOURS', '12')),   // absolute lifetime
  sessionIdleMinutes: Number(env('SESSION_IDLE_MINUTES', '120')),
};
