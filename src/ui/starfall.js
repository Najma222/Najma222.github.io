// The Starfall Awakening: the opening, played in the real garden the moment it is
// drawn. The meteor is the event; everything else answers it.
//   ACT 1  0.0 s  silence: low over the dark water, the camera drifts, gazing up
//                 at the open sky. The garden is dim, the lanterns embers.
//   ACT 2  0.3 s  a star kindles high on the left and accelerates into a meteor:
//                 a white-hot core, a long cooling tail, fragments shed behind it.
//                 The camera's gaze follows it down.                 (sound: whoosh)
//   ACT 3  2.0 s  impact in the far lake: a flash, a column of light, a sheet of
//                 light over the water, a crown of droplets, glowing fragments,
//                 rings of ripples; the camera is nudged back once.  (sound: impact)
//   ACT 4  +0.2   the garden wakes outward from the impact: a breeze carries the
//                 petals, lanterns kindle one by one (nearest the impact first),
//                 NAJMA draws itself in the sky and on the water, fireflies rise,
//                 the garden brightens out of the dark, the boat glides in.
//   ACT 5  ~3.2   the camera cranes back and up into the full garden; at ~4.9 s the
//                 title STARFALL LANTERN GARDEN and the two ways in.
// Tap / click / Enter / Space hurries it (x3.5); a second one, Escape or "Skip intro"
// jumps to the end. prefers-reduced-motion: the end state at once.
import { Vector3 } from 'three';
import { reducedMotion, quality } from '../core/quality.js';
import { framing } from '../core/framing.js';
import { el } from './dom.js';

