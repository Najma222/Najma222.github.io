// Garden life: the cherry trees and vegetation modelled in Blender
// (public/models/garden/cherry_kit_v3.glb; source assets/prototypes/
// sg_cherry_vegetation_kit_v3.blend, generator assets/prototypes/scripts/
// sg_cherry_kit_v3.py, which reuses v2 / v1), plus drifting blossom petals and slow layered mist.
//   - a hero cherry on the east bank framing the garden, its long limbs reaching
//     over the water; a rounder medium tree by the pavilion; small trees on the far
//     west shore and the distant north-east bank;
//   - each crown = branches + soft blossom masses (deeper pink underneath) + painted
//     sakura flowers on them, so the blossom reads as organic clouds;
//   - grass (tufts and taller meadow grass), reeds with cattails, iris, clipped
//     azalea mounds and ground cover, in natural groups: thick at the landings and
//     the tree feet, thin elsewhere, never in open water;
//   - petals that leave the trees and drift through the foreground and over the pond;
// Draw calls: trees 3 per tree, plants 1 per kind (instanced), petals 1.
// The kit is meshopt-compressed; its normals are computed here.
import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedBufferAttribute, InstancedMesh, Mesh,
  MeshLambertMaterial, Object3D, PlaneGeometry, Points, ShaderMaterial,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { reducedMotion } from '../core/quality.js';
import { mulberry32 } from './sky.js';
import { groundAt } from './shore.js';
import { BRIDGE, ISLAND, PAVILION, PIER, SHORE_POINTS, ZIGZAG, activeLanternSlots, navDist, waterDist } from './pond.js';

const KIT_URL = `${import.meta.env.BASE_URL}models/garden/cherry_kit_v3.glb`;

// [piece, x, z, scale, yaw (radians; the kit's trees lean toward +x)]
export const TREES = [
  // A mature tree on the east bank, its long limbs reaching out over the water:
  // its blossom fills the right of the start view (clear of the moon) with the
  // east-bank lantern hanging beneath it; the opening's camera glides in toward it.
  ['Cherry_Hero', 23.6, -12.5, 1.8, Math.PI + 0.15],
  // On the island's west edge, beside the pavilion: in view on every screen
  // shape, portrait phones included.
  ['Cherry_Medium', 5.3, -32.6, 1.3, Math.PI + 0.25],
  ['Cherry_Small', -24.5, -31.5, 1.4, -0.35],          // the far west shore, behind the pier
  ['Cherry_Small', 17, -44, 1.55, Math.PI - 0.4],      // the distant north-east bank, behind the bridge
  // v3 additions: a broad, low tree on the far north shore (behind the far water,
  // under NAJMA, clear of the moon), slender young trees on the west bank (seen from
  // the boat's west loop) and the south-east bank.
  ['Cherry_Wide', -7.5, -47.5, 1.5, 0.3],
  ['Cherry_Young', -27.5, -8.5, 1.35, -0.6],
  ['Cherry_Young', 21.5, 6.5, 1.25, Math.PI + 0.5],
  // More presence and depth (2026-12-26): a medium tree on the far west shore
  // (background, left of the start view), a second hero-shaped tree on the west
  // bank whose limbs reach east over the water (seen from the boat's west loop and
  // when roaming), and a young tree on the east bank between the hero and the bridge
  // (middle distance). All on land 1.5-3.5 m from the water, clear of the moon.
  ['Cherry_Medium', -16, -40, 1.35, 0.15],
  ['Cherry_Hero', -20, 2.5, 1.3, 0.1],
  ['Cherry_Young', 24.5, -25.5, 1.2, Math.PI - 0.2],
];

// Plants keep away from the open water in front of every lantern (its view and
// its reflection) and from the pier / bridge footprints.
function clearOfLanterns(x, z) {
  for (const s of activeLanternSlots()) if (Math.hypot(x - s.x, z - s.z) < 2.2) return false;
  return true;
}

