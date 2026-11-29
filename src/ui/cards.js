// Glass project card: an accessible modal dialog built from one project entry
// in projects.json. Esc, the Close button, or tapping outside dismisses it;
// Tab stays inside while it is open; focus returns where the caller says.
import { el, link } from './dom.js';

export const STATUS_LABEL = {
  live: 'Live',
  'repo-only': 'Repo only',
  'in-progress': 'In progress',
  planned: 'Planned',
};

let open = null; // only one card at a time

export function isCardOpen() { return !!open; }

export function closeCard() { open?.close(); }

export function openCard(project, { onClose, returnFocus } = {}) {
  closeCard();

  const backdrop = el('div', 'card-backdrop');
  const card = el('section', `card glass glass-${project.color || 'gold'}`);
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  const titleId = `card-title-${project.id}`;
  card.setAttribute('aria-labelledby', titleId);

  const close = el('button', 'btn card-close');
  close.type = 'button';
  close.setAttribute('aria-label', `Close ${project.title}`);
  const x = el('span', '', '✕');
  x.setAttribute('aria-hidden', 'true');
  close.append(x);

  const badge = el('p', `badge badge-${project.status}`, STATUS_LABEL[project.status] || project.status);
  const title = el('h2', '', project.title);
  title.id = titleId;
  title.tabIndex = -1;

  const body = el('div', 'card-body');
  if (project.tagline) body.append(el('p', 'tagline', project.tagline));
  if (project.description) body.append(el('p', 'desc', project.description));

  const tech = (project.tech || []).filter((t) => t && t !== 'TODO');
  if (tech.length) {
    const ul = el('ul', 'chips');
    ul.setAttribute('aria-label', 'Tech used');
    for (const t of tech) ul.append(el('li', '', t));
    body.append(ul);
  }

  const links = project.links || {};
  if (links.demo || links.repo) {
    const row = el('p', 'card-links');
    if (links.demo) row.append(link('Live demo', links.demo));
    if (links.repo) row.append(link('Code on GitHub', links.repo));
    body.append(row);
  }
  if (project.note) body.append(el('p', 'note', project.note));

  const head = el('div', 'card-head');
  head.append(badge, close);
  card.append(head, title, body);
  backdrop.append(card);
  document.getElementById('ui').append(backdrop);

  function focusables() {
    return card.querySelectorAll('button, a[href]');
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); api.close(); return; }
    if (e.key === 'Tab') {
      const f = focusables();
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    e.stopPropagation(); // keys typed in the card never steer the star
  }
  backdrop.addEventListener('pointerdown', (e) => { if (e.target === backdrop) api.close(); });
  close.addEventListener('click', () => api.close());
  card.addEventListener('keydown', onKey);
  // Keyboard users need Esc even if focus somehow left the card.
  const docKey = (e) => { if (e.key === 'Escape') api.close(); };
  document.addEventListener('keydown', docKey);

  requestAnimationFrame(() => backdrop.classList.add('show'));
  title.focus({ preventScroll: true });

  const api = {
    close() {
      if (open !== api) return;
      open = null;
      document.removeEventListener('keydown', docKey);
      backdrop.remove();
      (returnFocus || document.body).focus?.({ preventScroll: true });
      onClose?.();
    },
  };
  open = api;
  return api;
}
