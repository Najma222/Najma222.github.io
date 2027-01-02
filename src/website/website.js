// The conventional portfolio (/website/): an editorial, fast, accessible page with
// no WebGL. Art direction "ink and starlight": a deep ink page, restrained starlight,
// strong typography, and one signature detail: the hero's star-chart plate, where the
// name NAJMA is plotted as the same constellation that appears in the garden's sky.
// Projects are text-led (an image is used only when a project has a real one: no
// filler art). Same content as the 3D garden (src/data/source.js: the build-time
// snapshot of the PUBLISHED content managed in /admin/), so both always agree.
// Nothing about a project or the owner is hardcoded: empty fields fall back to
// neutral defaults or are left out, and sections without content are not shown.
// ?preview=1 renders the admin's DRAFTS from this browser's storage (never shipped).
import './website.css';
import { loadPortfolio, toOwner, mergeContent } from '../data/source.js';
import { icon } from '../ui/icons.js';
import { bindCopy } from '../ui/copyEmail.js';

const BASE = import.meta.env.BASE_URL;
const STATUS = { live: 'Live', 'repo-only': 'Repo only', 'in-progress': 'In progress', planned: 'Planned' };
// Honest status: "Code available" only when the code is actually linked (the garden's
// cards use the same 'Repo only' wording otherwise).
const statusOf = (p) => (p.status === 'repo-only' && safeUrl(p.links?.repo) ? 'Code available' : STATUS[p.status] || p.status);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const real = (t) => typeof t === 'string' && t.trim() && !/^TODO/i.test(t.trim());
const paras = (v) => String(v || '').split(/\n\s*\n/).map((t) => t.trim()).filter(real);
const safeUrl = (u) => (typeof u === 'string' && /^(https:\/\/|mailto:)/.test(u) ? u : null);
const safeImg = (u) => (typeof u === 'string' && /^https:\/\//.test(u) ? u : null);
const SVG = 'http://www.w3.org/2000/svg';
const NUMS = new Map(); // project id -> its number on the page

// ---------- DOM helpers (text is always text) ----------
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
function s(tag, attrs = {}) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}
function ext(text, href, cls = '') {
  const url = safeUrl(href);
  if (!url) return null;
  const mail = url.startsWith('mailto:');
  return h('a', { class: cls, href: url, target: mail ? null : '_blank', rel: mail ? null : 'noopener noreferrer' },
    text, mail ? null : icon('external', 'arrow'), mail ? null : h('span', { class: 'sr-only' }, ' (opens in a new tab)'));
}
const fmtDate = (d) => { try { return new Date(d + 'T00:00:00').toLocaleDateString(undefined, { year: 'numeric', month: 'short' }); } catch { return d; } };
const yearOf = (p) => String(p.endedOn || p.startedOn || '').slice(0, 4);

