// Visible atmosphere (replaces the old faint mist planes):
//   1. pond mist   a stack of thin horizontal layers just above the water: soft,
//                  drifting horizontal bands of different lengths and densities;
//                  seen at a grazing angle the layers add up, so the mist reads as
//                  a low moonlit veil, thicker in the distance than at your feet
//   2. lake banks  curved walls of mist along the middle and far water and the far
//                  shore (soft-topped, drifting): they separate the foreground from
//                  the distance and half-hide the far trees and shoreline
//   3. puffs       soft billboards at the feet of the cherry trees, around the
//                  pavilion and along the garden edges, breathing slowly
// (Layer 4, the fog between the mountain ranges, lives in world/ridges.js.)
// Normal alpha blending (not additive), a pale moonlit blue-violet, no bloom
// (all values stay far below the threshold). Low tier: fewer layers, still visible.
import {
  BufferAttribute, Color, DoubleSide, InstancedBufferAttribute, InstancedMesh, Mesh, Object3D,
  PlaneGeometry, BufferGeometry, ShaderMaterial,
} from 'three';
import { reducedMotion } from '../core/quality.js';
import { PAVILION, ISLAND } from './pond.js';
import { TREES } from './gardenLife.js';

// Cheap value noise + fbm (no textures).
const NOISE = /* glsl */ `
float sgHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float sgNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(sgHash(i), sgHash(i + vec2(1.0, 0.0)), u.x), mix(sgHash(i + vec2(0.0, 1.0)), sgHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float sgFbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < OCTAVES; i++) { v += a * sgNoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}`;

