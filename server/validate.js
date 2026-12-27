// Input validation for every write. Whatever the browser sends, only known fields
// of the right type and size reach the database (the admin page validates too, but
// nothing here trusts it).
export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (msg) => { throw new HttpError(400, msg); };

const str = (v, label, max, { required = false, min = required ? 1 : 0 } = {}) => {
  if (v == null || v === '') { if (required) bad(`${label} is required.`); return null; }
  if (typeof v !== 'string') bad(`${label} must be text.`);
  const s = v.trim();
  if (s.length < min) bad(`${label} is required.`);
  if (s.length > max) bad(`${label} is too long (at most ${max} characters).`);
  return s || null;
};
const bool = (v, label) => {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === 0 || v === 1) return v;
  return bad(`${label} must be true or false.`);
};
const int = (v, label) => {
  const n = Number(v);
  if (!Number.isInteger(n) || Math.abs(n) > 1e9) bad(`${label} must be a whole number.`);
  return n;
};
const enumOf = (v, label, opts) => (opts.includes(v) ? v : bad(`${label} must be one of: ${opts.join(', ')}.`));
const https = (v, label) => {
  const s = str(v, label, 500);
  if (s && !/^https:\/\/[^\s<>"]+$/.test(s)) bad(`${label} must start with https://`);
  return s;
};
const date = (v, label) => {
  if (v == null || v === '') return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) bad(`${label} must be a date (YYYY-MM-DD).`);
  return v;
};

// Images: an uploaded file (/uploads/...) or an external https:// address. An
// absolute address of this very server is stored as its /uploads/ path, so the
// data survives a domain change.
export function imageUrl(v, label, origins = []) {
  let s = str(v, label, 500);
  if (!s) return null;
  for (const o of origins) if (o && s.startsWith(`${o}/uploads/`)) s = s.slice(o.length);
  if (/^\/uploads\/[a-z0-9][a-z0-9/_.-]*$/.test(s) && !s.includes('..')) return s;
  if (/^https:\/\/[^\s<>"]+$/.test(s)) return s;
  return bad(`${label} must be an uploaded image or a https:// address.`);
}

const TIERS = ['flagship', 'supporting', 'experiment'];
const STATUSES = ['live', 'repo-only', 'in-progress', 'planned'];
const COLORS = ['gold', 'cyan', 'violet'];

// A project (insert: full; update: only the fields present).
export function projectInput(b, { partial = false, origins = [] } = {}) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) bad('Expected a project object.');
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(b, k);
  const want = (k) => !partial || has(k);
  if (want('title')) out.title = str(b.title, 'Title', 120, { required: true });
  if (want('slug')) {
    out.slug = str(b.slug, 'Slug', 61, { required: true });
    if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(out.slug)) bad('The slug may only use lowercase letters, numbers and dashes.');
  }
  if (want('tagline')) out.tagline = str(b.tagline, 'Tagline', 200);
  if (want('description')) out.description = str(b.description, 'Description', 4000);
  if (want('long_description')) out.long_description = str(b.long_description, 'Full details', 12000);
  if (want('category')) out.category = str(b.category, 'Category', 60);
  if (want('tech')) {
    const t = b.tech ?? [];
    if (!Array.isArray(t) || t.length > 16) bad('Technologies: up to 16.');
    out.tech = JSON.stringify(t.map((x) => str(x, 'Technology', 40, { required: true })));
  }
  if (want('tier')) out.tier = enumOf(b.tier ?? 'supporting', 'Lantern size', TIERS);
  if (want('status')) out.status = enumOf(b.status ?? 'repo-only', 'Status', STATUSES);
  if (want('color')) out.color = enumOf(b.color ?? 'gold', 'Accent colour', COLORS);
  if (want('repo_url')) out.repo_url = https(b.repo_url, 'GitHub link');
  if (want('demo_url')) out.demo_url = https(b.demo_url, 'Live demo link');
  if (want('image_url')) out.image_url = imageUrl(b.image_url, 'Cover image', origins);
  if (want('note')) out.note = str(b.note, 'Note', 200);
  if (want('links')) {
    const l = b.links ?? [];
    if (!Array.isArray(l) || l.length > 12) bad('Other links: up to 12.');
    out.links = JSON.stringify(l.map((x, i) => ({
      label: str(x?.label, `Link ${i + 1} label`, 40, { required: true }),
      url: https(x?.url, `Link “${x?.label || i + 1}”`) || bad(`Link “${x?.label || i + 1}” needs a https:// address.`),
    })));
  }
  if (want('featured')) out.featured = bool(b.featured ?? false, 'Featured');
  if (want('started_on')) out.started_on = date(b.started_on, 'Started');
  if (want('ended_on')) out.ended_on = date(b.ended_on, 'Finished');
  if (out.started_on && out.ended_on && out.ended_on < out.started_on) bad('The finish date is before the start date.');
  if (want('sort_order')) out.sort_order = int(b.sort_order ?? 0, 'Display order');
  if (want('published')) out.published = bool(b.published ?? false, 'Published');
  let gallery;
  if (has('gallery')) {
    if (!Array.isArray(b.gallery) || b.gallery.length > 24) bad('A gallery can hold up to 24 images.');
    gallery = b.gallery.map((u, i) => imageUrl(u, `Gallery image ${i + 1}`, origins) || bad(`Gallery image ${i + 1} is empty.`));
  }
  return { fields: out, gallery };
}

