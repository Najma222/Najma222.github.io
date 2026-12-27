// "The Garden Between Stars": the default opening, played in the real garden the
// moment it is drawn (~10.8 s; ?meteor=0 ~7 s). The garden is the star of it; one rare celestial event,
// a meteor, wakes it, and every event answers the one before.
//   ACT 1  0.0 s  THROUGH THE SAKURA: low on the east bank, under the hero cherry's
//                 limbs (they frame the top of the view), the camera glides forward
//                 toward the pond. Petals cross the lens; mist on the water. The
//                 night is there from the first frame (no black, no silence).
//   ACT 1b 0-1.4 s THE SAKURA SHOT: deep under the hero cherry, up into the blossom.
//   ACT 2  1.2 s  THE FALLING STAR, watched from beneath the tree (world/starfallFx.js
//                 flight()): the camera pans with it as it falls past the blossom on
//                 ONE straight line (the owner's sketch) across the lake. At ~6.2 s it
//                 lands on the far side, gently in the water left of the foreground lotus (IMPACT): a soft flash pool, a crown of
//                 glowing droplets and real ripples; concentric silver / warm-gold
//                 rings travel across the lake and behind them the water stays
//                 awake, star-kissed and shimmering (water.js wakeLake). The glow
//                 lights the garden from below (lighting.wake: cherry undersides,
//                 eaves, bridge) and the mist (atmosphere.glow). NAJMA is never its
//                 destination; the constellation draws itself independently.
//                 ?meteor=0 = the quieter celestial signal (to NAJMA) instead.
//   ACT 3  7.2 s  THE GARDEN AWAKENS (after the lit lake breathes): NAJMA draws itself (and its reflection), the
//                 lanterns kindle one by one in a path around the pond, the moon's
//                 silver column brightens on the water, the pavilion's shoji warms,
//                 fireflies rise, a breeze carries petals over the water, the boat
//                 glides in.
//   ACT 4  7.5 s  THE RISE AND REVEAL: the camera rises and swings back into the full garden
//                 (moon, pavilion, pond, lanterns, sakura, boat, mountains); the
//                 title, a tagline and the two ways in appear at ~9.6 s.
// Tap / click / Enter / Space hurries it (x3); a second one, Escape or "Skip intro"
// jumps to the end. prefers-reduced-motion: the end state at once. A returning
// visitor (seen before in this browser) gets it hurried from the start (~3 s).
import { Vector3 } from 'three';
import { reducedMotion, quality } from '../core/quality.js';
import { framing } from '../core/framing.js';
import { skyUniforms, mirrorAnchor } from '../world/sky.js';
import { lakeWake, wakeLake, rippleUniforms } from '../world/water.js';
import { el } from './dom.js';