// ---------- the signature: a star-chart plate with NAJMA plotted on it ----------
// Same letter strokes and proportions as the garden's constellation (world/sky.js).
const A_STROKES = [[[0, 0], [0.4, 1], [0.8, 0]], [[0.17, 0.42], [0.63, 0.42]]];
const GLYPHS = {
  N: { w: 0.7, strokes: [[[0, 0], [0, 1], [0.7, 0], [0.7, 1]]] },
  A: { w: 0.8, strokes: A_STROKES },
  J: { w: 0.6, strokes: [[[0.6, 1], [0.6, 0.22], [0.36, 0], [0.06, 0.12]]] },
  M: { w: 0.85, strokes: [[[0, 0], [0, 1], [0.425, 0.45], [0.85, 1], [0.85, 0]]] },
};
const GAP = 0.34, HEIGHT = 6.8 / 6.1; // letter height / width unit, as in the sky
function starChart(caption) {
  const W = 400, C = W / 2, R = 182;
  const svg = s('svg', { viewBox: `0 0 ${W} ${W}`, class: 'chart-svg', 'aria-hidden': 'true', focusable: 'false' });
  const grid = s('g', { class: 'chart-grid' });
  for (const r of [R, R * 0.72, R * 0.44]) grid.append(s('circle', { cx: C, cy: C, r: r.toFixed(1) }));
  grid.append(s('line', { x1: C - R, y1: C, x2: C + R, y2: C }), s('line', { x1: C, y1: C - R, x2: C, y2: C + R }));
  for (let d = 0; d < 360; d += 5) {
    const a = (d * Math.PI) / 180, long = d % 30 === 0, r1 = R + (long ? 9 : 4);
    grid.append(s('line', { class: long ? 'tick long' : 'tick', x1: (C + Math.cos(a) * R).toFixed(1), y1: (C + Math.sin(a) * R).toFixed(1), x2: (C + Math.cos(a) * r1).toFixed(1), y2: (C + Math.sin(a) * r1).toFixed(1) }));
  }
  svg.append(grid);
  // faint field stars (deterministic)
  let seed = 11;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const field = s('g', { class: 'chart-field' });
  for (let i = 0; i < 44; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * R * 0.96;
    field.append(s('circle', { cx: (C + Math.cos(a) * r).toFixed(1), cy: (C + Math.sin(a) * r).toFixed(1), r: (0.5 + rnd() * 0.9).toFixed(2) }));
  }
  svg.append(field);
  // NAJMA: strokes in letter units, centred on the chart
  const segs = [], pts = new Map();
  let x0 = 0;
  for (const ch of 'NAJMA') {
    const g = GLYPHS[ch];
    for (const st of g.strokes) for (let i = 0; i < st.length; i++) {
      const p = [x0 + st[i][0], st[i][1]];
      pts.set(`${p[0].toFixed(3)},${p[1]}`, p);
      if (i) segs.push([[x0 + st[i - 1][0], st[i - 1][1]], p]);
    }
    x0 += g.w + GAP;
  }
  const span = x0 - GAP, k = 296 / span, hh = k * HEIGHT;
  const P = ([u, v]) => [C - 148 + u * k, C + hh / 2 - v * hh];
  const fig = s('g', { class: 'chart-fig' });
  segs.forEach(([a, b], i) => {
    const [x1, y1] = P(a), [x2, y2] = P(b);
    fig.append(s('line', { x1: x1.toFixed(1), y1: y1.toFixed(1), x2: x2.toFixed(1), y2: y2.toFixed(1), style: `--len:${Math.hypot(x2 - x1, y2 - y1).toFixed(1)};--i:${i}` }));
  });
  svg.append(fig);
  const stars = s('g', { class: 'chart-stars' });
  let j = 0;
  for (const p of pts.values()) { const [x, y] = P(p); stars.append(s('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: j % 3 === 0 ? 3 : 2.1, style: `--i:${j++}` })); }
  svg.append(stars);
  return h('figure', { class: 'chart' }, svg,
    h('figcaption', {}, h('span', { class: 'chart-name' }, 'N · A · J · M · A'), caption ? h('span', { class: 'chart-cap' }, caption) : null));
}

// ---------- restrained starlight (hero only, 2D canvas, paused off-screen) ----------
function starfield(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let w = 0, hgt = 0, stars = [], meteor = null, nextMeteor = 6 + Math.random() * 5, last = 0, running = true;
  function size() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    w = canvas.clientWidth; hgt = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = hgt * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(110, (w * hgt) / 13000));
    stars = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * hgt, r: Math.random() * 0.8 + 0.25, p: Math.random() * 6.3, s: 0.3 + Math.random() * 0.9 }));
  }
  function frame(now) {
    if (!running) return;
    const t = now / 1000, dt = Math.min(0.05, t - (last || t));
    last = t;
    ctx.clearRect(0, 0, w, hgt);
    ctx.fillStyle = '#eef0ff';
    for (const st of stars) {
      ctx.globalAlpha = reduced ? 0.55 : 0.3 + 0.3 * Math.sin(t * st.s + st.p);
      ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, 6.283); ctx.fill();
    }
    if (!reduced) {
      nextMeteor -= dt;
      if (!meteor && nextMeteor <= 0) {
        meteor = { x: w * (0.4 + Math.random() * 0.55), y: hgt * Math.random() * 0.3, vx: -(420 + Math.random() * 200), vy: 140 + Math.random() * 90, life: 0, max: 0.8 + Math.random() * 0.4 };
        nextMeteor = 10 + Math.random() * 9;
      }
      if (meteor) {
        meteor.life += dt;
        meteor.x += meteor.vx * dt; meteor.y += meteor.vy * dt;
        const kk = meteor.life / meteor.max, a = Math.sin(Math.PI * Math.min(1, kk));
        const tx = meteor.x - meteor.vx * 0.2, ty = meteor.y - meteor.vy * 0.2;
        const g = ctx.createLinearGradient(meteor.x, meteor.y, tx, ty);
        g.addColorStop(0, `rgba(255,244,220,${0.85 * a})`); g.addColorStop(1, 'rgba(160,190,255,0)');
        ctx.globalAlpha = 1; ctx.strokeStyle = g; ctx.lineWidth = 1.2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(meteor.x, meteor.y); ctx.lineTo(tx, ty); ctx.stroke();
        if (kk >= 1) meteor = null;
      }
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(frame);
  }
  size();
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(size, 150); });
  new IntersectionObserver(([e]) => { const on = e.isIntersecting; if (on && !running) { running = true; last = 0; requestAnimationFrame(frame); } running = on; }).observe(canvas);
  requestAnimationFrame(frame);
}

