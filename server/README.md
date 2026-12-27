# CMS server (Node 24 + MySQL 8)

A single small Node process, no framework, one dependency (`mysql2`).

| Path | What |
| --- | --- |
| `index.js` | HTTP server: `/api/...`, `/uploads/...`, and the built site from `dist/` |
| `api.js` | JSON routes, authorisation on every owner route (session + CSRF + same origin) |
| `auth.js` | argon2id hashing (Node's built-in `crypto.argon2`), sessions in MySQL, HttpOnly cookie, sign-in rate limit |
| `validate.js` | field-by-field validation of everything the admin sends |
| `portfolio.js` | public data (published only) and the owner's full data |
| `uploads.js` | image uploads: real-type check by bytes, 5 MB limit, server-made names, persistent `UPLOAD_DIR` |
| `migrate.js`, `migrations/` | schema migrations (run on every start, each once) |
| `seed.sql` | starter content (the six projects, profile, links, skills) |
| `create-admin.js` | create the owner / reset its password from a terminal |

## Run it locally

1. A MySQL 8 database and user (e.g. MySQL Community Server on Windows):
   ```sql
   CREATE DATABASE starfall CHARACTER SET utf8mb4;
   CREATE USER 'starfall'@'localhost' IDENTIFIED BY '<choose a password>';
   GRANT ALL ON starfall.* TO 'starfall'@'localhost';
   ```
2. A `.env` file in the project root (git-ignored), from `.env.example`:
   ```
   DATABASE_URL=mysql://starfall:<password>@127.0.0.1:3306/starfall?ssl=insecure
   ```
   (`?ssl=insecure` = TLS with MySQL's self-signed local certificate.)
3. ```powershell
   npm run db:seed              # tables + starter content
   npm run admin:create -- you@example.com
   npm run server:dev           # API on http://localhost:8787
   npm run dev                  # in a second terminal: http://localhost:5173/admin/
   ```
   Vite proxies `/api` and `/uploads` to the server, so the admin works with the same
   same-origin cookie as in production. Or `npm run build:cms && npm start` and open
   `http://localhost:8787/admin/` (`npm run build:cms` = the site plus the private
   admin page; the public `npm run build` for GitHub Pages leaves the admin out).

## Security summary

* Visitors can only call `GET /api/public/portfolio` (published rows only) and read
  `/uploads/` files. Everything else needs the owner's session.
* Session: random 256-bit token in an `HttpOnly; SameSite=Strict` cookie
  (`__Host-` prefixed and `Secure` in production); only its SHA-256 is stored.
  12 h absolute, 2 h idle. Logout and password change revoke sessions.
* Every write also needs the per-session CSRF token (header `X-CSRF-Token`, kept in
  memory by the admin page) and, from browsers, a matching `Origin`.
* Sign-in: 5 failures per email or 10 per IP in 15 minutes → blocked (HTTP 429).
* Uploads: PNG / JPEG / WebP / AVIF by magic bytes (SVG refused), ≤ 5 MB, stored
  under random names, served with `nosniff` and a sandboxing CSP.
* `/admin/` is served with a strict Content-Security-Policy, `X-Frame-Options: DENY`,
  `noindex`.
* No secret ever reaches the browser bundle; the database is only reachable by the
  server (Railway private network).

Deploying: `docs/RAILWAY.md`.