const PETAL_VERT = /* glsl */ `
attribute vec4 aSeed; // phase, fall speed, sway, size
uniform float uTime;
uniform float uPixelRatio;
uniform float uFall;
varying float vA;
varying float vSpin;
void main() {
  float t = uTime * aSeed.y + aSeed.x;
  float k = fract(t / uFall);                      // 0 = leaves the branch, 1 = on the water
  vec3 p = position;
  p.y -= k * uFall * 0.9;
  p.x -= k * 7.0 + sin(t * 1.3 + aSeed.x) * aSeed.z; // carried across the foreground
  p.z += k * 5.0 + cos(t * 0.9 + aSeed.x * 2.0) * aSeed.z * 0.6;
  vA = smoothstep(0.0, 0.1, k) * (1.0 - smoothstep(0.88, 1.0, k));
  vSpin = t * 2.0;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = aSeed.w * uPixelRatio * (38.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}
`;
const PETAL_FRAG = /* glsl */ `
varying float vA;
varying float vSpin;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float s = sin(vSpin), co = cos(vSpin);
  c = vec2(c.x * co - c.y * s, c.x * s + c.y * co);   // tumbling
  float flip = abs(cos(vSpin * 0.63));                  // and turning over: edge-on now and then
  c.x /= max(flip, 0.22);
  // a small petal: an oval with a notched tip (sakura), not a dot
  vec2 pc = c * vec2(1.0, 1.9);
  float notch = smoothstep(0.06, 0.0, abs(c.x)) * smoothstep(0.12, 0.26, c.y);
  float a = smoothstep(0.5, 0.26, length(pc + vec2(0.0, 0.04 * sign(c.y)))) * (1.0 - notch) * vA * 0.95;
  if (a < 0.02) discard;
  // moonlit sakura: paler as the petal faces the viewer, deeper rose edge-on
  gl_FragColor = vec4(mix(vec3(0.78, 0.42, 0.56), vec3(0.98, 0.7, 0.8), flip) * 1.1, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// Petals near the viewer: a 16 x 6 x 16 m box that wraps around a point 7 m ahead
// of the camera, drifting with the breeze (toward -x) and slowly falling.
const NEAR_PETAL_VERT = /* glsl */ `
attribute vec4 aSeed; // phase, speed, sway, size
uniform float uTime;
uniform float uPixelRatio;
varying float vA;
varying float vSpin;
void main() {
  float t = uTime * aSeed.y + aSeed.x;
  vec3 fwd = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec3 centre = cameraPosition + vec3(fwd.x, 0.0, fwd.z) * 7.0;
  vec3 box = vec3(16.0, 6.0, 16.0);
  vec3 p = position + vec3(-t * 0.9 + sin(t * 1.1) * aSeed.z, -t * 0.35 + sin(t * 0.7) * 0.2, cos(t * 0.8) * aSeed.z * 0.6);
  vec3 rel = mod(p - centre + box * 0.5, box) - box * 0.5;
  vec3 w = centre + rel;
  w.y = max(w.y, cameraPosition.y - 2.6);
  // fade at the edges of the box (no popping) and right in front of the lens
  vec3 e = abs(rel) / (box * 0.5);
  vA = (1.0 - smoothstep(0.7, 1.0, max(e.x, max(e.y, e.z)))) * 0.9;
  vSpin = t * 2.2;
  vec4 mv = viewMatrix * vec4(w, 1.0);
  vA *= smoothstep(2.0, 4.5, -mv.z);
  gl_PointSize = min(aSeed.w * uPixelRatio * (38.0 / max(-mv.z, 0.5)), 48.0 * uPixelRatio);
  gl_Position = projectionMatrix * mv;
}
`;
// Petals on the water: each turns and drifts in a slow loop (shader only).
const FLOAT_PETAL_VERT = /* glsl */ `
attribute vec2 aSeed; // phase, tint
uniform float uTime;
varying vec2 vUv;
varying float vTint;
void main() {
  vUv = uv; vTint = aSeed.y;
  float t = uTime * 0.05 + aSeed.x;
  float a = uTime * 0.04 * (aSeed.y - 0.5) + aSeed.x;
  vec3 p = vec3(position.x * cos(a) - position.z * sin(a), position.y, position.x * sin(a) + position.z * cos(a));
  vec4 w = instanceMatrix * vec4(p, 1.0);
  w.x += sin(t) * 0.7 - uTime * 0.0;
  w.z += cos(t * 0.8) * 0.45;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * w;
}
`;
const FLOAT_PETAL_FRAG = /* glsl */ `
varying vec2 vUv;
varying float vTint;
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float a = smoothstep(1.0, 0.7, length(c * vec2(1.0, 1.15))) * 0.92;
  if (a < 0.02) discard;
  vec3 col = mix(vec3(0.76, 0.44, 0.58), vec3(0.96, 0.72, 0.8), vTint) * 0.8;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// Cheap 3D value noise (0..1, trilinear over hashed lattice), for the canopy gaps and
