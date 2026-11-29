// Opening sequence: black screen -> a star appears high in the sky -> streaks
// down in an arc -> lands on the lake with a glow pulse -> control unlocks.
// Any key, click or tap skips it. With prefers-reduced-motion it is skipped.
import { Vector3 } from 'three';
import { reducedMotion } from '../core/quality.js';
import { el } from '../ui/dom.js';
import { spawnRipple } from '../world/water.js';

// Timeline, seconds from start.
const T_APPEAR = 0.35;  // star fades in as a point in the sky
const T_FALL = 1.0;     // streak begins
const T_LAND = 3.2;     // touches the water
const T_END = 3.9;      // camera settled

const START = new Vector3(-10, 40, -52);
const CTRL = new Vector3(-6, 18, -10);  // quadratic Bezier control point

// Fall easing: slow release, fast middle, soft flare-out just above the water.
const easeFall = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const smooth = (x) => x * x * (3 - 2 * x);

export function playIntro({ star, camera, loop, uiRoot, look, lookStart, onDone }) {
  const land = new Vector3().copy(star.position);
  const lookEnd = new Vector3().copy(look);
  const tmp = new Vector3();

  const veil = el('div', 'intro-veil');
  veil.setAttribute('aria-hidden', 'true');
  uiRoot.prepend(veil); // first child: the HUD (skip button) stays on top of it

  let t = 0;
  let finished = false;
  let off = null;

  function bezier(u, out) {
    const a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;
    out.set(
      START.x * a + CTRL.x * b + land.x * c,
      START.y * a + CTRL.y * b + land.y * c,
      START.z * a + CTRL.z * b + land.z * c,
    );
  }

  function finish(withPulse) {
    if (finished) return;
    finished = true;
    off?.();
    removeEventListener('keydown', skip, true);
    removeEventListener('pointerdown', skip, true);
    star.position.copy(land);
    star.resetTrail();
    star.setVisible(1);
    if (withPulse) { star.pulse(1); spawnRipple(land.x, land.z, 1); }
    look.copy(lookEnd);
    camera.lookAt(look);
    veil.classList.add('gone');
    setTimeout(() => veil.remove(), 1200);
    // Next tick: the tap that skipped the intro must not also become a glide target.
    setTimeout(() => { star.controlEnabled = true; onDone?.(); }, 0);
  }

  function skip() { finish(t < T_LAND); }

  if (reducedMotion) {
    veil.remove();
    finish(false);
    return { skip() {} };
  }

  star.setVisible(0);
  bezier(0, star.position);
  star.resetTrail();
  look.copy(lookStart);
  camera.lookAt(look);
  requestAnimationFrame(() => veil.classList.add('fading')); // CSS fade-in of the scene

  let landed = false;
  off = loop.add((dt) => {
    t += dt;

    star.setVisible(smooth(Math.min(1, Math.max(0, (t - T_APPEAR) / 0.5))));

    const u = Math.min(1, Math.max(0, (t - T_FALL) / (T_LAND - T_FALL)));
    bezier(easeFall(u), star.position);

    if (!landed && t >= T_LAND) {
      landed = true;
      star.pulse(1);
      spawnRipple(land.x, land.z, 1);
    }

    // Camera tilts down with the star, settling slightly after it lands.
    const c = smooth(Math.min(1, Math.max(0, (t - T_FALL * 0.8) / (T_END - T_FALL * 0.8))));
    look.lerpVectors(lookStart, lookEnd, c);
    // Bias the gaze toward the star while it falls, so it stays framed.
    tmp.copy(star.position).sub(look).multiplyScalar(0.25 * (1 - c));
    camera.lookAt(look.x + tmp.x, look.y + tmp.y, look.z + tmp.z);

    if (t >= T_END) finish(false);
  });

  // Capture phase: runs before the skip button's own click handling,
  // but never prevents it, so "Skip the game" still opens the list.
  addEventListener('keydown', skip, true);
  addEventListener('pointerdown', skip, true);

  return { skip };
}