const Q = new URLSearchParams(location.search);
const METEOR = Q.get('meteor') !== '0';
const vec = (v, d) => { const a = (v || '').split(',').map(Number); return a.length === 3 && a.every(Number.isFinite) ? new Vector3(...a) : d; };
// THE FALLING STAR (owner's sketch, 2026-12-27: a red line drawn on the final garden
// view, from high in the upper right above the east-bank cherry, straight down to a
// red point on the near water). Like the classic opening's falling star in Git
// (src/player/intro.js), which also came to the lake by the spawn. Measured from
// that view (camera (0, 3.66, 17.2), fov 55): the point is open water left of the
// foreground lotus and the star's resting place (pond.waterDist ~11.7 m); the line
// passes in front of the pavilion (~23 m nearer) and beside the east-bank lantern.
// A straight line in the world draws a straight line on screen: three collinear
// points, so the spline is exactly that line. (?impact=x,0,z / ?mfrom=x,y,z tune it.)
const IMPACT = vec(Q.get('impact'), new Vector3(-2.65, 0, 6.2));
const M_FROM = vec(Q.get('mfrom'), new Vector3(68.9, 37, -75.2)); // 120 m along the sketch's top ray
const onLine = (u) => new Vector3().lerpVectors(M_FROM, IMPACT, u);
const FLIGHT = [M_FROM, onLine(0.5), IMPACT];
// Portrait: the same whole line (the camera pans with it).
const FLIGHT_PORTRAIT = FLIGHT;
// Shot plan (owner, 2026-12-27: "follow the meteor along the sakura tree, like watching
// it from beneath, and continue to the meteor fall to the other side of the lake"):
// THE SAKURA SHOT (0 -> T_GLIDE0): beneath the east-bank hero cherry, looking up into
// the blossom, a short crane while the gaze lifts to the sky above the crown where the
// star appears. THE WATCH: the camera stays beneath the tree (a slow drift toward the
// water) and pans with the star as it falls past the tree and across the lake to the
// far side (the sketch's red point). It is held on the splash, then the camera rises
// over the water into the final view while the garden awakens.
const T_GLIDE0 = 1.4;
const T_FALL = METEOR ? 1.2 : 0.9, FALL = 5.0; // lands at ~6.2 s
const T_HIT = T_FALL + FALL;
const T_SIGNAL = 0.7, KINDLE = 0.6, TRAVEL = 1.25; // ?meteor=0: the signal to NAJMA
// after the strike the lit lake breathes ~0.8 s before the garden answers
const T_NAJMA = METEOR ? T_HIT + 1.0 : 2.85, T_LANTERNS = METEOR ? T_HIT + 1.1 : 3.1, LANTERN_GAP = 0.22;
const T_MOON = METEOR ? T_HIT + 0.7 : 3.2, T_PAVILION = METEOR ? T_HIT + 0.8 : 3.6, T_BOAT = METEOR ? T_HIT + 1.6 : 3.7;
const T_RISE = METEOR ? T_HIT + 1.3 : 4.0; // the splash watched from beneath the tree
const T_REVEAL = METEOR ? T_HIT + 3.4 : 5.6, T_END = METEOR ? T_HIT + 4.6 : 7.0; // the rise into the final view
const T_FIREFLY = METEOR ? T_HIT + 0.7 : 3.0, T_STAR = METEOR ? T_HIT + 1.8 : 4.2, T_LIFT = METEOR ? T_HIT - 0.3 : 2.3;
const AWAKE = 0.55, GLOW_REST = 0.15; // what stays of the awakened lake afterwards
const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const easeSine = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));
const easeInOut = (x) => { const t = Math.min(1, Math.max(0, x)); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

// Centripetal-ish Catmull-Rom through 4 points (no allocation).
const AXES = ['x', 'y', 'z'];
function catmull(out, p0, p1, p2, p3, u) {
  const u2 = u * u, u3 = u2 * u;
  for (const k of AXES) {
    out[k] = 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u3);
  }
  return out;
}

