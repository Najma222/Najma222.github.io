// Distant landscape: five overlapping mountain / hill layers, haze between them
// and a low mist band.
// Far layers are tall, pale and soft (lavender haze); near layers are low, dark,
// sharper, and carry treelines (pines and rounded broadleaf crowns) along selected
// stretches of their crest, with a faint moonlit rim on the crest itself.
// Each layer is lighter at its foot than at its crest: that gradient reads as the
// haze lying in the valleys between the ranges.
// The SAME profile function drives the water shader (RIDGE_GLSL): low reflected
// rays see the dark hills (and their trees) instead of the bright horizon.
// 8 draw calls, ~6k triangles.
import {
  BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial,
} from 'three';
import { POND_CENTRE } from './pond.js';

// Arc around the pond centre, azimuth 0 = -z (toward the moon).
const ARC = 1.5; // +-radians covered
// R = distance, H = crest height (m), base -> top colour (linear), profile waves,
// rid = ridged (sharp-peaked) share, tree = [height m, density per radian, cover],
// rim = moonlit crest strength, seg = columns.
export const RIDGE_LAYERS = [
  { R: 196, H: 27, base: [0.14, 0.12, 0.28], top: [0.075, 0.074, 0.18], w: [1.7, 4.6, 11.3], ph: [0.9, 2.4, 0.3], rid: 0.4, tree: null, rim: 0, seg: 160, snow: 1 },
  { R: 165, H: 20, base: [0.115, 0.1, 0.245], top: [0.052, 0.056, 0.145], w: [2.3, 5.7, 12.1], ph: [2.6, 0.7, 1.8], rid: 0.45, tree: null, rim: 0.05, seg: 180, snow: 0.7 },
  { R: 136, H: 13, base: [0.085, 0.078, 0.2], top: [0.034, 0.04, 0.11], w: [2.9, 6.6, 14.2], ph: [0.2, 1.5, 2.9], rid: 0.35, tree: [1.5, 150, 0.5], rim: 0.08, seg: 700 },
  { R: 112, H: 7, base: [0.06, 0.058, 0.15], top: [0.018, 0.024, 0.07], w: [3.6, 8.1, 17.3], ph: [1.3, 2.9, 0.6], rid: 0.25, tree: [1.8, 190, 0.72], rim: 0.1, seg: 900 },
  { R: 95, H: 2.6, base: [0.04, 0.042, 0.11], top: [0.008, 0.013, 0.04], w: [4.4, 9.7, 21.1], ph: [2.1, 0.4, 1.7], rid: 0.15, tree: [2.1, 230, 0.88], rim: 0.12, seg: 1100 },
];

const fract = (x) => x - Math.floor(x);
const hash = (n) => fract(Math.sin(n * 12.9898 + 4.1414) * 43758.5453);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Crest height in metres at azimuth a (identical in JS and GLSL).
function crest(L, a) {
  const s = 0.5 + 0.24 * Math.sin(a * L.w[0] + L.ph[0]) + 0.14 * Math.sin(a * L.w[1] + L.ph[1])
    + 0.06 * Math.sin(a * L.w[2] + L.ph[2]);
  // ridged terms at two scales: irregular peaks, saddles and valleys
  const r1 = 1 - Math.abs(Math.sin(a * L.w[1] * 0.55 + L.ph[2]));
  const r2 = 1 - Math.abs(Math.sin(a * L.w[2] * 0.42 + L.ph[0]));
  const rr = 0.62 * r1 * r1 + 0.38 * r2 * r2;
  const p = Math.min(1, Math.max(0.12, s * (1 - L.rid) + (rr * 0.85 + 0.15) * L.rid * (0.75 + 0.5 * s)));
  let h = p * L.H;
  if (L.tree) {
    const [th, dens, cover] = L.tree;
    const grove = smooth(1 - cover, 1 - cover + 0.18, 0.5 + 0.5 * Math.sin(a * 2.3 + L.ph[0] * 3.0) * Math.sin(a * 0.9 + 1.7));
    h += th * grove * Math.max(crown(a * dens), 0.8 * crown(a * dens * 1.37 + 0.5));
  }
  return h;
}
// One row of tree crowns: pines (pointed) and broadleaf (rounded), random heights.
function crown(x) {
  const id = Math.floor(x), k = 2 * fract(x) - 1;
  const r1 = hash(id), r2 = hash(id + 57.0);
  const ht = 0.45 + 0.75 * r1;
  return ht * (r2 < 0.55 ? Math.max(0, 1 - Math.abs(k) * 0.95) : Math.sqrt(Math.max(0, 1 - k * k)) * 0.8);
}

const f = (x) => x.toFixed(4);
const v3 = (c) => `vec3(${c.map(f).join(', ')})`;

