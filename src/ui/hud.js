// HUD: lanterns-lit counter, a soft edge arrow toward the nearest unlit lantern,
// the "Jump to" menu (thumb-reachable, bottom-right), and a first-load hint.
// All real buttons; the arrow is decorative (aria-hidden), the counter is a
// polite live region.
import { Vector3 } from 'three';
import { el } from './dom.js';

const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export function createHud(root, { destinations, onJump }) {
  // --- progress counter ---
  const progress = el('p', 'progress bare');
  progress.setAttribute('role', 'status');
  progress.setAttribute('aria-live', 'polite');
  const progressText = el('span', 'progress-text');
  // One dot per project, in its own colour (shown with ?look=blender, where the
  // lanterns themselves are all warm candlelight): hollow = unlit, filled = lit.
  const dotsWrap = el('span', 'progress-dots');
  dotsWrap.setAttribute('aria-hidden', 'true');
  const dots = destinations.filter((d) => d.color).map((d) => {
    const dot = el('span', `pdot pdot-${d.color}`);
    dotsWrap.append(dot);
    return dot;
  });
  progress.append(dotsWrap, progressText);

  // --- edge arrow ---
  const arrow = el('div', 'edge-arrow');
  arrow.setAttribute('aria-hidden', 'true');
  arrow.append(el('span', '', '➤'));
  arrow.hidden = true;

  // --- jump menu ---
  const wrap = el('div', 'jump');
  const toggle = el('button', 'btn bare jump-toggle');
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', 'jump-menu');
  const compass = el('span', 'icon', '✦');
  compass.setAttribute('aria-hidden', 'true');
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

  // --- first-load hint ---
  const hint = el('p', 'hint glass', coarse
    ? 'Tap or drag on the water to glide'
    : 'WASD / arrow keys, or click the water to glide');
  hint.hidden = true;
  let hintTimer = 0;

  root.append(progress, arrow, hint, wrap);

  const proj = new Vector3();
  let arrowX = -1, arrowY = -1, arrowA = 0, arrowShown = false;

  return {
    setProgress(lit, total) {
      progressText.textContent = `${lit} / ${total} lanterns lit`;
    },
    // flags[i] = is project i lit (only the dots use it).
    setLit(flags) {
      for (let i = 0; i < dots.length; i++) dots[i].classList.toggle('is-lit', !!flags[i]);
    },
    showHint() {
      hint.hidden = false;
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => this.hideHint(), 9000);
    },
    hideHint() {
      if (hint.hidden) return;
      hint.classList.add('fade');
      setTimeout(() => { hint.hidden = true; }, 600);
    },
    closeMenu,
    jumpTo(i) { if (destinations[i]) onJump(destinations[i]); },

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
}
