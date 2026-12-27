// Private portfolio CMS (/admin/): the owner manages EVERYTHING the public site shows
// (projects with images, gallery, details and links; About / profile; skills;
// experience and education; social links and contact; website text; site settings)
// without touching code.
// Security lives on the server, not here: the CMS server (server/, MySQL) signs the
// owner in with an HttpOnly session cookie and checks the session and a CSRF token on
// every write. This page holds no secrets and stores no tokens (the CSRF token lives
// in memory only).
// Publishing: the public site is a build-time snapshot of the PUBLISHED content
// (scripts/snapshot-projects.mjs), so published changes go live with the next deploy:
// "Publish to live site" (asks GitHub to rebuild), a manual workflow run, or the daily run.
import './admin.css';
import { icon } from '../ui/icons.js';

const API = new globalThis.URL('../api/', location.href).href; // the CMS server serving this page
const root = document.getElementById('admin');
const SITE = new globalThis.URL('../', location.href).href;
const WEBSITE = new globalThis.URL('../website/', location.href).href;
const PREVIEW_KEY = 'starfall-preview';

const TIERS = ['flagship', 'supporting', 'experiment'];
const STATUSES = ['live', 'repo-only', 'in-progress', 'planned'];
const COLORS = ['gold', 'cyan', 'violet'];
const MAX_IMAGE = 5 * 1024 * 1024;

// ---------- content documents: what can be edited, field by field ----------
const DOCS = {
  profile: {
    title: 'About me', lead: 'Your name, introduction and story. Shown in the About section of the website and at the Moon Pavilion in the garden. Every field is optional except your name.',
    fields: [
      { k: 'name', label: 'Display name', required: true, max: 80 },
      { k: 'title', label: 'Professional title', max: 80, hint: 'e.g. CS Engineer' },
      { k: 'tagline', label: 'Tagline', max: 200, hint: 'One line. Separate focus areas with “·”, e.g. CS Engineer · Full-Stack · Computer Vision' },
      { k: 'nameMeaning', label: 'Small personal note', max: 160, hint: 'e.g. “Najma means star.”' },
      { k: 'intro', label: 'Short introduction', type: 'textarea', rows: 3, max: 600, hint: '1–3 sentences: the first thing visitors read.' },
      { k: 'bio', label: 'Full biography', type: 'textarea', rows: 8, max: 6000, hint: 'Separate paragraphs with an empty line.' },
      { k: 'image', label: 'Profile photo', type: 'image', prefix: 'profile' },
      { k: 'location', label: 'Location', max: 80 },
      { k: 'showLocation', label: 'Show my location on the website', type: 'checkbox' },
      { k: 'availability', label: 'Availability', max: 120, hint: 'e.g. “Open to internships from June 2027”. Leave empty to hide.' },
      { k: 'resume', label: 'Resume / CV link', type: 'url', hint: 'A https:// link (e.g. a PDF on Google Drive).' },
    ],
  },
  contact: {
    title: 'Contact', lead: 'How visitors reach you. Used by the website’s contact section, the garden’s Wishing Pier and the plain list.',
    fields: [
      { k: 'email', label: 'Email address', type: 'email', max: 200 },
      { k: 'message', label: 'Contact message', type: 'textarea', rows: 3, max: 600, hint: 'A short invitation shown above the contact button.' },
      { k: 'ctaLabel', label: 'Contact button text', max: 40, hint: 'Default: “Email me”' },
      { k: 'ctaHref', label: 'Contact button destination', max: 500, hint: 'A https:// link (e.g. a booking page) or mailto:. Default: your email.' },
    ],
  },
  site: {
    title: 'Website text & settings', lead: 'Headlines, section titles, button texts, footer and SEO for the conventional website (/website/). Empty = the built-in default.',
    groups: [
      ['Brand & SEO', [
        { k: 'brand', label: 'Brand / logo text', max: 60 },
        { k: 'portfolioTitle', label: 'Portfolio title', max: 80, hint: 'Default: “<name> — Portfolio”' },
        { k: 'tagline', label: 'Main tagline', max: 200, hint: 'Default: your profile tagline.' },
        { k: 'seoTitle', label: 'SEO title (browser tab, search results)', max: 80 },
        { k: 'seoDescription', label: 'SEO description', type: 'textarea', rows: 2, max: 300 },
        { k: 'socialImage', label: 'Social preview image (1200×630)', type: 'image', prefix: 'site' },
        { k: 'favicon', label: 'Favicon (square PNG)', type: 'image', prefix: 'site', hint: 'Used by /website/. The 3D garden keeps its star icon.' },
      ]],
      ['Hero', [
        { k: 'heroKicker', label: 'Small line above the headline', max: 80 },
        { k: 'heroHeadline', label: 'Headline', max: 120, hint: 'Default: your name.' },
        { k: 'heroSubtitle', label: 'Subtitle', type: 'textarea', rows: 2, max: 300, hint: 'Default: your short introduction or tagline.' },
        { k: 'heroPrimaryLabel', label: 'Primary button', max: 40, hint: 'Default: “View my work”' },
        { k: 'heroSecondaryLabel', label: 'Secondary button', max: 40, hint: 'Default: “Get in touch”' },
        { k: 'gardenLinkLabel', label: 'Link to the 3D garden', max: 80, hint: 'Default: “Enter the 3D garden”' },
      ]],
      ['Navigation & section titles', [
        { k: 'navAbout', label: 'Menu: About', max: 30 }, { k: 'navSkills', label: 'Menu: Skills', max: 30 },
        { k: 'navWork', label: 'Menu: Work', max: 30 }, { k: 'navContact', label: 'Menu: Contact', max: 30 },
        { k: 'aboutHeading', label: 'About heading', max: 80 }, { k: 'skillsHeading', label: 'Skills heading', max: 80 },
        { k: 'workHeading', label: 'Projects heading', max: 80 }, { k: 'workIntro', label: 'Line under the projects heading', max: 200, hint: 'Default: the number of projects.' }, { k: 'experienceHeading', label: 'Experience & education heading', max: 80 },
        { k: 'contactHeading', label: 'Contact heading', max: 80 },
      ]],
      ['Contact & footer', [
        { k: 'contactText', label: 'Contact section text', type: 'textarea', rows: 2, max: 400 },
        { k: 'footerText', label: 'Footer text', max: 200, hint: 'Default: “© <year> <name>”' },
      ]],
    ],
  },
};
const docFields = (key) => DOCS[key].fields || DOCS[key].groups.flatMap((g) => g[1]);

// ---------- tiny DOM helper (text is always set as text, never as HTML) ----------
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
// A password field with a show / hide button (the eye), so the owner can check
// what they typed. The field goes back to hidden when its form is submitted.
function reveal(input, what = 'password') {
  const btn = h('button', { class: 'reveal', type: 'button', 'aria-label': `Show ${what}`, 'aria-pressed': 'false' }, icon('eye'));
  btn.addEventListener('click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.setAttribute('aria-pressed', String(show));
    btn.setAttribute('aria-label', `${show ? 'Hide' : 'Show'} ${what}`);
    btn.replaceChildren(icon(show ? 'eyeOff' : 'eye'));
    input.focus();
  });
  queueMicrotask(() => input.form?.addEventListener('submit', () => { if (input.type === 'text') btn.click(); }));
  return h('span', { class: 'pw-wrap' }, input, btn);
}
function toast(msg, kind = 'ok') {
  const t = h('div', { class: `toast toast-${kind}`, role: kind === 'error' ? 'alert' : 'status' }, msg);
  document.body.append(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, kind === 'error' ? 7000 : 3200);
}
const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 60);
const httpsOk = (u) => !u || /^https:\/\/\S+$/.test(u);
// images: https:// anywhere, or a file uploaded to this server (/uploads/...)
const imgOk = (u) => !u || /^https:\/\/\S+$/.test(u) || u.startsWith(`${location.origin}/uploads/`);
const same = (a, b) => JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});
const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');
function confirmDialog(title, text, okLabel = 'Delete', typed = '') {
  return new Promise((resolve) => {
    const input = typed ? h('input', { type: 'text', 'aria-label': `Type ${typed} to confirm`, autocomplete: 'off' }) : null;
    const ok = h('button', { class: 'btn danger', type: 'button', disabled: !!typed }, okLabel);
    const dlg = h('dialog', { class: 'panel narrow' }, h('h2', {}, title), h('p', {}, text),
      typed ? h('label', {}, `Type ${typed} to confirm`) : null, input,
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: () => dlg.close() }, 'Cancel'), ok));
    let result = false;
    input?.addEventListener('input', () => { ok.disabled = input.value.trim() !== typed; });
    ok.addEventListener('click', () => { result = true; dlg.close(); });
    dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
    document.body.append(dlg);
    dlg.showModal();
    (input || ok).focus();
  });
}

