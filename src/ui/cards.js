// Glass cards: accessible modal dialogs over the scene. The project card is
// built from one entry in projects.json; the finale card from `owner`.
// Esc, the Close button, or tapping outside dismisses; Tab stays inside while
// open; focus returns where the caller says.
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

// Shared dialog shell. `build(card, head)` fills it and returns the element to
// focus first (a heading with tabIndex -1).
function openDialog({ id, className, labelText, build, onClose, returnFocus }) {
  closeCard();

  const backdrop = el('div', 'card-backdrop');
  const card = el('section', `card glass ${className}`);
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', id);

  const close = el('button', 'btn card-close');
  close.type = 'button';
  close.setAttribute('aria-label', `Close ${labelText}`);
  const x = el('span', '', '✕');
  x.setAttribute('aria-hidden', 'true');
  close.append(x);

  const head = el('div', 'card-head');
  head.append(close);
  card.append(head);
  const first = build(card, head);
  backdrop.append(card);
  document.getElementById('ui').append(backdrop);

  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); api.close(); return; }
    if (e.key === 'Tab') {
      const f = card.querySelectorAll('button, a[href]');
      const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }
    e.stopPropagation(); // keys pressed in a card never steer the star
  }
  backdrop.addEventListener('pointerdown', (e) => { if (e.target === backdrop) api.close(); });
  close.addEventListener('click', () => api.close());
  card.addEventListener('keydown', onKey);
  // Esc still works if focus somehow left the card.
  const docKey = (e) => { if (e.key === 'Escape') api.close(); };
  document.addEventListener('keydown', docKey);

  requestAnimationFrame(() => backdrop.classList.add('show'));
  first.focus({ preventScroll: true });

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

export function openCard(project, { onClose, returnFocus } = {}) {
  const id = `card-title-${project.id}`;
  return openDialog({
    id,
    className: `glass-${project.color || 'gold'}`,
    labelText: project.title,
    onClose,
    returnFocus,
    build(card, head) {
      head.prepend(el('p', `badge badge-${project.status}`, STATUS_LABEL[project.status] || project.status));
      const title = el('h2', '', project.title);
      title.id = id;
      title.tabIndex = -1;

      const body = el('div', 'card-body');
      if (project.image) {
        const img = el('img', 'card-img');
        img.src = project.image; img.alt = `${project.title}: screenshot`; img.loading = 'lazy';
        body.append(img);
      }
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
      card.append(title, body);
      return title;
    },
  });
}

// "Najma means star." — shown once every lantern is lit.
export function openFinaleCard(owner, { onReplay, onClose, returnFocus } = {}) {
  return openDialog({
    id: 'finale-title',
    className: 'glass-gold finale',
    labelText: 'the finale',
    onClose,
    returnFocus,
    build(card, head) {
      head.prepend(el('p', 'badge badge-live', 'Every lantern lit'));
      const title = el('h2', '', owner.nameMeaning || owner.name);
      title.id = 'finale-title';
      title.tabIndex = -1;
      const body = el('div', 'card-body');
      body.append(el('p', 'tagline', `Thanks for visiting — I'm ${owner.name}. Let's talk.`));

      const actions = el('div', 'finale-actions');
      const btnLink = (text, href, external = true) => {
        const a = link(text, href, { external });
        a.classList.add('btn');
        return a;
      };
      if (owner.email) actions.append(btnLink('Contact', `mailto:${owner.email}`, false));
      if (owner.github) actions.append(btnLink('GitHub', owner.github));
      if (owner.linkedin) actions.append(btnLink('LinkedIn', owner.linkedin));
      const replay = el('button', 'btn', 'Replay');
      replay.type = 'button';
      replay.addEventListener('click', () => onReplay?.());
      actions.append(replay);
      body.append(actions);
      card.append(title, body);
      return title;
    },
  });
}

function contactLinks(owner, { emailAsButton = false, onSend } = {}) {
  const row = el('div', 'finale-actions');
  const btnLink = (text, href, external = true) => {
    const a = link(text, href, { external });
    a.classList.add('btn');
    return a;
  };
  if (owner.email) {
    const mail = btnLink(emailAsButton ? 'Send me an email' : 'Email', `mailto:${owner.email}`, false);
    if (onSend) mail.addEventListener('click', onSend);
    row.append(mail);
  }
  if (owner.github) row.append(btnLink('GitHub', owner.github));
  if (owner.linkedin) row.append(btnLink('LinkedIn', owner.linkedin));
  if (owner.resume) row.append(btnLink('Résumé', owner.resume));
  return row;
}

// The Moon Pavilion: About. Text comes from src/data/owner.json (TODO lines are never shown).
export function openAboutCard(owner, { onClose, returnFocus } = {}) {
  return openDialog({
    id: 'about-title',
    className: 'glass-cyan',
    labelText: 'About',
    onClose,
    returnFocus,
    build(card, head) {
      head.prepend(el('p', 'badge badge-in-progress', 'The Moon Pavilion · About'));
      const title = el('h2', '', owner.name);
      title.id = 'about-title';
      title.tabIndex = -1;
      const body = el('div', 'card-body');
      if (owner.tagline) body.append(el('p', 'tagline', owner.tagline));
      const bio = (Array.isArray(owner.bio) ? owner.bio : owner.bio ? [owner.bio] : []).filter((t) => t && !/^TODO/i.test(t));
      for (const para of bio) body.append(el('p', 'desc', para));
      if (owner.nameMeaning) body.append(el('p', 'note', owner.nameMeaning));
      body.append(contactLinks(owner));
      card.append(title, body);
      return title;
    },
  });
}

// Wishing Pier: Contact. `onSend` fires when the email link is used (visual only).
export function openContactCard(owner, { onSend, onClose, returnFocus } = {}) {
  return openDialog({
    id: 'contact-title',
    className: 'glass-gold',
    labelText: 'Contact',
    onClose,
    returnFocus,
    build(card, head) {
      head.prepend(el('p', 'badge badge-live', 'Wishing Pier · Contact'));
      const title = el('h2', '', 'Make a wish — say hello');
      title.id = 'contact-title';
      title.tabIndex = -1;
      const body = el('div', 'card-body');
      body.append(el('p', 'tagline', 'Open to roles and collaborations. The quickest way to reach me is email.'));
      if (owner.email) body.append(el('p', 'note', owner.email));
      body.append(contactLinks(owner, { emailAsButton: true, onSend }));
      card.append(title, body);
      return title;
    },
  });
}
