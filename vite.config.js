import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Local dev uses "/". The GitHub Actions workflow sets VITE_BASE for deployment
// (e.g. "/starfall-garden/" for a project repo, "/" for a <user>.github.io repo).
// Two pages: the garden (index.html) and the private admin (admin/index.html -> /admin/).
export default defineConfig({
  base: process.env.VITE_BASE || '/',
  // Let an ngrok tunnel reach the local dev / preview server (testing on other devices).
  server: { allowedHosts: ['.ngrok-free.dev', '.ngrok-free.app'] },
  preview: { allowedHosts: ['.ngrok-free.dev', '.ngrok-free.app'] },
  build: {
    // The garden bundle is ~836 kB (~229 kB gzip), mostly three.js, and the whole scene
    // needs it at boot, so code-splitting would not load anything sooner. Well inside
    // the 3 MB budget; the limit only silences Vite's generic 500 kB warning.
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        admin: resolve(import.meta.dirname, 'admin/index.html'),
      },
    },
  },
});