const POND_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const POND_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
uniform float uStrength;
uniform float uLayer;   // 0..1 up the stack
varying vec3 vWorld;
${NOISE}
void main() {
  // over the pond (an ellipse around it), thicker toward the middle / far water,
  // gone close to the camera (never a sheet on the lens). Tested first: outside
  // it the noise below is never computed (most of the plane's pixels).
  vec2 q = (vWorld.xz - vec2(-1.0, -12.0)) / vec2(30.0, 38.0);
  float pond = 1.0 - smoothstep(0.75, 1.1, length(q));
  // thin around the viewer (a low boat camera looks through the layers at a grazing angle)
  float near = smoothstep(5.0, 22.0, distance(vWorld.xz, cameraPosition.xz));
  float mask = pond * near * uStrength;
  if (mask < 0.003) discard;
  // long bands across the view, drifting sideways, each layer a little offset
  vec2 p = vWorld.xz * vec2(0.045, 0.16) + vec2(uTime * 0.012 + uLayer * 3.1, uTime * 0.002 - uLayer * 1.7);
  float n = sgFbm(p);
  float bands = smoothstep(0.42, 0.78, n);
  if (bands <= 0.0) discard;
  // higher layers are thinner and patchier
  bands *= mix(1.0, smoothstep(0.5, 0.85, sgNoise(p * 2.1 + 4.0)), uLayer);
  float a = bands * mask;
  if (a < 0.003) discard;
  // moonlit: a touch brighter toward the moon's side
  vec3 col = uColor * (0.9 + 0.25 * smoothstep(-10.0, 20.0, vWorld.x));
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const BANK_VERT = /* glsl */ `
attribute float aH;
attribute float aS;   // along the bank, metres
varying float vH;
varying float vS;
varying vec3 vWorld;
void main() {
  vH = aH; vS = aS;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const BANK_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
uniform float uStrength;
uniform float uSeed;
varying float vH;
varying float vS;
varying vec3 vWorld;
${NOISE}
void main() {
  // a soft, uneven top edge that drifts along the bank; denser low down
  float n = sgFbm(vec2(vS * 0.07 + uTime * 0.015 + uSeed, uSeed * 3.0 + uTime * 0.004));
  float top = 0.35 + 0.65 * n;
  float body = 1.0 - smoothstep(top * 0.35, top, vH);
  float holes = mix(0.55, 1.0, sgFbm(vec2(vS * 0.16 - uTime * 0.02, vH * 2.0 + uSeed)));
  float near = smoothstep(8.0, 22.0, distance(vWorld.xz, cameraPosition.xz));
  float a = body * holes * near * uStrength;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const PUFF_VERT = /* glsl */ `
attribute vec4 aPuff; // size, phase, stretch, strength
uniform float uTime;
varying vec2 vUv;
varying vec2 vSeed;
varying float vA;
void main() {
  vUv = uv;
  vSeed = vec2(aPuff.y, aPuff.z);
  // billboard: the quad always faces the camera, wider than tall
  vec3 centre = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  centre.x += sin(uTime * 0.05 + aPuff.y) * 0.8;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(0.0, 1.0, 0.0);
  float breathe = 1.0 + 0.08 * sin(uTime * 0.2 + aPuff.y * 3.0);
  vec3 p = centre + (right * position.x * aPuff.z + up * position.y) * aPuff.x * breathe;
  vA = aPuff.w;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vA *= smoothstep(6.0, 16.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const PUFF_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
varying vec2 vUv;
varying vec2 vSeed;
varying float vA;
${NOISE}
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float r = length(c * vec2(1.0, 1.4));
  float n = sgFbm(vUv * vec2(3.0, 2.0) + vec2(uTime * 0.03 + vSeed.x, vSeed.x * 2.0));
  float a = (1.0 - smoothstep(0.2, 1.0, r + (n - 0.5) * 0.6)) * smoothstep(-1.0, -0.6, c.y) * vA;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Curved mist walls: [centre x, z, radius, start angle, end angle, height, strength]
// Angles from -z, clockwise (0 = straight ahead, toward the moon).
const BANKS = [
  [-1, -8, 25, -1.05, 1.0, 2.6, 0.28],   // middle water, across the pond behind the near lanterns
  [-1, -10, 31, -0.95, 0.85, 3.4, 0.34],  // the far water in front of the island / far shore
  [0, -12, 38, -1.1, 1.1, 5.0, 0.38],    // the far shoreline, half-hiding its trees
];

function bankGeometry(cx, cz, R, a0, a1, H, seg) {
  const pos = [], s = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = a0 + ((a1 - a0) * i) / seg;
    const x = cx + Math.sin(a) * R, z = cz - Math.cos(a) * R;
    const along = R * (a - a0);
    // the ends sink into the water so the bank never stops abruptly
    const endFade = Math.min(1, Math.min(i, seg - i) / (seg * 0.18));
    pos.push(x, -0.2, z, x, H * endFade, z);
    s.push(along, along);
  }
  const hh = [];
  for (let i = 0; i <= seg; i++) hh.push(0, 1);
  for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aH', new BufferAttribute(new Float32Array(hh), 1));
  g.setAttribute('aS', new BufferAttribute(new Float32Array(s), 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export function createAtmosphere(scene, settings) {
  const s = settings.particleScale; // 1 high, less on medium / low
  const tier = s > 0.8 ? 2 : s > 0.4 ? 1 : 0;
  const defs = { OCTAVES: tier === 0 ? 2 : 3 };
  const uTime = { value: 0 };
  const objects = [], disposables = [];
  const add = (o) => { scene.add(o); objects.push(o); return o; };
  const moonMist = new Color(0.34, 0.37, 0.56);

  // 1. pond mist: thin horizontal layers, 0.12 .. ~1.3 m above the water
  const layerCount = [3, 5, 6][tier];
  const pondGeo = new PlaneGeometry(76, 84).rotateX(-Math.PI / 2);
  disposables.push(pondGeo);
  for (let i = 0; i < layerCount; i++) {
    const f = layerCount === 1 ? 0 : i / (layerCount - 1);
    const mat = new ShaderMaterial({
      defines: defs,
      uniforms: { uTime, uColor: { value: moonMist }, uStrength: { value: (0.2 - 0.08 * f) * (tier === 0 ? 1.4 : 1) }, uLayer: { value: f } },
      vertexShader: POND_VERT, fragmentShader: POND_FRAG,
      transparent: true, depthWrite: false, side: DoubleSide,
    });
    const m = add(new Mesh(pondGeo, mat));
    m.name = 'mist:pond';
    m.position.set(-1, 0.12 + f * 1.2, -12);
    m.renderOrder = 2;
    disposables.push(mat);
  }

  // 2. banks over the middle / far water and the far shore
  const bankColor = new Color(0.31, 0.33, 0.52);
  BANKS.forEach(([cx, cz, R, a0, a1, H, k], i) => {
    if (tier === 0 && i === 0) return;
    const g = bankGeometry(cx, cz, R, a0, a1, H, 64);
    const mat = new ShaderMaterial({
      defines: defs,
      uniforms: { uTime, uColor: { value: bankColor }, uStrength: { value: k }, uSeed: { value: i * 7.3 } },
      vertexShader: BANK_VERT, fragmentShader: BANK_FRAG,
      transparent: true, depthWrite: false, side: DoubleSide,
    });
    const m = add(new Mesh(g, mat));
    m.name = 'mist:bank';
    m.renderOrder = 1;
    disposables.push(g, mat);
  });

  // 3. puffs: tree feet, the pavilion, the garden edges
  const spots = [];
  for (const [, x, z, sc] of TREES) spots.push([x, 0.6, z, 4.5 * sc, 2.2, 0.32]);
  spots.push([PAVILION.x - 3.5, 0.5, PAVILION.z + 2.5, 6, 2.6, 0.3], [PAVILION.x + 4, 0.5, PAVILION.z + 1.5, 5, 2.4, 0.28]);
  spots.push([ISLAND.x - 6, 0.4, ISLAND.z - 4, 7, 2.8, 0.26]);
  spots.push([-24, 0.5, -10, 7, 2.6, 0.3], [-21, 0.5, 6, 6, 2.4, 0.26], [21, 0.5, -1, 6, 2.4, 0.26], [-12, 0.6, -40, 9, 3, 0.3], [14, 0.6, -42, 9, 3, 0.3]);
  const use = tier === 0 ? spots.filter((_, i) => i % 2 === 0) : spots;
  const puffGeo = new PlaneGeometry(1, 1).translate(0, 0.4, 0);
  const puffMat = new ShaderMaterial({
    defines: defs, uniforms: { uTime, uColor: { value: new Color(0.36, 0.38, 0.58) } },
    vertexShader: PUFF_VERT, fragmentShader: PUFF_FRAG, transparent: true, depthWrite: false,
  });
  const puffs = new InstancedMesh(puffGeo, puffMat, use.length);
  const o = new Object3D();
  const data = new Float32Array(use.length * 4);
  use.forEach(([x, y, z, size, stretch, k], i) => {
    o.position.set(x, y, z); o.updateMatrix();
    puffs.setMatrixAt(i, o.matrix);
    data.set([size, i * 1.37, stretch, k], i * 4);
  });
  puffGeo.setAttribute('aPuff', new InstancedBufferAttribute(data, 4));
  puffs.frustumCulled = false;
  puffs.name = 'mist:puffs';
  puffs.renderOrder = 1;
  add(puffs);
  disposables.push(puffGeo, puffMat);

  const rate = reducedMotion ? 0.3 : 1;
  // glow(f): the opening's awakened lake lights the mist from below (silver, a
  // breath of gold); the mist colours are shared uniforms, so this is free.
  const mist0 = moonMist.clone(), bank0 = bankColor.clone();
  const mistLit = new Color(0.62, 0.66, 0.86), bankLit = new Color(0.58, 0.58, 0.78);
  return {
    update(dt, t) { uTime.value = t * rate; },
    glow(f) { moonMist.copy(mist0).lerp(mistLit, f); bankColor.copy(bank0).lerp(bankLit, f); },
    dispose() {
      for (const ob of objects) scene.remove(ob);
      puffs.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