const CREST_GLSL = /* glsl */ `
float ridgeHash(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }
float ridgeCrown(float x) {
  float id = floor(x); float k = 2.0 * fract(x) - 1.0;
  float ht = 0.45 + 0.75 * ridgeHash(id);
  return ht * (ridgeHash(id + 57.0) < 0.55 ? max(0.0, 1.0 - abs(k) * 0.95) : sqrt(max(0.0, 1.0 - k * k)) * 0.8);
}
// L: R, H, rid; w, ph waves; tr: tree height, density, cover (0 = none)
float ridgeCrest(float a, float H, float rid, vec3 w, vec3 ph, vec3 tr) {
  float s = 0.5 + 0.24 * sin(a * w.x + ph.x) + 0.14 * sin(a * w.y + ph.y) + 0.06 * sin(a * w.z + ph.z);
  float r1 = 1.0 - abs(sin(a * w.y * 0.55 + ph.z));
  float r2 = 1.0 - abs(sin(a * w.z * 0.42 + ph.x));
  float rr = 0.62 * r1 * r1 + 0.38 * r2 * r2;
  float p = clamp(s * (1.0 - rid) + (rr * 0.85 + 0.15) * rid * (0.75 + 0.5 * s), 0.12, 1.0);
  float h = p * H;
  if (tr.x > 0.0) {
    float grove = smoothstep(1.0 - tr.z, 1.0 - tr.z + 0.18, 0.5 + 0.5 * sin(a * 2.3 + ph.x * 3.0) * sin(a * 0.9 + 1.7));
    h += tr.x * grove * max(ridgeCrown(a * tr.y), 0.8 * ridgeCrown(a * tr.y * 1.37 + 0.5));
  }
  return h;
}
`;

// GLSL: ridgeReflect(r, sky) returns what a reflected ray r sees: the nearest
// ridge it hits (foot lighter, crest darker), otherwise `sky`.
// The steepest a crest can rise (tan of its elevation from the pond): crest <= H,
// plus trees up to 1.2 x their height, over the layer's distance.
const RIDGE_MAX_T = Math.max(...RIDGE_LAYERS.map((L) => (L.H + (L.tree ? L.tree[0] * 1.2 : 0)) / L.R)) * 1.05;
export const RIDGE_GLSL = /* glsl */ `
${CREST_GLSL}
vec3 ridgeReflect(vec3 r, vec3 sky) {
  float hor = max(length(r.xz), 1e-4);
  float t = r.y / hor;                  // tan(elevation)
  // Above every crest (most of the lake, which mirrors the high sky): nothing to
  // test. Saves the five layers' crest maths on the bulk of the water's pixels.
  if (t > ${f(RIDGE_MAX_T)}) return sky;
  float a = atan(r.x, -r.z);
  if (abs(a) > ${f(ARC)}) return sky;
  vec3 col = sky;
  ${RIDGE_LAYERS.map((L) => `{
    float top = ridgeCrest(a, ${f(L.H)}, ${f(L.rid)}, vec3(${L.w.map(f).join(', ')}), vec3(${L.ph.map(f).join(', ')}), vec3(${L.tree ? L.tree.map(f).join(', ') : '0.0, 0.0, 0.0'})) / ${f(L.R)};
    float k = clamp(t / top, 0.0, 1.0);
    col = mix(col, mix(${v3(L.base)}, ${v3(L.top)}, min(1.0, k * 1.15)), step(t, top));
  }`).join('\n  ')}
  return col;
}
`;

