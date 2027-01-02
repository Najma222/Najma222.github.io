// HUD: lanterns-lit counter, a soft edge arrow toward the nearest unlit lantern,
// the "Jump to" menu (thumb-reachable, bottom-right), and a first-load hint.
// All real buttons; the arrow is decorative (aria-hidden), the counter is a
// polite live region.
import { Vector3 } from 'three';
import { el } from './dom.js';
import { icon } from './icons.js';

const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export function createHud(root, { destinations, onJump }) {
  // --- progress counter ---
  const progress = el('p', 'progress bare');
  progress.setAttribute('role', 'status');
  progress.setAttribute('aria-live', 'polite');
  const progressText = el('span', 'progress-text');
  // One dot per project, in its own colour (the
  // lanterns themselves are all warm candlelight): hollow = unlit, filled = lit.
  const dotsWrap = el('span', 'progress-dots');
  dotsWrap.setAttribute('aria-hidden', 'true');
  const dots = destinations.filter((d) => d.lantern).map((d) => { // lanterns only
    const dot = el('span', `pdot pdot-${d.color}`);
    dotsWrap.append(dot);
    return dot;
  });
  progress.append(dotsWrap, progressText);

  // --- edge arrow ---
  const arrow = el('div', 'edge-arrow');
  arrow.setAttribute('aria-hidden', 'true');
  arrow.append(icon('pointer', 'ico-fill'));
  arrow.hidden = true;

  // --- jump menu ---
  const wrap = el('div', 'jump');
  const toggle = el('button', 'btn bare jump-toggle');
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', 'jump-menu');
  const compass = el('span', 'icon');
  compass.setAttribute('aria-hidden', 'true');
  compass.append(icon('compass'));
  toggle.append(compass, el('span', '', 'Jump to'));
  const menu = el('ul', 'jump-menu glass');
  menu.id = 'jump-menu';
  menu.hidden = true;
  for (const d of destinations) {
    const li = el('li');
    const b = el('button', 'jump-item');
    b.type = 'button';
    const kind = el('span', 'jump-kind', d.kind);
    if (d.color) {
      const dot = el('span', `pdot pdot-${d.color} is-lit`);
      dot.setAttribute('aria-hidden', 'true');
      kind.prepend(dot);
    }
    b.append(kind, el('span', 'jump-label', d.label));
    b.addEventListener('click', () => { closeMenu(); onJump(d); });
    li.append(b);
    menu.append(li);
  }
  wrap.append(menu, toggle);

  function openMenu() {
    menu.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    menu.querySelector('button')?.focus();
  }
  function closeMenu(refocus = false) {
    if (menu.hidden) return;
    menu.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (refocus) toggle.focus();
  }
  toggle.addEventListener('click', () => (menu.hidden ? openMenu() : closeMenu()));
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) { e.stopPropagation(); closeMenu(true); }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !menu.hidden) {
      const items = [...menu.querySelectorAll('button')];
      const i = items.indexOf(document.activeElement);
      const next = items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
      next?.focus();
      e.preventDefault();
      e.stopPropagation(); // arrows here navigate the menu, not the star
    }
  });
  addEventListener('pointerdown', (e) => { if (!wrap.contains(e.target)) closeMenu(); });

  // --- first-visit guide: a small card (move, look, board the boat, sail, leave).
  // Shown once per browser after the opening (then only from the "?" button),
  // dismissible, never over the opening's title. Fades by itself after 14 s.
  const hint = el('section', 'hint glass');
  hint.setAttribute('aria-label', 'How to explore the garden');
  const rows = coarse ? [
    ['Glide', 'Tap or drag on the water'],
    ['Look around', 'Drag with two fingers'],
    ['Boat', 'Tap the boat to board'],
    ['Sail', 'Swipe up / down between stops'],
    ['Step off', 'Tap the water or “Leave the boat”'],
  ] : [
    ['Glide', 'W A S D / arrow keys, or click the water'],
    ['Look around', 'Right-drag, or Q / E · R re-centres'],
    ['Boat', 'Click the boat to board'],
    ['Sail', 'Scroll, or ↑ ↓ / Space between stops'],
    ['Step off', 'Esc, “Leave the boat”, or click the water'],
  ];
  const head = el('p', 'hint-title', 'Explore the garden');
  const dl = el('dl', 'hint-rows');
  for (const [k, v] of rows) dl.append(el('dt', '', k), el('dd', '', v));
  const gotIt = el('button', 'hint-ok', 'Got it');
  gotIt.type = 'button';
  hint.append(head, dl, gotIt);
  hint.hidden = true;
  let hintTimer = 0;
  const helpBtn = el('button', 'btn bare help-btn');
  helpBtn.type = 'button';
  helpBtn.setAttribute('aria-label', 'How to explore');
  helpBtn.title = 'How to explore';
  const helpIcon = el('span', 'icon', '?');
  helpIcon.setAttribute('aria-hidden', 'true');
  helpBtn.append(helpIcon);
  const seen = () => { try { return localStorage.getItem('sg-guide-seen') === '1'; } catch { return false; } };
  const markSeen = () => { try { localStorage.setItem('sg-guide-seen', '1'); } catch { /* private mode */ } };

  root.append(progress, arrow, hint, wrap);
  gotIt.addEventListener('click', () => api.hideHint());
  helpBtn.addEventListener('click', () => { if (hint.hidden || hint.classList.contains('fade')) api.showHint(true); else api.hideHint(); });

  const proj = new Vector3();
  let arrowX = -1, arrowY = -1, arrowA = 0, arrowShown = false;

  const api = {
    setProgress(lit, total) {
      progressText.textContent = `${lit} / ${total} lanterns lit`;
    },
    // flags[i] = is project i lit (only the dots use it).
    setLit(flags) {
      for (let i = 0; i < dots.length; i++) dots[i].classList.toggle('is-lit', !!flags[i]);
    },
    helpButton: helpBtn,
    // force: from the "?" button (otherwise only the first visit shows it)
    showHint(force = false) {
      if (!force && seen()) return;
      markSeen();
      hint.classList.remove('fade');
      hint.hidden = false;
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => this.hideHint(), 14000);
    },
    hideHint() {
      if (hint.hidden) return;
      hint.classList.add('fade');
      setTimeout(() => { hint.hidden = true; }, 600);
    },
    closeMenu,
    jumpTo(i) { if (destinations[i]) onJump(destinations[i]); },
    jumpToZone(z) { const d = destinations.find((x) => x.zone === z); if (d) onJump(d); },
    jumpToLantern(l) { const d = destinations.find((x) => x.lantern === l); if (d) onJump(d); },

    // Point at `target` (world position) when it is off-screen; null hides it.
    updateArrow(camera, target, w, h) {
      let show = false;
      if (target) {
        proj.copy(target).project(camera);
        const behind = proj.z > 1;
        let x = proj.x, y = proj.y;
        if (behind) { x = -x * 0.6; y = -1.6; } // behind you: bottom edge, pointing down/back
        const off = behind || Math.abs(x) > 0.92 || Math.abs(y) > 0.88;
        if (off) {
          show = true;
          const a = Math.atan2(y, x);
          // Clamp to an inset rectangle (in NDC), away from the corner buttons.
          const s = Math.min(0.86 / Math.max(Math.abs(Math.cos(a)), 1e-3), 0.78 / Math.max(Math.abs(Math.sin(a)), 1e-3));
          const px = (0.5 + 0.5 * Math.cos(a) * s) * w;
          const py = (0.5 - 0.5 * Math.sin(a) * s) * h;
          // Only touch the DOM when it moved visibly (no per-frame style churn).
          if (Math.abs(px - arrowX) > 1 || Math.abs(py - arrowY) > 1 || Math.abs(a - arrowA) > 0.02) {
            arrowX = px; arrowY = py; arrowA = a;
            arrow.style.transform = `translate(${px.toFixed(0)}px, ${py.toFixed(0)}px) rotate(${(-a).toFixed(3)}rad)`;
          }
        }
      }
      if (show !== arrowShown) { arrowShown = show; arrow.hidden = !show; }
    },
  };
  return api;
}