// ---------- sections ----------
function nav(T, owner, sections) {
  const menu = h('ul', { class: 'nav-links', id: 'nav-links' },
    sections.map(([href, label]) => h('li', {}, h('a', { href, onclick: () => close() }, label))),
    h('li', { class: 'nav-garden-item' }, h('a', { href: BASE, class: 'nav-garden' }, h('span', { class: 'orb', 'aria-hidden': 'true' }), T.gardenLinkLabel)));
  const toggle = h('button', { class: 'nav-toggle', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'nav-links' }, h('span', { class: 'sr-only' }, 'Menu'), h('span', { class: 'bars', 'aria-hidden': 'true' }));
  const bar = h('header', { class: 'topbar' },
    h('a', { class: 'brand', href: '#top' }, h('span', { class: 'brand-star', 'aria-hidden': 'true' }), T.brand || owner.name),
    h('nav', { 'aria-label': 'Sections' }, toggle, menu));
  function close() { bar.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); }
  toggle.addEventListener('click', () => { const o = !bar.classList.contains('open'); bar.classList.toggle('open', o); toggle.setAttribute('aria-expanded', String(o)); });
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !bar.classList.contains('open')) return;
    close();
    if (bar.contains(document.activeElement)) toggle.focus();
  });
  addEventListener('scroll', () => bar.classList.toggle('scrolled', scrollY > 24), { passive: true });
  return bar;
}

function hero(T, owner, focus, projects) {
  const words = (T.heroHeadline || owner.name).trim().split(/\s+/);
  const half = Math.ceil(words.length / 2);
  const head = h('h1', { id: 'hero-title', class: 'hero-title' },
    h('span', { class: 'l1' }, words.slice(0, half).join(' ')),
    words.length > 1 ? h('span', { class: 'l2' }, words.slice(half).join(' ')) : null);
  return h('section', { class: 'hero', id: 'top', 'aria-labelledby': 'hero-title' },
    h('canvas', { class: 'stars', 'aria-hidden': 'true' }),
    h('div', { class: 'hero-grid' },
      h('div', { class: 'hero-text' },
        // Only the owner's own line (Website text -> Hero); no generic default.
        real(T.heroKicker) ? h('p', { class: 'kicker' }, h('span', { class: 'kicker-line', 'aria-hidden': 'true' }), T.heroKicker) : null,
        head,
        real(T.heroSubtitle) ? h('p', { class: 'hero-sub' }, T.heroSubtitle) : null,
        h('div', { class: 'hero-actions' },
          projects.length ? h('a', { class: 'btn btn-primary', href: '#work' }, T.heroPrimaryLabel, icon('right', 'btn-arrow')) : null,
          h('a', { class: 'btn btn-ghost', href: '#contact' }, T.heroSecondaryLabel)),
        h('a', { class: 'hero-garden', href: BASE }, h('span', { class: 'orb', 'aria-hidden': 'true' }), T.gardenLinkLabel, h('span', { class: 'sr-only' }, ' (the interactive 3D version)'), icon('right'))),
      starChart(real(owner.nameMeaning) ? owner.nameMeaning : '')),
    focus.length ? h('div', { class: 'focus-strip' }, h('ul', { 'aria-label': 'Focus' }, focus.map((f) => h('li', {}, f)))) : null);
}

function section(id, num, title, lead, ...body) {
  return h('section', { class: `sec sec-${id}`, id, 'aria-labelledby': `${id}-title` },
    h('header', { class: 'sec-head' },
      h('p', { class: 'sec-num', 'aria-hidden': 'true' }, num),
      h('h2', { id: `${id}-title` }, title),
      lead ? h('p', { class: 'sec-lead' }, lead) : null),
    h('div', { class: 'sec-body' }, ...body));
}

