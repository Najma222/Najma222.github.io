import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Local dev uses "/". The GitHub Actions workflow sets VITE_BASE for deployment
// (e.g. "/starfall-garden/" for a project repo, "/" for a <user>.github.io repo).
// Pages: the garden (index.html) and the conventional website (website/index.html ->
// /website/, no WebGL). The private admin (admin/index.html -> /admin/) is built ONLY
// for the CMS server (`npm run build:cms`, see railway.json), never into the public
// GitHub Pages site. `npm run dev` serves /admin/ locally either way.
export default defineConfig(({ mode }) => ({
  base: process.env.VITE_BASE || '/',
  // Dev: /admin and /website (no trailing slash) redirect to their pages, as the
  // CMS server does, instead of falling back to the garden.
  plugins: [{
    name: 'page-slash',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = req.url.match(/^\/(admin|website)(\?.*)?$/);
        if (!m) return next();
        res.writeHead(301, { Location: `/${m[1]}/${m[2] || ''}` }).end();
      });
    },
  }],
  // Let an ngrok tunnel reach the local dev / preview server (testing on other devices).
  // `npm run server:dev` (the CMS API on :8787) next to `npm run dev`: /api and
  // /uploads are proxied, so /admin/ works on the dev server with the same-origin
  // session cookie it uses in production.
  server: {
    allowedHosts: ['.ngrok-free.dev', '.ngrok-free.app'],
    // changeOrigin false: the CMS server sees the browser's own host (localhost:5173),
    // so its same-origin check on sign-in and every write passes, as in production.
    proxy: {
      '/api': { target: `http://127.0.0.1:${process.env.CMS_PORT || 8787}`, changeOrigin: false },
      '/uploads': { target: `http://127.0.0.1:${process.env.CMS_PORT || 8787}`, changeOrigin: false },
    },
  },
  preview: { allowedHosts: ['.ngrok-free.dev', '.ngrok-free.app'] },
  build: {
    // The garden bundle is ~875 kB (~243 kB gzip), mostly three.js, and the whole scene
    // needs it at boot, so code-splitting would not load anything sooner. Well inside
    // the 3 MB budget; the limit only silences Vite's generic 500 kB warning.
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        // The conventional portfolio (no WebGL): /website/
        website: resolve(import.meta.dirname, 'website/index.html'),
        ...(mode === 'cms' ? { admin: resolve(import.meta.dirname, 'admin/index.html') } : {}),
      },
    },
  },
}));
