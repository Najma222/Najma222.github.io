// "The Garden Between Stars": the default opening, played in the real garden the
// moment it is drawn (~15.3 s). The garden is the star of it; one rare celestial event,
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
//   ACT 3  9.7 s  THE GARDEN AWAKENS (after the lit lake breathes): NAJMA draws itself (and its reflection), the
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
import { skyUniforms } from '../world/sky.js';
import { lakeWake, wakeLake, rippleUniforms } from '../world/water.js';
import { el } from './dom.js';

const Q = new URLSearchParams(location.search);
const vec = (v, d) => { const a = (v || '').split(',').map(Number); return a.length === 3 && a.every(Number.isFinite) ? new Vector3(...a) : d; };
// THE FALLING STAR (owner's sketch, 2026-12-27: a red line drawn on the final garden
// view, from high in the upper right above the east-bank cherry, straight down to a
// red point on the near water). Measured from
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
// owner 2026-12-28: the blossom held ~1 s longer, slower turns (gaze, lock-on, rise)
const T_GLIDE0 = 2.4;
const T_FALL = 2.2, FALL = 7.5; // lands at ~9.7 s (owner 2026-12-29: 1.5x slower, it lingers in the blossom)
const T_HIT = T_FALL + FALL;
// after the strike the lit lake breathes ~0.8 s before the garden answers
const T_NAJMA = T_HIT + 1.0, T_LANTERNS = T_HIT + 1.1, LANTERN_GAP = 0.22;
const T_MOON = T_HIT + 0.7, T_PAVILION = T_HIT + 0.8, T_BOAT = T_HIT + 1.6;
const T_RISE = T_HIT + 1.0; // the splash watched from beneath the tree
const T_REVEAL = T_HIT + 4.3, T_END = T_HIT + 5.6; // the rise into the final view
const T_FIREFLY = T_HIT + 0.7, T_STAR = T_HIT + 1.8, T_LIFT = T_HIT - 0.3;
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
  root, loop, camera, star, look, lotus, fx, lanterns, constellation, journey, fireflies,
  garden, setReveal, gust, sfx, websiteHref, extra = [], isDrawing = () => true,
  flare = () => {}, lakeGlow = () => {}, hurried = false, onReveal, onDone,
}) {
  const camEnd = camera.position.clone();
  const lookEnd = look.clone();
  const yawX = Math.tan(framing(camera.aspect).yaw) * (camEnd.z - lookEnd.z);
  const portrait = camera.aspect < 0.85;

  // The gaze toward the pond, the pavilion and the moon from under the cherry.
  const L0 = new Vector3(15, 10, -42);
  const camPos = new Vector3(), tmp = new Vector3();

  // THE DIRECTED CAMERA (falling star), watched from beneath the hero cherry.
  // the watch point: deep under the canopy (its limbs overhead as the camera turns
  // west with the star), drifting a little toward the water
  // Phase 1 (2026-12-28): the whole path stays 5+ m outside the crown (below its
  // south edge), so the blossom frames the top and sides and never dissolves.
  const C0 = portrait ? new Vector3(20.6, 1.35, -2.6) : new Vector3(20.3, 1.35, -1.9);
  const Cw = portrait ? new Vector3(19.4, 1.35, -0.6) : new Vector3(19.0, 1.35, 0.1);
  const Ck = new Vector3().addVectors(Cw, camEnd).multiplyScalar(0.5).add(new Vector3(2.5, 3.0, 0)); // the rise bows up
  // the sakura shot: from under the canopy (close to the trunk, looking up into the
  // blossom) a short crane to C0, the gaze lifting to where the star appears
  const S0 = portrait ? new Vector3(22.0, 1.3, -3.6) : new Vector3(21.8, 1.3, -3.0);
  const Smid = portrait ? new Vector3(21.3, 1.3, -3.1) : new Vector3(21.1, 1.3, -2.5);
  // ONE continuous glide S0 -> Smid -> C0 -> Cw over the sakura shot and the watch
  // (owner 2026-12-29: the camera stopped at C0 and set off again, a visible
  // stop-and-go). Sampled once by arc length, so the speed only follows the easing.
  const glidePts = [new Vector3().subVectors(S0, Smid).add(S0), S0, Smid, C0, Cw, new Vector3().subVectors(Cw, C0).add(Cw)];
  const GLIDE_N = 240;
  const glide = [], glideLen = [0];
  {
    const raw = [];
    for (let i = 0; i <= GLIDE_N; i++) {
      const f = (i / GLIDE_N) * 3, k = Math.min(2, Math.floor(f));
      raw.push(catmull(new Vector3(), glidePts[k], glidePts[k + 1], glidePts[k + 2], glidePts[k + 3], f - k));
      if (i) glideLen.push(glideLen[i - 1] + raw[i].distanceTo(raw[i - 1]));
    }
    const total = glideLen[GLIDE_N];
    for (let j = 0, i = 0; j <= GLIDE_N; j++) {     // resample at even arc length
      const want = (j / GLIDE_N) * total;
      while (i < GLIDE_N - 1 && glideLen[i + 1] < want) i++;
      const seg = glideLen[i + 1] - glideLen[i] || 1;
      glide.push(new Vector3().lerpVectors(raw[i], raw[i + 1], Math.min(1, (want - glideLen[i]) / seg)));
    }
  }
  const glideAt = (out, u) => {                        // u 0..1 along the glide (no allocation)
    const f = Math.min(1, Math.max(0, u)) * GLIDE_N, i = Math.min(GLIDE_N - 1, Math.floor(f));
    return out.lerpVectors(glide[i], glide[i + 1], f - i);
  };
  const LS0 = new Vector3(17.5, 11.5, -17); // up into the limbs reaching over the water
  const flightPts = portrait ? FLIGHT_PORTRAIT : FLIGHT;
  const aim = new Vector3(), dirA = new Vector3(), dirB = new Vector3();
  const sndV = new Vector3(); // the star on screen, for the sound's pan
  // THE PAN WITH THE STAR: the camera turns to follow it, while the star itself drifts
  // gently across the frame (high right -> low left of centre), so the sky, the
  // blossom and the lake move past: following, never pinned to the centre.
  const sStart = new Vector3(0, -0.04, 0); // NDC: just below the centre of the gaze (the blossom across the top), drifting down-left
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

  const lightDir = new Vector3();
  const impactDir = new Vector3(IMPACT.x, 1.5, IMPACT.z).normalize();
  let fell = false, impactT = -1;
  // The awakened lake as it stays (skip, reduced motion, the end of the opening).
  function settleLake() {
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
  let t = 0, done = false, revealed = false, drew = false, boat = false;
  let greeted = 0, gust1 = false, gust2 = false, gustPass = false;
  let rush = hurried ? 4 : 1, timeScale = 1; // returning visitors: ~3 s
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
    // the sound switch stays on the title screen (sound is on by default: the
    // visitor must be able to mute it before entering); the rest of the bar goes
    for (const x of extra) if (x) { x.classList.add('aw-keep'); root.append(x); }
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
    sfx?.starVoice?.(-1); // a skip mid-fall silences the star at once
    fx.clear(); fx.driven = false;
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
  // the lake waits in the dark: no wake yet, darker water, no glow
  lakeWake.uWake.value.set(IMPACT.x, IMPACT.z, -1e4, 0);
  lakeWake.uAwake.value = AWAKE;
  lakeWake.uGloom.value = 1;
  lakeGlow(0);
  fx.driven = true;
  garden?.setGlow?.(0.12);
  setReveal(0.62);
  camera.position.copy(S0);
  look.copy(LS0);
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
    {
      fx.update(dt);
      if (!fell && t >= T_FALL) {
        fell = true;
        fx.flight(flightPts, FALL, null, { ring: false, walk: evenPan });
      }
      if (fell && !gustPass && fx.flightProgress > 0.6) { gustPass = true; gust?.(0.45); } // its wake stirs the blossom
      if (fx.flying) {
        // its sound: a live rush that follows it across the speakers, and glints
        const sp = Math.max(-1, Math.min(1, sndV.copy(fx.head).project(camera).x));
        sfx?.starVoice?.(fx.flightTime, sp);
        if (Math.random() < dt * 2.2) sfx?.twinkle?.(sp);
        // its light grows as it nears and sweeps the garden from where it is
        const near = fx.flightProgress;
        flare(0.12 + 0.6 * near * near, lightDir.copy(fx.head).normalize());
      } else if (impactT < 0 && fell && fx.sinceImpact >= 0) {
        impactT = t; // THE STRIKE: the lake wakes from this point
        wakeLake(IMPACT.x, IMPACT.z, 1);
        sfx?.splash?.(Math.max(-1, Math.min(1, sndV.copy(IMPACT).project(camera).x)));
        gust?.(0.5);
      }
      if (impactT >= 0) {
        const a = t - impactT;
        flare(0.5 * smooth(a / 0.15) * Math.exp(-a * 1.4), impactDir); // a soft bloom of light, not a burst
        lakeGlow(GLOW_REST + (0.75 - GLOW_REST) * Math.exp(-a * 0.7) * smooth(a / 0.3));
        lakeWake.uGloom.value = 1 - smooth(a / 2.8); // the lake wakes slowly
        lotus.setGlow(0.12 + 0.35 * Math.exp(-a * 0.8));
      }
    }

    // ACT 1: petals across the lens
    if (!gust1 && t >= 0.25) { gust1 = true; gust?.(0.7); }
    // ACT 3: the garden answers
    if (!drew && t >= T_NAJMA) { drew = true; constellation.preview(); sfx?.najma?.(); }
    while (greeted < order.length && t >= T_LANTERNS + greeted * LANTERN_GAP) { sfx?.kindle?.(greeted); lanterns.greet(order[greeted++]); }
    if (!gust2 && t >= T_LANTERNS + 0.2) { gust2 = true; gust?.(1); }
    if (!boat && t >= T_BOAT) { boat = true; journey?.glideIn(); sfx?.boatGlide?.(); }
    skyUniforms.uMoonReflect.value = 0.25 + 0.75 * smooth((t - T_MOON) / 1.3);
    garden?.setGlow?.(0.12 + 0.88 * smooth((t - T_PAVILION) / 1.2));
    fireflies.value = smooth((t - T_FIREFLY) / 1.8);
    star.setVisible(smooth((t - T_STAR) / 0.8));
    setReveal(0.62 + 0.38 * smooth((t - T_LIFT) / 2.4));

    directCamera(dt);

    // ACT 4: the title, then hand over
    if (t >= T_REVEAL - (rush > 1 ? 0.5 : 0)) reveal();
    if (t >= T_END) {
      done = true;
      off();
      flare(0);
      fx.driven = false; // the lingering droplets finish on the loop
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
      glideAt(camPos, easeSine(t / T_HIT));
      // the gaze rests on the blossom first, then lifts slowly to the sky
      // (gentle sine ease, ~35 deg/s at most; toward the star itself once it falls, so
      // the hand-over to the watch is seamless)
      // Blend DIRECTIONS (not points: the blossom is near, the sky far, and a point
      // lerp would swing the view fastest at the start).
      const kg = easeSine((t - 0.5) / (T_GLIDE0 - 0.5));
      dirA.subVectors(LS0, camPos).normalize();
      dirB.subVectors(fell && fx.flying ? fx.head : flightPts[0], camPos).normalize();
      aim.copy(camPos).addScaledVector(dirA.lerp(dirB, kg).normalize(), 40);
    } else if (t < T_RISE) {
      // the watch: beneath the tree, drifting toward the water, turning with the star
      glideAt(camPos, easeSine(t / T_HIT)); // the same glide, continuing (holds at Cw after the strike)
      aim.copy(fell ? (fx.flying ? fx.head : IMPACT) : flightPts[0]);
      follow = fell ? smooth((t - T_FALL) / 1.2) : 0; // eases onto the star, no snap
    } else {
      // the rise: from beneath the tree, up and over the water into the final view
      const u = smooth((t - T_RISE) / (T_END - T_RISE)), v = 1 - u; // softer than a cubic ease
      camPos.set(0, 0, 0).addScaledVector(Cw, v * v).addScaledVector(Ck, 2 * u * v).addScaledVector(camEnd, u * u);
      aim.copy(IMPACT);
      follow = 1;
    }
    camera.position.copy(camPos);
    // into the final framing over the rise (look = the un-yawed target placeEnd expects)
    const g = t > T_RISE ? smooth((t - T_RISE) / (T_END - T_RISE)) : 0;
    const gl = t > T_RISE ? smooth((t - T_RISE) / ((T_END - T_RISE) * 0.95)) : 0; // the gaze levels over the whole rise
    // blend directions (and distances), so the gaze turns evenly; gl = 1 is exactly lookEnd
    if (gl > 0) {
      const da = dirA.subVectors(aim, camPos).length(), db = dirB.subVectors(lookEnd, camPos).length();
      dirA.divideScalar(da || 1).lerp(dirB.divideScalar(db || 1), gl).normalize();
      look.copy(camPos).addScaledVector(dirA, da + (db - da) * gl);
    } else look.copy(aim);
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
    debug: { L0, IMPACT, M_FROM, FLIGHT, T_HIT, T_END, get impactT() { return impactT; }, get t() { return t; } },
    seek(v) {
      t = v; greeted = 0; flare(0); drew = boat = gust1 = gust2 = fell = gustPass = false; impactT = -1; resetGaze();
      fx.clear(); lanterns.endGreet(); constellation.hideHints(); journey?.hideBoat?.();
      lakeWake.uWake.value.w = 0; lakeWake.uGloom.value = 1; lakeGlow(0);
    },
  };
}
