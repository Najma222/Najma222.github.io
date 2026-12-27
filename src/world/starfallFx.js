// The opening's falling star and its gentle splash (a soft flash, a low crown of
// droplets, small ripples; the rings of light are drawn by the water shader itself,
// water.js wakeLake). One Points object (sizes in metres, written on the CPU while
// something is alive) plus its mirror image on the water. Idle = nothing drawn.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3,
} from 'three';
import { spawnRipple } from './water.js';

const TRAIL = 140, SPARKS = 110, DROPS = 90, FLASH = 3;
const N = TRAIL + SPARKS + DROPS + FLASH;

const VERT = /* glsl */ `
attribute vec4 aColor; // rgb (HDR) + alpha
attribute float aSize; // metres
uniform float uScale;  // pixels per metre at distance 1
varying vec4 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.1), 0.0, 180.0);
  vColor = aColor;
}`;
const FRAG = /* glsl */ `
varying vec4 vColor;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float d = dot(c, c);
  if (d > 1.0) discard;
  float a = exp(-d * 4.0) * vColor.a;
  gl_FragColor = vec4(vColor.rgb * a, a);
}`;
// The same points mirrored in the pond: each one is drawn where the view ray to its
// mirror image (y -> -y) crosses the water, at the water's depth, so banks and
// anything in front hide it exactly as they would a real reflection.
const MIRROR_VERT = /* glsl */ `
attribute vec4 aColor;
attribute float aSize;
uniform float uScale;
varying vec4 vColor;
void main() {
  vec3 m = vec3(position.x, -position.y, position.z);
  vec3 dir = m - cameraPosition;
  float t = (0.02 - cameraPosition.y) / min(dir.y, -1e-4);
  vec3 q = cameraPosition + dir * t;
  vec4 mv = viewMatrix * vec4(q, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale / max(length(dir), 0.1), 0.0, 120.0);
  // the water is dark and rippled: a dimmer, slightly cooler image
  vColor = vec4(aColor.rgb * vec3(0.8, 0.88, 1.0), aColor.a * 0.42 * step(0.05, position.y));
}`;
export function createStarfallFx(scene, { camera, renderer }) {
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 4), size = new Float32Array(N);
  const geo = new BufferGeometry();
  const posA = new BufferAttribute(pos, 3), colA = new BufferAttribute(col, 4), sizeA = new BufferAttribute(size, 1);
  geo.setAttribute('position', posA);
  geo.setAttribute('aColor', colA);
  geo.setAttribute('aSize', sizeA);
  const uniforms = { uScale: { value: 600 } };
  const mat = new ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, blending: AdditiveBlending,
  });
  const points = new Points(geo, mat);
  const points_ = points;
  points.frustumCulled = false;
  points.visible = false;
  points.renderOrder = 5;
  scene.add(points);
  const mirrorMat = new ShaderMaterial({
    uniforms, vertexShader: MIRROR_VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, blending: AdditiveBlending,
  });
  const mirror = new Points(geo, mirrorMat);
  mirror.frustumCulled = false;
  mirror.renderOrder = 5;
  points.add(mirror); // shown / hidden with the points

  // --- state ---
  const sparks = Array.from({ length: SPARKS }, () => ({ p: new Vector3(), v: new Vector3(), age: 0, life: 1, gold: true, on: false, big: false }));
  const drops = Array.from({ length: DROPS }, () => ({ p: new Vector3(), v: new Vector3(), age: -1, life: 1 }));
  const met = { e: new Vector3(), onImpact: null }; // where it lands, and a callback
  let impact = -1; // s since the meteor hit the water
  const tmp = new Vector3(), head = new Vector3(), prevHead = new Vector3();
  let shed = 0, nextSpark = 0, shedAcc = 0;
  // a fragment: a short-lived spark thrown from `at` (falls a little, fades)
  function fragment(at, vx, vy, vz, life, gold, sz = 0.9) {
    const s = sparks[nextSpark];
    nextSpark = (nextSpark + 1) % SPARKS;
    s.p.copy(at); s.v.set(vx, vy, vz);
    s.age = 0; s.life = life; s.gold = gold; s.on = true; s.big = true; s.sz = sz;
  }

  // --- the cinematic flight (the garden opening): one centripetal Catmull-Rom spline
  // through world points, walked by arc length, so the head moves continuously and
  // the tail lies exactly on the path behind it (no jumps, no snapping).
  const MAXC = 8, SAMP = 256;
  const ctrl = Array.from({ length: MAXC + 2 }, () => new Vector3());
  const arc = new Float32Array(SAMP + 1);
  const fl = { on: false, n: 0, len: 0, dur: 6, t: 0, ease: 0.3, tau: 0, p: 0 };
  // Speed over the flight's time: a slow start while it gathers light, a peak about a
  // third of the way, then a long slow-out so the final approach is never rushed:
  // v(tau) = ease + (1 - ease) * tau * (1 - tau)^1.8 / max, integrated once per flight.
  const PROF = 96;
  const prof = new Float32Array(PROF + 1);
  function buildProfile(e) {
    const peak = (1 / 2.8) * Math.pow(1 - 1 / 2.8, 1.8);
    prof[0] = 0;
    for (let i = 1; i <= PROF; i++) {
      const tau = (i - 0.5) / PROF;
      prof[i] = prof[i - 1] + e + (1 - e) * (tau * Math.pow(1 - tau, 1.8)) / peak;
    }
    const total = prof[PROF];
    for (let i = 1; i <= PROF; i++) prof[i] /= total;
  }
  function profileAt(tau) {
    const x = Math.min(1, Math.max(0, tau)) * PROF, i = Math.min(PROF - 1, Math.floor(x));
    return prof[i] + (prof[i + 1] - prof[i]) * (x - i);
  }
  function crAxis(p0, p1, p2, p3, f, k, a01, a12, a23) {
    // tangents of the centripetal spline (Barry-Goldman form, alpha = 0.5)
    const m1 = (p2[k] - p1[k]) + a12 * ((p1[k] - p0[k]) / a01 - (p2[k] - p0[k]) / (a01 + a12));
    const m2 = (p2[k] - p1[k]) + a12 * ((p3[k] - p2[k]) / a23 - (p3[k] - p1[k]) / (a12 + a23));
    const f2 = f * f, f3 = f2 * f;
    return (2 * f3 - 3 * f2 + 1) * p1[k] + (f3 - 2 * f2 + f) * m1 + (-2 * f3 + 3 * f2) * p2[k] + (f3 - f2) * m2;
  }
  function splineAt(u, out) {
    const sg = Math.min(fl.n - 1 - 1e-6, Math.max(0, u * (fl.n - 1)));
    const i = Math.floor(sg), f = sg - i;
    const p0 = ctrl[i], p1 = ctrl[i + 1], p2 = ctrl[i + 2], p3 = ctrl[i + 3];
    const a01 = Math.max(1e-3, Math.sqrt(p0.distanceTo(p1))), a12 = Math.max(1e-3, Math.sqrt(p1.distanceTo(p2))), a23 = Math.max(1e-3, Math.sqrt(p2.distanceTo(p3)));
    return out.set(crAxis(p0, p1, p2, p3, f, 'x', a01, a12, a23), crAxis(p0, p1, p2, p3, f, 'y', a01, a12, a23), crAxis(p0, p1, p2, p3, f, 'z', a01, a12, a23));
  }
  function atDist(d, out) {
    d = Math.min(fl.len, Math.max(0, d));
    let lo = 0, hi = SAMP;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (arc[mid] <= d) lo = mid; else hi = mid; }
    const span = arc[hi] - arc[lo];
    const f = span > 0 ? (d - arc[lo]) / span : 0;
    return splineAt((lo + f) / SAMP, out);
  }

  function splash() {
    impact = 0;
    const e = met.e;
    for (const d of drops) {
      const a = Math.random() * Math.PI * 2, r = Math.random();
      d.p.set(e.x + Math.cos(a) * r * 0.4, 0.05, e.z + Math.sin(a) * r * 0.4);
      const up = 1.4 + Math.random() * 1.6, out = 0.3 + Math.random() * 0.7; // a low soft crown
      d.v.set(Math.cos(a) * out, up * (1 - r * 0.4), Math.sin(a) * out);
      d.age = 0;
      d.life = 1.5 + Math.random() * 1.0;
    }
    // a few glowing fragments thrown up and out, fading as they fall
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2, o = 0.8 + Math.random() * 1.8;
      tmp.set(e.x, 0.4, e.z);
      fragment(tmp, Math.cos(a) * o, 1.5 + Math.random() * 2.5, Math.sin(a) * o, 1.6 + Math.random() * 1.2, Math.random() < 0.6);
    }
    // small ripples
    spawnRipple(e.x, e.z, 0.96);
    setTimeout(() => spawnRipple(e.x + 0.4, e.z - 0.3, 0.72), 380);
    setTimeout(() => spawnRipple(e.x - 0.3, e.z + 0.2, 0.54), 820);
    met.onImpact?.();
  }

  const alive = () => fl.on || impact >= 0 || sparks.some((s) => s.on) || drops.some((d) => d.age >= 0);

  return {
    // Where the meteor's head is now (valid while `flying`).
    get head() { return head; },
    get flying() { return fl.on; },
    get impactPoint() { return met.e; },
    get sinceImpact() { return impact; },
    // The garden opening's flight: through `points` (world, the last one ON the water),
    // `dur` seconds. Speed: slow while it gathers light far away, fastest about a third
    // of the way, then a long slow-out on the final descent (an eased walk of the arc
    // length; the impact comes at a small but real speed).
    // { walk(tau) -> 0..1 }: an own time -> arc-fraction mapping (e.g. even on screen).
    flight(points, dur, onImpact, { ease = 0.65, walk = null } = {}) {
      const n = Math.min(MAXC, points.length);
      for (let i = 0; i < n; i++) ctrl[i + 1].copy(points[i]);
      ctrl[0].copy(ctrl[1]).multiplyScalar(2).sub(ctrl[2]);           // phantom ends
      ctrl[n + 1].copy(ctrl[n]).multiplyScalar(2).sub(ctrl[n - 1]);
      fl.n = n; fl.dur = dur; fl.t = 0; fl.ease = ease; fl.tau = 0; fl.p = 0; fl.on = true;
      buildProfile(ease);
      fl.walk = walk;
      arc[0] = 0; splineAt(0, prevHead);
      for (let i = 1; i <= SAMP; i++) { splineAt(i / SAMP, tmp); arc[i] = arc[i - 1] + tmp.distanceTo(prevHead); prevHead.copy(tmp); }
      fl.len = arc[SAMP];
      met.e.copy(ctrl[n]); met.onImpact = onImpact;
      shedAcc = 0;
      head.copy(ctrl[1]); prevHead.copy(head);
      points_.visible = true;
    },
    // 0..1 through the flight's time, and along its length
    get flightTime() { return fl.on ? fl.tau : (impact >= 0 ? 1 : 0); },
    get flightProgress() { return fl.on ? fl.p : (impact >= 0 ? 1 : 0); },
    get busy() { return alive(); },
    // Skip: stop everything at once.
    clear() {
      impact = -1; fl.on = false;
      for (const s of sparks) s.on = false;
      for (const d of drops) d.age = -1;
      points.visible = false;
    },
    // While the opening plays it drives these effects on its own clock (so the meteor
    // stays in step with it however frames fall); the loop's update is then skipped.
    driven: false,
    tick(dt) { if (!this.driven) this.update(dt); },
    update(dt) {
      if (!points.visible) return;
      uniforms.uScale.value = (renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360)));
      let k = 0;
      // meteor trail: the head and a fading tail behind it along the path
      if (fl.on) {
        fl.t += dt;
        const tau = Math.min(1, fl.t / fl.dur);
        const p = fl.walk ? fl.walk(tau) : profileAt(tau); // the eased walk along the arc (see buildProfile)
        fl.tau = tau; fl.p = p;
        const sHead = p * fl.len;
        const ramp = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
        const bright = 0.18 + 0.82 * ramp(tau / 0.2);  // it gathers its light
        // a tail in metres along the path: grows as it gets going, shorter as it nears
        // long while it is far and flying toward the viewer (foreshortened), short near: no curl on the close turn
        let tail = (2.5 + 25 * ramp(tau / 0.25)) * (1 - 0.8 * ramp((tau - 0.5) / 0.4));
        // seen side-on (not foreshortened) it would stretch into a dotted line: keep it
        // to ~10 degrees of sky
        atDist(sHead, tmp);
        tail = Math.min(tail, 0.17 * tmp.distanceTo(camera.position));
        for (let i = 0; i < TRAIL; i++, k++) {
          const f = i / (TRAIL - 1);
          const d = sHead - f * tail;
          atDist(d, tmp);
          pos[k * 3] = tmp.x; pos[k * 3 + 1] = tmp.y; pos[k * 3 + 2] = tmp.z;
          const hd = i === 0 ? 1 : 0;
          if (hd) { prevHead.copy(head); head.copy(tmp); }
          const a = (Math.pow(1 - f, 1.3) * (d > 0 ? 0.8 : 0) + hd * 0.45) * bright;
          col[k * 4] = (2.4 - f * 1.0) + hd * 2.4; col[k * 4 + 1] = (2.2 - f * 0.6) + hd * 2.0; col[k * 4 + 2] = (1.9 + f * 0.3) + hd * 1.6; col[k * 4 + 3] = a;
          const cd = tmp.distanceTo(camera.position);
          size[k] = cd * (hd ? 0.026 * (0.55 + 0.45 * bright) : 0.02 * Math.pow(1 - f, 0.8) + 0.0025);
        }
        // a few sparks shed from the head, drifting behind it
        shedAcc += dt * 22 * bright; // fine sparks: seen side-on, big ones read as a row of dots
        while (shedAcc >= 1 && tau < 0.97) {
          shedAcc -= 1;
          const iv = 1 / Math.max(dt, 1e-3);
          fragment(head, (head.x - prevHead.x) * iv * 0.1 + (Math.random() - 0.5) * 2.2, (head.y - prevHead.y) * iv * 0.1 + (Math.random() - 0.5) * 1.6,
            (head.z - prevHead.z) * iv * 0.1 + (Math.random() - 0.5) * 2.2, 0.35 + Math.random() * 0.45, Math.random() < 0.45, 0.32);
        }
        if (tau >= 1) { fl.on = false; splash(); }
      } else {
        for (let i = 0; i < TRAIL; i++, k++) { col[k * 4 + 3] = 0; size[k] = 0; }
      }
      for (const s of sparks) {
        if (s.on) { s.age += dt; if (s.age >= s.life) s.on = false; }
        const live = s.on && s.age >= 0;
        if (live) {
          s.v.y -= dt * 0.15;
          s.v.multiplyScalar(1 - dt * 0.6);
          s.p.addScaledVector(s.v, dt);
          s.p.x += Math.sin(s.age * 3 + s.life * 7) * dt * 0.1;
        }
        const x = live ? s.age / s.life : 1;
        const a = live ? Math.sin(Math.PI * Math.min(1, x * 1.4)) * (1 - x) * 1.6 : 0;
        pos[k * 3] = s.p.x; pos[k * 3 + 1] = s.p.y; pos[k * 3 + 2] = s.p.z;
        if (s.gold) { col[k * 4] = 2.4; col[k * 4 + 1] = 1.6; col[k * 4 + 2] = 0.7; } else { col[k * 4] = 0.7; col[k * 4 + 1] = 2.0; col[k * 4 + 2] = 2.3; }
        col[k * 4 + 3] = a * (0.7 + 0.3 * Math.sin(s.age * 20 + s.life * 13));
        size[k] = s.big ? s.sz * (1 - x * 0.6) : 0.07;
        if (s.big && live) { s.v.y -= dt * 3.5; }
        k++;
      }
      for (const d of drops) {
        const live = d.age >= 0 && d.age < d.life;
        if (live) {
          d.age += dt;
          d.v.y -= dt * 9.8;
          d.p.addScaledVector(d.v, dt);
          if (d.p.y < 0) { d.p.y = 0; d.v.set(0, 0, 0); }
          if (d.age >= d.life) d.age = -1;
        }
        const x = live ? d.age / d.life : 1;
        pos[k * 3] = d.p.x; pos[k * 3 + 1] = d.p.y; pos[k * 3 + 2] = d.p.z;
        col[k * 4] = 1.3; col[k * 4 + 1] = 1.5; col[k * 4 + 2] = 1.9; col[k * 4 + 3] = live ? (1 - x) * 0.5 : 0;
        size[k] = 0.5;
        k++;
      }
      // flash: a bright bloom where it hit, and a soft glow that lingers
      if (impact >= 0) {
        impact += dt;
        const fl = Math.min(1, impact / 0.12) * Math.exp(-impact * 1.8), glow = Math.exp(-impact * 0.55); // blooms in softly
        const e = met.e;
        pos[k * 3] = e.x; pos[k * 3 + 1] = 0.9; pos[k * 3 + 2] = e.z;
        const g = 0.38; // restrained: the water itself carries the light
        col[k * 4] = 2.4 * g; col[k * 4 + 1] = 2.3 * g; col[k * 4 + 2] = 2.1 * g; col[k * 4 + 3] = fl;
        size[k] = 3.5; k++;
        pos[k * 3] = e.x; pos[k * 3 + 1] = 0.3; pos[k * 3 + 2] = e.z;
        col[k * 4] = 0.6; col[k * 4 + 1] = 0.9; col[k * 4 + 2] = 1.3; col[k * 4 + 3] = glow * 0.5;
        size[k] = 6; k++;
        // a column of light standing up from the water for a moment
        pos[k * 3] = e.x; pos[k * 3 + 1] = 3.5; pos[k * 3 + 2] = e.z;
        col[k * 4] = 1.6; col[k * 4 + 1] = 1.9; col[k * 4 + 2] = 2.4; col[k * 4 + 3] = Math.exp(-impact * 2.0) * 0.3;
        size[k] = 3; k++;
        if (impact > 6) impact = -1;
      } else {
        for (let i = 0; i < FLASH; i++, k++) { col[k * 4 + 3] = 0; size[k] = 0; }
      }
      posA.needsUpdate = true; colA.needsUpdate = true; sizeA.needsUpdate = true;
      if (!alive()) points.visible = false;
    },
    dispose() {
      scene.remove(points);
      geo.dispose(); mat.dispose(); mirrorMat.dispose();
    },
  };
}