const T_METEOR = 0.3, METEOR_S = 1.7;        // impact at ~2.0 s
const T_REVEAL_AFTER = 2.9, T_END_AFTER = 3.6; // after impact: title, end
const LANTERN_GAP = 0.2;
const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const easeInOut = (x) => { const t = Math.min(1, Math.max(0, x)); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

// High on the left, across the open sky where NAJMA will appear (well clear of the
// moon on the right), a long arc into the far water by the pavilion.
const METEOR_FROM = new Vector3(-88, 52, -170);
const METEOR_TO = new Vector3(0.8, 0.05, -35.5);

export function playStarfall({
  root, loop, camera, star, look, lotus, fx, lanterns, constellation, journey, fireflies,
  setReveal, gust, sfx, websiteHref, extra = [], onReveal, onDone,
}) {
  const camEnd = camera.position.clone();
  const lookEnd = look.clone();
  const yawX = Math.tan(framing(camera.aspect).yaw) * (camEnd.z - lookEnd.z);
  // Act 1: low and forward over the water, looking up toward where it will appear.
  const camStart = new Vector3(camEnd.x + 1.1, Math.max(1.1, camEnd.y * 0.5), camEnd.z - 4.2);
  const camImpact = new Vector3(camStart.x - 0.4, camStart.y + 0.35, camStart.z + 1.3); // where the slow drift has brought it
  const camCtrl = new Vector3().addVectors(camImpact, camEnd).multiplyScalar(0.5).add(new Vector3(0.3, 1.6, 0.6));
  const lookStart = new Vector3(camStart.x - 15, 13, camStart.z - 100);
  const tmp = new Vector3(), aim = new Vector3(), gaze = new Vector3(), fwd = new Vector3();
  // lanterns kindle outward from the impact
  const order = lanterns.list.map((l, i) => ({ i, d: Math.hypot(l.x - METEOR_TO.x, l.z - METEOR_TO.z) }))
    .sort((a, b) => a.d - b.d).map((o) => o.i);
  const speed = quality.tier === 'low' ? 1.1 : 1;
  const land = star.position.clone();

  let t = 0, done = false, revealed = false, meteorOn = false, impactAt = -1;
  const impactLook = new Vector3();
  let greeted = 0, drew = false, boat = false, gusted = false, kick = 0;
  let rush = 1;       // a tap hurries everything along
  let timeScale = 1;  // tests: slow motion (?perf=1 exposes window.__aw)
  let off = () => {};

  // --- overlay: only Sound / Website / Skip while it plays ---
  root.classList.add('awakening', 'starfall');
  const bar = el('div', 'aw-bar');
  const skipBtn = el('button', 'aw-skip', 'Skip intro');
  skipBtn.type = 'button';
  const site = el('a', 'aw-site', 'Website');
  site.href = websiteHref;
  site.setAttribute('aria-label', 'Open the conventional portfolio website');
  bar.append(...extra.filter(Boolean), site, skipBtn);
  root.append(bar);
  skipBtn.addEventListener('click', (e) => { e.stopPropagation(); finish(); });
  function hurry() { if (rush > 1) finish(); else rush = 3.5; }
  function onTap(e) { if (!done && !revealed && !e.target.closest?.('button, a')) hurry(); }
  function onKey(e) {
    if (done || revealed) return;
    if (e.key === 'Escape') { finish(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest?.('button, a')) { e.preventDefault(); hurry(); }
  }
  root.addEventListener('pointerdown', onTap);
  addEventListener('keydown', onKey, true);

  function cleanupUi() {
    root.removeEventListener('pointerdown', onTap);
    removeEventListener('keydown', onKey, true);
    bar.remove();
    root.classList.remove('awakening');
  }
  function reveal() {
    if (revealed) return;
    revealed = true;
    cleanupUi();
    onReveal?.();
  }
  function settleLotus() { lotus.setOpen(1); lotus.setGlow(0.22); }

  // End state, at once (skip, reduced motion).
  function finish() {
    if (done) return;
    done = true;
    off();
    fx.driven = false;
    fx.clear();
    settleLotus();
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

  if (reducedMotion) { finish(); return { skip() {}, get playing() { return false; }, set timeScale(v) {} }; }

  // Act 1 set-up: dim garden, no NAJMA yet, no boat, the star resting on the water.
  settleLotus();
  star.position.copy(land);
  star.resetTrail();
  star.setVisible(0);
  constellation.hideHints();
  journey?.hideBoat?.();
  fireflies.value = 0;
  setReveal(0);
  camera.position.copy(camStart);
  look.copy(lookStart);
  camera.lookAt(look);

  let last = performance.now();
  off = loop.add(() => {
    const now = performance.now();
    const dt = Math.min(0.25, (now - last) / 1000) * speed * timeScale * rush;
    last = now;
    t += dt;
    fx.driven = true; // the meteor keeps step with this timeline
    fx.update(dt);

    // ACT 2: the meteor
    if (!meteorOn && t >= T_METEOR) {
      meteorOn = true;
      sfx?.meteor();
      fx.meteor(METEOR_FROM, METEOR_TO, METEOR_S, () => {
        impactAt = t;
        kick = 1;
        sfx?.impact();
      });
    }
    const flightEnd = T_METEOR + METEOR_S;
    const ia = impactAt >= 0 ? impactAt : (t > flightEnd + 0.5 ? flightEnd : -1); // (dropped frames: carry on)
    const after = ia >= 0 ? t - ia : -1;

    // ACT 4: the garden wakes outward from the impact
    if (after >= 0) {
      if (!gusted && after >= 0.15) { gusted = true; gust?.(1); }
      if (!drew && after >= 0.45) { drew = true; constellation.preview(); sfx?.najma(); }
      while (greeted < order.length && after >= 0.3 + greeted * LANTERN_GAP) lanterns.greet(order[greeted++]);
      if (!boat && after >= 0.9) { boat = true; journey?.glideIn(); }
      fireflies.value = smooth((after - 0.3) / 1.8);
      star.setVisible(smooth((after - 0.6) / 0.8));
      setReveal(smooth(after / 2.6));
    } else {
      // Act 1-2: the garden stays dim; the meteor's light lifts it a touch as it nears
      setReveal(fx.flying ? 0.12 * smooth((t - T_METEOR) / METEOR_S) : 0);
    }

    // Camera. Before the impact: a slow drift forward-left and up, the gaze following
    // the meteor down. After it: one small nudge back, then the crane into the garden.
    if (after < 0) {
      const u = smooth(t / flightEnd);
      camera.position.lerpVectors(camStart, camImpact, u);
      if (fx.flying) {
        // ease from the open sky onto the meteor, leading it a little toward the lake
        const follow = 0.25 + 0.5 * smooth((t - T_METEOR) / (METEOR_S * 0.7));
        gaze.copy(fx.head).lerp(METEOR_TO, 0.18);
        aim.lerpVectors(lookStart, gaze, follow);
      } else {
        aim.copy(lookStart);
      }
      look.lerp(aim, 1 - Math.exp(-dt * 6)); // a camera operator's slight lag
      impactLook.copy(look);
      camera.lookAt(look);
    } else {
      const c = easeInOut((after - 0.25) / 3.1);
      const a = (1 - c) * (1 - c), b = 2 * (1 - c) * c, d = c * c;
      camera.position.set(
        camImpact.x * a + camCtrl.x * b + camEnd.x * d,
        camImpact.y * a + camCtrl.y * b + camEnd.y * d,
        camImpact.z * a + camCtrl.z * b + camEnd.z * d,
      );
      // the impact's push: a short, damped move back along the view (no shake)
      kick = Math.max(0, kick - dt * 2.2);
      fwd.subVectors(look, camera.position).normalize();
      camera.position.addScaledVector(fwd, -Math.sin(Math.min(1, after * 2.5) * Math.PI) * 0.35 * kick);
      look.lerpVectors(impactLook, lookEnd, smooth((after - 0.2) / 2.9));
      tmp.set(look.x + yawX * c, look.y, look.z);
      camera.lookAt(tmp);
    }

    // ACT 5: the title, then hand over
    if (after >= T_REVEAL_AFTER - (rush > 1 ? 0.6 : 0)) reveal();
    if (after >= T_END_AFTER) {
      done = true;
      off();
      fx.driven = false; // the splash's lingering glow finishes on the loop
      look.copy(lookEnd);
      camera.position.copy(camEnd);
      camera.lookAt(look.x + yawX, look.y, look.z);
      setReveal(1);
      fireflies.value = 1;
      star.setVisible(1);
      onDone?.();
    }
  });

  return { skip: finish, get playing() { return !done; }, set timeScale(v) { timeScale = v; } };
}