// ---------- no CMS server (e.g. the static GitHub Pages copy of this page) ----------
function notConfigured() {
  root.replaceChildren(h('section', { class: 'panel narrow' },
    h('h1', {}, 'Portfolio admin'),
    h('p', {}, 'This copy of the site has no CMS server behind it, so nobody can sign in and nothing can be changed here.'),
    h('p', {}, 'The admin runs on your CMS server (the Node + MySQL service, e.g. on Railway): open /admin/ at that address.'),
    h('p', { class: 'muted' }, 'Setup steps: docs/RAILWAY.md. The public portfolio keeps working from its bundled content in the meantime.'),
    h('a', { class: 'btn', href: SITE }, 'Back to the garden')));
}

start();

function start() {
  const S = { projects: [], docs: {}, skills: [], socials: [], experience: [], education: [] };
  let dirty = false; // unsaved edits in the open editor
  let csrf = '';     // in memory only (never localStorage)
  let owner = '';    // the signed-in email, shown in the sidebar
  addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  // One call to the CMS server. Errors carry .status; a lost session -> login.
  async function api(method, path, body, { raw = false, headers = {} } = {}) {
    const opts = { method, credentials: 'same-origin', headers: { ...headers } };
    if (method !== 'GET') opts.headers['X-CSRF-Token'] = csrf;
    if (body !== undefined) {
      if (raw) opts.body = body;
      else { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
    }
    let res;
    try { res = await fetch(API + path, opts); } catch { const e = new Error('The CMS server cannot be reached. Check your connection.'); e.status = 0; throw e; }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = new Error(data.error || `HTTP ${res.status}`);
      e.status = res.status; e.data = data;
      if (res.status === 401 && !path.startsWith('auth/')) showLogin('Your session has expired. Please sign in again.');
      throw e;
    }
    return data;
  }
  const guard = (p) => p; // (kept so the editors read the same as before)
  const fail = (what) => (e) => { if (e?.status !== 401) toast(`${what}: ${e?.message || e}`, 'error'); };

  (async () => {
    let r;
    try { r = await fetch(API + 'auth/session', { credentials: 'same-origin' }); } catch { notConfigured(); return; }
    const data = await r.json().catch(() => null);
    if (!r.ok || !data || typeof data.signedIn !== 'boolean') { notConfigured(); return; }
    if (data.signedIn) { csrf = data.csrf; owner = data.email || ''; await enter(); return; }
    if (data.setup) showSetup(data.setupEnabled); else showLogin();
  })();

  // ---------- first owner (only while the database has no owner) ----------
  function showSetup(enabled) {
    if (!enabled) {
      root.replaceChildren(h('section', { class: 'panel narrow' },
        h('p', { class: 'kicker' }, 'Starfall Lantern Garden'), h('h1', {}, 'Create the owner account'),
        h('p', {}, 'No owner account exists yet. Create it in one of two ways (docs/RAILWAY.md, step 8):'),
        h('ol', {}, h('li', {}, 'run “npm run admin:create” against the database, or'),
          h('li', {}, 'set a long random ADMIN_SETUP_TOKEN on the server, reload this page and use it here once.'))));
      return;
    }
    const token = h('input', { type: 'password', id: 'token', autocomplete: 'off', required: true });
    const email = h('input', { type: 'email', id: 'email', autocomplete: 'username', required: true });
    const pw = h('input', { type: 'password', id: 'password', autocomplete: 'new-password', required: true, minlength: 12 });
    const pw2 = h('input', { type: 'password', id: 'password2', autocomplete: 'new-password', required: true });
    const err = h('p', { class: 'form-error', role: 'alert' });
    const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Create owner account');
    root.replaceChildren(h('form', { class: 'panel narrow login', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      if (pw.value !== pw2.value) { err.textContent = 'The passwords do not match.'; return; }
      btn.disabled = true;
      try { const d = await api('POST', 'auth/setup', { token: token.value, email: email.value.trim(), password: pw.value }); csrf = d.csrf; owner = email.value.trim(); toast('Owner account created. Remove ADMIN_SETUP_TOKEN from the server now.'); await enter(); }
      catch (er) { err.textContent = er.message; btn.disabled = false; }
    } },
      h('p', { class: 'kicker' }, 'Starfall Lantern Garden'), h('h1', {}, 'Create the owner account'),
      h('p', { class: 'muted small' }, 'One time only. After this, setup is closed for good and the page asks for your email and password.'),
      h('label', { for: 'token' }, 'Setup token (ADMIN_SETUP_TOKEN)'), reveal(token, 'token'),
      h('label', { for: 'email' }, 'Your email'), email,
      h('label', { for: 'password' }, 'Password (12+ characters)'), reveal(pw),
      h('label', { for: 'password2' }, 'Repeat the password'), reveal(pw2),
      err, btn));
    token.focus();
  }

  // ---------- login ----------
  function showLogin(message = '') {
    dirty = false;
    const email = h('input', { type: 'email', id: 'email', autocomplete: 'username', required: true });
    const pw = h('input', { type: 'password', id: 'password', autocomplete: 'current-password', required: true });
    const err = h('p', { class: 'form-error', role: 'alert' }, message);
    const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Sign in');
    const form = h('form', { class: 'panel narrow login', onsubmit: async (e) => {
      e.preventDefault();
      btn.disabled = true; err.textContent = '';
      try {
        const d = await api('POST', 'auth/login', { email: email.value.trim(), password: pw.value });
        csrf = d.csrf; owner = email.value.trim();
      } catch (er) {
        btn.disabled = false;
        err.textContent = er.status === 429 || er.status === 401 ? er.message : `Sign-in failed: ${er.message}`;
        return;
      }
      btn.disabled = false;
      pw.value = '';
      await enter();
    } },
      h('p', { class: 'kicker' }, 'Starfall Lantern Garden'),
      h('h1', {}, 'Portfolio admin'),
      h('label', { for: 'email' }, 'Email'), email,
      h('label', { for: 'password' }, 'Password'), reveal(pw),
      err, btn,
      h('p', { class: 'muted small' }, 'Private area. There is no sign-up.'),
      h('a', { class: 'link', href: SITE }, 'Back to the garden'));
    root.replaceChildren(form);
    email.focus();
  }

  async function enter() {
    await go('dashboard');
  }

  // ---------- data ----------
  const cmsReady = true; // (the MySQL schema always has every table)
  async function loadAll() {
    const all = await api('GET', 'admin/all');
    S.projects = all.projects;
    S.docs = {};
    for (const k of Object.keys(DOCS)) {
      const d = all.docs.find((r) => r.key === k && r.stage === 'draft');
      const p = all.docs.find((r) => r.key === k && r.stage === 'published');
      S.docs[k] = { draft: d?.data || p?.data || {}, published: p?.data || null, draftAt: d?.updated_at, pubAt: p?.updated_at };
    }
    S.skills = all.skills; S.socials = all.socials; S.experience = all.experience; S.education = all.education;
  }

  // ---------- layout ----------
  const NAV = [
    ['Content', [
      ['dashboard', 'Dashboard', 'grid'], ['projects', 'Projects', 'layers'], ['profile', 'About me', 'user'],
      ['skills', 'Skills', 'tag'], ['journey', 'Experience & education', 'route'], ['socials', 'Social & contact', 'link'],
      ['site', 'Website text', 'type'],
    ]],
  ];
  async function go(view, arg) {
    if (dirty && !(await confirmDialog('Leave without saving?', 'You have unsaved changes in this editor.', 'Leave'))) return;
    dirty = false;
    try { await loadAll(); } catch (e) { fail('Could not load content')(e); return; }
    const views = { dashboard: showDashboard, projects: showProjects, new: () => showEditor(null), edit: () => showEditor(arg),
      profile: () => showDoc('profile'), site: () => showDoc('site'), skills: showSkills, socials: showSocials, journey: showJourney, account: showAccount };
    (views[view] || showDashboard)();
    root.querySelector('.main')?.focus();
    scrollTo(0, 0);
  }
  function shell(main, active) {
    const item = (label, ico, attrs, extra = null) => h(attrs.href ? 'a' : 'button', { class: 'nav', ...(attrs.href ? {} : { type: 'button' }), ...attrs }, icon(ico), h('span', {}, label), extra);
    const nav = h('nav', { class: 'side', 'aria-label': 'Admin' },
      h('a', { class: 'brand', href: SITE, title: 'Open the 3D garden' }, h('span', { class: 'brand-dot', 'aria-hidden': 'true' }), h('span', {}, 'Portfolio', h('em', {}, 'admin'))),
      ...NAV.map(([group, items]) => h('div', { class: 'nav-group' },
        h('p', { class: 'nav-label' }, group),
        ...items.map(([v, label, ico]) => item(label, ico, { class: `nav ${active === v || (v === 'projects' && (active === 'new' || active === 'edit')) ? 'on' : ''}`, 'aria-current': active === v ? 'page' : null, onclick: () => go(v) })))),
      h('div', { class: 'nav-group' },
        h('p', { class: 'nav-label' }, 'Publish'),
        item('Preview drafts', 'eye', { onclick: () => previewSite() }),
        item('Publish to live site', 'send', { onclick: () => publishLive() })),
      h('div', { class: 'nav-group' },
        h('p', { class: 'nav-label' }, 'View'),
        item('Website', 'external', { href: WEBSITE, target: '_blank', rel: 'noopener' }, h('span', { class: 'sr-only' }, ' (opens in a new tab)')),
        item('3D garden', 'external', { href: SITE, target: '_blank', rel: 'noopener' }, h('span', { class: 'sr-only' }, ' (opens in a new tab)'))),
      h('div', { class: 'side-foot' },
        owner ? h('p', { class: 'owner', title: owner }, owner) : null,
        item('Account', 'key', { class: `nav ${active === 'account' ? 'on' : ''}`, 'aria-current': active === 'account' ? 'page' : null, onclick: () => go('account') }),
        item('Log out', 'logout', { onclick: async () => {
          if (dirty && !(await confirmDialog('Log out without saving?', 'You have unsaved changes.', 'Log out'))) return;
          dirty = false;
          try { await api('POST', 'auth/logout', {}); } catch { /* the cookie is cleared either way */ }
          csrf = ''; owner = ''; showLogin(); toast('Signed out');
        } })));
    root.replaceChildren(h('div', { class: 'layout' }, nav, h('section', { class: 'main', tabindex: '-1' }, main)));
  }

  // ---------- dashboard ----------
  function showDashboard() {
    const pub = S.projects.filter((p) => p.published), drafts = S.projects.filter((p) => !p.published);
    const recent = [
      ...S.projects.map((p) => ({ what: p.title, kind: 'layers', at: p.updated_at, open: () => go('edit', p) })),
      ...Object.entries(S.docs).map(([k, d]) => ({ what: DOCS[k].title, kind: 'type', at: d.draftAt || d.pubAt, open: () => go(k === 'contact' ? 'socials' : k) })),
    ].filter((r) => r.at).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
    // what still needs attention
    const todo = [];
    const prof = S.docs.profile?.draft || {};
    if (cmsReady) {
      if (!prof.intro && !prof.bio) todo.push(['Write your introduction and biography', () => go('profile')]);
      if (!prof.image) todo.push(['Add a profile photo', () => go('profile')]);
      if (!S.skills.length) todo.push(['Add your skills', () => go('skills')]);
      for (const [k, d] of Object.entries(S.docs)) if (d.published && !same(d.draft, d.published)) todo.push([`${DOCS[k].title}: the draft has unpublished changes`, () => go(k === 'contact' ? 'socials' : k)]);
    }
    for (const p of S.projects) {
      const miss = [];
      if (!p.description) miss.push('description');
      if (!p.tech?.length || p.tech.includes('TODO')) miss.push('technologies');
      if (!p.image_url) miss.push('cover image');
      if (miss.length) todo.push([`${p.title}: add ${miss.join(', ')}`, () => go('edit', p)]);
    }
    const stat = (n, label) => h('div', { class: 'stat' }, h('strong', {}, String(n)), h('span', {}, label));
    const row = (text, onclick, meta, ico = 'circle') => h('li', {}, h('button', { class: 'line', type: 'button', onclick },
      icon(ico, 'line-ico'), h('span', { class: 'line-text' }, text), meta ? h('span', { class: 'line-meta' }, meta) : null, icon('chevronRight', 'line-go')));
    shell(h('div', {},
      h('header', { class: 'main-head row-head' },
        h('div', {}, h('p', { class: 'kicker' }, 'Overview'), h('h1', {}, 'Dashboard'),
          h('p', { class: 'muted lead' }, 'Everything on your website and in the 3D garden is edited here. Published changes reach the live site with the next deploy.')),
        h('div', { class: 'head-actions' },
          h('button', { class: 'btn', type: 'button', onclick: () => previewSite() }, icon('eye'), 'Preview'),
          h('button', { class: 'btn primary', type: 'button', onclick: () => go('new') }, icon('plus'), 'New project'))),
      h('div', { class: 'stats' }, stat(pub.length, 'Published projects'), stat(drafts.length, 'Drafts'), stat(S.skills.length, 'Skills'), stat(S.socials.length, 'Social links')),
      h('div', { class: 'dash-grid' },
        h('section', { class: 'panel' },
          h('div', { class: 'panel-head' }, h('h2', {}, 'Needs attention'), h('span', { class: 'count' }, String(todo.length))),
          todo.length ? h('ul', { class: 'lines' }, todo.slice(0, 14).map(([t, f]) => row(t, f)))
            : h('p', { class: 'empty' }, icon('check'), 'Everything is complete.')),
        h('section', { class: 'panel' },
          h('div', { class: 'panel-head' }, h('h2', {}, 'Recently edited')),
          recent.length ? h('ul', { class: 'lines' }, recent.map((r) => row(r.what, r.open, when(r.at), r.kind)))
            : h('p', { class: 'empty' }, 'Nothing yet.')),
        h('section', { class: 'panel wide' },
          h('div', { class: 'panel-head' }, h('h2', {}, 'Edit')),
          h('div', { class: 'quick' },
            [['About me', 'user', 'profile'], ['Skills', 'tag', 'skills'], ['Experience & education', 'route', 'journey'], ['Social & contact', 'link', 'socials'], ['Website text', 'type', 'site']]
              .map(([label, ico, v]) => h('button', { class: 'tile', type: 'button', onclick: () => go(v) }, icon(ico), h('span', {}, label))))))), 'dashboard');
  }

  // ---------- projects ----------
  function showProjects() {
    const ps = S.projects;
    const rows = ps.map((p, i) => h('li', { class: 'row' },
      p.image_url ? h('img', { class: 'thumb', src: p.image_url, alt: '' }) : h('span', { class: `thumb dot-${p.color}`, 'aria-hidden': 'true' }),
      h('div', { class: 'row-text' },
        h('button', { class: 'row-title', type: 'button', onclick: () => go('edit', p) }, p.title, p.featured ? h('span', { class: 'star' }, 'Featured') : null),
        h('span', { class: 'muted small' }, [p.category, p.tier, p.status, p.gallery?.length ? `${p.gallery.length} gallery images` : null].filter(Boolean).join(' · '))),
      h('span', { class: `badge ${p.published ? 'pub' : 'draft'}` }, h('i', { 'aria-hidden': 'true' }), p.published ? 'Published' : 'Draft'),
      h('div', { class: 'row-actions' },
        h('button', { class: 'icon', type: 'button', 'aria-label': `Move ${p.title} up`, disabled: i === 0, onclick: () => moveRow('projects', ps, i, -1).then(() => go('projects')) }, icon('chevronUp')),
        h('button', { class: 'icon', type: 'button', 'aria-label': `Move ${p.title} down`, disabled: i === ps.length - 1, onclick: () => moveRow('projects', ps, i, 1).then(() => go('projects')) }, icon('chevronDown')),
        h('button', { class: 'btn small', type: 'button', onclick: () => togglePublish(p) }, p.published ? 'Unpublish' : 'Publish'),
        h('button', { class: 'btn small', type: 'button', onclick: () => go('edit', p) }, 'Edit'),
        h('button', { class: 'icon danger', type: 'button', 'aria-label': `Delete ${p.title}`, title: 'Delete', onclick: () => deleteProject(p) }, icon('trash')))));
    shell(h('div', {},
      h('header', { class: 'main-head row-head' },
        h('div', {}, h('h1', {}, 'Projects'),
          h('p', { class: 'muted' }, `${ps.filter((p) => p.published).length} published · ${ps.filter((p) => !p.published).length} draft · the order is the order on the website, in the garden and on the boat journey (the first six get journey stops).`)),
        h('button', { class: 'btn primary', type: 'button', onclick: () => go('new') }, icon('plus'), 'New project')),
      rows.length ? h('ul', { class: 'list' }, rows) : h('p', {}, 'No projects yet.')), 'projects');
  }

  async function togglePublish(p) {
    try {
      await api('PATCH', `admin/projects/${p.id}`, { published: !p.published });
      toast(p.published ? `“${p.title}” is now a draft` : `“${p.title}” is published`);
      go('projects');
    } catch (e) { fail('Could not update')(e); }
  }
  // Swap two rows; the server renumbers the whole list (10, 20, ...) in one transaction.
  async function moveRow(table, list, i, dir) {
    const order = list.slice();
    const a = order[i], b = order[i + dir];
    if (!a || !b) return;
    order[i] = b; order[i + dir] = a;
    try { await api('POST', 'admin/reorder', { table, ids: order.map((r) => r.id) }); } catch (e) { fail('Could not reorder')(e); }
  }
  async function deleteProject(p) {
    if (!(await confirmDialog(`Delete “${p.title}”?`, 'This removes the project from the database, the website and the garden. It cannot be undone.', 'Delete for good', p.title))) return;
    try {
      await api('DELETE', `admin/projects/${p.id}`);
      toast(`Deleted “${p.title}”`);
      dirty = false;
      go('projects');
    } catch (e) { fail('Could not delete')(e); }
  }

  async function uploadImage(file, prefix) {
    if (!file) return null;
    const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif' };
    if (!EXT[file.type]) { toast(`“${file.name}” is not a PNG, JPEG, WebP or AVIF image`, 'error'); return null; }
    if (file.size > MAX_IMAGE) { toast(`“${file.name}” is ${(file.size / 1048576).toFixed(1)} MB: images can be up to 5 MB`, 'error'); return null; }
    // folder per use (projects/<slug>/gallery, profile, site); the server checks the
    // bytes, names the file and stores it on its persistent volume
    const dir = String(prefix || 'image').split('/').map((x) => slugify(x)).filter(Boolean).join('/') || 'image';
    const d = await api('POST', `admin/uploads?folder=${encodeURIComponent(dir)}`, file, { raw: true, headers: { 'Content-Type': file.type, 'X-File-Name': encodeURIComponent(file.name.slice(0, 200)) } });
    return d.url;
  }

  // A repeatable list of small groups (gallery links, experience, ...).
  function listEditor(items, fields, { addLabel, onChange, itemName = 'item' }) {
    const wrap = h('div', { class: 'list-ed' });
    const render = () => {
      wrap.replaceChildren(...items.map((it, i) => {
        const box = h('fieldset', { class: 'list-item' }, h('legend', {}, `${itemName} ${i + 1}`));
        for (const f of fields) {
          const id = `li-${itemName}-${i}-${f.k}`.replace(/\s+/g, '');
          const input = f.type === 'textarea'
            ? h('textarea', { id, rows: f.rows || 3, maxlength: f.max }, it[f.k] || '')
            : h('input', { id, type: f.type === 'url' ? 'url' : 'text', value: it[f.k] || '', maxlength: f.max, placeholder: f.placeholder });
          input.addEventListener('input', () => { it[f.k] = input.value; onChange(); });
          box.append(h('div', { class: 'field' }, h('label', { for: id }, f.label), input, f.hint ? h('p', { class: 'muted small' }, f.hint) : null));
        }
        box.append(h('div', { class: 'row-actions' },
          h('button', { class: 'icon', type: 'button', 'aria-label': `Move ${itemName} ${i + 1} up`, disabled: i === 0, onclick: () => { [items[i - 1], items[i]] = [items[i], items[i - 1]]; onChange(); render(); } }, icon('chevronUp')),
          h('button', { class: 'icon', type: 'button', 'aria-label': `Move ${itemName} ${i + 1} down`, disabled: i === items.length - 1, onclick: () => { [items[i + 1], items[i]] = [items[i], items[i + 1]]; onChange(); render(); } }, icon('chevronDown')),
          h('button', { class: 'btn small danger', type: 'button', onclick: () => { items.splice(i, 1); onChange(); render(); } }, 'Remove')));
        return box;
      }), h('button', { class: 'btn small', type: 'button', onclick: () => { items.push({}); onChange(); render(); } }, icon('plus'), addLabel));
    };
    render();
    return wrap;
  }

  // ---------- project editor ----------
  function showEditor(p) {
    const isNew = !p;
    const v = p ? { ...p } : {
      title: '', slug: '', tagline: '', description: '', long_description: '', category: '', tech: [], tier: 'supporting',
      status: 'repo-only', color: 'gold', repo_url: '', demo_url: '', image_url: '', note: '', gallery: [], links: [],
      featured: false, started_on: null, ended_on: null, sort_order: (S.projects.length + 1) * 10, published: false,
    };
    const gallery = [...(v.gallery || [])];
    const links = (v.links || []).map((l) => ({ ...l }));
    let tech = (v.tech || []).filter((t) => t && t !== 'TODO');
    const f = {};
    const field = (key, label, el, hint) => {
      f[key] = el; el.id = `f-${key}`;
      return h('div', { class: 'field' }, h('label', { for: el.id }, label), el, hint ? h('p', { class: 'muted small' }, hint) : null);
    };
    const input = (key, type = 'text', extra = {}) => h('input', { type, value: v[key] ?? '', ...extra });
    const select = (key, opts, labels = {}) => { const s = h('select', {}, ...opts.map((o) => h('option', { value: o }, labels[o] || o))); s.value = v[key]; return s; };
    const touch = () => { dirty = true; renderPreview(); };

    // cover image
    const coverIn = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/avif', 'aria-label': 'Upload a cover image' });
    const coverImg = h('img', { class: 'img-preview', alt: 'Cover preview', hidden: !v.image_url, src: v.image_url || null });
    // technologies as chips
    const techList = h('ul', { class: 'chips editable', 'aria-label': 'Technologies' });
    const techIn = h('input', { type: 'text', id: 'f-tech', placeholder: 'Type a technology and press Enter', maxlength: 40 });
    const renderTech = () => techList.replaceChildren(...tech.map((t, i) => h('li', {}, t,
      h('button', { type: 'button', class: 'chip-x', 'aria-label': `Remove ${t}`, onclick: () => { tech.splice(i, 1); renderTech(); touch(); } }, icon('close')))));
    const addTech = () => {
      for (const t of techIn.value.split(',').map((x) => x.trim()).filter(Boolean)) if (!tech.includes(t) && tech.length < 16) tech.push(t);
      techIn.value = ''; renderTech(); touch();
    };
    techIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTech(); } });
    techIn.addEventListener('blur', () => { if (techIn.value.trim()) addTech(); });
    renderTech();
    // gallery
    const galIn = h('input', { type: 'file', multiple: true, accept: 'image/png,image/jpeg,image/webp,image/avif', 'aria-label': 'Upload gallery images' });
    const galList = h('ul', { class: 'gallery-ed' });
    const renderGallery = () => galList.replaceChildren(...gallery.map((url, i) => h('li', {},
      h('img', { src: url, alt: `Gallery image ${i + 1}` }),
      h('div', { class: 'row-actions' },
        h('button', { class: 'icon', type: 'button', 'aria-label': `Move image ${i + 1} earlier`, disabled: i === 0, onclick: () => { [gallery[i - 1], gallery[i]] = [gallery[i], gallery[i - 1]]; renderGallery(); touch(); } }, icon('left')),
        h('button', { class: 'icon', type: 'button', 'aria-label': `Move image ${i + 1} later`, disabled: i === gallery.length - 1, onclick: () => { [gallery[i + 1], gallery[i]] = [gallery[i], gallery[i + 1]]; renderGallery(); touch(); } }, icon('right')),
        h('button', { class: 'icon danger', type: 'button', 'aria-label': `Remove image ${i + 1}`, onclick: () => { gallery.splice(i, 1); renderGallery(); touch(); } }, icon('close'))))));
    renderGallery();

    const preview = h('div', { class: 'preview' });
    const errBox = h('p', { class: 'form-error', role: 'alert' });
    const featured = h('input', { type: 'checkbox', id: 'f-featured', checked: v.featured });
    const status = h('p', { class: 'muted small' }, isNew ? 'New project (not saved yet)' : `${v.published ? 'Published' : 'Draft'} · last saved ${when(v.updated_at)}`);

    const form = h('form', { class: 'editor', novalidate: true },
      h('fieldset', { class: 'group' }, h('legend', {}, 'Basics'),
        field('title', 'Title *', input('title', 'text', { required: true, maxlength: 120 })),
        field('slug', 'Slug (web address id) *', input('slug', 'text', { required: true, maxlength: 60, pattern: '[a-z0-9][a-z0-9-]*' }), 'Lowercase letters, numbers and dashes. Fills in from the title.'),
        field('tagline', 'Short tagline', input('tagline', 'text', { maxlength: 200 }), 'One line under the title.'),
        field('category', 'Category', input('category', 'text', { maxlength: 60, list: 'cat-list' }), 'e.g. Computer vision, Web app'),
        h('datalist', { id: 'cat-list' }, ...[...new Set(S.projects.map((x) => x.category).filter(Boolean))].map((c) => h('option', { value: c }))),
        h('div', { class: 'field check' }, featured, h('label', { for: 'f-featured' }, 'Featured project (shown large on the website)'))),
      h('fieldset', { class: 'group' }, h('legend', {}, 'Description'),
        field('description', 'Short description', h('textarea', { rows: 4, maxlength: 4000 }, v.description || ''), 'Shown on the project card and in the garden.'),
        field('long_description', 'Full project details (optional)', h('textarea', { rows: 9, maxlength: 12000 }, v.long_description || ''), 'The problem, your role, how it works, results. Separate paragraphs with an empty line.'),
        h('div', { class: 'field' }, h('label', { for: 'f-tech' }, 'Technologies'), techList, techIn, h('p', { class: 'muted small' }, 'Press Enter (or type a comma) after each one.'))),
      h('fieldset', { class: 'group' }, h('legend', {}, 'Images'),
        h('div', { class: 'field' }, h('label', {}, 'Cover image'), coverImg,
          h('div', { class: 'row-actions' }, coverIn,
            h('button', { class: 'btn small', type: 'button', onclick: () => { f.image_url.value = ''; coverImg.hidden = true; touch(); } }, 'Remove cover'))),
        field('image_url', 'Cover image URL', input('image_url', 'url', { placeholder: 'https://…' }), 'Filled in automatically when you upload. Up to 5 MB; 16:9 works best.'),
        h('div', { class: 'field' }, h('label', {}, `Gallery (${gallery.length} images)`), galList, galIn, h('p', { class: 'muted small' }, 'Add several images at once; reorder with the arrows.'))),
      h('fieldset', { class: 'group' }, h('legend', {}, 'Links'),
        field('repo_url', 'GitHub / code link', input('repo_url', 'url', { placeholder: 'https://github.com/…' })),
        field('demo_url', 'Live demo link', input('demo_url', 'url', { placeholder: 'https://…' })),
        h('div', { class: 'field' }, h('label', {}, 'Other links'),
          listEditor(links, [{ k: 'label', label: 'Label', max: 40, placeholder: 'e.g. Case study' }, { k: 'url', label: 'URL', type: 'url', max: 500, placeholder: 'https://…' }],
            { addLabel: 'Add a link', onChange: touch, itemName: 'link' }))),
      h('fieldset', { class: 'group' }, h('legend', {}, 'Status, dates and the garden'),
        h('div', { class: 'grid3' },
          field('status', 'Status', select('status', STATUSES, { live: 'Live', 'repo-only': 'Code available', 'in-progress': 'In progress', planned: 'Planned' })),
          field('started_on', 'Started', input('started_on', 'date')),
          field('ended_on', 'Finished', input('ended_on', 'date'))),
        h('div', { class: 'grid3' },
          field('tier', 'Lantern size in the garden', select('tier', TIERS, { flagship: 'Large (flagship)', supporting: 'Medium', experiment: 'Small' })),
          field('color', 'Accent colour', select('color', COLORS)),
          field('sort_order', 'Display order', input('sort_order', 'number', { step: 1 }))),
        field('note', 'Small note (optional)', input('note', 'text', { maxlength: 200 }), 'e.g. “Private repository”')),
      errBox,
      h('div', { class: 'actions sticky' },
        !isNew ? h('button', { class: 'icon danger', type: 'button', 'aria-label': 'Delete this project', title: 'Delete project', onclick: () => deleteProject(p) }, icon('trash')) : null,
        h('button', { class: 'btn', type: 'button', onclick: () => go('projects') }, 'Cancel'),
        h('button', { class: 'btn', type: 'button', onclick: () => previewSite(collect()) }, icon('eye'), 'Preview'),
        h('button', { class: 'btn', type: 'submit', value: 'draft' }, v.published ? 'Save & unpublish' : 'Save draft'),
        h('button', { class: 'btn primary', type: 'submit', value: 'publish' }, v.published ? 'Save (published)' : 'Save & publish')));

    // Slug follows the title for new projects until edited by hand.
    let slugTouched = !isNew;
    f.slug.addEventListener('input', () => { slugTouched = true; });
    f.title.addEventListener('input', () => { if (!slugTouched) f.slug.value = slugify(f.title.value); });

    coverIn.addEventListener('change', async () => {
      try {
        const url = await uploadImage(coverIn.files?.[0], `projects/${f.slug.value || 'project'}`);
        if (url) { f.image_url.value = url; coverImg.src = url; coverImg.hidden = false; toast('Cover uploaded'); touch(); }
      } catch (e) { fail('Upload failed')(e); }
      coverIn.value = '';
    });
    galIn.addEventListener('change', async () => {
      const files = [...(galIn.files || [])];
      for (const file of files) {
        if (gallery.length >= 24) { toast('A gallery can hold up to 24 images', 'error'); break; }
        try { const url = await uploadImage(file, `projects/${f.slug.value || 'project'}/gallery`); if (url) gallery.push(url); } catch (e) { fail('Upload failed')(e); }
      }
      galIn.value = '';
      renderGallery(); touch();
      if (files.length) toast(`${files.length} image(s) added`);
    });

    function collect() {
      const val = (k) => f[k].value.trim();
      return {
        title: val('title'), slug: val('slug'), tagline: val('tagline') || null, description: val('description') || null,
        long_description: val('long_description') || null, category: val('category') || null,
        tech: tech.slice(0, 16), tier: f.tier.value, status: f.status.value, color: f.color.value,
        repo_url: val('repo_url') || null, demo_url: val('demo_url') || null, image_url: val('image_url') || null,
        gallery: gallery.slice(), links: links.filter((l) => (l.label || '').trim() || (l.url || '').trim()).map((l) => ({ label: (l.label || '').trim(), url: (l.url || '').trim() })),
        featured: featured.checked, started_on: f.started_on.value || null, ended_on: f.ended_on.value || null,
        note: val('note') || null, sort_order: Number(f.sort_order.value) || 0, published: !!v.published,
      };
    }
    function validate(d) {
      if (!d.title) return 'A title is required.';
      if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(d.slug)) return 'The slug may only use lowercase letters, numbers and dashes.';
      for (const k of ['repo_url', 'demo_url']) if (!httpsOk(d[k])) return 'Links must start with https://';
      if (!imgOk(d.image_url)) return 'The cover image must be uploaded or a https:// address.';
      for (const l of d.links) { if (!l.label) return 'Every extra link needs a label.'; if (!/^https:\/\/\S+$/.test(l.url)) return `The link “${l.label}” must start with https://`; }
      if (d.started_on && d.ended_on && d.ended_on < d.started_on) return 'The finish date is before the start date.';
      return '';
    }

    // Preview: the card as the website shows it.
    function renderPreview() {
      const d = collect();
      preview.replaceChildren(
        h('p', { class: 'kicker' }, 'Card preview'),
        h('article', { class: `pcard pcard-${d.color}` },
          d.image_url ? h('img', { src: d.image_url, alt: '', class: 'pcard-img' }) : h('div', { class: 'pcard-img empty' }, 'No cover image'),
          h('p', { class: 'kicker' }, [d.category, d.featured ? 'Featured' : null].filter(Boolean).join(' · ') || 'Project'),
          h('h3', {}, d.title || 'Untitled'),
          d.tagline ? h('p', { class: 'pcard-tag' }, d.tagline) : null,
          d.description ? h('p', { class: 'pcard-desc' }, d.description) : null,
          d.tech.length ? h('ul', { class: 'chips' }, d.tech.map((t) => h('li', {}, t))) : null,
          d.gallery.length ? h('p', { class: 'muted small' }, `+ ${d.gallery.length} gallery images`) : null,
          h('p', { class: 'pcard-links' },
            d.demo_url ? h('span', {}, 'Live demo') : null, d.repo_url ? h('span', {}, 'GitHub') : null,
            ...d.links.map((l) => h('span', {}, l.label)))),
        h('p', { class: 'muted small' }, 'Use Preview (in the bar below the form) to see it on the website.'));
    }
    form.addEventListener('input', touch);
    renderPreview();

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = collect();
      d.published = e.submitter?.value === 'publish';
      const msg = validate(d);
      errBox.textContent = msg;
      if (msg) { errBox.scrollIntoView({ block: 'center' }); return; }
      try {
        if (isNew) await api('POST', 'admin/projects', d);
        else await api('PATCH', `admin/projects/${p.id}`, d);
        dirty = false;
        toast(d.published ? `Saved and published “${d.title}”. It goes live with the next deploy.` : `Saved “${d.title}” as a draft`);
        go('projects');
      } catch (err) {
        if (err.status === 401) return;
        errBox.textContent = err.status === 409 || err.status === 400 ? err.message : `Could not save: ${err.message}`;
      }
    });

    shell(h('div', { class: 'edit-wrap' },
      h('header', { class: 'main-head' }, h('h1', {}, isNew ? 'New project' : `Edit “${p.title}”`), status),
      h('div', { class: 'edit-grid' }, form, preview)), isNew ? 'new' : 'projects');
    f.title.focus();
  }

  // ---------- content documents (About, contact, website text & settings) ----------
  function docForm(key, data, onChange) {
    const make = (fd) => {
      const id = `d-${key}-${fd.k}`;
      const hint = fd.hint ? h('p', { class: 'muted small' }, fd.hint) : null;
      if (fd.type === 'checkbox') {
        const c = h('input', { type: 'checkbox', id, checked: !!data[fd.k] });
        c.addEventListener('change', () => { data[fd.k] = c.checked; onChange(); });
        return h('div', { class: 'field check' }, c, h('label', { for: id }, fd.label));
      }
      if (fd.type === 'list') {
        data[fd.k] = Array.isArray(data[fd.k]) ? data[fd.k] : [];
        return h('div', { class: 'field' }, h('label', {}, fd.label),
          listEditor(data[fd.k], fd.fields, { addLabel: `Add ${fd.item}`, onChange, itemName: fd.item }));
      }
      if (fd.type === 'image') {
        const img = h('img', { class: 'img-preview', alt: `${fd.label} preview`, hidden: !data[fd.k], src: data[fd.k] || null });
        const url = h('input', { type: 'url', id, value: data[fd.k] || '', placeholder: 'https://…' });
        const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/avif', 'aria-label': `Upload ${fd.label}` });
        url.addEventListener('input', () => { data[fd.k] = url.value.trim(); img.src = url.value.trim(); img.hidden = !url.value.trim(); onChange(); });
        file.addEventListener('change', async () => {
          try {
            const u = await uploadImage(file.files?.[0], fd.prefix);
            if (u) { data[fd.k] = u; url.value = u; img.src = u; img.hidden = false; toast('Image uploaded'); onChange(); }
          } catch (e) { fail('Upload failed')(e); }
          file.value = '';
        });
        return h('div', { class: 'field' }, h('label', { for: id }, fd.label), img,
          h('div', { class: 'row-actions' }, file, h('button', { class: 'btn small', type: 'button', onclick: () => { data[fd.k] = ''; url.value = ''; img.hidden = true; onChange(); } }, 'Remove')),
          url, hint);
      }
      const el = fd.type === 'textarea'
        ? h('textarea', { id, rows: fd.rows || 3, maxlength: fd.max }, data[fd.k] || '')
        : h('input', { id, type: fd.type === 'url' ? 'url' : fd.type === 'email' ? 'email' : 'text', value: data[fd.k] || '', maxlength: fd.max, required: fd.required });
      el.addEventListener('input', () => { data[fd.k] = el.value; onChange(); });
      return h('div', { class: 'field' }, h('label', { for: id }, fd.label + (fd.required ? ' *' : '')), el, hint);
    };
    const spec = DOCS[key];
    if (spec.groups) return spec.groups.map(([title, fields]) => h('fieldset', { class: 'group' }, h('legend', {}, title), ...fields.map(make)));
    return [h('fieldset', { class: 'group' }, ...spec.fields.map(make))];
  }
  function validateDoc(key, data) {
    for (const fd of docFields(key)) {
      const v = data[fd.k];
      if (fd.required && !String(v || '').trim()) return `${fd.label} is required.`;
      if (fd.type === 'url' && v && !/^https:\/\/\S+$/.test(v)) return `${fd.label} must be a https:// link.`;
      if (fd.type === 'image' && !imgOk(v)) return `${fd.label} must be uploaded or a https:// address.`;
      if (fd.type === 'email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return `${fd.label} does not look like an email address.`;
      if (fd.type === 'list') for (const it of v || []) for (const sf of fd.fields) if (it[sf.k] && sf.max && String(it[sf.k]).length > sf.max) return `${fd.label}: “${sf.label}” is too long.`;
    }
    if (key === 'contact' && data.ctaHref && !/^(https:\/\/|mailto:)\S+$/.test(data.ctaHref)) return 'The contact button destination must start with https:// or mailto:';
    return '';
  }
  // Trim text and drop list rows that were added but left empty.
  const clean = (data) => JSON.parse(JSON.stringify(data, (k, v) => {
    if (typeof v === 'string') return v.trim();
    if (Array.isArray(v)) return v.filter((it) => !(it && typeof it === 'object' && !Array.isArray(it) && Object.values(it).every((x) => !String(x ?? '').trim())));
    return v;
  }));

  // The editor for one document, with Save draft / Publish / Unpublish / Discard.
  function docEditor(key, { embedded = false } = {}) {
    const doc = S.docs[key];
    const data = JSON.parse(JSON.stringify(doc.draft || {}));
    const err = h('p', { class: 'form-error', role: 'alert' });
    const state = h('p', { class: 'state muted small' });
    const renderState = () => {
      const pubSame = doc.published && same(clean(data), doc.published);
      state.textContent = !doc.published ? 'Not published yet: the website uses the built-in defaults.'
        : pubSame ? `Published · ${when(doc.pubAt)}` : `Published ${when(doc.pubAt)} · this draft has unpublished changes`;
    };
    const onChange = () => { dirty = true; renderState(); };
    async function save(publish) {
      const d = clean(data);
      const msg = validateDoc(key, d);
      err.textContent = msg;
      if (msg) return;
      try {
        await api('PUT', `admin/content/${key}`, { data: d, publish });
        dirty = false;
        toast(publish ? `${DOCS[key].title}: published. It goes live with the next deploy.` : `${DOCS[key].title}: draft saved`);
        go(key === 'contact' ? 'socials' : key);
      } catch (e) { if (e.status !== 401) err.textContent = `Could not save: ${e.message}`; }
    }
    async function unpublish() {
      if (!(await confirmDialog(`Unpublish ${DOCS[key].title}?`, 'The website will fall back to its built-in defaults for these fields after the next deploy. Your draft is kept.', 'Unpublish'))) return;
      try { await api('DELETE', `admin/content/${key}/published`); toast('Unpublished'); go(key === 'contact' ? 'socials' : key); } catch (e) { fail('Could not unpublish')(e); }
    }
    async function discard() {
      if (!(await confirmDialog('Discard draft changes?', 'The draft goes back to the published version.', 'Discard'))) return;
      try { await api('POST', `admin/content/${key}/discard`, {}); dirty = false; go(key === 'contact' ? 'socials' : key); } catch (e) { fail('Could not discard')(e); }
    }
    renderState();
    const form = h('form', { class: 'editor', novalidate: true, onsubmit: (e) => { e.preventDefault(); save(e.submitter?.value === 'publish'); } },
      ...docForm(key, data, onChange), err,
      h('div', { class: `actions ${embedded ? '' : 'sticky'}` },
        state,
        h('button', { class: 'btn', type: 'button', onclick: () => previewSite(null, { [key]: clean(data) }) }, 'Preview'),
        doc.published && !same(doc.draft, doc.published) ? h('button', { class: 'btn', type: 'button', onclick: discard }, 'Discard draft') : null,
        doc.published ? h('button', { class: 'btn danger', type: 'button', onclick: unpublish }, 'Unpublish') : null,
        h('button', { class: 'btn', type: 'submit', value: 'draft' }, 'Save draft'),
        h('button', { class: 'btn primary', type: 'submit', value: 'publish' }, 'Publish')));
    return form;
  }
  function showDoc(key) {
    if (!cmsReady) { shell(h('div', {}, h('h1', {}, DOCS[key].title)), key); return; }
    shell(h('div', { class: 'edit-wrap narrow-wrap' },
      h('header', { class: 'main-head' }, h('h1', {}, DOCS[key].title), h('p', { class: 'muted' }, DOCS[key].lead)),
      docEditor(key)), key);
  }

  // ---------- skills ----------
  function showSkills() {
    if (!cmsReady) { shell(h('div', {}, h('h1', {}, 'Skills')), 'skills'); return; }
    const cats = [...new Set(S.skills.map((s) => s.category).filter(Boolean))];
    const datalist = h('datalist', { id: 'skill-cats' }, ...cats.map((c) => h('option', { value: c })));
    const row = (s, i) => {
      const name = h('input', { type: 'text', value: s.name, maxlength: 60, 'aria-label': 'Skill name' });
      const cat = h('input', { type: 'text', value: s.category || '', maxlength: 60, list: 'skill-cats', 'aria-label': 'Category', placeholder: 'Category' });
      const feat = h('input', { type: 'checkbox', checked: s.featured, id: `sk-f-${s.id}` });
      const pub = h('input', { type: 'checkbox', checked: s.published, id: `sk-p-${s.id}` });
      const save = h('button', { class: 'btn small', type: 'button', disabled: true }, 'Save');
      const mark = () => { save.disabled = false; save.classList.add('primary'); dirty = true; };
      [name, cat].forEach((x) => x.addEventListener('input', mark)); [feat, pub].forEach((x) => x.addEventListener('change', mark));
      save.addEventListener('click', async () => {
        if (!name.value.trim()) { toast('A skill needs a name', 'error'); return; }
        try {
          await api('PATCH', `admin/skills/${s.id}`, { name: name.value.trim(), category: cat.value.trim() || null, featured: feat.checked, published: pub.checked });
          dirty = false; toast('Skill saved'); go('skills');
        } catch (e) { fail('Could not save')(e); }
      });
      return h('li', { class: 'row skill-row' }, name, cat,
        h('span', { class: 'check-inline' }, feat, h('label', { for: feat.id }, 'Featured')),
        h('span', { class: 'check-inline' }, pub, h('label', { for: pub.id }, 'Shown')),
        h('div', { class: 'row-actions' },
          h('button', { class: 'icon', type: 'button', 'aria-label': `Move ${s.name} up`, disabled: i === 0, onclick: () => moveRow('skills', S.skills, i, -1).then(() => go('skills')) }, icon('chevronUp')),
          h('button', { class: 'icon', type: 'button', 'aria-label': `Move ${s.name} down`, disabled: i === S.skills.length - 1, onclick: () => moveRow('skills', S.skills, i, 1).then(() => go('skills')) }, icon('chevronDown')),
          save,
          h('button', { class: 'icon danger', type: 'button', 'aria-label': `Delete ${s.name}`, title: 'Delete', onclick: async () => {
            if (!(await confirmDialog(`Delete “${s.name}”?`, 'The skill is removed from the website after the next deploy.'))) return;
            try { await api('DELETE', `admin/skills/${s.id}`); toast('Skill deleted'); dirty = false; go('skills'); } catch (e) { fail('Could not delete')(e); }
          } }, icon('trash'))));
    };
    const nName = h('input', { type: 'text', id: 'new-skill', maxlength: 60, placeholder: 'e.g. TensorFlow' });
    const nCat = h('input', { type: 'text', id: 'new-skill-cat', maxlength: 60, list: 'skill-cats', placeholder: 'e.g. Machine learning' });
    const nFeat = h('input', { type: 'checkbox', id: 'new-skill-feat' });
    const add = h('form', { class: 'panel add-row', onsubmit: async (e) => {
      e.preventDefault();
      if (!nName.value.trim()) { toast('Type a skill name', 'error'); return; }
      try {
        await api('POST', 'admin/skills', { name: nName.value.trim(), category: nCat.value.trim() || null, featured: nFeat.checked, sort_order: (S.skills.length + 1) * 10 });
        toast('Skill added'); dirty = false; go('skills');
      } catch (er) { fail('Could not add')(er); }
    } },
      h('h2', {}, 'Add a skill'),
      h('div', { class: 'grid3' },
        h('div', { class: 'field' }, h('label', { for: 'new-skill' }, 'Name *'), nName),
        h('div', { class: 'field' }, h('label', { for: 'new-skill-cat' }, 'Category'), nCat),
        h('div', { class: 'field check' }, nFeat, h('label', { for: 'new-skill-feat' }, 'Featured'))),
      h('button', { class: 'btn primary', type: 'submit' }, icon('plus'), 'Add skill'));
    shell(h('div', {},
      h('header', { class: 'main-head' }, h('h1', {}, 'Skills'),
        h('p', { class: 'muted' }, 'Grouped by category on the website, in this order. Featured skills are highlighted. Changes save immediately (they go live with the next deploy).')),
      datalist, add,
      S.skills.length ? h('ul', { class: 'list' }, S.skills.map(row)) : h('p', { class: 'muted' }, 'No skills yet.')), 'skills');
  }

  // ---------- social links + contact ----------
  function showSocials() {
    if (!cmsReady) { shell(h('div', {}, h('h1', {}, 'Social & contact')), 'socials'); return; }
    const row = (s, i) => {
      const label = h('input', { type: 'text', value: s.label, maxlength: 40, 'aria-label': 'Label' });
      const url = h('input', { type: 'url', value: s.url, maxlength: 500, 'aria-label': 'URL' });
      const pub = h('input', { type: 'checkbox', checked: s.published, id: `so-p-${s.id}` });
      const save = h('button', { class: 'btn small', type: 'button', disabled: true }, 'Save');
      const mark = () => { save.disabled = false; save.classList.add('primary'); dirty = true; };
      [label, url].forEach((x) => x.addEventListener('input', mark)); pub.addEventListener('change', mark);
      save.addEventListener('click', async () => {
        if (!label.value.trim() || !/^(https:\/\/|mailto:)\S+$/.test(url.value.trim())) { toast('A link needs a label and a https:// (or mailto:) address', 'error'); return; }
        try { await api('PATCH', `admin/social_links/${s.id}`, { label: label.value.trim(), url: url.value.trim(), published: pub.checked }); dirty = false; toast('Link saved'); go('socials'); } catch (e) { fail('Could not save')(e); }
      });
      return h('li', { class: 'row social-row' }, label, url,
        h('span', { class: 'check-inline' }, pub, h('label', { for: pub.id }, 'Shown')),
        h('div', { class: 'row-actions' },
          h('button', { class: 'icon', type: 'button', 'aria-label': `Move ${s.label} up`, disabled: i === 0, onclick: () => moveRow('social_links', S.socials, i, -1).then(() => go('socials')) }, icon('chevronUp')),
          h('button', { class: 'icon', type: 'button', 'aria-label': `Move ${s.label} down`, disabled: i === S.socials.length - 1, onclick: () => moveRow('social_links', S.socials, i, 1).then(() => go('socials')) }, icon('chevronDown')),
          save,
          h('button', { class: 'icon danger', type: 'button', 'aria-label': `Delete ${s.label}`, title: 'Delete', onclick: async () => {
            if (!(await confirmDialog(`Delete “${s.label}”?`, 'The link is removed from the website and the garden after the next deploy.'))) return;
            try { await api('DELETE', `admin/social_links/${s.id}`); toast('Link deleted'); dirty = false; go('socials'); } catch (e) { fail('Could not delete')(e); }
          } }, icon('trash'))));
    };
    const nLabel = h('input', { type: 'text', id: 'new-soc', maxlength: 40, placeholder: 'e.g. Instagram' });
    const nUrl = h('input', { type: 'url', id: 'new-soc-url', maxlength: 500, placeholder: 'https://instagram.com/…' });
    const add = h('form', { class: 'panel add-row', onsubmit: async (e) => {
      e.preventDefault();
      if (!nLabel.value.trim() || !/^(https:\/\/|mailto:)\S+$/.test(nUrl.value.trim())) { toast('A link needs a label and a https:// (or mailto:) address', 'error'); return; }
      try { await api('POST', 'admin/social_links', { label: nLabel.value.trim(), url: nUrl.value.trim(), sort_order: (S.socials.length + 1) * 10 }); toast('Link added'); dirty = false; go('socials'); } catch (er) { fail('Could not add')(er); }
    } },
      h('h2', {}, 'Add a link'),
      h('div', { class: 'grid2' },
        h('div', { class: 'field' }, h('label', { for: 'new-soc' }, 'Label *'), nLabel),
        h('div', { class: 'field' }, h('label', { for: 'new-soc-url' }, 'Address *'), nUrl)),
      h('button', { class: 'btn primary', type: 'submit' }, icon('plus'), 'Add link'));
    shell(h('div', {},
      h('header', { class: 'main-head' }, h('h1', {}, 'Social links & contact'),
        h('p', { class: 'muted' }, 'Links appear on the website, at the Wishing Pier and in the plain list. GitHub and LinkedIn links are also recognised by the garden’s About and Contact panels.')),
      add,
      S.socials.length ? h('ul', { class: 'list' }, S.socials.map(row)) : h('p', { class: 'muted' }, 'No links yet.'),
      h('section', { class: 'sub' }, h('h2', {}, 'Contact'), h('p', { class: 'muted' }, DOCS.contact.lead), docEditor('contact', { embedded: true }))), 'socials');
  }

  // ---------- experience & education (their own lists: add, edit, hide, reorder) ----------
  const JOURNEY = {
    experience: { title: 'Experience', item: 'role', fields: [
      { k: 'role', label: 'Role *', max: 100, required: true }, { k: 'org', label: 'Organisation', max: 100 },
      { k: 'period', label: 'Period', max: 60, placeholder: 'e.g. 2025 – present' }, { k: 'description', label: 'Description', type: 'textarea', max: 1200 }] },
    education: { title: 'Education', item: 'degree', fields: [
      { k: 'degree', label: 'Degree / course *', max: 120, required: true }, { k: 'school', label: 'School / university', max: 120 },
      { k: 'period', label: 'Period', max: 60 }, { k: 'description', label: 'Description', type: 'textarea', max: 1200 }] },
  };
  function journeyList(table) {
    const spec = JOURNEY[table], list = S[table];
    const input = (f, v, id) => (f.type === 'textarea'
      ? h('textarea', { id, rows: 3, maxlength: f.max }, v || '')
      : h('input', { id, type: 'text', value: v || '', maxlength: f.max, placeholder: f.placeholder }));
    const row = (x, i) => {
      const els = {};
      const pub = h('input', { type: 'checkbox', checked: x.published, id: `${table}-p-${x.id}` });
      const save = h('button', { class: 'btn small', type: 'button', disabled: true }, 'Save');
      const mark = () => { save.disabled = false; save.classList.add('primary'); dirty = true; };
      const fields = spec.fields.map((f) => {
        const id = `${table}-${f.k}-${x.id}`;
        els[f.k] = input(f, x[f.k], id);
        els[f.k].addEventListener('input', mark);
        return h('div', { class: 'field' }, h('label', { for: id }, f.label), els[f.k]);
      });
      pub.addEventListener('change', mark);
      save.addEventListener('click', async () => {
        const body = Object.fromEntries(spec.fields.map((f) => [f.k, els[f.k].value.trim() || null]));
        if (!body[spec.item]) { toast(`${spec.fields[0].label.replace(' *', '')} is required`, 'error'); return; }
        try { await api('PATCH', `admin/${table}/${x.id}`, { ...body, published: pub.checked }); dirty = false; toast('Saved'); go('journey'); } catch (e) { fail('Could not save')(e); }
      });
      return h('li', { class: 'list-item journey-row' },
        h('div', { class: 'grid2' }, ...fields.slice(0, 3)), fields[3],
        h('div', { class: 'row-actions' },
          h('span', { class: 'check-inline' }, pub, h('label', { for: pub.id }, 'Shown on the website')),
          h('button', { class: 'icon', type: 'button', 'aria-label': `Move ${x[spec.item]} up`, disabled: i === 0, onclick: () => moveRow(table, list, i, -1).then(() => go('journey')) }, icon('chevronUp')),
          h('button', { class: 'icon', type: 'button', 'aria-label': `Move ${x[spec.item]} down`, disabled: i === list.length - 1, onclick: () => moveRow(table, list, i, 1).then(() => go('journey')) }, icon('chevronDown')),
          save,
          h('button', { class: 'icon danger', type: 'button', 'aria-label': `Delete ${x[spec.item]}`, title: 'Delete', onclick: async () => {
            if (!(await confirmDialog(`Delete “${x[spec.item]}”?`, 'It is removed from the website after the next deploy.'))) return;
            try { await api('DELETE', `admin/${table}/${x.id}`); toast('Deleted'); dirty = false; go('journey'); } catch (e) { fail('Could not delete')(e); }
          } }, icon('trash'))));
    };
    const nEls = {};
    const add = h('form', { class: 'panel add-row', onsubmit: async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(spec.fields.map((f) => [f.k, nEls[f.k].value.trim() || null]));
      if (!body[spec.item]) { toast(`${spec.fields[0].label.replace(' *', '')} is required`, 'error'); return; }
      try { await api('POST', `admin/${table}`, { ...body, sort_order: (list.length + 1) * 10 }); toast('Added'); dirty = false; go('journey'); } catch (er) { fail('Could not add')(er); }
    } },
      h('h3', {}, `Add ${table === 'experience' ? 'experience' : 'education'}`),
      h('div', { class: 'grid2' }, ...spec.fields.slice(0, 3).map((f) => { const id = `new-${table}-${f.k}`; nEls[f.k] = input(f, '', id); return h('div', { class: 'field' }, h('label', { for: id }, f.label), nEls[f.k]); })),
      (() => { const f = spec.fields[3], id = `new-${table}-${f.k}`; nEls[f.k] = input(f, '', id); return h('div', { class: 'field' }, h('label', { for: id }, f.label), nEls[f.k]); })(),
      h('button', { class: 'btn primary', type: 'submit' }, icon('plus'), `Add ${table === 'experience' ? 'experience' : 'education'}`));
    return h('section', { class: 'sub' }, h('h2', {}, spec.title),
      list.length ? h('ul', { class: 'list' }, list.map(row)) : h('p', { class: 'muted' }, 'Nothing yet. The website leaves this section out while it is empty.'),
      add);
  }
  function showJourney() {
    shell(h('div', { class: 'edit-wrap narrow-wrap' },
      h('header', { class: 'main-head' }, h('h1', {}, 'Experience & education'),
        h('p', { class: 'muted' }, 'Shown on the website in this order. Untick “Shown” to hide an entry without deleting it. Changes go live with the next deploy.')),
      journeyList('experience'), journeyList('education')), 'journey');
  }

  // ---------- account: change the owner's password ----------
  function showAccount() {
    const cur = h('input', { type: 'password', id: 'pw-cur', autocomplete: 'current-password', required: true });
    const nw = h('input', { type: 'password', id: 'pw-new', autocomplete: 'new-password', required: true, minlength: 12 });
    const nw2 = h('input', { type: 'password', id: 'pw-new2', autocomplete: 'new-password', required: true });
    const err = h('p', { class: 'form-error', role: 'alert' });
    const form = h('form', { class: 'panel stack narrow-wrap', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      if (nw.value !== nw2.value) { err.textContent = 'The new passwords do not match.'; return; }
      try { await api('POST', 'auth/password', { current: cur.value, next: nw.value }); cur.value = nw.value = nw2.value = ''; toast('Password changed. Other devices were signed out.'); }
      catch (er) { if (er.status !== 401) err.textContent = er.message; }
    } },
      h('h2', {}, 'Change password'),
      h('label', { for: 'pw-cur' }, 'Current password'), reveal(cur),
      h('label', { for: 'pw-new' }, 'New password (12+ characters)'), reveal(nw),
      h('label', { for: 'pw-new2' }, 'Repeat the new password'), reveal(nw2),
      err, h('button', { class: 'btn primary', type: 'submit' }, 'Change password'));
    shell(h('div', { class: 'edit-wrap narrow-wrap' }, h('header', { class: 'main-head' }, h('h1', {}, 'Account'),
      h('p', { class: 'muted' }, 'This portfolio has a single owner. There is no sign-up.')), form), 'account');
  }

  // ---------- preview + publishing ----------
  // Preview = the website rendered with the current DRAFTS (stored in this browser only,
  // never published): content drafts, every project (drafts marked), shown skills/links.
  function snapshotProject(r) {
    return {
      id: r.slug || 'preview', title: r.title || 'Untitled', tagline: r.tagline || '', description: r.description || '',
      ...(r.category ? { category: r.category } : {}), tech: r.tech || [], tier: r.tier, status: r.status, color: r.color,
      links: { repo: r.repo_url || null, demo: r.demo_url || null }, ...(r.image_url ? { image: r.image_url } : {}),
      ...(r.note ? { note: r.note } : {}), ...(r.long_description ? { longDescription: r.long_description } : {}),
      ...(r.gallery?.length ? { gallery: r.gallery } : {}), ...(r.featured ? { featured: true } : {}),
      ...(r.links?.length ? { extraLinks: r.links } : {}), ...(r.started_on ? { startedOn: r.started_on } : {}), ...(r.ended_on ? { endedOn: r.ended_on } : {}),
      ...(r.published ? {} : { draft: true }),
    };
  }
  function previewSite(project = null, docOverrides = {}) {
    const list = S.projects.map((r) => (project && r.slug === project.slug ? { ...r, ...project } : r));
    if (project && !S.projects.some((r) => r.slug === project.slug)) list.push(project);
    const content = {};
    for (const k of Object.keys(DOCS)) content[k] = docOverrides[k] || S.docs[k]?.draft || {};
    // experience / education live in their own lists; the website reads them from the profile
    content.profile = { ...content.profile,
      experience: S.experience.filter((x) => x.published).map((x) => ({ role: x.role, org: x.org || '', period: x.period || '', description: x.description || '' })),
      education: S.education.filter((x) => x.published).map((x) => ({ degree: x.degree, school: x.school || '', period: x.period || '', description: x.description || '' })) };
    if (cmsReady) {
      content.skills = S.skills.filter((s) => s.published).map((s) => ({ name: s.name, category: s.category || '', featured: s.featured }));
      content.socials = S.socials.filter((s) => s.published).map((s) => ({ label: s.label, url: s.url }));
    }
    try {
      localStorage.setItem(PREVIEW_KEY, JSON.stringify({ at: Date.now(), content: cmsReady ? content : {}, projects: list.map(snapshotProject) }));
    } catch { toast('Could not store the preview (browser storage is full or blocked)', 'error'); return; }
    open(`${WEBSITE}?preview=1`, '_blank', 'noopener');
  }
  async function publishLive() {
    if (dirty && !(await confirmDialog('Unsaved changes', 'Save or discard the open editor first. Only saved, published content goes live.', 'Continue anyway'))) return;
    try {
      await api('POST', 'admin/publish', {});
      toast('The live site is rebuilding with your published content (about 2 minutes).');
    } catch (e) {
      if (e.status === 401) return;
      toast(e.status === 501
        ? 'Automatic publishing is not set up on the server. Run the “Deploy to GitHub Pages” workflow on GitHub (Actions, then Run workflow), or wait for the daily run. See docs/RAILWAY.md.'
        : `Could not start the rebuild: ${e.message}`, 'error');
    }
  }
}
