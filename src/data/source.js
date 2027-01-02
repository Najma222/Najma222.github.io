// The ONE place both public experiences (the 3D garden and /website/) get their
// content from: the bundled src/data/projects.json + src/data/content.json. With the
// admin backend in use, both files are a snapshot of the PUBLISHED content in
// the CMS (MySQL, via the CMS server), written at build time by scripts/snapshot-projects.mjs (the deploy
// workflow runs it before every build, daily, and when /admin/ asks for a publish).
// So the site loads instantly, never waits on the network, keeps working if the
// database is paused, and drafts are never shipped.
// `owner` is the flat shape the garden has always used (name, tagline, bio[], email,
// github, linkedin, resume, nameMeaning), derived from the content.
import ownerSeed from './owner.json';
import seed from './projects.json';
import contentSeed from './content.json';

const isReal = (t) => typeof t === 'string' && t.trim() && !/^TODO/i.test(t.trim());
const paragraphs = (v) => (Array.isArray(v) ? v : String(v || '').split(/\n\s*\n/)).map((t) => String(t).trim()).filter(isReal);

export function toOwner(content) {
  const p = content.profile || {}, c = content.contact || {};
  const socials = content.socials || [];
  const find = (re) => socials.find((s) => re.test(s.url) || re.test(s.label))?.url || null;
  const pick = (v, fallback) => (isReal(v) ? v.trim() : fallback);
  return {
    name: pick(p.name, ownerSeed.name),
    title: pick(p.title, ''),
    tagline: pick(p.tagline, ownerSeed.tagline),
    nameMeaning: pick(p.nameMeaning, ownerSeed.nameMeaning),
    intro: pick(p.intro, ''),
    bio: paragraphs(p.bio).length ? paragraphs(p.bio) : paragraphs(ownerSeed.bio),
    image: pick(p.image, null),
    email: pick(c.email, ownerSeed.email),
    github: find(/github\.com/i) ?? ownerSeed.github ?? null,
    linkedin: find(/linkedin\.com/i) ?? ownerSeed.linkedin ?? null,
    resume: pick(p.resume, ownerSeed.resume || null),
  };
}

// Merge a partial content object over the bundled one (used by /website/ preview).
export function mergeContent(base, over = {}) {
  const out = { ...base };
  for (const k of ['profile', 'contact', 'site']) if (over[k]) out[k] = { ...base[k], ...over[k] };
  for (const k of ['skills', 'socials']) if (Array.isArray(over[k])) out[k] = over[k];
  return out;
}

// Which projects hang as lanterns in the 3D garden (owner 2026-12-28): the ones
// ticked "Featured" in /admin/ (all of them while none is ticked), in CMS order, at
// most `max` (the garden's composed lantern spots, pond.js MAX_GARDEN_LANTERNS).
// Everything else is listed under "More projects" (Jump to, the plain list and
// /website/ show every published project).
export function gardenSplit(projects, max) {
  const anyFeatured = projects.some((p) => p.featured);
  const picked = anyFeatured ? projects.filter((p) => p.featured) : projects;
  const garden = picked.slice(0, max);
  const more = projects.filter((p) => !garden.includes(p));
  return { garden, more };
}

// Resolves { owner, projects, content, error } (kept async so the boot code stays the same).
export async function loadPortfolio() {
  const content = contentSeed;
  let projects = seed.projects || [];
  // Dev only (stripped from the build): ?lanterns=N previews the garden with N
  // projects (copies of the real ones) to check the extra lantern spots and stops.
  if (import.meta.env.DEV) {
    const n = Number(new URLSearchParams(location.search).get('lanterns'));
    if (n > 0 && projects.length) {
      projects = Array.from({ length: n }, (_, i) => {
        const p = projects[i % projects.length];
        return i < projects.length ? p : { ...p, id: `${p.id}-copy${i}`, title: `${p.title} (copy ${i + 1})` };
      });
    }
  }
  return { owner: toOwner(content), projects, content, error: null };
}
