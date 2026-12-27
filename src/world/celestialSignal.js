// Celestial events of the opening (ui/gardenIntro.js), on the world-fixed celestial
// shell (sky.js CELESTIAL_R around mirrorAnchor) like the moon and NAJMA, each with a
// true mirror image on the pond (sky.js MIRROR_GLSL):
//   meteor (default): a bright meteor streaks across the sky above the garden: a
//     white-hot head, a long warm-white tail cooling to starlight blue, sparks shed
//     behind it, and a trail of star dust that lingers and sinks after it has passed.
//     It burns out just above NAJMA and scatters into motes that settle into the
//     constellation (no impact, no crash, no flash). Its look comes from the earlier
//     Starfall meteor (world/starfallFx.js: core, cooling tail, shed fragments).
//   signal: the quieter variant (a star kindles with a four-ray glint, draws a fine
//     trail and scatters).
// One Points geometry, two draw calls (sky + reflection), updated in place: no
// allocation per frame.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Group, Points, ShaderMaterial, Vector3 } from 'three';
import { MIRROR_GLSL, mirrorAnchor, mirrorTime, CELESTIAL_R } from './sky.js';

const TRAIL = 280;  // fixed samples along the arc (the tail + the lingering dust)
const SPARKS = 70;  // shed sparks
const DUST = 90;    // motes scattered where it burns out
const N = 1 + TRAIL + SPARKS + DUST;
const S0 = 1 + TRAIL, D0 = S0 + SPARKS;

const VERT = /* glsl */ `
${MIRROR_GLSL}
attribute float aSize;
attribute float aAlpha;
attribute float aKind;     // 0 dust (cool), 0.5 tail / sparks (warm), 1 the head
uniform float uPixelRatio;
varying float vAlpha;
varying float vKind;
void main() {
  vAlpha = aAlpha;
  vKind = aKind;
  vec3 p = position;       // relative to the shell centre (mirrorAnchor)
  #ifdef MIRROR
    float far;
    vec3 w = mirrorOnWater(p, far);
    vAlpha *= (1.0 - smoothstep(55.0, 90.0, far)) * 0.6 * mirrorShimmer(w);
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  #else
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  #endif
  gl_PointSize = aSize * uPixelRatio;
}
`;