// the bark grain: irregular, no round cells.
const VNOISE = `
float sgHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float sgVnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sgHash(i), sgHash(i + vec3(1, 0, 0)), f.x), mix(sgHash(i + vec3(0, 1, 0)), sgHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(sgHash(i + vec3(0, 0, 1)), sgHash(i + vec3(1, 0, 1)), f.x), mix(sgHash(i + vec3(0, 1, 1)), sgHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

// The falling petals run on their own clock, so a gust (gust()) can hurry them
// along for a moment: the opening's "magical breeze" after the meteor lands.
const uPetalTime = { value: 0 };
let gustV = 0;

export function createGardenLife(scene, settings, renderer) {
  const rand = mulberry32(0xc4e2a);
  const disposables = [];
  const objects = [];
  const add = (o) => { scene.add(o); objects.push(o); return o; };
  const s = settings.particleScale; // 1 high, less on medium / low
  const sway = s > 0.4 && !reducedMotion;
  const uTime = { value: 0 };

  // --- materials (shared) ---
  // Bark: dark natural wood (never flat black) with fine mottled grain, and a cool
  // moonlit edge where a limb turns away from the viewer (reads against the sky).
  const bark = new MeshLambertMaterial({ vertexColors: true, emissive: 0x050404 });
  bark.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSgLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vSgLocal = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSgLocal;\n' + VNOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    // lift toward weathered grey-brown, then grain: long ridges + lichen patches
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.16, 0.14), 0.45);
    float sgG = sgVnoise(vSgLocal * vec3(26.0, 5.0, 26.0));
    float sgL = sgVnoise(vSgLocal * 6.0 + 3.1);
    diffuseColor.rgb *= 0.72 + 0.5 * sgG;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.26, 0.27, 0.25), smoothstep(0.62, 0.85, sgL) * 0.5);
  }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    float sgRim = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
    totalEmissiveRadiance += vec3(0.055, 0.066, 0.1) * pow(sgRim, 2.5) + diffuseColor.rgb * 0.06;
  }`);
  };
  bark.customProgramCacheKey = () => 'sgBark';
  // The flowers carry no vertex colours (smaller kit): each flower's tint, pale pink
  // to near white with a few deeper ones, comes from a hash of its position.
  const blossom = new MeshLambertMaterial({
    side: DoubleSide, alphaTest: 0.45, emissive: new Color(0.34, 0.18, 0.24),
  });
  // Blossom masses: the soft body of each crown, glowing faintly in the moonlight.
  // Its glow follows the vertex colours (deep rose underneath, pale on top), so a
  // mass keeps its shape and depth instead of reading as a flat pink cut-out.
  // A fine speckle (cells about one flower across, in the piece's own space) breaks
  // each mass into lighter and darker blossoms, and the colour leans to pale sakura.
  const canopy = new MeshLambertMaterial({ vertexColors: true, emissive: new Color(0.3, 0.22, 0.26) });
  const shadeGlow = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSgLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vSgLocal = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSgLocal;\nfloat sgCluster = 1.0;\n' + VNOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
  // soft blobs (no hard cells, so no facets up close)
  vec3 sgP = vSgLocal * 17.0;
  float sgH = sin(sgP.x) * sin(sgP.y * 1.3 + sgP.x * 0.4) * sin(sgP.z * 1.1 - sgP.y * 0.3);
  float sgSpeck = 0.9 + 0.14 * sgH;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.98, 0.84, 0.90), 0.48) * sgSpeck;`)
      .replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= diffuseColor.rgb;')
      // Lacy rims: where a mass turns away from the viewer, irregular clusters
      // (about one blossom spray across) drop out, so each crown's outline breaks
      // into sprays with sky between them instead of a smooth pink balloon edge.
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    // fine irregular value noise (two octaves, ~a few blossoms across): gaps only
    // toward the rims, never round holes in the faces turned to the viewer
    float sgFacing = abs(dot(normal, normalize(vViewPosition)));
    float sgN = sgVnoise(vSgLocal * 15.0) * 0.62 + sgVnoise(vSgLocal * 37.0 + 7.3) * 0.38;
    float sgEdge = smoothstep(0.7, 0.15, sgFacing);
    if (sgN < sgEdge * 0.9) discard;
    sgCluster = smoothstep(0.22, 0.78, sgN);
  }`)
      // Shadowed pockets between the sprays (deeper rose), so a crown reads as many
      // blossom clusters rather than one smooth mass.
      .replace('#include <lights_fragment_begin>', `diffuseColor.rgb *= mix(0.74, 1.06, sgCluster);
  totalEmissiveRadiance *= mix(0.66, 1.1, sgCluster);
#include <lights_fragment_begin>`);
    nearFade(shader);
  };
  const flowerTint = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSgTint;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    vec3 c = floor(position * 6.0);   // one cell ~ one flower (in the kit's own space)
    float h = fract(sin(dot(c, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    vSgTint = h < 0.25 ? vec3(0.98, 0.80, 0.87) : h < 0.5 ? vec3(0.99, 0.86, 0.91)
            : h < 0.8 ? vec3(1.0, 0.93, 0.95) : vec3(0.95, 0.70, 0.80);
  }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSgTint;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= vSgTint;');
  };
  // When the camera passes through a crown (free roaming by the island tree), the
  // blossom dissolves (dithered) instead of filling the screen.
  const nearFade = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSgWorld;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
  #ifdef USE_INSTANCING
  vSgWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  #else
  vSgWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSgWorld;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  {
    float sgNear = smoothstep(1.6, 3.6, distance(vSgWorld, cameraPosition));
    vec2 sgD = floor(gl_FragCoord.xy);
    float sgDither = fract(52.9829189 * fract(dot(sgD, vec2(0.06711056, 0.00583715))));
    if (sgNear < sgDither) discard;
  }`);
  };
  canopy.onBeforeCompile = shadeGlow;
  canopy.customProgramCacheKey = () => 'sgCanopy';
  blossom.onBeforeCompile = (sh) => { flowerTint(sh); nearFade(sh); };
  blossom.customProgramCacheKey = () => 'sgBlossom';
  const plant = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, emissive: 0x030605 });
  disposables.push(bark, blossom, canopy, plant);
  if (sway) {
    // A gentle breeze: the higher a vertex (in the piece's own space), the more it moves.
    const breeze = (amp) => (shader) => {
      shader.uniforms.uTime = uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
  vec3 wp = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
  #else
  vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
  #endif
  float h = max(position.y, 0.0);
  float ph = wp.x * 0.35 + wp.z * 0.27;
  transformed.x += sin(uTime * 0.8 + ph) * ${amp} * h;
  transformed.z += cos(uTime * 0.6 + ph * 1.3) * ${amp} * 0.7 * h;`);
    };
    blossom.onBeforeCompile = (sh) => { breeze('0.006')(sh); flowerTint(sh); nearFade(sh); };
    blossom.customProgramCacheKey = () => 'sgBlossomSway';
    canopy.onBeforeCompile = (sh) => { breeze('0.006')(sh); shadeGlow(sh); };
    canopy.customProgramCacheKey = () => 'sgCanopySway';
    plant.onBeforeCompile = breeze('0.03');
    plant.customProgramCacheKey = () => 'sgPlantSway';
  }

  // --- petals: they leave the big tree and drift across the foreground ---
  // Most leave the hero tree (foreground); some leave the island tree (over the pond).
  const petalCount = Math.round((reducedMotion ? 18 : 150) * Math.max(0.5, s));
  const pPos = new Float32Array(petalCount * 3);
  const pSeed = new Float32Array(petalCount * 4);
  for (let i = 0; i < petalCount; i++) {
    const w = rand();
    if (w < 0.25) {
      // carried by the breeze into the foreground of the start view (every screen
      // shape sees these, portrait phones included)
      pPos[i * 3] = -4 + rand() * 13;
      pPos[i * 3 + 1] = 3.5 + rand() * 2.5;
      pPos[i * 3 + 2] = -2 + rand() * 9;
    } else {
      const src = w < 0.62 ? TREES[0] : w < 0.82 ? TREES[1] : TREES[2 + (i % (TREES.length - 2))];
      const big = src === TREES[0];
      pPos[i * 3] = src[1] - (big ? 2 + rand() * 7 : rand() * 4);
      pPos[i * 3 + 1] = (big ? 4.5 : 3.2) + rand() * (big ? 4 : 2.5);
      pPos[i * 3 + 2] = src[2] - 2 + rand() * (big ? 9 : 5);
    }
    pSeed[i * 4] = rand() * 40;
    pSeed[i * 4 + 1] = (0.16 + rand() * 0.2) * (reducedMotion ? 0.4 : 1);
    pSeed[i * 4 + 2] = 0.3 + rand() * 0.8;
    pSeed[i * 4 + 3] = 2.6 + rand() * 2.4;
  }
  const petalGeo = new BufferGeometry();
  petalGeo.setAttribute('position', new BufferAttribute(pPos, 3));
  petalGeo.setAttribute('aSeed', new BufferAttribute(pSeed, 4));
  const petalMat = new ShaderMaterial({
    uniforms: { uTime: uPetalTime, uPixelRatio: { value: 1 }, uFall: { value: 6 } },
    vertexShader: PETAL_VERT, fragmentShader: PETAL_FRAG,
    transparent: true, depthWrite: false,
  });
  const petals = add(new Points(petalGeo, petalMat));
  petals.name = 'petals';
  petals.frustumCulled = false;
  disposables.push(petalGeo, petalMat);

  // A few petals always drift past the viewer, wherever the camera is: they live in
  // a box that wraps around a point a little ahead of the camera (shader only).
  const nearCount = Math.round((reducedMotion ? 6 : 28) * Math.max(0.4, s));
  const nPos = new Float32Array(nearCount * 3), nSeed = new Float32Array(nearCount * 4);
  for (let i = 0; i < nearCount; i++) {
    nPos.set([rand() * 16, rand() * 6, rand() * 16], i * 3);
    nSeed.set([rand() * 40, 0.5 + rand() * 0.6, 0.4 + rand() * 0.9, 2.6 + rand() * 2.2], i * 4);
  }
  const nearGeo = new BufferGeometry();
  nearGeo.setAttribute('position', new BufferAttribute(nPos, 3));
  nearGeo.setAttribute('aSeed', new BufferAttribute(nSeed, 4));
  const nearMat = new ShaderMaterial({
    uniforms: { uTime: uPetalTime, uPixelRatio: { value: 1 } },
    vertexShader: NEAR_PETAL_VERT, fragmentShader: PETAL_FRAG, transparent: true, depthWrite: false,
  });
  const nearPetals = add(new Points(nearGeo, nearMat));
  nearPetals.name = 'petals:near';
  nearPetals.frustumCulled = false;
  disposables.push(nearGeo, nearMat);

  // Petals that have landed: lying on the water, turning and drifting slowly
  // (thickest under the trees, a scatter over the pond and the foreground).
  const floatCount = Math.round((reducedMotion ? 60 : 170) * Math.max(0.45, s));
  const fGeo = new PlaneGeometry(0.11, 0.075).rotateX(-Math.PI / 2);
  const fMat = new ShaderMaterial({
    uniforms: { uTime }, vertexShader: FLOAT_PETAL_VERT, fragmentShader: FLOAT_PETAL_FRAG,
    transparent: true, depthWrite: false, side: DoubleSide,
  });
  const floating = new InstancedMesh(fGeo, fMat, floatCount);
  const fo = new Object3D();
  const fSeed = new Float32Array(floatCount * 2);
  let placed = 0;
  for (let tries = 0; placed < floatCount && tries < floatCount * 30; tries++) {
    const w = rand();
    let x, z;
    if (w < 0.55) {
      const src = w < 0.35 ? TREES[0] : TREES[1 + Math.floor(rand() * (TREES.length - 1))];
      x = src[1] + (rand() - 0.65) * 12; z = src[2] + (rand() - 0.5) * 10;
    } else if (w < 0.8) { x = -8 + rand() * 18; z = -2 + rand() * 14; }       // the start view's foreground
    else { x = -22 + rand() * 44; z = -40 + rand() * 50; }
    if (waterDist(x, z) < 0.4) continue;
    fo.position.set(x, 0.012, z);
    fo.rotation.set(0, rand() * Math.PI * 2, 0);
    const sc = 0.7 + rand() * 0.8;
    fo.scale.set(sc, 1, sc);
    fo.updateMatrix();
    floating.setMatrixAt(placed, fo.matrix);
    fSeed.set([rand() * 50, rand()], placed * 2);
    placed++;
  }
  floating.count = placed;
  fGeo.setAttribute('aSeed', new InstancedBufferAttribute(fSeed, 2));
  floating.name = 'petals:water';
  floating.frustumCulled = false;
  add(floating);
  disposables.push(fGeo, fMat, { dispose: () => floating.dispose() });

  // (The mist moved to world/atmosphere.js: pond layers, lake banks, puffs.)

  // --- the Blender kit: trees and shoreline plants ---
  let dead = false;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  // `ready` settles once the trees are in the scene (or the kit failed): the opening
  // waits for it, so the sakura shot never starts on an empty sky.
  const ready = loader.loadAsync(KIT_URL).then((gltf) => {
    if (dead) return;
    const kit = {};
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.computeVertexNormals();
      kit[o.name] = o.geometry;
      if (o.material.map && !blossom.map) {
        blossom.map = o.material.map;           // the painted sakura flower (with alpha)
        blossom.emissiveMap = o.material.map;   // a soft glow from within the petals
        blossom.needsUpdate = true;
        disposables.push(o.material.map);
      }
      disposables.push(o.geometry);
      o.material.dispose();
    });
    for (const [piece, x, z, sc, yaw] of TREES) {
      const y = groundAt(x, z) - 0.12;
      for (const [part, mat] of [['_Wood', bark], ['_Canopy', canopy], ['_Blossom', blossom]]) {
        const g = kit[piece + part];
        if (!g) continue;
        const m = add(new Mesh(g, mat));
        m.name = piece + part;
        m.position.set(x, y, z);
        m.rotation.y = yaw;
        m.scale.setScalar(sc);
      }
    }
    plantShore(kit);
  }).catch((err) => console.warn('Cherry kit failed to load (the garden just has fewer plants).', err));

  // Vegetation in natural groups: each kind is planted as clusters (a centre and a
  // few members around it), centred on the landings, the tree feet, the island edge
  // and random shore spots: thick in places, thin or absent elsewhere.
  function plantShore(kit) {
    const landings = [BRIDGE.start, BRIDGE.end, { x: ZIGZAG[0][0], z: ZIGZAG[0][1] },
      { x: ZIGZAG[ZIGZAG.length - 1][0], z: ZIGZAG[ZIGZAG.length - 1][1] }, PIER.start];
    const treeFeet = TREES.map(([, x, z]) => ({ x, z }));
    const shoreSpot = (o0, o1) => {
      for (let tries = 0; tries < 12; tries++) {
        const p = SHORE_POINTS[Math.floor(rand() * SHORE_POINTS.length)];
        const wx = p.x - p.nx * 2.5, wz = p.z - p.nz * 2.5;
        if (navDist(wx, wz) < waterDist(wx, wz) - 0.05) continue; // by the pier / bridge
        if (!clearOfLanterns(p.x, p.z)) continue;
        const off = o0 + rand() * (o1 - o0);
        return { x: p.x + p.nx * off, z: p.z + p.nz * off };
      }
      return null;
    };
    const islandSpot = () => {
      const a = rand() * Math.PI * 2, r = ISLAND.r * (0.72 + rand() * 0.22);
      return { x: ISLAND.x + Math.cos(a) * r, z: ISLAND.z + Math.sin(a) * r };
    };
    const pick = (list) => list[Math.floor(rand() * list.length)];
    const tmp = new Object3D();
    // [piece, groups, members per group, group radius, scale range, land only,
    //  where: [landing, tree foot, island, shore] weights, shore offset range]
    const kinds = [
      ['Kit_GrassTuft', Math.round(34 * s) + 12, [4, 9], 1.3, [0.8, 1.6], true, [0.3, 0.15, 0.1, 0.45], [0.2, 3.2]],
      ['Kit_GrassTall', Math.round(20 * s) + 8, [3, 7], 1.1, [0.8, 1.3], true, [0.2, 0.2, 0.1, 0.5], [0.4, 3.0]],
      ['Kit_Reeds', Math.round(16 * s) + 6, [2, 5], 0.9, [0.7, 1.15], false, [0.25, 0, 0.1, 0.65], [-0.5, 0.7]],
      ['Kit_Iris', Math.round(7 * s) + 4, [2, 4], 0.6, [0.85, 1.2], false, [0.5, 0, 0.15, 0.35], [-0.2, 0.9]],
      ['Kit_Shrub', Math.round(9 * s) + 6, [1, 3], 1.1, [0.7, 1.5], true, [0.3, 0.3, 0.25, 0.15], [1.2, 3.5]],
      ['Kit_Groundcover', Math.round(14 * s) + 6, [3, 6], 0.9, [0.9, 1.6], true, [0.35, 0.35, 0.15, 0.15], [0.6, 3.0]],
    ];
    for (const [piece, groups, [m0, m1], gr, [s0, s1], landOnly, where, [o0, o1]] of kinds) {
      const g = kit[piece];
      if (!g) continue;
      const max = groups * m1;
      const mesh = new InstancedMesh(g, plant, max);
      mesh.name = piece;
      let n = 0;
      for (let k = 0; k < groups; k++) {
        const w = rand();
        let c;
        if (w < where[0]) { const L = pick(landings); const a = rand() * 6.283, r = 1.2 + rand() * 2.2; c = { x: L.x + Math.cos(a) * r, z: L.z + Math.sin(a) * r }; }
        else if (w < where[0] + where[1]) { const T = pick(treeFeet); const a = rand() * 6.283, r = 0.8 + rand() * 2.6; c = { x: T.x + Math.cos(a) * r, z: T.z + Math.sin(a) * r }; }
        else if (w < where[0] + where[1] + where[2]) c = islandSpot();
        else c = shoreSpot(o0, o1);
        if (!c) continue;
        const members = m0 + Math.floor(rand() * (m1 - m0 + 1));
        for (let j = 0; j < members && n < max; j++) {
          const a = rand() * 6.283, r = gr * Math.sqrt(rand()) * (j === 0 ? 0 : 1);
          const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
          if (landOnly && waterDist(x, z) > -0.15) continue;   // on the bank, not in the shallows
          if (navDist(x, z) > 0.4) continue;                    // never out in open water
          if (!clearOfLanterns(x, z)) continue;
          if (Math.hypot(x - PAVILION.x, z - PAVILION.z) < 3.4) continue; // the pavilion floor
          const sc = (s0 + rand() * (s1 - s0)) * (j === 0 ? 1.1 : 1);  // the centre of a group is the fullest
          tmp.position.set(x, Math.max(groundAt(x, z), 0) - 0.04, z);
          tmp.rotation.set((rand() - 0.5) * 0.12, rand() * Math.PI * 2, (rand() - 0.5) * 0.12);
          tmp.scale.set(sc, sc * (piece === 'Kit_Shrub' ? 0.8 + rand() * 0.4 : 1), sc);
          tmp.updateMatrix();
          mesh.setMatrixAt(n++, tmp.matrix);
        }
      }
      mesh.count = n;
      add(mesh);
      disposables.push({ dispose: () => mesh.dispose() });
    }
  }

  return {
    ready,
    // A breeze: petals rush along for a few seconds (strength ~1), then calm.
    gust(v = 1) { gustV = Math.max(gustV, v); },
    update(dt, t) {
      uTime.value = t;
      uPetalTime.value += dt * (1 + gustV * 1.6);
      gustV = Math.max(0, gustV - dt * 0.35);
      petalMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
      nearMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    },
    dispose() {
      dead = true;
      for (const ob of objects) scene.remove(ob);
      for (const d of disposables) d.dispose();
    },
  };
}
