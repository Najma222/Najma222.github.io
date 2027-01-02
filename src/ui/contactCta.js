// "Let's work together": an always-visible way to reach the owner from the garden
// (top right, beside the Website link). A small non-modal popover with the email
// address, a real mailto: link and Copy email (with feedback). The address comes
// from the published content (content.json -> owner.email); nothing is invented
// and no form pretends to send anything.
import { el } from './dom.js';
import { icon } from './icons.js';
import { bindCopy } from './copyEmail.js';

export function createContactCta(email, { onOpen } = {}) {
  const wrap = el('div', 'contact-cta');
  if (!email) { wrap.hidden = true; return { el: wrap, close() {}, open() {} }; }
  const toggle = el('button', 'btn contact-toggle');
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', 'contact-pop');
  toggle.setAttribute('aria-label', "Let's work together: contact Najma");
  const ic = el('span', 'icon');
  ic.setAttribute('aria-hidden', 'true');
  ic.append(icon('mail'));
  toggle.append(ic, el('span', 'label-long', "Let's work together"));

  const pop = el('div', 'contact-pop glass');
  pop.id = 'contact-pop';
  pop.hidden = true;
  pop.setAttribute('role', 'group');
  pop.setAttribute('aria-label', 'Contact');
  const kicker = el('p', 'contact-kicker', "Let's work together");
  const line = el('p', 'contact-line', 'Roles, projects or a collaboration: write to me.');
  const addr = el('p', 'contact-addr', email);
  const mail = el('a', 'btn contact-mail');
  mail.href = `mailto:${email}`;
  const mi = el('span', 'icon'); mi.setAttribute('aria-hidden', 'true'); mi.append(icon('mail'));
  mail.append(mi, el('span', '', 'Email me'));
  const copy = el('button', 'btn contact-copy');
  copy.type = 'button';
  const ci = el('span', 'icon'); ci.setAttribute('aria-hidden', 'true'); ci.append(icon('copy'));
  const copyLabel = el('span', '', 'Copy email');
  copy.append(ci, copyLabel);
  const note = el('p', 'contact-note');
  note.setAttribute('role', 'status');
  note.setAttribute('aria-live', 'polite');
  const acts = el('div', 'contact-acts');
  acts.append(mail, copy);
  pop.append(kicker, line, addr, acts, note);
  wrap.append(toggle, pop);

  bindCopy(copy, { email, label: copyLabel, note, addr });

  function open() {
    pop.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    onOpen?.();
    mail.focus({ preventScroll: true });
  }
  function close(refocus = false) {
    if (pop.hidden) return;
    pop.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (refocus) toggle.focus({ preventScroll: true });
  }
  toggle.addEventListener('click', () => (pop.hidden ? open() : close()));
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !pop.hidden) { e.stopPropagation(); close(true); }
  });
  // a tap anywhere else closes it (the tap still does what it was meant to)
  addEventListener('pointerdown', (e) => { if (!pop.hidden && !wrap.contains(e.target)) close(); }, true);

  return { el: wrap, close, open, get isOpen() { return !pop.hidden; } };
}
