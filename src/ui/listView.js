import { el, link } from './dom.js';

// The plain, accessible version of the whole portfolio. Used by the
// "Skip the game" button (with onBack) and as the WebGL fallback (without).
const STATUS = {
  live: 'Live',
  'repo-only': 'Repo only',
  'in-progress': 'In progress',
  planned: 'Planned',
};

function projectItem(p) {
  const li = el('li');
  const art = el('article');
  if (p.image) { const img = el('img', 'list-img'); img.src = p.image; img.alt = ''; img.loading = 'lazy'; art.append(img); }
  art.append(el('h3', '', p.title));
  if (p.tagline) art.append(el('p', 'tagline', p.tagline));
  if (p.description) art.append(el('p', '', p.description));

  const tech = (p.tech || []).filter((t) => t && t !== 'TODO');
  if (tech.length) {
    const ul = el('ul', 'chips');
    ul.setAttribute('aria-label', 'Tech');
    tech.forEach((t) => ul.append(el('li', '', t)));
    art.append(ul);
  }

  const meta = [STATUS[p.status] || p.status, p.note].filter(Boolean).join(' · ');
  if (meta) art.append(el('p', 'meta', meta));

  const links = p.links || {};
  if (links.repo || links.demo) {
    const row = el('p', 'links');
    if (links.demo) row.append(link('Live demo', links.demo));
    if (links.repo) row.append(link('Code on GitHub', links.repo));
    art.append(row);
  }
  li.append(art);
  return li;
}

export function showListView(root, data, { onBack = null, notice = '' } = {}) {
  const { owner, projects } = data;

  const view = el('main', 'list-view');
  view.setAttribute('aria-labelledby', 'list-title');
  const inner = el('div', 'list-inner');

  if (onBack) {
    const back = el('button', 'btn back', '← Back to the garden');
    back.type = 'button';
    back.addEventListener('click', onBack);
    inner.append(back);
  }
  if (notice) {
    inner.append(el('p', 'notice', notice));
    // The clear route when the 3D garden can't run: the full website.
    const site = el('a', 'btn site-link', 'Open the full portfolio website →');
    site.href = `${import.meta.env.BASE_URL}website/`;
    inner.append(site);
  }

  const title = el('h1', '', owner.name);
  title.id = 'list-title';
  title.tabIndex = -1;
  inner.append(title, el('p', 'sub', owner.tagline));
  if (owner.nameMeaning) inner.append(el('p', 'meaning', owner.nameMeaning));
  const bio = (Array.isArray(owner.bio) ? owner.bio : owner.bio ? [owner.bio] : []).filter((t) => t && !/^TODO/i.test(t));
  for (const para of bio) inner.append(el('p', 'bio', para));

  const projSec = el('section');
  projSec.setAttribute('aria-labelledby', 'projects-title');
  const projH = el('h2', '', 'Projects');
  projH.id = 'projects-title';
  const list = el('ul', 'projects');
  projects.forEach((p) => list.append(projectItem(p)));
  projSec.append(projH, list);

  const contactSec = el('section', 'contact');
  contactSec.setAttribute('aria-labelledby', 'contact-title');
  const contactH = el('h2', '', 'Contact');
  contactH.id = 'contact-title';
  const contacts = el('ul');
  const items = [link(`Email ${owner.email}`, `mailto:${owner.email}`, { external: false })];
  if (owner.github) items.push(link('GitHub', owner.github));
  if (owner.linkedin) items.push(link('LinkedIn', owner.linkedin));
  if (owner.resume) items.push(link('Résumé', owner.resume));
  // the full conventional portfolio (no WebGL)
  items.push(link('The full portfolio website', `${import.meta.env.BASE_URL}website/`, { external: false }));
  items.forEach((a) => { const li = el('li'); li.append(a); contacts.append(li); });
  contactSec.append(contactH, contacts);

  inner.append(projSec, contactSec);
  view.append(inner);
  root.append(view);
  title.focus();

  const onKey = (e) => { if (e.key === 'Escape' && onBack) onBack(); };
  document.addEventListener('keydown', onKey);

  return {
    close() {
      document.removeEventListener('keydown', onKey);
      view.remove();
    },
  };
}