// Column mesh: foot (-3 m) to crest; aT = 0 at the foot, 1 on the crest.
function ridgeGeometry(L) {
  const seg = L.seg;
  const pos = new Float32Array((seg + 1) * 2 * 3);
  const t = new Float32Array((seg + 1) * 2);
  const idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = -ARC + (2 * ARC * i) / seg;
    const x = POND_CENTRE.x + Math.sin(a) * L.R, z = POND_CENTRE.z - Math.cos(a) * L.R;
    pos.set([x, -3, z, x, crest(L, a), z], i * 6);
    t.set([0, 1], i * 2);
    if (i < seg) { const b = i * 2; idx.push(b, b + 2, b + 3, b, b + 3, b + 1); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aT', new BufferAttribute(t, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

const RIDGE_VERT = /* glsl */ `
attribute float aT;
varying float vT;
varying float vY;
varying float vX;
void main() {
  vT = aT; vY = position.y; vX = position.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const RIDGE_FRAG = /* glsl */ `
uniform vec3 uBase; uniform vec3 uTop; uniform float uH; uniform float uRim; uniform float uSnow;
varying float vT;
varying float vY;
varying float vX;
void main() {
  // valley haze: the foot of every range is lighter, the crest darker
  float k = clamp(max(vY, 0.0) / uH * 1.15, 0.0, 1.0);
  vec3 col = mix(uBase, uTop, k);
  // faint moonlit rim right on the crest (a thin silver-lavender line)
  col += vec3(0.07, 0.075, 0.14) * uRim * smoothstep(0.9, 1.0, vT) * 4.0;
  // Snow on the highest peaks of the far ranges: subtle and moonlit (a pale,
  // hazy lavender-silver, never white), deeper on taller peaks, with a ragged
  // lower edge (gullies), a little brighter on the moon's side (+x).
  if (uSnow > 0.0) {
    float crestY = (vY + 3.0) / max(vT, 1e-3) - 3.0;
    float tall = smoothstep(0.58, 0.9, crestY / uH);
    float depth = tall * uH * 0.28;
    float rag = 0.55 + 0.45 * sin(vX * 0.9) * sin(vX * 0.37 + vY * 0.5) + 0.25 * sin(vX * 2.3 + vY * 1.7);
    float snow = smoothstep(crestY - depth * rag, crestY - depth * rag + 1.2, vY) * tall * uSnow;
    vec3 snowCol = vec3(0.2, 0.205, 0.34) * (0.85 + 0.3 * smoothstep(-60.0, 80.0, vX));
    col = mix(col, snowCol, snow * 0.85);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Haze / mist bands: soft vertical gradients on arcs between the layers.
// Five bands: the far ranges fade into the atmosphere, the near ones stay darker
// and sharper. Each band has a soft, uneven top that drifts very slowly.
const BANDS = [
  { R: 182, H: 14, a: 0.5, col: [0.13, 0.12, 0.27] },   // between the two far ranges
  { R: 150, H: 11, a: 0.5, col: [0.12, 0.11, 0.25] },   // between the far ranges and the forest
  { R: 122, H: 8, a: 0.46, col: [0.1, 0.095, 0.22] },   // in front of the forested range
  { R: 103, H: 5, a: 0.42, col: [0.09, 0.087, 0.205] }, // between the near hills
  { R: 88, H: 7, a: 0.5, col: [0.085, 0.082, 0.2] },    // low mist over the far water
];
function bandGeometry(R, H, seg) {
  const pos = [], h = [], an = [];
  for (let i = 0; i < seg; i++) {
    const a0 = -ARC + (2 * ARC * i) / seg, a1 = -ARC + (2 * ARC * (i + 1)) / seg;
    const P = (a, y) => [POND_CENTRE.x + Math.sin(a) * R, y, POND_CENTRE.z - Math.cos(a) * R];
    for (const [a, y] of [[a0, -1], [a1, -1], [a1, H], [a0, -1], [a1, H], [a0, H]]) {
      pos.push(...P(a, y));
      h.push(Math.max(0, y) / H);
      an.push(a);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aH', new BufferAttribute(new Float32Array(h), 1));
  g.setAttribute('aA', new BufferAttribute(new Float32Array(an), 1));
  g.computeBoundingSphere();
  return g;
}

const fogTime = { value: 0 };
export function createRidges(scene) {
  const meshes = [];
  const disposables = [];
  const order = [];
  RIDGE_LAYERS.forEach((L, i) => order.push({ R: L.R, make: () => {
    const geo = ridgeGeometry(L);
    const mat = new ShaderMaterial({
      uniforms: { uBase: { value: L.base }, uTop: { value: L.top }, uH: { value: L.H }, uRim: { value: L.rim }, uSnow: { value: L.snow || 0 } },
      vertexShader: RIDGE_VERT, fragmentShader: RIDGE_FRAG, side: DoubleSide,
    });
    const m = new Mesh(geo, mat);
    m.name = `ridge:${i}`;
    disposables.push(geo, mat);
    return m;
  } }));
  BANDS.forEach((B, i) => order.push({ R: B.R, make: () => {
    const geo = bandGeometry(B.R, B.H, 80);
    const mat = new ShaderMaterial({
      uniforms: { uCol: { value: B.col }, uA: { value: B.a }, uSeed: { value: i * 1.7 }, uTime: fogTime },
      vertexShader: /* glsl */ `
        attribute float aH;
        attribute float aA;
        varying float vH;
        varying float vA;
        void main() { vH = aH; vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uCol; uniform float uA; uniform float uSeed; uniform float uTime;
        varying float vH;
        varying float vA;
        void main() {
          // an uneven, slowly drifting top: banks and gaps along the range
          float a = vA * 9.0 + uSeed + uTime * 0.004;
          float top = 0.55 + 0.25 * sin(a) * sin(a * 0.43 + 1.3) + 0.2 * sin(a * 2.7 + uSeed);
          float body = 1.0 - smoothstep(top * 0.3, top, vH);
          gl_FragColor = vec4(uCol, uA * body * pow(1.0 - vH, 0.8));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, side: DoubleSide,
    });
    const m = new Mesh(geo, mat);
    m.name = `ridge:haze${i}`;
    disposables.push(geo, mat);
    return m;
  } }));
  // Far to near: each nearer layer / haze band draws over what lies behind it.
  order.sort((p, q) => q.R - p.R).forEach((o, i) => {
    const m = o.make();
    m.renderOrder = -9 + i * 0.1;
    meshes.push(m);
  });
  scene.add(...meshes);
  return {
    update(t) { fogTime.value = t; },
    dispose() {
      scene.remove(...meshes);
      for (const d of disposables) d.dispose();
    },
  };
}