export function playGardenIntro({
  root, loop, camera, star, look, lotus, signal, fx, lanterns, constellation, journey, fireflies,
  garden, setReveal, gust, sfx, websiteHref, extra = [], pixelRatio = () => 1, isDrawing = () => true,
  flare = () => {}, lakeGlow = () => {}, hurried = false, onReveal, onDone,
}) {
  const camEnd = camera.position.clone();
  const lookEnd = look.clone();
  const yawX = Math.tan(framing(camera.aspect).yaw) * (camEnd.z - lookEnd.z);
  const portrait = camera.aspect < 0.85;

  // ACT 1-4 camera path: under the hero cherry (east bank, its limbs overhead) ->
  // forward over the near water -> rising and swinging back into the hero framing.
  const P = portrait
    ? [new Vector3(18.2, 2.0, -7.5), new Vector3(15.6, 2.6, -3.2), new Vector3(9, 4.6, 7), camEnd.clone()]
    : [new Vector3(17.5, 1.8, -2.5), new Vector3(13.8, 2.5, 2.0), new Vector3(6.5, 4.2, 9.5), camEnd.clone()];
  const before = new Vector3().subVectors(P[0], P[1]).add(P[0]);    // spline end tangents
  const after = new Vector3().subVectors(P[3], P[2]).add(P[3]);
  // The gaze: through the branches across the pond toward the pavilion and the sky
  // where the signal appears, then onto the hero framing.
  const L0 = new Vector3(15, 10, -42), L1 = new Vector3(2, 8, -38);
  const camPos = new Vector3(), gaze = new Vector3(), tmp = new Vector3();
  const pts = [before, P[0], P[1], P[2], P[3], after];

  // THE DIRECTED CAMERA (falling star), watched from beneath the hero cherry.
  // the watch point: deep under the canopy (its limbs overhead as the camera turns
  // west with the star), drifting a little toward the water
  const C0 = portrait ? new Vector3(20.2, 1.4, -8.8) : new Vector3(19.7, 1.4, -6.2);
  const Cw = portrait ? new Vector3(18.9, 1.5, -6.8) : new Vector3(18.3, 1.5, -4.1);
  const Ck = new Vector3().addVectors(Cw, camEnd).multiplyScalar(0.5).add(new Vector3(2.5, 3.0, 0)); // the rise bows up
  // the sakura shot: from under the canopy (close to the trunk, looking up into the
  // blossom) a short crane to C0, the gaze lifting to where the star appears
  const S0 = portrait ? new Vector3(21.6, 1.2, -11.2) : new Vector3(21.2, 1.15, -8.4);
  const Smid = portrait ? new Vector3(20.9, 1.3, -10) : new Vector3(20.5, 1.25, -7.3);
  const sak = [new Vector3().subVectors(S0, Smid).add(S0), S0, Smid, C0, new Vector3().subVectors(C0, Smid).add(C0)];
  const LS0 = new Vector3(17.5, 11.5, -17); // up into the limbs reaching over the water
  const flightPts = portrait ? FLIGHT_PORTRAIT : FLIGHT;
  const aim = new Vector3();
  // THE PAN WITH THE STAR: the camera turns to follow it, while the star itself drifts
  // gently across the frame (high right -> low left of centre), so the sky, the
  // blossom and the lake move past: following, never pinned to the centre.
  const sStart = new Vector3(0, -0.04, 0); // NDC: from the centre of the gaze it drifts down-left // NDC: just below the centre (the blossom across the top), drifting down-left
  const sEnd = portrait ? new Vector3(-0.32, -0.42, 0) : new Vector3(-0.5, -0.45, 0); // a long stroke: the camera turns less, the blossom stays
  const ndc = new Vector3(), sDes = new Vector3(), axR = new Vector3(), axU = new Vector3(), axF = new Vector3();
  const sFound = new Vector3(); let found = false;
  function resetGaze() { found = false; }
  // Pacing: the star is walked so the camera turns at an even rate (eased: it gathers
  // light, a steady sweep, a soft landing), seen from the watch point. Equal steps in
  // the world would crawl far away and whip past the tree.
  const easeQ = (tau) => { const c = Math.min(1, Math.max(0, tau)); return 0.4 * c + 0.6 * (0.5 - 0.5 * Math.cos(Math.PI * c)); };
  const NW = 96, angTab = new Float32Array(NW + 1);
  {
    const eye = new Vector3().addVectors(C0, Cw).multiplyScalar(0.5), a = new Vector3(), b = new Vector3();
    a.subVectors(flightPts[0], eye).normalize();
    for (let i = 1; i <= NW; i++) {
      b.lerpVectors(flightPts[0], IMPACT, i / NW).sub(eye).normalize();
      angTab[i] = angTab[i - 1] + Math.acos(Math.min(1, Math.max(-1, a.dot(b))));
      a.copy(b);
    }
  }
  const evenPan = (tau) => {
    const want = easeQ(tau) * angTab[NW];
    let lo = 0, hi = NW;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (angTab[m] < want) lo = m; else hi = m; }
    const span = angTab[hi] - angTab[lo] || 1;
    return (lo + (want - angTab[lo]) / span) / NW;
  };
  resetGaze();

  // The signal: from high on the left to just above NAJMA's centre (directions from
  // the celestial shell's centre). NAJMA's centre = the mean of its key stars.
  const centre = new Vector3();
  for (let i = 0; i < constellation.total; i++) centre.add(constellation.targetFor(i, tmp));
  centre.divideScalar(Math.max(1, constellation.total)).sub(mirrorAnchor.value).normalize();
  const sigTo = centre.clone().add(new Vector3(METEOR ? 0.02 : 0.01, METEOR ? 0.05 : 0.06, 0)).normalize();
  const sigFrom = centre.clone().add(METEOR ? new Vector3(-0.66, 0.22, 0.12) : new Vector3(-0.36, 0.08, 0.1)).normalize();
  const lightDir = new Vector3();
  const strike = METEOR && fx; // the meteor falls into the lake
  const impactDir = new Vector3(IMPACT.x, 1.5, IMPACT.z).normalize();
  let fell = false, impactT = -1;
  // The awakened lake as it stays (skip, reduced motion, the end of the opening).
  function settleLake() {
    if (!strike) return;
    wakeLake(IMPACT.x, IMPACT.z, 1);
    lakeWake.uWake.value.z = rippleUniforms.uClock.value - 60; // rings long settled
    lakeWake.uAwake.value = AWAKE;
    lakeWake.uGloom.value = 0;
    lakeGlow(GLOW_REST);
  }

  // Lanterns kindle in a path around the pond: east bank first (nearest the start),
  // then north, west and back toward the viewer.
  let cx = 0, cz = 0;
  for (const l of lanterns.list) { cx += l.x; cz += l.z; }
  cx /= Math.max(1, lanterns.list.length); cz /= Math.max(1, lanterns.list.length);
  const order = lanterns.list.map((l, i) => {
    let a = -Math.atan2(l.z - cz, l.x - cx); // 0 = east, growing toward the north (-z)
    if (a < -0.3) a += Math.PI * 2;
    return { i, a };
  }).sort((p, q) => p.a - q.a).map((o) => o.i);

  const speed = quality.tier === 'low' ? 1.1 : 1;
  const land = star.position.clone();
  let t = 0, done = false, revealed = false, signaled = false, drew = false, boat = false;
  let greeted = 0, gust1 = false, gust2 = false, passSound = false, gustPass = false;
  let rush = hurried ? (strike ? 4 : 2.6) : 1, timeScale = 1; // returning visitors: ~3 s
  let off = () => {};

  // --- overlay: only Sound / Website / Skip while it plays ---
  root.classList.add('awakening', 'starfall', 'between');
  const bar = el('div', 'aw-bar');
  const skipBtn = el('button', 'aw-skip', 'Skip intro');
  skipBtn.type = 'button';
  const site = el('a', 'aw-site', 'Website');
  site.href = websiteHref;
  site.setAttribute('aria-label', 'Open the conventional portfolio website');
  bar.append(...extra.filter(Boolean), site, skipBtn);
  root.append(bar);
  skipBtn.addEventListener('click', (e) => { e.stopPropagation(); finish(); });
  function hurry() { if (rush > 1) finish(); else rush = 3; }
  let tapped = false;
  function onTap(e) { if (!done && !revealed && !e.target.closest?.('button, a')) { if (hurried && !tapped) { tapped = true; finish(); } else hurry(); } }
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
  function settleWorld() {
    lotus.setOpen(1); lotus.setGlow(0.22);
    skyUniforms.uMoonReflect.value = 1;
    garden?.setGlow?.(1);
    fireflies.value = 1;
    setReveal(1);
    star.setVisible(1);
  }
  function placeEnd() {
    look.copy(lookEnd);
    camera.position.copy(camEnd);
    camera.lookAt(look.x + yawX, look.y, look.z);
  }

  // End state, at once (skip, reduced motion).
  function finish() {
    if (done) return;
    done = true;
    off();
    signal?.clear();
    if (fx) { fx.clear(); fx.driven = false; }
    flare(0);
    settleLake();
    star.position.copy(land);
    star.resetTrail();
    lanterns.endGreet();
    constellation.endPreview();
    journey?.endGlide();
    settleWorld();
    placeEnd();
    reveal();
    setTimeout(() => onDone?.(), 0); // after this event: a skip tap never becomes a glide
  }

  if (reducedMotion) { finish(); return { skip() {}, get playing() { return false; }, set timeScale(v) {} }; }

  // ACT 1 set-up: night established but not yet awake.
  lotus.setOpen(1); lotus.setGlow(0.12);
  star.position.copy(land);
  star.resetTrail();
  star.setVisible(0);
  constellation.hideHints();
  journey?.hideBoat?.();
  fireflies.value = 0;
  skyUniforms.uMoonReflect.value = 0.25;
  if (strike) {
    // the lake waits in the dark: no wake yet, darker water, no glow
    lakeWake.uWake.value.set(IMPACT.x, IMPACT.z, -1e4, 0);
    lakeWake.uAwake.value = AWAKE;
    lakeWake.uGloom.value = 1;
    lakeGlow(0);
    fx.driven = true;
  }
  garden?.setGlow?.(0.12);
  setReveal(0.62);
  camera.position.copy(P[0]);
  look.copy(L0);
  camera.lookAt(look);

  let last = performance.now();
  off = loop.add(() => {
    const now = performance.now();
    // Frames held back while new shaders compile (Firefox has no parallel compile:
    // seconds on a slow PC) must not advance the story, or it plays unseen.
    if (!isDrawing()) { last = now; return; }
    const dt = Math.min(0.25, (now - last) / 1000) * speed * timeScale * rush;
    last = now;
    t += dt;
    if (strike) {
      fx.update(dt);
      if (!fell && t >= T_FALL) {
        fell = true;
        fx.flight(flightPts, FALL, null, { ring: false, walk: evenPan });
      }
      if (fell && !passSound && fx.flightTime > 0.62) { passSound = true; sfx?.meteorPass?.(); }
      if (fell && !gustPass && fx.flightProgress > 0.6) { gustPass = true; gust?.(0.45); } // its wake stirs the blossom
      if (fx.flying) {
        // its light grows as it nears and sweeps the garden from where it is
        const near = fx.flightProgress;
        flare(0.12 + 0.6 * near * near, lightDir.copy(fx.head).normalize());
      } else if (impactT < 0 && fell && fx.sinceImpact >= 0) {
        impactT = t; // THE STRIKE: the lake wakes from this point
        wakeLake(IMPACT.x, IMPACT.z, 1);
        sfx?.impact?.();
        gust?.(0.5);
      }
      if (impactT >= 0) {
        const a = t - impactT;
        flare(0.5 * smooth(a / 0.15) * Math.exp(-a * 1.4), impactDir); // a soft bloom of light, not a burst
        lakeGlow(GLOW_REST + (0.75 - GLOW_REST) * Math.exp(-a * 0.7) * smooth(a / 0.3));
        lakeWake.uGloom.value = 1 - smooth(a / 2.8); // the lake wakes slowly
        lotus.setGlow(0.12 + 0.35 * Math.exp(-a * 0.8));
      }
    } else if (signal) {
      signal.update(dt, pixelRatio());
      if (METEOR) { const gl = signal.glow; flare(gl * 0.85, gl > 0 ? lightDir.copy(signal.head).normalize() : null); }
    }

    // ACT 1: petals across the lens
    if (!gust1 && t >= 0.25) { gust1 = true; gust?.(0.7); }
    // ACT 2: the signal
    if (!strike && signal && !signaled && t >= T_SIGNAL) {
      signaled = true;
      sfx?.signal?.();
      signal.play(sigFrom, sigTo, { kindle: KINDLE, travel: TRAVEL, style: 'signal' });
    }
    // ACT 3: the garden answers
    if (!drew && t >= T_NAJMA) { drew = true; constellation.preview(); sfx?.najma?.(); }
    while (greeted < order.length && t >= T_LANTERNS + greeted * LANTERN_GAP) lanterns.greet(order[greeted++]);
    if (!gust2 && t >= T_LANTERNS + 0.2) { gust2 = true; gust?.(1); }
    if (!boat && t >= T_BOAT) { boat = true; journey?.glideIn(); }
    skyUniforms.uMoonReflect.value = 0.25 + 0.75 * smooth((t - T_MOON) / 1.3);
    garden?.setGlow?.(0.12 + 0.88 * smooth((t - T_PAVILION) / 1.2));
    fireflies.value = smooth((t - T_FIREFLY) / 1.8);
    star.setVisible(smooth((t - T_STAR) / 0.8));
    setReveal(0.62 + 0.38 * smooth((t - T_LIFT) / 2.4));

    if (strike) directCamera(dt);
    else {
    // Camera: one continuous glide along the spline; the gaze eases from the pond
    // and the sky (where the signal plays) onto the hero framing as it rises.
    const u = easeInOut(t / T_END);
    const seg = u * 3, i = Math.min(2, Math.floor(seg)), f = seg - i;
    catmull(camPos, pts[i], pts[i + 1], pts[i + 2], pts[i + 3], f);
    camera.position.copy(camPos);
    gaze.lerpVectors(L0, L1, smooth(t / T_RISE));
    const g = smooth((t - T_RISE + 0.9) / (T_END - T_RISE + 0.6));
    look.lerpVectors(gaze, lookEnd, g);
    tmp.set(look.x + yawX * g, look.y, look.z);
    camera.lookAt(tmp);
    }

    // ACT 4: the title, then hand over
    if (t >= T_REVEAL - (rush > 1 ? 0.5 : 0)) reveal();
    if (t >= T_END) {
      done = true;
      off();
      flare(0);
      if (fx) fx.driven = false; // the lingering droplets finish on the loop
      settleLake();
      settleWorld();
      placeEnd();
      onDone?.();
    }
  });

  function directCamera(dt) {
    let follow = 0; // how much the pan with the star leads the gaze
    if (t < T_GLIDE0) {
      // the sakura shot: crane under the canopy, the gaze lifting from the blossom to
      // the sky above the crown where the star appears
      const u = easeInOut(t / T_GLIDE0);
      const seg = u * 2, k = Math.min(1, Math.floor(seg));
      catmull(camPos, sak[k], sak[k + 1], sak[k + 2], sak[k + 3], seg - k);
      aim.lerpVectors(LS0, flightPts[0], easeSine(u));
    } else if (t < T_RISE) {
      // the watch: beneath the tree, drifting toward the water, turning with the star
      const u = easeSine(Math.min(1, (t - T_GLIDE0) / (T_HIT - T_GLIDE0)));
      camPos.lerpVectors(C0, Cw, u);
      aim.copy(fell ? (fx.flying ? fx.head : IMPACT) : flightPts[0]);
      follow = fell ? 1 : 0;
    } else {
      // the rise: from beneath the tree, up and over the water into the final view
      const u = easeInOut(Math.min(1, (t - T_RISE) / (T_END - T_RISE))), v = 1 - u;
      camPos.set(0, 0, 0).addScaledVector(Cw, v * v).addScaledVector(Ck, 2 * u * v).addScaledVector(camEnd, u * u);
      aim.copy(IMPACT);
      follow = 1;
    }
    camera.position.copy(camPos);
    // into the final framing over the rise (look = the un-yawed target placeEnd expects)
    const g = t > T_RISE ? smooth((t - T_RISE) / (T_END - T_RISE)) : 0;
    const gl = t > T_RISE ? smooth((t - T_RISE) / ((T_END - T_RISE) * 0.6)) : 0; // the gaze levels early
    look.lerpVectors(aim, lookEnd, gl);
    tmp.set(look.x + yawX * g, look.y, look.z);
    camera.lookAt(tmp);
    const w = follow * (1 - gl);
    if (w > 0.001) {
      if (fx.flying) {
        sDes.lerpVectors(sStart, sEnd, easeQ(fx.flightTime));
        if (!found) { camera.updateMatrixWorld(); sFound.copy(fx.head).project(camera); found = true; } // where it first shows
        sDes.lerp(sFound, 1 - smooth(fx.flightTime / 0.3)); // eased onto its drift as it kindles
      } else sDes.copy(sEnd);
      const ty = Math.tan((camera.fov * Math.PI) / 360), tx = ty * camera.aspect;
      for (let it = 0; it < 3; it++) { // a few small steps: exact even for large offsets
        camera.updateMatrixWorld();
        ndc.copy(fx.flying ? fx.head : IMPACT).project(camera);
        axR.setFromMatrixColumn(camera.matrixWorld, 0);
        axU.setFromMatrixColumn(camera.matrixWorld, 1);
        axF.setFromMatrixColumn(camera.matrixWorld, 2).negate();
        tmp.copy(camPos).add(axF)
          .addScaledVector(axR, (ndc.x - sDes.x) * tx * w)
          .addScaledVector(axU, (ndc.y - sDes.y) * ty * w);
        camera.lookAt(tmp);
      }
    }
  }

  // seek(0): tests restart the timeline (?perf=1 exposes window.__aw).
  return {
    skip: finish, get playing() { return !done; }, set timeScale(v) { timeScale = v; },
    debug: { sigFrom, sigTo, centre, P, L0, L1, IMPACT, M_FROM, FLIGHT, T_HIT, T_END, get impactT() { return impactT; }, get t() { return t; } },
    seek(v) {
      t = v; greeted = 0; flare(0); signaled = drew = boat = gust1 = gust2 = fell = passSound = gustPass = false; impactT = -1; resetGaze();
      signal?.clear(); fx?.clear(); lanterns.endGreet(); constellation.hideHints(); journey?.hideBoat?.();
      if (strike) { lakeWake.uWake.value.w = 0; lakeWake.uGloom.value = 1; lakeGlow(0); }
    },
  };
}
