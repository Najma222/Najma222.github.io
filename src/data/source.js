// The ONE place the public site gets its project list from: the bundled
// src/data/projects.json. With the admin backend in use, that file is a snapshot of
// the PUBLISHED projects in Supabase, written at build time by
// scripts/snapshot-projects.mjs (the deploy workflow runs it before every build and
// once a day). So the garden loads instantly, never waits on the network, keeps
// working if the database is paused or down, and drafts are never shipped.
// The owner (name, bio, links) comes from src/data/owner.json.
import owner from './owner.json';
import seed from './projects.json';

// Resolves { owner, projects, error } (kept async so the boot code stays the same).
export async function loadPortfolio() {
  return { owner, projects: seed.projects || [], error: null };
}
