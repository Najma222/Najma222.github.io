// Private garden admin (/admin/): the owner manages portfolio projects.
// Security lives in the database, not here: Supabase Auth signs the owner in and
// Row Level Security (supabase/schema.sql) only lets accounts listed in
// portfolio_admins read drafts or write. This page just offers a friendly UI and
// re-checks ownership so a non-owner account is turned away immediately.
// No secrets in this file: the URL and anon key are public by design.
import { createClient } from '@supabase/supabase-js';
import './admin.css';

const URL = import.meta.env.VITE_SUPABASE_URL;
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY;
const root = document.getElementById('admin');
const SITE = new globalThis.URL('../', location.href).href;

const TIERS = ['flagship', 'supporting', 'experiment'];
const STATUSES = ['live', 'repo-only', 'in-progress', 'planned'];
const COLORS = ['gold', 'cyan', 'violet'];
const BUCKET = 'project-images';

// ---------- tiny DOM helper ----------
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v; // only used with static strings
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
function toast(msg, kind = 'ok') {
  const t = h('div', { class: `toast toast-${kind}`, role: kind === 'error' ? 'alert' : 'status' }, msg);
  document.body.append(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, kind === 'error' ? 6000 : 3000);
}
const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 60);

// ---------- not configured ----------
if (!URL || !ANON) {
  root.replaceChildren(h('section', { class: 'panel narrow' },
    h('h1', {}, 'Garden admin'),
    h('p', {}, 'The admin backend is not configured yet, so nobody can sign in and nothing can be changed here.'),
    h('p', {}, 'The public portfolio keeps working from the bundled project list in the meantime.'),
    h('ol', {},
      h('li', {}, 'Create a Supabase project and run supabase/schema.sql and supabase/seed.sql.'),
      h('li', {}, 'Create your owner user (sign-ups disabled) and add it to portfolio_admins.'),
      h('li', {}, 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local, then restart the dev server.')),
    h('p', { class: 'muted' }, 'Full steps: supabase/README.md'),
    h('a', { class: 'btn', href: SITE }, '← Back to the garden')));
} else {
  start();
}

function start() {
  const sb = createClient(URL, ANON, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'starfall-admin' },
  });
  let projects = [];

  // Any auth failure from the API (expired / revoked session) -> back to login.
  async function guard(promise) {
    const { data, error } = await promise;
    if (error) {
      const authFail = error.status === 401 || /jwt|token|not authenticated/i.test(error.message || '');
      if (authFail) {
        await sb.auth.signOut().catch(() => {});
        showLogin('Your session has expired. Please sign in again.');
      }
      throw error;
    }
    return data;
  }

  sb.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') showLogin();
  });

  (async () => {
    const { data: { session } } = await sb.auth.getSession();
    if (session) await enter();
    else showLogin();
  })();

  // ---------- login ----------
  function showLogin(message = '') {
    const email = h('input', { type: 'email', id: 'email', autocomplete: 'username', required: true });
    const pw = h('input', { type: 'password', id: 'password', autocomplete: 'current-password', required: true });
    const err = h('p', { class: 'form-error', role: 'alert' }, message);
    const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Sign in');
    const form = h('form', { class: 'panel narrow login', onsubmit: async (e) => {
      e.preventDefault();
      btn.disabled = true; err.textContent = '';
      const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pw.value });
      btn.disabled = false;
      if (error) { err.textContent = 'Sign-in failed. Check the email and password.'; return; }
      pw.value = '';
      await enter();
    } },
      h('p', { class: 'kicker' }, 'Starfall Lantern Garden'),
      h('h1', {}, 'Garden admin'),
      h('label', { for: 'email' }, 'Email'), email,
      h('label', { for: 'password' }, 'Password'), pw,
      err, btn,
      h('p', { class: 'muted small' }, 'Private area. There is no sign-up.'),
      h('a', { class: 'link', href: SITE }, '← Back to the garden'));
    root.replaceChildren(form);
    email.focus();
  }

  async function enter() {
    let ok = false;
    try { ok = await guard(sb.rpc('is_portfolio_admin')); } catch { /* handled below */ }
    if (!ok) {
      await sb.auth.signOut().catch(() => {});
      showLogin('This account is not an authorised owner of the garden.');
      return;
    }
    await showList();
  }

  // ---------- layout ----------
  function shell(main, active) {
    const nav = h('nav', { class: 'side', 'aria-label': 'Admin' },
      h('p', { class: 'brand' }, '✦ Garden admin'),
      h('button', { class: `nav ${active === 'list' ? 'on' : ''}`, type: 'button', onclick: () => showList() }, 'Projects'),
      h('button', { class: `nav ${active === 'new' ? 'on' : ''}`, type: 'button', onclick: () => showEditor(null) }, '+ New project'),
      h('a', { class: 'nav', href: SITE, target: '_blank', rel: 'noopener' }, 'View site ↗'),
      h('button', { class: 'nav', type: 'button', onclick: async () => { await sb.auth.signOut(); toast('Signed out'); } }, 'Log out'));
    root.replaceChildren(h('div', { class: 'layout' }, nav, h('section', { class: 'main' }, main)));
  }

  // ---------- project list ----------
  async function load() {
    projects = await guard(sb.from('projects').select('*').order('sort_order').order('created_at'));
  }
  async function showList() {
    try { await load(); } catch (e) { if (e.status !== 401) toast(`Could not load projects: ${e.message}`, 'error'); return; }
    const rows = projects.map((p, i) => h('li', { class: 'row' },
      p.image_url ? h('img', { class: 'thumb', src: p.image_url, alt: '' }) : h('span', { class: `thumb dot-${p.color}`, 'aria-hidden': 'true' }),
      h('div', { class: 'row-text' },
        h('strong', {}, p.title),
        h('span', { class: 'muted small' }, [p.category, p.tier, p.status].filter(Boolean).join(' · '))),
      h('span', { class: `badge ${p.published ? 'pub' : 'draft'}` }, p.published ? 'Published' : 'Draft'),
      h('div', { class: 'row-actions' },
        h('button', { class: 'icon', type: 'button', 'aria-label': `Move ${p.title} up`, disabled: i === 0, onclick: () => move(i, -1) }, '↑'),
        h('button', { class: 'icon', type: 'button', 'aria-label': `Move ${p.title} down`, disabled: i === projects.length - 1, onclick: () => move(i, 1) }, '↓'),
        h('button', { class: 'btn small', type: 'button', onclick: () => togglePublish(p) }, p.published ? 'Unpublish' : 'Publish'),
        h('button', { class: 'btn small', type: 'button', onclick: () => showEditor(p) }, 'Edit'),
        h('button', { class: 'btn small danger', type: 'button', onclick: () => confirmDelete(p) }, 'Delete'))));
    shell(h('div', {},
      h('header', { class: 'main-head' }, h('h1', {}, 'Projects'),
        h('p', { class: 'muted' }, `${projects.filter((p) => p.published).length} published · ${projects.filter((p) => !p.published).length} draft · order = order in the garden and the boat journey`)),
      rows.length ? h('ul', { class: 'list' }, rows) : h('p', {}, 'No projects yet.')), 'list');
  }

  async function togglePublish(p) {
    try {
      await guard(sb.from('projects').update({ published: !p.published }).eq('id', p.id));
      toast(p.published ? `“${p.title}” is now a draft` : `“${p.title}” is published`);
      showList();
    } catch (e) { if (e.status !== 401) toast(`Could not update: ${e.message}`, 'error'); }
  }

  async function move(i, dir) {
    const a = projects[i], b = projects[i + dir];
    if (!a || !b) return;
    // Renumber everything (10, 20, ...) with the two swapped: simple and robust.
    const order = projects.slice(); order[i] = b; order[i + dir] = a;
    try {
      for (let k = 0; k < order.length; k++) {
        const want = (k + 1) * 10;
        if (order[k].sort_order !== want) await guard(sb.from('projects').update({ sort_order: want }).eq('id', order[k].id));
      }
      showList();
    } catch (e) { if (e.status !== 401) toast(`Could not reorder: ${e.message}`, 'error'); }
  }

  function confirmDelete(p) {
    const input = h('input', { type: 'text', 'aria-label': 'Type the project title to confirm', autocomplete: 'off' });
    const del = h('button', { class: 'btn danger', type: 'button', disabled: true }, 'Delete for good');
    const dlg = h('dialog', { class: 'panel narrow' },
      h('h2', {}, `Delete “${p.title}”?`),
      h('p', {}, 'This removes the project from the database and the garden. It cannot be undone.'),
      h('label', {}, `Type ${p.title} to confirm`), input,
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: () => dlg.close() }, 'Cancel'), del));
    input.addEventListener('input', () => { del.disabled = input.value.trim() !== p.title; });
    del.addEventListener('click', async () => {
      try {
        await guard(sb.from('projects').delete().eq('id', p.id));
        dlg.close(); toast(`Deleted “${p.title}”`); showList();
      } catch (e) { if (e.status !== 401) toast(`Could not delete: ${e.message}`, 'error'); }
    });
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    input.focus();
  }

  // ---------- editor ----------
  function showEditor(p) {
    const isNew = !p;
    const v = p ? { ...p } : {
      title: '', slug: '', tagline: '', description: '', category: '', tech: [], tier: 'supporting',
      status: 'repo-only', color: 'gold', repo_url: '', demo_url: '', image_url: '', note: '',
      sort_order: (projects.length + 1) * 10, published: false,
    };
    const f = {};
    const field = (key, label, el, hint) => {
      f[key] = el; el.id = `f-${key}`;
      return h('div', { class: 'field' }, h('label', { for: el.id }, label), el, hint ? h('p', { class: 'muted small' }, hint) : null);
    };
    const input = (key, type = 'text', extra = {}) => h('input', { type, value: v[key] ?? '', ...extra });
    const select = (key, opts) => { const s = h('select', {}, ...opts.map((o) => h('option', { value: o }, o))); s.value = v[key]; return s; };

    const fileIn = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' });
    const img = h('img', { class: 'img-preview', alt: 'Thumbnail preview', hidden: !v.image_url, src: v.image_url || null });
    const preview = h('div', { class: 'preview' });
    const errBox = h('p', { class: 'form-error', role: 'alert' });
    const published = h('input', { type: 'checkbox', id: 'f-published', checked: v.published });

    const form = h('form', { class: 'editor', novalidate: true },
      field('title', 'Title', input('title', 'text', { required: true, maxlength: 120 })),
      field('slug', 'Slug (id)', input('slug', 'text', { required: true, maxlength: 60, pattern: '[a-z0-9][a-z0-9-]*' }), 'Lowercase letters, numbers and dashes.'),
      field('tagline', 'Tagline', input('tagline', 'text', { maxlength: 200 })),
      field('description', 'Description', h('textarea', { rows: 5, maxlength: 2000 }, v.description || '')),
      field('category', 'Category', input('category', 'text', { maxlength: 60 }), 'e.g. Computer vision, Web app'),
      field('tech', 'Technologies', input('tech', 'text', { value: (v.tech || []).join(', ') }), 'Comma separated.'),
      h('div', { class: 'grid3' },
        field('tier', 'Size in the garden', select('tier', TIERS)),
        field('status', 'Status', select('status', STATUSES)),
        field('color', 'Colour', select('color', COLORS))),
      field('repo_url', 'Repository link', input('repo_url', 'url', { placeholder: 'https://github.com/…' })),
      field('demo_url', 'Live demo link', input('demo_url', 'url', { placeholder: 'https://…' })),
      h('div', { class: 'field' }, h('label', {}, 'Image / thumbnail'), img,
        h('div', { class: 'row-actions' }, fileIn,
          h('button', { class: 'btn small', type: 'button', onclick: () => { f.image_url.value = ''; img.hidden = true; renderPreview(); } }, 'Remove image'))),
      field('image_url', 'Image URL', input('image_url', 'url', { placeholder: 'https://…' }), 'Filled in automatically when you upload.'),
      field('note', 'Note (optional)', input('note', 'text', { maxlength: 200 })),
      field('sort_order', 'Display order', input('sort_order', 'number', { step: 1 })),
      h('div', { class: 'field check' }, published, h('label', { for: 'f-published' }, 'Published (visible on the public site)')),
      errBox,
      h('div', { class: 'actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => showList() }, 'Cancel'),
        h('button', { class: 'btn primary', type: 'submit' }, isNew ? 'Create project' : 'Save changes')));

    // Slug follows the title for new projects until edited by hand.
    let slugTouched = !isNew;
    f.slug.addEventListener('input', () => { slugTouched = true; });
    f.title.addEventListener('input', () => { if (!slugTouched) f.slug.value = slugify(f.title.value); });

    fileIn.addEventListener('change', async () => {
      const file = fileIn.files?.[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) { toast('Image is larger than 2 MB', 'error'); return; }
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
      const path = `${slugify(f.slug.value || f.title.value || 'project')}-${Date.now()}.${ext}`;
      try {
        await guard(sb.storage.from(BUCKET).upload(path, file, { upsert: false, contentType: file.type }));
        const { data } = sb.storage.from(BUCKET).getPublicUrl(path);
        f.image_url.value = data.publicUrl; img.src = data.publicUrl; img.hidden = false;
        toast('Image uploaded'); renderPreview();
      } catch (e) { if (e.status !== 401) toast(`Upload failed: ${e.message}`, 'error'); }
    });

    function collect() {
      const val = (k) => f[k].value.trim();
      return {
        title: val('title'), slug: val('slug'), tagline: val('tagline') || null, description: val('description') || null,
        category: val('category') || null,
        tech: val('tech').split(',').map((t) => t.trim()).filter(Boolean).slice(0, 12),
        tier: f.tier.value, status: f.status.value, color: f.color.value,
        repo_url: val('repo_url') || null, demo_url: val('demo_url') || null, image_url: val('image_url') || null,
        note: val('note') || null, sort_order: Number(f.sort_order.value) || 0, published: published.checked,
      };
    }
    function validate(d) {
      if (!d.title) return 'A title is required.';
      if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(d.slug)) return 'The slug may only use lowercase letters, numbers and dashes.';
      for (const k of ['repo_url', 'demo_url', 'image_url']) if (d[k] && !/^https:\/\/\S+$/.test(d[k])) return 'Links must start with https://';
      return '';
    }

    // Preview: the panel exactly as the garden shows it at the lantern stop.
    function renderPreview() {
      const d = collect();
      preview.replaceChildren(
        h('p', { class: 'kicker' }, `Preview · ${d.published ? 'published' : 'draft (not public)'}`),
        h('article', { class: `pcard pcard-${d.color}` },
          d.image_url ? h('img', { src: d.image_url, alt: '', class: 'pcard-img' }) : null,
          h('p', { class: 'kicker' }, `Project · ${d.status}`),
          h('h3', {}, d.title || 'Untitled'),
          d.tagline ? h('p', { class: 'pcard-tag' }, d.tagline) : null,
          d.description ? h('p', { class: 'pcard-desc' }, d.description) : null,
          d.tech.length ? h('ul', { class: 'chips' }, d.tech.map((t) => h('li', {}, t))) : null,
          h('p', { class: 'pcard-links' },
            d.demo_url ? h('a', { href: d.demo_url, target: '_blank', rel: 'noopener' }, 'Live demo') : null,
            d.repo_url ? h('a', { href: d.repo_url, target: '_blank', rel: 'noopener' }, 'Code') : null)));
    }
    form.addEventListener('input', renderPreview);
    renderPreview();

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = collect();
      const msg = validate(d);
      errBox.textContent = msg;
      if (msg) return;
      try {
        if (isNew) await guard(sb.from('projects').insert(d));
        else await guard(sb.from('projects').update(d).eq('id', p.id));
        toast(isNew ? `Created “${d.title}”` : 'Saved');
        showList();
      } catch (err) {
        if (err.status === 401) return;
        errBox.textContent = /duplicate|unique/i.test(err.message) ? 'That slug is already used by another project.' : `Could not save: ${err.message}`;
      }
    });

    shell(h('div', { class: 'edit-wrap' },
      h('header', { class: 'main-head' }, h('h1', {}, isNew ? 'New project' : `Edit “${p.title}”`)),
      h('div', { class: 'edit-grid' }, form, preview)), isNew ? 'new' : 'list');
    f.title.focus();
  }
}
