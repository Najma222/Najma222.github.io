// The Awakening of Starfall: the opening, played in the real garden as soon as it
// is drawn (no video, no separate scene).
//   wait   a dark, still pond; a closed lotus floats close to the camera, moonlight
//          glittering behind it. "Touch the lotus" (any tap, Enter or Space; on
//          its own after a few seconds).
//   0.0 s  the lotus opens, its heart glows                      (sound: bloom)
//   0.9 s  sparkles rise, ripples spread, fireflies wake
//   1.0 s  the star rises out of the flower and settles over the water
//   1.4 s  outer petals leave on the breeze, land and drift
//   1.4 s  the camera pulls back and up; the garden brightens (exposure)
//   2.8 s  a meteor crosses the sky and falls into the far lake (sound)
//   4.7 s  impact: flash, droplets, a ring of light, ripples    (sound)
//   5.0 s  NAJMA draws itself in the sky and on the water         (sound)
//   5.2 s  the lanterns greet one by one; the boat glides in
//   6.6 s  the title and the two ways in: Enter the Garden / Explore the Website
// "Skip intro" (always visible) or Escape jumps to the end state. With
// prefers-reduced-motion it starts at the end state.
import { Vector3 } from 'three';
import { reducedMotion, quality } from '../core/quality.js';
import { framing } from '../core/framing.js';
import { el } from './dom.js';
import { spawnRipple } from '../world/water.js';

