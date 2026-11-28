import { defineConfig } from 'vite';

// Local dev uses "/". The GitHub Actions workflow sets VITE_BASE for deployment
// (e.g. "/starfall-garden/" for a project repo, "/" for a <user>.github.io repo).
export default defineConfig({
  base: process.env.VITE_BASE || '/',
});
