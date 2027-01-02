// The one information panel (Stage 4, 2027-01-01): projects, About and Contact,
// while roaming and while sailing. NON-MODAL: the garden is never dimmed, the star
// and the boat keep their controls (keys reach the window; the canvas keeps its
// pointer input), and the panel only changes when something is chosen. Desktop: a
// slim panel docked on the right. Phones: a bottom sheet (~44% of the screen) that
// expands to the full details. Minimise leaves a small pill with the title; one tap
// brings it back. One state: `current` (the key of what is shown), so showing the
// same thing again never flickers and a new choice replaces the old cleanly.
import { el, link } from './dom.js';
import { icon } from './icons.js';
import { bindCopy } from './copyEmail.js';

const DESC_CLAMP = 240; // characters before "Read more" (the full text is one tap away)

export function createInfoPanel(root, { onContact, onChange } = {}) {
  const panel = el('aside', 'info-panel');
  panel.hidden = true;
  panel.setAttribute('aria-labelledby', 'ip-title');
  const pill = el('button', 'info-pill');
  pill.type = 'button';
  pill.hidden = true;
  // a polite announcement of what the panel now shows (focus never moves to it)
  const live = el('p', 'sr-only');
  live.setAttribute('aria-live', 'polite');
  root.append(panel, pill, live);
  // The sheet's height as a CSS variable on the HUD: on phones the Jump to button
  // rides just above the sheet, so every destination stays one tap away.
  const ro = typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver(() => root.style.setProperty('--sheet-h', `${Math.round(panel.offsetHeight)}px`)) : null;
  ro?.observe(panel);
  const syncOpen = () => {
    root.classList.toggle('panel-open', !!current && !minimized);
    root.classList.toggle('panel-expanded', !!current && !minimized && expanded);
  };

  let current = null;   // { key, data, source }
  let minimized = false;
  let expanded = false; // phones: the sheet at full height

  const btn = (cls, label, ico) => {
    const b = el('button', cls);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    if (ico) b.append(icon(ico));
    return b;
  };

  function render(d) {
    panel.replaceChildren();
    panel.className = `info-panel accent-${d.accent || 'gold'}${d.kind ? ` ip-${d.kind}` : ''}`;

    // phones: a grab handle that expands / collapses the sheet
    const grab = btn('ip-grab', 'Show more of this panel');
    grab.append(el('span', 'ip-grab-bar'));
    grab.addEventListener('click', () => setExpanded(!expanded));

    const head = el('div', 'ip-head');
    const kick = el('p', 'ip-kicker', d.kicker || '');
    if (d.status) kick.append(el('span', `ip-status ip-status-${d.status.cls}`, d.status.label));
    const tools = el('div', 'ip-tools');
    const minB = btn('ip-tool ip-min', 'Minimise this panel', 'down');
    minB.addEventListener('click', () => minimize());
    const closeB = btn('ip-tool ip-close', 'Close this panel', 'close');
    closeB.addEventListener('click', () => close());
    tools.append(minB, closeB);
    head.append(kick, tools);

    const scroll = el('div', 'ip-scroll');
    if (d.image) {
      const fig = el('figure', 'ip-media');
      const img = el('img');
      img.src = d.image; img.alt = `${d.title}: screenshot`; img.loading = 'lazy'; img.decoding = 'async';
      img.addEventListener('error', () => { fig.replaceWith(fallback(d)); }); // a broken image never shows
      fig.append(img);
      scroll.append(fig);
    } else if (d.kind === 'project') {
      scroll.append(fallback(d));
    }
    const h = el('h2', 'ip-title', d.title);
    h.id = 'ip-title';
    scroll.append(h);
    if (d.tagline) scroll.append(el('p', 'ip-tagline', d.tagline));

    const paras = (Array.isArray(d.desc) ? d.desc : d.desc ? [d.desc] : []).filter(Boolean);
    if (paras.length) {
      const full = paras.join('\n\n');
      const long = full.length > DESC_CLAMP;
      const wrap = el('div', 'ip-desc');
      for (const p of paras) wrap.append(el('p', '', p));
      scroll.append(wrap);
      if (long) {
        wrap.classList.add('clamped');
        const more = el('button', 'ip-more', 'Read more');
        more.type = 'button';
        more.setAttribute('aria-expanded', 'false');
        more.addEventListener('click', () => {
          const open = wrap.classList.toggle('clamped') === false;
          more.textContent = open ? 'Show less' : 'Read more';
          more.setAttribute('aria-expanded', String(open));
          if (open) setExpanded(true);
        });
        scroll.append(more);
      }
    }

    if (d.email) {
      const row = el('div', 'ip-email');
      row.append(el('p', 'ip-addr', d.email));
      const copy = el('button', 'ip-btn ip-copy');
      copy.type = 'button';
      const label = el('span', '', 'Copy email');
      copy.append(icon('copy'), label);
      const note = el('p', 'ip-note-live');
      note.setAttribute('role', 'status');
      bindCopy(copy, { email: d.email, label, note, addr: row.firstChild });
      row.append(copy, note);
      scroll.append(row);
    }

    const tech = (d.tech || []).filter((t) => t && t !== 'TODO');
    if (tech.length) {
      const ul = el('ul', 'ip-chips');
      ul.setAttribute('aria-label', 'Technologies');
      const shown = tech.slice(0, 6);
      for (const t of shown) ul.append(el('li', '', t));
      if (tech.length > shown.length) {
        const rest = el('li', 'ip-chip-more', `+${tech.length - shown.length}`);
        rest.title = tech.slice(6).join(', ');
        ul.append(rest);
      }
      scroll.append(ul);
    }

    if (d.links?.length || d.actions?.length) {
      const row = el('div', 'ip-links');
      for (const l of d.links || []) {
        const external = l.external ?? /^https?:/.test(l.href);
        const a = link(l.label, l.href, { external });
        a.className = `ip-btn${l.primary ? ' ip-btn-primary' : ''}`;
        if (l.onClick) a.addEventListener('click', l.onClick);
        row.append(a);
      }
      for (const x of d.actions || []) {
        const b = el('button', 'ip-btn', x.label);
        b.type = 'button';
        b.addEventListener('click', x.onClick);
        row.append(b);
      }
      scroll.append(row);
    }
    if (d.note) scroll.append(el('p', 'ip-note', d.note));

    const foot = el('div', 'ip-foot');
    if (d.nav) {
      const prev = btn('ip-nav', 'Previous project', 'left');
      prev.addEventListener('click', d.nav.onPrev);
      const next = btn('ip-nav', 'Next project', 'right');
      next.addEventListener('click', d.nav.onNext);
      foot.append(prev, el('span', 'ip-pos', `${d.nav.pos} / ${d.nav.total}`), next);
    }
    if (d.contactLink !== false && onContact) {
      const c = el('button', 'ip-contact');
      c.type = 'button';
      c.append(icon('mail'), el('span', '', "Let's work together"));
      c.addEventListener('click', () => onContact());
      foot.append(c);
    }
    panel.append(grab, head, scroll);
    if (foot.children.length) panel.append(foot);

    // Escape inside the panel minimises it (outside, Escape keeps its meaning, e.g. leave the boat)
    panel.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); minimize(true); } };
  }

  // No image: a designed header, never filler art (a hairline in the project's colour
  // and its lantern number set large and faint).
  function fallback(d) {
    const f = el('div', 'ip-fallback');
    f.setAttribute('aria-hidden', 'true');
    f.append(el('span', 'ip-numeral', d.numeral || ''));
    return f;
  }

  function setExpanded(v) {
    expanded = v;
    panel.classList.toggle('expanded', v);
    syncOpen();
    panel.querySelector('.ip-grab')?.setAttribute('aria-label', v ? 'Show less of this panel' : 'Show more of this panel');
  }
  function syncPill() {
    pill.hidden = !(current && minimized);
    if (!current) return;
    pill.className = `info-pill accent-${current.data.accent || 'gold'}`;
    pill.replaceChildren(el('span', 'ip-dot'), el('span', 'ip-pill-text', current.data.title), icon('up'));
    pill.setAttribute('aria-label', `Show ${current.data.title}`);
  }
  function emit() { syncOpen(); onChange?.(current && !minimized ? current : null); }

  // Show d under `key` (the same key again only restores / keeps it: no flicker).
  function show(key, d, { source = 'user' } = {}) {
    const same = current?.key === key;
    current = { key, data: d, source };
    if (!same) {
      // a control inside the panel keeps the focus across the new contents (e.g. Next)
      const f = panel.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
      render(d); setExpanded(false); live.textContent = `Showing ${d.title}`;
      if (f) (panel.querySelector(`[aria-label="${CSS.escape(f)}"]`) || panel.querySelector('.ip-close'))?.focus({ preventScroll: true });
    }
    minimized = false;
    panel.hidden = false;
    requestAnimationFrame(() => panel.classList.add('show'));
    syncPill();
    emit();
  }
  function minimize(refocus = false) {
    if (!current || minimized) return;
    minimized = true;
    panel.classList.remove('show');
    panel.hidden = true;
    syncPill();
    if (refocus) pill.focus({ preventScroll: true });
    emit();
  }
  function restore() {
    if (!current) return;
    minimized = false;
    panel.hidden = false;
    requestAnimationFrame(() => panel.classList.add('show'));
    syncPill();
    emit();
  }
  function close() {
    if (!current) return;
    current = null;
    minimized = false;
    panel.classList.remove('show');
    panel.hidden = true;
    syncPill();
    emit();
  }
  pill.addEventListener('click', restore);

  return {
    show, minimize, restore, close,
    // close only if what is shown came from `source` (the boat leaving a stop)
    closeFrom(source) { if (current?.source === source) close(); },
    get key() { return current?.key ?? null; },
    get open() { return !!current && !minimized; },
    get el() { return panel; },
    dispose() { ro?.disconnect(); panel.remove(); pill.remove(); live.remove(); },
  };
}