// Skills, social links, experience, education: field rules per table.
export const COLLECTIONS = {
  skills: {
    name: (v) => str(v, 'Name', 60, { required: true }), category: (v) => str(v, 'Category', 60),
    featured: (v) => bool(v ?? false, 'Featured'),
  },
  social_links: {
    label: (v) => str(v, 'Label', 40, { required: true }),
    url: (v) => {
      const s = str(v, 'Address', 500, { required: true });
      if (!/^(https:\/\/|mailto:)[^\s<>"]+$/.test(s)) bad('A link needs a https:// (or mailto:) address.');
      return s;
    },
  },
  experience: {
    role: (v) => str(v, 'Role', 100, { required: true }), org: (v) => str(v, 'Organisation', 100),
    period: (v) => str(v, 'Period', 60), description: (v) => str(v, 'Description', 1200),
  },
  education: {
    degree: (v) => str(v, 'Degree / course', 120, { required: true }), school: (v) => str(v, 'School / university', 120),
    period: (v) => str(v, 'Period', 60), description: (v) => str(v, 'Description', 1200),
  },
};
export function collectionInput(table, b, { partial = false } = {}) {
  const spec = COLLECTIONS[table];
  if (!spec) throw new HttpError(404, 'Unknown collection');
  if (!b || typeof b !== 'object' || Array.isArray(b)) bad('Expected an object.');
  const out = {};
  for (const [k, fn] of Object.entries(spec)) if (!partial || k in b) out[k] = fn(b[k]);
  if (!partial || 'published' in b) out.published = bool(b.published ?? true, 'Shown');
  if (!partial || 'sort_order' in b) out.sort_order = int(b.sort_order ?? 0, 'Order');
  return out;
}

// Content documents: only known fields, each of the right kind.
const T = (max) => ({ kind: 'text', max });
export const DOC_FIELDS = {
  profile: {
    name: { kind: 'text', max: 80, required: true }, title: T(80), tagline: T(200), nameMeaning: T(160),
    intro: T(600), bio: T(6000), image: { kind: 'image' }, location: T(80), showLocation: { kind: 'bool' },
    availability: T(120), resume: { kind: 'https' },
  },
  contact: {
    email: { kind: 'email' }, message: T(600), ctaLabel: T(40), ctaHref: { kind: 'link' },
  },
  site: {
    brand: T(60), portfolioTitle: T(80), tagline: T(200), seoTitle: T(80), seoDescription: T(300),
    socialImage: { kind: 'image' }, favicon: { kind: 'image' },
    heroKicker: T(80), heroHeadline: T(120), heroSubtitle: T(300), heroPrimaryLabel: T(40), heroSecondaryLabel: T(40), gardenLinkLabel: T(80),
    navAbout: T(30), navSkills: T(30), navWork: T(30), navContact: T(30),
    aboutHeading: T(80), skillsHeading: T(80), workHeading: T(80), workIntro: T(200), experienceHeading: T(80), contactHeading: T(80),
    contactText: T(400), footerText: T(200),
  },
};
export function docInput(key, data, origins = []) {
  const spec = DOC_FIELDS[key];
  if (!spec) throw new HttpError(404, 'Unknown content');
  if (!data || typeof data !== 'object' || Array.isArray(data)) bad('Expected an object.');
  const out = {};
  for (const [k, f] of Object.entries(spec)) {
    const v = data[k];
    if (f.kind === 'bool') { if (v != null) out[k] = !!v; continue; }
    if (f.kind === 'image') { const u = imageUrl(v, k, origins); if (u) out[k] = u; continue; }
    const s = str(v, k, f.max || 500, { required: !!f.required });
    if (s == null) continue;
    if (f.kind === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) bad('The email address does not look right.');
    if (f.kind === 'https' && !/^https:\/\/\S+$/.test(s)) bad(`${k} must be a https:// link.`);
    if (f.kind === 'link' && !/^(https:\/\/|mailto:)\S+$/.test(s)) bad('The contact button destination must start with https:// or mailto:');
    out[k] = s;
  }
  return out;
}