const AUTO_S = 4.5;          // no interaction: it begins by itself
const T_STAR = 1.0, T_STAR_END = 2.8;
const T_CAM = 1.4, T_CAM_END = 6.8;
const T_METEOR = 2.8, METEOR_S = 1.9;
const T_LANTERNS = 5.2, LANTERN_GAP = 0.28;
const T_BOAT = 5.2;
const T_REVEAL = 6.6, T_END = 7.1;
const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const easeInOut = (x) => { const t = Math.min(1, Math.max(0, x)); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

// It enters high on the right (past the moon), crosses the sky and dives into the
// far water on the left of the pavilion: in view for its whole flight.
const METEOR_FROM = new Vector3(72, 44, -160);
const METEOR_TO = new Vector3(0.8, 0.05, -35.5);

export function playAwakening({
  root, loop, camera, star, look, lotus, fx, lanterns, constellation, journey, fireflies,
  setReveal, sfx, websiteHref, extra = [], onReveal, onDone,
}) {
  const camEnd = camera.position.clone();
  const lookEnd = look.clone();
  const yawX = Math.tan(framing(camera.aspect).yaw) * (camEnd.z - lookEnd.z);
  const L = lotus.position;
  const camClose = new Vector3(L.x + 0.45, 0.7, L.z + 2.3);
  const lookClose = new Vector3(L.x - 0.15, 0.62, L.z - 3.0);
  const camCtrl = new Vector3().addVectors(camClose, camEnd).multiplyScalar(0.5).add(new Vector3(-0.6, 1.8, 0.4));
  const land = star.position.clone();
  const heart = new Vector3(L.x, 0.32, L.z);
  const tmp = new Vector3(), aim = new Vector3();
  const order = lanterns.list.map((l, i) => ({ i, x: l.x })).sort((a, b) => a.x - b.x).map((o) => o.i);
  const speed = quality.tier === 'low' ? 1.15 : 1;

  let phase = 'wait', t = 0, waitT = 0, done = false, revealed = false;
  let greeted = 0, meteorOn = false, drew = false, burst = false, boat = false;
  let detached = 0, impactAt = -1;
  let off = () => {};
  let timeScale = 1; // tests: slow motion (?perf=1 exposes window.__aw)

  // --- overlay controls (inside #loader, above the canvas) ---
  root.classList.add('awakening');
  const bar = el('div', 'aw-bar');
  const skipBtn = el('button', 'aw-skip', 'Skip intro');
  skipBtn.type = 'button';
  const site = el('a', 'aw-site', 'Website');
  site.href = websiteHref;
  site.setAttribute('aria-label', 'Open the conventional portfolio website');
  bar.append(...extra.filter(Boolean), site, skipBtn);
  const cue = el('button', 'aw-cue');
  cue.type = 'button';
  cue.append(el('span', 'aw-ring'), el('span', 'aw-cue-text', 'Touch the lotus to awaken the garden'));
  cue.setAttribute('aria-label', 'Awaken the garden (starts the opening)');
  root.append(bar, cue);
  skipBtn.addEventListener('click', (e) => { e.stopPropagation(); finish(); });
  cue.addEventListener('click', (e) => { e.stopPropagation(); awaken(); });
  function onTap(e) {
    if (phase !== 'wait' || e.target.closest?.('button, a')) return;
    awaken();
  }
  function onKey(e) {
    if (e.key === 'Escape' && !done) { finish(); return; }
    if (phase === 'wait' && (e.key === 'Enter' || e.key === ' ') && !e.target.closest?.('button, a')) { e.preventDefault(); awaken(); }
  }
  root.addEventListener('pointerdown', onTap);
  addEventListener('keydown', onKey, true);

  function cleanupUi() {
    root.removeEventListener('pointerdown', onTap);
    removeEventListener('keydown', onKey, true);
    bar.remove(); cue.remove();
    root.classList.remove('awakening', 'aw-playing');
  }

  function reveal() {
    if (revealed) return;
    revealed = true;
    cleanupUi();
    onReveal?.();
  }

  // End state, at once (skip, reduced motion).
  function finish() {
    if (done) return;
    done = true;
    off();
    fx.driven = false;
    fx.clear();
    lotus.settle(Math.max(detached, 3));
    lotus.setGlow(0.25);
    star.position.copy(land);
    star.resetTrail();
    star.setVisible(1);
    lanterns.endGreet();
    constellation.endPreview();
    journey?.endGlide();
    fireflies.value = 1;
    setReveal(1);
    look.copy(lookEnd);
    camera.position.copy(camEnd);
    camera.lookAt(look.x + yawX, look.y, look.z);
    reveal();
    setTimeout(() => onDone?.(), 0); // after this event: a skip tap never becomes a glide
  }

  function awaken() {
    if (phase !== 'wait') return;
    phase = 'play';
    t = 0;
    root.classList.add('aw-playing');
    cue.blur();
    sfx?.bloom();
  }

  if (reducedMotion) {
    lotus.settle(3);
    lotus.setGlow(0.25);
    finish();
    return { skip() {} };
  }

  // Start: close to the closed bud, the garden dim and quiet, the star asleep inside.
  star.setVisible(0);
  star.position.copy(heart);
  star.resetTrail();
  constellation.hideHints();
  journey?.hideBoat?.();
  fireflies.value = 0;
  setReveal(0);
  camera.position.copy(camClose);
  look.copy(lookClose);
  camera.lookAt(look);

  let last = performance.now();
  off = loop.add(() => {
    const now = performance.now();
    const dt = Math.min(0.25, (now - last) / 1000) * speed * timeScale;
    last = now;
    if (phase === 'wait') {
      waitT += dt;
      // the slightest drift, so the still pond is clearly alive
      camera.position.set(camClose.x + Math.sin(waitT * 0.4) * 0.04, camClose.y + Math.sin(waitT * 0.6) * 0.02, camClose.z);
      camera.lookAt(lookClose);
      lotus.setOpen(0.04 + Math.sin(waitT * 1.1) * 0.02);
      lotus.setGlow(0.08 + 0.05 * Math.sin(waitT * 1.6));
      if (waitT > 0.6) root.classList.add('aw-cue-on');
      if (waitT >= AUTO_S) awaken();
      return;
    }
    t += dt;
    fx.driven = true; // the meteor keeps step with this timeline
    fx.update(dt);
    // the bloom
    lotus.setOpen(0.04 + 0.96 * easeInOut(t / 2.4));
    lotus.setGlow(Math.min(1, t / 0.8) * (1 - 0.7 * smooth((t - 2.6) / 2)));
    if (!burst && t >= 0.9) {
      burst = true;
      fx.burst(heart);
      spawnRipple(L.x, L.z, 1);
      setTimeout(() => spawnRipple(L.x + 0.3, L.z - 0.2, 0.7), 500);
    }
    fireflies.value = smooth((t - 1.0) / 3);
    while (detached < 4 && t >= 1.4 + detached * 0.42) lotus.detach(detached++);
    // the star wakes and rises in an arc to its place over the water
    star.setVisible(smooth((t - T_STAR) / 0.6));
    const u = easeInOut((t - T_STAR) / (T_STAR_END - T_STAR));
    star.position.lerpVectors(heart, land, u);
    star.position.y += Math.sin(Math.PI * u) * 1.2;
    if (t >= T_STAR_END - 0.05 && t - dt < T_STAR_END - 0.05) { star.pulse(0.8); spawnRipple(land.x, land.z, 0.8); }
    // the meteor
    if (!meteorOn && t >= T_METEOR) {
      meteorOn = true;
      sfx?.meteor();
      fx.meteor(METEOR_FROM, METEOR_TO, METEOR_S, () => { sfx?.impact(); impactAt = t; });
    }
    // NAJMA answers the impact (or, if frames were dropped, a moment later anyway)
    if (!drew && ((impactAt >= 0 && t >= impactAt + 0.3) || t >= T_METEOR + METEOR_S + 1.2)) { drew = true; constellation.preview(); sfx?.najma(); }
    while (greeted < order.length && t >= T_LANTERNS + greeted * LANTERN_GAP) lanterns.greet(order[greeted++]);
    if (!boat && t >= T_BOAT) { boat = true; journey?.glideIn(); }
    // the camera pulls back and up, the garden brightens
    const c = easeInOut((t - T_CAM) / (T_CAM_END - T_CAM));
    const a = (1 - c) * (1 - c), b = 2 * (1 - c) * c, d = c * c;
    camera.position.set(
      camClose.x * a + camCtrl.x * b + camEnd.x * d,
      camClose.y * a + camCtrl.y * b + camEnd.y * d,
      camClose.z * a + camCtrl.z * b + camEnd.z * d,
    );
    look.lerpVectors(lookClose, lookEnd, smooth((t - T_CAM) / (T_CAM_END - T_CAM)));
    aim.set(look.x + yawX * c, look.y, look.z);
    // follow the star up as it rises, then let the meteor pull the gaze a little
    if (t < T_STAR_END + 0.5) aim.y += Math.max(0, star.position.y - 0.4) * 0.35 * (1 - c);
    tmp.copy(aim);
    camera.lookAt(tmp);
    setReveal(smooth((t - 1.0) / 4.2));
    if (t >= T_REVEAL) reveal();
    if (t >= T_END) {
      done = true;
      off();
      fx.driven = false; // the splash's lingering glow finishes on the loop
      look.copy(lookEnd);
      camera.position.copy(camEnd);
      camera.lookAt(look.x + yawX, look.y, look.z);
      setReveal(1);
      onDone?.();
    }
  });

  return { skip: finish, get playing() { return !done; }, set timeScale(v) { timeScale = v; } };
}