function about(T, owner, content, focus, num) {
  const p = content.profile || {};
  const bio = paras(p.bio).length ? paras(p.bio) : (owner.bio || []).filter(real);
  const img = safeImg(p.image);
  const role = real(p.title) ? p.title : String(owner.tagline || '').split('·')[0].trim();
  // Without an intro: one plain sentence from the role and focus (nothing invented).
  const list = focus.length > 1 ? `${focus.slice(0, -1).join(', ')} and ${focus[focus.length - 1]}` : focus[0];
  const fallback = role && focus.length ? `${owner.name} is a ${role.replace(/^(a|an)\s+/i, '')} working across ${list}.` : owner.tagline;
  const lead = real(p.intro) ? p.intro : fallback;
  const facts = [
    role ? ['Role', role] : null,
    p.showLocation && real(p.location) ? ['Based in', p.location] : null,
    real(p.availability) ? ['Availability', p.availability] : null,
    real(owner.nameMeaning) ? ['The name', owner.nameMeaning] : null,
  ].filter(Boolean);
  return section('about', num, T.aboutHeading, null,
    h('div', { class: `about-grid ${img ? 'has-img' : ''}` },
      img ? h('figure', { class: 'portrait reveal' }, h('img', { src: img, alt: `Portrait of ${owner.name}`, loading: 'lazy' })) : null,
      h('div', { class: 'about-text reveal' },
        real(lead) ? h('p', { class: 'lead' }, lead) : null,
        ...bio.map((t) => h('p', {}, t)),
        safeUrl(owner.resume) ? ext('Download résumé', owner.resume, 'btn btn-ghost small') : null),
      facts.length ? h('dl', { class: 'facts reveal' }, facts.map(([key, v]) => h('div', {}, h('dt', {}, key), h('dd', {}, v)))) : null));
}

function skills(T, content, projects, num) {
  let list = (content.skills || []).filter((x) => real(x.name));
  if (!list.length) list = [...new Set(projects.flatMap((p) => (p.tech || []).filter(real)))].map((name) => ({ name, category: 'Used in my projects' }));
  if (!list.length) return null;
  const cats = new Map();
  for (const x of list) { const c = real(x.category) ? x.category : 'Skills'; if (!cats.has(c)) cats.set(c, []); cats.get(c).push(x); }
  return section('skills', num, T.skillsHeading, null,
    h('div', { class: 'skill-rows' }, [...cats].map(([cat, items]) =>
      h('div', { class: 'skill-row reveal' },
        h('h3', {}, cat),
        h('ul', { class: 'skill-list' }, items.map((x) => h('li', { class: x.featured ? 'feat' : '' }, x.name)))))));
}

function metaLine(p) {
  const dates = p.startedOn ? `${fmtDate(p.startedOn)}${p.endedOn ? ` – ${fmtDate(p.endedOn)}` : ''}` : '';
  return [p.category, statusOf(p), dates].filter(real);
}
function projectLinks(p, cls = 'plinks') {
  const L = p.links || {};
  const items = [ext('Live demo', L.demo, 'plink primary'), ext('Code', L.repo, 'plink'), ...(p.extraLinks || []).map((l) => ext(l.label, l.url, 'plink'))].filter(Boolean);
  return items.length ? h('p', { class: cls }, items) : null;
}

// The designed stand-in for a project without a real image: a small star-chart plate
// (the hero chart's rings and ticks) with the project's number in its own colour.
function plate(n) {
  const W = 100, C = 50, R = 44;
  const svg = s('svg', { viewBox: `0 0 ${W} ${W}`, class: 'plate-svg', focusable: 'false' });
  svg.append(s('circle', { cx: C, cy: C, r: R, class: 'pl-ring' }), s('circle', { cx: C, cy: C, r: R * 0.7, class: 'pl-ring in' }));
  for (let d = 0; d < 360; d += 15) {
    const a = (d * Math.PI) / 180, long = d % 90 === 0, r1 = R + (long ? 5 : 2.5);
    svg.append(s('line', { class: long ? 'pl-tick long' : 'pl-tick', x1: (C + Math.cos(a) * R).toFixed(1), y1: (C + Math.sin(a) * R).toFixed(1), x2: (C + Math.cos(a) * r1).toFixed(1), y2: (C + Math.sin(a) * r1).toFixed(1) }));
  }
  const a = ((Number(n) || 1) * 67 - 90) * (Math.PI / 180); // each project's star sits at its own place on the ring
  svg.append(s('circle', { class: 'pl-star', cx: (C + Math.cos(a) * R).toFixed(1), cy: (C + Math.sin(a) * R).toFixed(1), r: 2.6 }));
  return h('span', { class: 'plate' }, svg, h('span', { class: 'plate-num' }, n));
}