const FRAG = /* glsl */ `
uniform float uGlint;      // 1 = the signal's four-ray glint on the head
varying float vAlpha;
varying float vKind;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q);
  float core = smoothstep(0.5, 0.0, d);
  float a = core * core;
  vec3 c = mix(vec3(0.72, 0.86, 1.0), vec3(1.0, 0.9, 0.74), smoothstep(0.0, 0.5, vKind));
  float hdr = 1.0;
  if (vKind > 0.75) {
    // the head: a white-hot core in a soft halo (+ four fine rays for the signal)
    float rays = exp(-abs(q.x) * 60.0) * smoothstep(0.5, 0.0, abs(q.y))
               + exp(-abs(q.y) * 60.0) * smoothstep(0.5, 0.0, abs(q.x));
    a = smoothstep(0.14, 0.0, d) + core * 0.45 + rays * 0.8 * uGlint;
    c = vec3(1.0, 0.97, 0.9);
    hdr = 2.8;             // blooms on high / medium
  }
  a *= vAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(c * hdr, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createCelestialSignal(scene) {
  const pos = new Float32Array(N * 3);
  const size = new Float32Array(N);
  const alpha = new Float32Array(N);
  const kind = new Float32Array(N);
  const geo = new BufferGeometry();
  const posAttr = new BufferAttribute(pos, 3);
  const sizeAttr = new BufferAttribute(size, 1);
  const alphaAttr = new BufferAttribute(alpha, 1);
  const kindAttr = new BufferAttribute(kind, 1);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aSize', sizeAttr);
  geo.setAttribute('aAlpha', alphaAttr);
  geo.setAttribute('aKind', kindAttr);
  const uniforms = {
    uPixelRatio: { value: 1 }, uGlint: { value: 0 },
    uMirrorAnchor: mirrorAnchor, uMirrorTime: mirrorTime,
  };
  const mk = (mirror) => new ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    defines: mirror ? { MIRROR: '' } : {},
    blending: AdditiveBlending, transparent: false, depthWrite: false, depthTest: !mirror,
  });
  const matSky = mk(false), matMirror = mk(true);
  const sky = new Points(geo, matSky);
  const mirror = new Points(geo, matMirror);
  sky.renderOrder = -6; mirror.renderOrder = -7; // with NAJMA (sky.js)
  sky.frustumCulled = mirror.frustumCulled = false;
  const group = new Group();
  group.name = 'celestialSignal';
  group.add(sky, mirror);
  group.visible = false;
  scene.add(group);

  // Path on the shell (directions from the centre): an arc bulging upward.
  const from = new Vector3(), to = new Vector3(), bulge = new Vector3();
  const passT = new Float32Array(TRAIL);       // when the head passed each sample
  const sparkP = new Float32Array(SPARKS * 3), sparkV = new Float32Array(SPARKS * 3);
  const sparkAge = new Float32Array(SPARKS), sparkLife = new Float32Array(SPARKS);
  const dustDir = new Float32Array(DUST * 3), dustSpd = new Float32Array(DUST), dustLife = new Float32Array(DUST);
  const head = new Vector3(), prevHead = new Vector3(), tmp = new Vector3(), side = new Vector3(), up = new Vector3();
  const end = new Vector3(); // where it burns out (relative)
  let t = -1, kindleS = 0.15, travelS = 1.4, onArrive = null, arrived = false, arriveT = 0;
  let meteor = true, prevU = 0, nextSpark = 0, shedAcc = 0;

  function pointOnArc(u, out) {
    // lerp the directions, lift the middle, back onto the shell
    out.lerpVectors(from, to, u).addScaledVector(bulge, Math.sin(Math.PI * u));
    return out.normalize().multiplyScalar(CELESTIAL_R);
  }
  function hideAll() { alpha.fill(0); alphaAttr.needsUpdate = true; }

  return {
    group,
    get active() { return t >= 0; },
    get arrived() { return arrived; },
    // The head (relative to the shell centre) and how bright it is now, 0..1:
    // the opening lights the garden from it.
    head,
    get glow() {
      if (t < 0) return 0;
      if (!arrived) return Math.min(1, Math.max(0, (t - kindleS * 0.5) / 0.35));
      return Math.max(0, 1 - (t - arriveT) / 0.9);
    },
    // fromDir / toDir: directions from the shell centre. Times in seconds.
    play(fromDir, toDir, { kindle = 0.15, travel = 1.4, arrive, style = 'meteor' } = {}) {
      meteor = style === 'meteor';
      uniforms.uGlint.value = meteor ? 0 : 1;
      from.copy(fromDir).normalize(); to.copy(toDir).normalize();
      side.subVectors(to, from);
      up.set(0, 1, 0);
      bulge.copy(up).addScaledVector(side, -up.dot(side) / Math.max(side.lengthSq(), 1e-6)).normalize()
        .multiplyScalar(meteor ? 0.05 : 0.08);
      kindleS = kindle; travelS = travel; onArrive = arrive || null;
      t = 0; arrived = false; prevU = 0; shedAcc = 0;
      passT.fill(-1);
      sparkAge.fill(-1);
      pointOnArc(1, end);
      pointOnArc(0, head); prevHead.copy(head);
      kind[0] = 1;
      for (let j = 0; j < TRAIL; j++) {
        pointOnArc(j / (TRAIL - 1), tmp);
        posAttr.setXYZ(1 + j, tmp.x, tmp.y, tmp.z);
        kind[1 + j] = 0.5;
      }
      for (let i = 0; i < SPARKS; i++) kind[S0 + i] = 0.5;
      // dust: directions in the sky's tangent plane at the end, sinking toward NAJMA
      for (let i = 0; i < DUST; i++) {
        tmp.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
        tmp.addScaledVector(end, -tmp.dot(end) / (CELESTIAL_R * CELESTIAL_R)).normalize();
        tmp.y = tmp.y * 0.5 - 0.35;
        dustDir[i * 3] = tmp.x; dustDir[i * 3 + 1] = tmp.y; dustDir[i * 3 + 2] = tmp.z;
        dustSpd[i] = 1.5 + Math.random() * (meteor ? 6.5 : 4.5);
        dustLife[i] = 1.1 + Math.random() * 1.3;
        kind[D0 + i] = Math.random() < 0.5 ? 0 : 0.35;
      }
      kindAttr.needsUpdate = true;
      posAttr.needsUpdate = true;
      group.position.copy(mirrorAnchor.value);
      group.visible = true;
      hideAll();
    },
    clear() { t = -1; group.visible = false; hideAll(); },
    update(dt, pixelRatio = 1) {
      if (t < 0) return;
      const t0 = t;
      t += dt;
      uniforms.uPixelRatio.value = pixelRatio;
      group.position.copy(mirrorAnchor.value);
      const k = t - kindleS; // < 0: still kindling
      // --- head ---
      let headU = -1;
      if (k < travelS) {
        const u = Math.max(0, k) / travelS;
        // a meteor speeds up a little as it falls; the signal eases in and out
        const e = meteor ? u * (0.75 + 0.25 * u) : u * u * (3 - 2 * u);
        headU = k < 0 ? -1 : e;
        prevHead.copy(head);
        pointOnArc(Math.max(0, e), head);
        const kindle = Math.min(1, t / kindleS);
        posAttr.setXYZ(0, head.x, head.y, head.z);
        size[0] = meteor
          ? (18 + 26 * kindle) * (0.92 + 0.08 * Math.sin(t * 41))
          : (k < 0 ? 10 + 26 * kindle * kindle : 34 - 12 * u) * (0.9 + 0.1 * Math.sin(t * 30));
        alpha[0] = k < 0 ? kindle : 1;
      } else {
        headU = 1;
        if (!arrived) { arrived = true; arriveT = t; onArrive?.(); }
        // it burns out: a brief swell, then gone (no flash)
        const a = t - arriveT;
        alpha[0] = Math.max(0, 1 - a * 3.5);
        size[0] = (meteor ? 44 : 22) + a * 50;
      }
      // --- trail: fixed samples along the arc; each one lights when the head passes
      // (interpolated inside the frame, so it is continuous at any frame rate), then
      // fades: a bright tail close behind the head, a lingering star dust that sinks.
      if (headU >= 0) {
        const u0 = prevU, u1 = headU;
        for (let j = 0; j < TRAIL; j++) {
          const uj = j / (TRAIL - 1);
          if (passT[j] < 0 && uj <= u1) passT[j] = u1 > u0 ? t0 + (t - t0) * Math.max(0, (uj - u0) / (u1 - u0)) : t;
        }
        prevU = u1;
      }
      const tail = meteor ? 0.42 : 0.18;     // seconds of bright tail
      const linger = meteor ? 2.2 : 0.9;     // seconds the dust lingers
      for (let j = 0; j < TRAIL; j++) {
        const idx = 1 + j;
        if (passT[j] < 0) { alpha[idx] = 0; continue; }
        const age = t - passT[j];
        if (age > linger) { alpha[idx] = 0; continue; }
        const hot = Math.exp(-age / tail);                     // the tail
        const dust = (1 - age / linger) * (meteor ? 0.32 : 0.2); // what lingers
        const tw = 0.7 + 0.3 * Math.sin(t * 13 + j * 2.1);
        alpha[idx] = Math.min(1, hot * 0.95 + dust * tw);
        size[idx] = (meteor ? 3.5 + 15 * hot : 2.2 + 6.5 * hot) + 3 * dust;
        kind[idx] = 0.15 + 0.5 * hot;                          // warm white cooling to blue
        pointOnArc(j / (TRAIL - 1), tmp);
        posAttr.setXYZ(idx, tmp.x, tmp.y - age * age * 0.35, tmp.z); // the dust sinks
      }
      // --- sparks shed from the head while it flies (meteor only) ---
      if (meteor && !arrived && k >= 0) {
        shedAcc += dt * 55;
        const inv = 1 / Math.max(dt, 1e-3);
        while (shedAcc >= 1) {
          shedAcc -= 1;
          const i = nextSpark; nextSpark = (nextSpark + 1) % SPARKS;
          sparkP[i * 3] = head.x; sparkP[i * 3 + 1] = head.y; sparkP[i * 3 + 2] = head.z;
          sparkV[i * 3] = (head.x - prevHead.x) * inv * 0.08 + (Math.random() - 0.5) * 7;
          sparkV[i * 3 + 1] = (head.y - prevHead.y) * inv * 0.08 + (Math.random() - 0.5) * 5 - 2;
          sparkV[i * 3 + 2] = (head.z - prevHead.z) * inv * 0.08 + (Math.random() - 0.5) * 7;
          sparkAge[i] = 0; sparkLife[i] = 0.45 + Math.random() * 0.6;
        }
      }
      for (let i = 0; i < SPARKS; i++) {
        const idx = S0 + i;
        if (sparkAge[i] < 0) { alpha[idx] = 0; continue; }
        sparkAge[i] += dt;
        const x = sparkAge[i] / sparkLife[i];
        if (x >= 1) { sparkAge[i] = -1; alpha[idx] = 0; continue; }
        sparkV[i * 3 + 1] -= dt * 6;
        sparkP[i * 3] += sparkV[i * 3] * dt; sparkP[i * 3 + 1] += sparkV[i * 3 + 1] * dt; sparkP[i * 3 + 2] += sparkV[i * 3 + 2] * dt;
        posAttr.setXYZ(idx, sparkP[i * 3], sparkP[i * 3 + 1], sparkP[i * 3 + 2]);
        size[idx] = 4.5 * (1 - x) + 1.5;
        alpha[idx] = (1 - x) * (0.65 + 0.35 * Math.sin(sparkAge[i] * 30 + i));
      }
      // --- motes where it burns out, settling into NAJMA ---
      for (let i = 0; i < DUST; i++) {
        const idx = D0 + i;
        if (!arrived) { alpha[idx] = 0; continue; }
        const a = t - arriveT, life = a / dustLife[i];
        if (life >= 1) { alpha[idx] = 0; continue; }
        const dist = dustSpd[i] * (1 - Math.exp(-a * 1.6));
        posAttr.setXYZ(idx, end.x + dustDir[i * 3] * dist, end.y + dustDir[i * 3 + 1] * dist - a * 0.9, end.z + dustDir[i * 3 + 2] * dist);
        size[idx] = 3 + 3.5 * (1 - life);
        alpha[idx] = (1 - life) * (1 - life) * (0.6 + 0.4 * Math.sin(a * 9 + i));
      }
      posAttr.needsUpdate = sizeAttr.needsUpdate = alphaAttr.needsUpdate = kindAttr.needsUpdate = true;
      if (arrived && t - arriveT > Math.max(2.6, linger + 0.2)) { t = -1; group.visible = false; }
    },
    dispose() { scene.remove(group); geo.dispose(); matSky.dispose(); matMirror.dispose(); },
  };
}
