// Reads from MySQL, shaped for the website and the garden.
//   publicPortfolio(): ONLY published rows (what visitors may see), in the exact
//     shape of src/data/projects.json + content.json (scripts/snapshot-projects.mjs
//     writes it into the bundle at build time).
//   adminAll(): everything, drafts included, for the signed-in owner.
import { query } from './db.js';

const parse = (v, d) => { if (v == null) return d; if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch { return d; } };
const iso = (d) => (d instanceof Date ? d.toISOString() : d || null);
// /uploads/... -> absolute (base = PUBLIC_URL or this request's origin)
export const absolutise = (u, base) => (typeof u === 'string' && u.startsWith('/uploads/') ? `${base}${u}` : u || null);

async function galleries(ids) {
  if (!ids.length) return new Map();
  const rows = await query(`SELECT project_id, url FROM project_images WHERE project_id IN (${ids.map(() => '?').join(',')}) ORDER BY project_id, sort_order, id`, ids);
  const m = new Map();
  for (const r of rows) { if (!m.has(r.project_id)) m.set(r.project_id, []); m.get(r.project_id).push(r.url); }
  return m;
}

function adminProject(r, gal, base) {
  return {
    id: r.id, slug: r.slug, title: r.title, tagline: r.tagline, description: r.description, long_description: r.long_description,
    category: r.category, tech: parse(r.tech, []), tier: r.tier, status: r.status, color: r.color,
    repo_url: r.repo_url, demo_url: r.demo_url, image_url: absolutise(r.image_url, base), note: r.note,
    links: parse(r.links, []), featured: !!r.featured, started_on: r.started_on, ended_on: r.ended_on,
    sort_order: r.sort_order, published: !!r.published, created_at: iso(r.created_at), updated_at: iso(r.updated_at),
    gallery: (gal.get(r.id) || []).map((u) => absolutise(u, base)),
  };
}
const absDoc = (data, base) => {
  const d = { ...data };
  for (const k of ['image', 'socialImage', 'favicon']) if (d[k]) d[k] = absolutise(d[k], base);
  return d;
};

export async function adminAll(base) {
  const projects = await query('SELECT * FROM projects ORDER BY sort_order, id');
  const gal = await galleries(projects.map((p) => p.id));
  const docs = await query('SELECT content_key, stage, data, updated_at FROM site_content');
  const rows = async (t) => (await query(`SELECT * FROM ${t} ORDER BY sort_order, id`)).map((r) => ({
    ...r, ...(r.featured !== undefined ? { featured: !!r.featured } : {}), published: !!r.published,
    created_at: iso(r.created_at), updated_at: iso(r.updated_at),
  }));
  return {
    projects: projects.map((p) => adminProject(p, gal, base)),
    docs: docs.map((d) => ({ key: d.content_key, stage: d.stage, data: absDoc(parse(d.data, {}), base), updated_at: iso(d.updated_at) })),
    skills: await rows('skills'), socials: await rows('social_links'),
    experience: await rows('experience'), education: await rows('education'),
  };
}

const httpsOnly = (u) => (typeof u === 'string' && /^https:\/\//.test(u) ? u : null);

export async function publicPortfolio(base) {
  const ps = await query('SELECT * FROM projects WHERE published = 1 ORDER BY sort_order, id');
  const gal = await galleries(ps.map((p) => p.id));
  // https only in public data; plain http only for a local test server
  const img = (u) => httpsOnly(absolutise(u, base)) || (/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(base) ? absolutise(u, base) : null);
  const projects = ps.map((r) => {
    const links = parse(r.links, []).filter((l) => l && l.label && httpsOnly(l.url));
    const g = (gal.get(r.id) || []).map(img).filter(Boolean);
    const cover = img(r.image_url);
    return {
      id: r.slug, title: r.title, tagline: r.tagline || '', description: r.description || '',
      ...(r.category ? { category: r.category } : {}),
      tech: parse(r.tech, []), tier: r.tier, status: r.status, color: r.color,
      links: { repo: r.repo_url || null, demo: r.demo_url || null },
      ...(cover ? { image: cover } : {}),
      ...(r.note ? { note: r.note } : {}),
      ...(r.long_description ? { longDescription: r.long_description } : {}),
      ...(g.length ? { gallery: g } : {}),
      ...(r.featured ? { featured: true } : {}),
      ...(links.length ? { extraLinks: links.map((l) => ({ label: String(l.label), url: l.url })) } : {}),
      ...(r.started_on ? { startedOn: r.started_on } : {}),
      ...(r.ended_on ? { endedOn: r.ended_on } : {}),
    };
  });
  const docs = await query("SELECT content_key, data FROM site_content WHERE stage = 'published'");
  const doc = (k) => {
    const d = docs.find((x) => x.content_key === k);
    if (!d) return null;
    const data = parse(d.data, {});
    for (const f of ['image', 'socialImage', 'favicon']) if (data[f]) { const u = img(data[f]); if (u) data[f] = u; else delete data[f]; }
    return data;
  };
  const skills = await query('SELECT name, category, featured FROM skills WHERE published = 1 ORDER BY sort_order, id');
  const socials = await query('SELECT label, url FROM social_links WHERE published = 1 ORDER BY sort_order, id');
  const experience = await query('SELECT role, org, period, description FROM experience WHERE published = 1 ORDER BY sort_order, id');
  const education = await query('SELECT degree, school, period, description FROM education WHERE published = 1 ORDER BY sort_order, id');
  const clean = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v ?? '']));
  const profile = doc('profile');
  return {
    projects,
    content: {
      // null = never published: the snapshot keeps the bundled copy for that part
      profile: profile || experience.length || education.length
        ? { ...(profile || {}), experience: experience.map(clean), education: education.map(clean) } : null,
      contact: doc('contact'),
      site: doc('site'),
      skills: skills.map((s) => ({ name: s.name, category: s.category || '', featured: !!s.featured })),
      socials: socials.filter((s) => /^(https:\/\/|mailto:)/.test(s.url)).map((s) => ({ label: s.label, url: s.url })),
    },
  };
}