// A featured project: a large, text-led entry (with its image only if it has one).
function featureEntry(p, n, openDetail) {
  const tech = (p.tech || []).filter(real);
  const img = safeImg(p.image);
  return h('article', { class: `feature accent-${p.color || 'gold'} ${img ? 'has-img' : ''} reveal`, id: `project-${p.id}`, 'aria-labelledby': `p-${p.id}-t` },
    img ? h('p', { class: 'feature-num', 'aria-hidden': 'true' }, n) : h('div', { class: 'feature-num has-plate', 'aria-hidden': 'true' }, plate(n)),
    h('div', { class: 'feature-main' },
      h('p', { class: 'meta' }, metaLine(p).map((m) => h('span', {}, m)), p.draft ? h('span', { class: 'draft' }, 'Draft') : null),
      h('h3', { id: `p-${p.id}-t`, class: 'feature-title' }, h('button', { type: 'button', class: 'title-btn', onclick: () => openDetail(p, n) }, p.title)),
      real(p.tagline) ? h('p', { class: 'feature-tag' }, p.tagline) : null,
      real(p.note) ? h('p', { class: 'feature-note' }, p.note) : null),
    h('div', { class: 'feature-side' },
      real(p.description) ? h('p', { class: 'feature-desc' }, p.description) : null,
      tech.length ? h('ul', { class: 'tech', 'aria-label': 'Technologies' }, tech.map((t) => h('li', {}, t))) : null,
      h('div', { class: 'feature-actions' },
        h('button', { class: 'plink more', type: 'button', onclick: () => openDetail(p, n) }, 'Read more', h('span', { class: 'sr-only' }, ` about ${p.title}`), icon('right', 'more-arrow')),
        projectLinks(p, 'plinks inline'))),
    img ? h('button', { class: 'feature-media', type: 'button', onclick: () => openDetail(p, n), 'aria-label': `Open ${p.title}` }, h('img', { src: img, alt: '', loading: 'lazy', decoding: 'async' })) : null);
}

// The rest: an index of rows; each row opens the project.
function indexRow(p, n, openDetail) {
  const tech = (p.tech || []).filter(real);
  return h('li', { class: `row accent-${p.color || 'gold'} reveal`, id: `project-${p.id}` },
    h('button', { type: 'button', class: 'row-btn', onclick: () => openDetail(p, n) },
      h('span', { class: 'row-num', 'aria-hidden': 'true' }, n),
      h('span', { class: 'row-title' }, p.title, p.draft ? h('span', { class: 'draft' }, 'Draft') : null),
      h('span', { class: 'row-tag' }, real(p.tagline) ? p.tagline : ''),
      h('span', { class: 'row-meta' }, [statusOf(p), tech[0]].filter(real).join(' · '), real(p.note) ? h('span', { class: 'row-note' }, p.note) : null),
      icon('right', 'row-arrow')));
}

function work(T, projects, openDetail, num) {
  if (!projects.length) return null;
  const isFeat = (p) => p.featured || (!projects.some((q) => q.featured) && p.tier === 'flagship');
  let feat = projects.filter(isFeat);
  if (!feat.length) feat = projects.slice(0, Math.min(3, projects.length));
  const rest = projects.filter((p) => !feat.includes(p));
  [...feat, ...rest].forEach((p, i) => NUMS.set(p.id, String(i + 1).padStart(2, '0')));
  const lead = real(T.workIntro) ? T.workIntro : `${projects.length} ${projects.length === 1 ? 'project' : 'projects'} · ${feat.length} featured`;
  return section('work', num, T.workHeading, lead,
    h('div', { class: 'features' }, feat.map((p, i) => featureEntry(p, String(i + 1).padStart(2, '0'), openDetail))),
    rest.length ? h('div', { class: 'index' },
      h('h3', { class: 'index-title' }, 'More projects'),
      h('ol', { class: 'rows' }, rest.map((p, i) => indexRow(p, String(feat.length + i + 1).padStart(2, '0'), openDetail)))) : null);
}

function journey(T, content, num) {
  const p = content.profile || {};
  const exp = (p.experience || []).filter((e) => real(e.role) || real(e.org));
  const edu = (p.education || []).filter((e) => real(e.degree) || real(e.school));
  if (!exp.length && !edu.length) return null;
  const col = (title, items, a, b) => h('div', { class: 'tl-col' }, h('h3', {}, title),
    h('ol', { class: 'timeline' }, items.map((it) => h('li', { class: 'reveal' },
      real(it.period) ? h('p', { class: 'tl-period' }, it.period) : null,
      h('p', { class: 'tl-title' }, [it[a], it[b]].filter(real).join(' · ')),
      real(it.description) ? h('p', { class: 'tl-desc' }, it.description) : null))));
  return section('journey', num, T.experienceHeading, null,
    h('div', { class: 'tl-grid' }, exp.length ? col('Experience', exp, 'role', 'org') : null, edu.length ? col('Education', edu, 'degree', 'school') : null));
}

