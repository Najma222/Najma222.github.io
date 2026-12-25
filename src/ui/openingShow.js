// The opening sequence (about 4.5 s), played once the garden is first drawn:
//   0.0 s  the star falls into the lake (player/intro.js, camera tilts down from
//          the sky over the mountains, pond and pavilion); the boat glides in
//   0.3 s  fireflies fade in
//   0.7 s  the six lanterns swell warmly one after another (left to right) and
//          settle back to their embers (they are not "lit": that is the visitor's)
//   1.1 s  NAJMA draws itself in the sky and on the water, then fades to hints
//   0.35-1.7 s  story line, invitation and choices appear (CSS, index.html)
// Nothing waits for it: the choices work at once, and any tap, click or key
// finishes it instantly. With prefers-reduced-motion it is skipped entirely.
import { reducedMotion } from '../core/quality.js';

const T_FIREFLIES = 0.3, FIREFLY_S = 2.0;
const T_LANTERNS = 0.7, LANTERN_GAP = 0.32;
const T_CONSTELLATION = 1.1;
const T_END = 4.8;

export function playOpeningShow({ root, loop, lanterns, constellation, journey, fireflies }) {
  let t = 0, done = false;
  // Greet in screen order (left to right), not data order.
  const order = lanterns.list.map((l, i) => ({ i, x: l.x })).sort((a, b) => a.x - b.x).map((o) => o.i);
  let greeted = 0, drew = false;
  let off = () => {};

  function stop() {
    done = true;
    off();
    removeEventListener('pointerdown', finish, true);
    removeEventListener('keydown', finish, true);
    root?.classList.add('shown');
    fireflies.value = 1;
  }
  // Skipped: jump to the end state at once.
  function finish() {
    if (done) return;
    stop();
    lanterns.endGreet();
    constellation.endPreview();
    journey?.endGlide();
  }

  if (reducedMotion) {
    root?.classList.add('shown');
    fireflies.value = 1;
    return { finish() {} };
  }

  journey?.glideIn();
  // Real frame time (capped at 0.25 s, not the loop's 0.1 s): a slow device that
  // drops frames still finishes on schedule, while a long stall (a shader warm-up)
  // pauses the timeline instead of skipping past it.
  let last = performance.now();
  off = loop.add(() => {
    const now = performance.now();
    t += Math.min(0.25, (now - last) / 1000);
    last = now;
    fireflies.value = Math.min(1, Math.max(0, (t - T_FIREFLIES) / FIREFLY_S));
    while (greeted < order.length && t >= T_LANTERNS + greeted * LANTERN_GAP) lanterns.greet(order[greeted++]);
    if (!drew && t >= T_CONSTELLATION) { drew = true; constellation.preview(); }
    if (t >= T_END) stop(); // greetings and the preview finish on their own
  });
  addEventListener('pointerdown', finish, true);
  addEventListener('keydown', finish, true);
  return { finish };
}