function contact(T, owner, content, num) {
  const c = content.contact || {};
  const socials = (content.socials || []).filter((x) => real(x.label) && safeUrl(x.url));
  const cta = safeUrl(c.ctaHref);
  const email = owner.email;
  let reach = null;
  if (email) {
    // The address is plain, selectable text (one click selects all of it); Email me is
    // the mailto: link and Copy email copies it, with honest feedback.
    const at = email.indexOf('@');
    const addr = h('p', { class: 'contact-addr', id: 'contact-addr' },
      ...(at > 0 ? [h('span', { class: 'mail-part' }, email.slice(0, at)), h('wbr'), h('span', { class: 'mail-part' }, email.slice(at))] : [email]));
    addr.style.setProperty('--chars', String(Math.max(14, email.length + 1)));
    const label = h('span', {}, 'Copy email');
    const copy = h('button', { class: 'btn btn-ghost contact-copy', type: 'button', 'aria-describedby': 'contact-addr' }, icon('copy'), label);
    const note = h('p', { class: 'contact-note', role: 'status', 'aria-live': 'polite' });
    bindCopy(copy, { email, label, note, addr });
    reach = [addr,
      h('div', { class: 'contact-acts' },
        h('a', { class: 'btn btn-primary', href: `mailto:${email}` }, icon('mail'), 'Email me'),
        copy),
      note];
  }
  return h('section', { class: 'sec sec-contact', id: 'contact', 'aria-labelledby': 'contact-title' },
    h('div', { class: 'contact-inner reveal' },
      h('div', { class: 'contact-main' },
        h('p', { class: 'sec-num', 'aria-hidden': 'true' }, num),
        h('h2', { id: 'contact-title' }, T.contactHeading),
        h('p', { class: 'contact-text' }, real(c.message) ? c.message : T.contactText),
        reach,
        cta ? h('p', { class: 'contact-cta' }, ext(real(c.ctaLabel) ? c.ctaLabel : 'Get in touch', cta, 'btn btn-ghost small')) : null),
      socials.length ? h('aside', { class: 'contact-side', 'aria-label': 'Elsewhere' },
        h('h3', {}, 'Elsewhere'),
        h('ul', { class: 'socials' }, socials.map((x) => h('li', {}, ext(x.label, x.url, 'social'))))) : null));
}

function footer(T, owner) {
  return h('footer', { class: 'foot' },
    h('p', {}, real(T.footerText) ? T.footerText : `© ${new Date().getFullYear()} ${owner.name}`),
    h('a', { class: 'foot-garden', href: BASE }, h('span', { class: 'orb', 'aria-hidden': 'true' }), T.gardenLinkLabel, icon('right')),
    h('a', { class: 'foot-top', href: '#top' }, 'Back to top', icon('up')));
}

// ---------- project detail dialog (full description, technologies, gallery, links) ----------
function detailDialog() {
  const dlg = h('dialog', { class: 'detail', 'aria-labelledby': 'd-title' });
  let lastFocus = null;
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // backdrop
  dlg.addEventListener('close', () => { document.documentElement.classList.remove('dlg-open'); lastFocus?.focus?.(); if (location.hash.startsWith('#project-')) history.replaceState(null, '', location.pathname + location.search); });
  document.body.append(dlg);
  return function open(p, n) {
    lastFocus = document.activeElement;
    const imgs = [safeImg(p.image), ...(p.gallery || []).map(safeImg)].filter(Boolean);
    let at = 0;
    const main = h('div', { class: 'd-main' });
    const thumbs = h('div', { class: 'd-thumbs', role: 'group', 'aria-label': 'Gallery' });
    const show = (i) => {
      at = (i + imgs.length) % imgs.length;
      main.replaceChildren(h('img', { src: imgs[at], alt: `${p.title}, image ${at + 1} of ${imgs.length}` }),
        imgs.length > 1 ? h('button', { class: 'd-nav prev', type: 'button', 'aria-label': 'Previous image', onclick: () => show(at - 1) }, '‹') : null,
        imgs.length > 1 ? h('button', { class: 'd-nav next', type: 'button', 'aria-label': 'Next image', onclick: () => show(at + 1) }, '›') : null);
      [...thumbs.children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === at)));
    };
    imgs.forEach((src, k) => thumbs.append(h('button', { type: 'button', class: 'd-thumb', 'aria-label': `Show image ${k + 1}`, onclick: () => show(k) }, h('img', { src, alt: '', loading: 'lazy' }))));
    const long = paras(p.longDescription);
    const tech = (p.tech || []).filter(real);
    const meta = metaLine(p);
    const yr = yearOf(p);
    const status = statusOf(p);
    dlg.replaceChildren(h('div', { class: `d-wrap accent-${p.color || 'gold'} ${imgs.length ? 'has-img' : ''}` },
      h('button', { class: 'd-close', type: 'button', 'aria-label': 'Close', onclick: () => dlg.close() }, icon('close')),
      h('header', { class: 'd-head' },
        p.category ? h('p', { class: 'meta' }, h('span', {}, p.category)) : null,
        h('h2', { id: 'd-title' }, p.title),
        real(p.tagline) ? h('p', { class: 'd-tag' }, p.tagline) : null),
      imgs.length ? h('div', { class: 'd-gallery' }, main, imgs.length > 1 ? thumbs : null) : null,
      h('div', { class: 'd-body' },
        h('div', { class: 'd-text' },
          real(p.description) ? h('p', { class: 'd-desc' }, p.description) : null,
          ...long.map((t) => h('p', {}, t)),
          real(p.note) ? h('p', { class: 'note' }, p.note) : null),
        h('aside', { class: 'd-side' },
          !imgs.length && n ? h('div', { class: 'd-plate', 'aria-hidden': 'true' }, plate(n)) : null,
          tech.length ? h('div', {}, h('h3', {}, 'Technologies'), h('ul', { class: 'tech' }, tech.map((t) => h('li', {}, t)))) : null,
          real(status) ? h('div', {}, h('h3', {}, 'Status'), h('p', {}, status)) : null,
          meta.length > 2 ? h('div', {}, h('h3', {}, 'When'), h('p', {}, meta[2])) : (yr ? h('div', {}, h('h3', {}, 'Year'), h('p', {}, yr)) : null),
          projectLinks(p, 'plinks stack')))));
    if (imgs.length) show(0);
    dlg.onkeydown = (e) => { if (imgs.length > 1 && e.key === 'ArrowRight') show(at + 1); if (imgs.length > 1 && e.key === 'ArrowLeft') show(at - 1); };
    document.documentElement.classList.add('dlg-open');
    dlg.showModal();
    dlg.querySelector('.d-close').focus();
    history.replaceState(null, '', `#project-${p.id}`);
  };
}

// ---------- the nav marks the section being read (aria-current) ----------
function trackSection(root) {
  const links = new Map([...root.querySelectorAll('.nav-links a[href^="#"]')].map((a) => [a.getAttribute('href').slice(1), a]));
  const secs = [...links.keys()].map((id) => document.getElementById(id)).filter(Boolean);
  if (!secs.length || !('IntersectionObserver' in window)) return;
  const seen = new Set();
  const mark = () => {
    const cur = secs.filter((x) => seen.has(x.id)).pop();
    for (const [id, a] of links) { if (cur && id === cur.id) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); }
  };
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) e.isIntersecting ? seen.add(e.target.id) : seen.delete(e.target.id);
    mark();
  }, { rootMargin: '-40% 0px -55% 0px' });
  secs.forEach((x) => io.observe(x));
}

// ---------- motion: a quiet reveal on scroll (off for reduced motion) ----------
function motion() {
  const els = document.querySelectorAll('.reveal');
  if (reduced || !('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  document.documentElement.classList.add('motion');
  const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px' });
  els.forEach((e) => io.observe(e));
}

// ---------- head: title, description, social image, favicon ----------
function head(T, owner, preview) {
  document.title = T.seoTitle || T.portfolioTitle || `${owner.name} — Portfolio`;
  const meta = (sel, attr, val) => { if (!val) return; let m = document.head.querySelector(sel); if (!m) { m = document.createElement('meta'); m.setAttribute(attr, sel.match(/"(.+)"/)[1]); document.head.append(m); } m.setAttribute('content', val); };
  meta('meta[name="description"]', 'name', T.seoDescription);
  meta('meta[property="og:title"]', 'property', document.title);
  meta('meta[property="og:description"]', 'property', T.seoDescription);
  meta('meta[property="og:image"]', 'property', safeImg(T.socialImage));
  if (safeImg(T.favicon)) { const l = document.head.querySelector('link[rel="icon"]'); if (l) { l.href = T.favicon; l.removeAttribute('type'); } }
  if (preview) meta('meta[name="robots"]', 'name', 'noindex, nofollow');
}

// ---------- boot ----------
loadPortfolio().then(({ owner: o, projects: ps, content: c }) => {
  let owner = o, projects = ps, content = c, preview = false;
  if (new URLSearchParams(location.search).has('preview')) {
    try {
      const d = JSON.parse(localStorage.getItem('starfall-preview') || 'null');
      if (d && Date.now() - d.at < 1000 * 60 * 60 * 6) {
        content = mergeContent(c, d.content || {});
        if (Array.isArray(d.projects)) projects = d.projects;
        owner = toOwner(content);
        preview = true;
      }
    } catch { /* no preview */ }
  }
  const S = content.site || {}, P = content.profile || {};
  const pick = (v, d) => (real(v) ? v.trim() : d);
  const role = pick(P.title, String(owner.tagline || '').split('·')[0].trim());
  const T = {
    brand: pick(S.brand, owner.name),
    portfolioTitle: pick(S.portfolioTitle, ''), seoTitle: pick(S.seoTitle, ''), seoDescription: pick(S.seoDescription, owner.tagline),
    socialImage: S.socialImage, favicon: S.favicon,
    heroKicker: pick(S.heroKicker, ''),
    heroHeadline: pick(S.heroHeadline, owner.name),
    heroSubtitle: pick(S.heroSubtitle, pick(P.intro, pick(S.tagline, owner.tagline))),
    heroPrimaryLabel: pick(S.heroPrimaryLabel, 'View selected work'),
    heroSecondaryLabel: pick(S.heroSecondaryLabel, 'Get in touch'),
    gardenLinkLabel: pick(S.gardenLinkLabel, 'Enter the 3D garden'),
    navAbout: pick(S.navAbout, 'About'), navSkills: pick(S.navSkills, 'Skills'), navWork: pick(S.navWork, 'Work'), navContact: pick(S.navContact, 'Contact'),
    aboutHeading: pick(S.aboutHeading, 'About'), skillsHeading: pick(S.skillsHeading, 'Skills & tools'), workHeading: pick(S.workHeading, 'Selected work'),
    experienceHeading: pick(S.experienceHeading, 'Experience & education'), contactHeading: pick(S.contactHeading, 'Let’s work together'),
    workIntro: S.workIntro,
    contactText: pick(S.contactText, 'Have a project, a role or an idea? I’d love to hear about it.'),
    footerText: S.footerText,
  };
  // Focus areas: the featured skills, else the tagline after the role.
  const featured = (content.skills || []).filter((x) => x.featured && real(x.name)).map((x) => x.name);
  const focus = featured.length ? featured : String(owner.tagline || '').split('·').slice(1).map((t) => t.trim()).filter(real);

  head(T, owner, preview);
  const openDetail = detailDialog();
  const root = document.getElementById('site');
  const main = h('main', { id: 'main' });
  // Sections are numbered in the order they appear; empty ones are left out.
  let k = 0;
  const next = () => String(k + 1).padStart(2, '0');
  const parts = [];
  const add = (id, label, el) => { if (el) { k++; parts.push([id, label, el]); } };
  add('about', T.navAbout, about(T, owner, content, focus, next()));
  add('skills', T.navSkills, skills(T, content, projects, next()));
  add('work', T.navWork, work(T, projects, openDetail, next()));
  add('journey', T.experienceHeading, journey(T, content, next()));
  add('contact', T.navContact, contact(T, owner, content, next()));
  main.append(hero(T, owner, focus, projects), ...parts.map((x) => x[2]));
  if (preview) root.append(h('p', { class: 'preview-bar', role: 'status' }, 'Preview of your drafts — only you can see this. Nothing here is published.'));
  const navItems = parts.filter(([id]) => id !== 'journey').map(([id, label]) => [`#${id}`, label]);
  root.append(nav(T, owner, navItems), main, footer(T, owner));
  starfield(root.querySelector('canvas.stars'));
  trackSection(root);
  motion();
  // deep link: /website/#project-<id> opens that project
  const m = location.hash.match(/^#project-(.+)$/);
  const target = m && projects.find((p) => p.id === decodeURIComponent(m[1]));
  if (target) openDetail(target, NUMS.get(target.id));
});
