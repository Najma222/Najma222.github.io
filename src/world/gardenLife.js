// Garden life: the cherry trees and vegetation modelled in Blender
// (public/models/garden/cherry_kit_v2.glb; source assets/prototypes/
// sg_cherry_vegetation_kit_v2.blend, generator assets/prototypes/scripts/
// sg_cherry_kit_v2.py), plus drifting blossom petals and slow layered mist.
//   - a hero cherry on the east bank framing the garden, its long limbs reaching
//     over the water; a rounder medium tree by the pavilion; small trees on the far
//     west shore and the distant north-east bank;
//   - each crown = branches + soft blossom masses (deeper pink underneath) + painted
//     sakura flowers on them, so the blossom reads as organic clouds;
//   - grass (tufts and taller meadow grass), reeds with cattails, iris, clipped
//     azalea mounds and ground cover, in natural groups: thick at the landings and
//     the tree feet, thin elsewhere, never in open water;
//   - petals that leave the trees and drift through the foreground and over the pond;
//   - three slow mist layers over the pond.
// Draw calls: trees 3 per tree, plants 1 per kind (instanced), petals 1, mist 2-3.
// The kit is meshopt-compressed; its normals are computed here.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedMesh, Mesh,
  MeshLambertMaterial, Object3D, PlaneGeometry, Points, ShaderMaterial,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { reducedMotion } from '../core/quality.js';
import { mulberry32 } from './sky.js';
import { groundAt } from './shore.js';
import { REFLECT_LAYER } from './layers.js';
import { BRIDGE, ISLAND, PAVILION, PIER, SHORE_POINTS, ZIGZAG, LANTERN_SLOTS, navDist, waterDist } from './pond.js';

const KIT_URL = `${import.meta.env.BASE_URL}models/garden/cherry_kit_v2.glb`;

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
];

// Plants keep away from the open water in front of every lantern (its view and
// its reflection) and from the pier / bridge footprints.
function clearOfLanterns(x, z) {
  for (const s of LANTERN_SLOTS) if (Math.hypot(x - s.x, z - s.z) < 2.2) return false;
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
  gl_PointSize = aSeed.w * uPixelRatio * (26.0 / -mv.z);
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
  float a = smoothstep(0.5, 0.2, length(c * vec2(1.0, 1.8))) * vA * 0.85; // a small oval petal
  if (a < 0.02) discard;
  // moonlit sakura: paler as the petal faces the viewer, deeper rose edge-on
  gl_FragColor = vec4(mix(vec3(0.82, 0.55, 0.66), vec3(0.97, 0.78, 0.86), flip), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const MIST_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const MIST_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
uniform float uStrength;
uniform vec2 uDrift;
uniform vec2 uZ;      // fades in below uZ.x and out toward uZ.y (world z)
varying vec3 vWorld;
void main() {
  // Long low wisps lying along the water (stretched across the view), drifting slowly.
  vec2 p = vWorld.xz * vec2(0.055, 0.2) + uDrift * uTime;
  // Soft drifting banks: a few sines, no texture.
  float n = sin(p.x * 1.7 + sin(p.y * 1.3 + uTime * 0.03) * 1.5) * 0.5 + 0.5;
  n *= sin(p.y * 2.3 - p.x * 0.6 + uTime * 0.02) * 0.5 + 0.5;
  n = smoothstep(0.12, 0.85, n);
  float zf = smoothstep(uZ.x, uZ.x - 8.0, vWorld.z) * (1.0 - smoothstep(uZ.y + 8.0, uZ.y, vWorld.z));
  float side = 1.0 - smoothstep(18.0, 30.0, abs(vWorld.x));
  float near = smoothstep(2.0, 9.0, distance(vWorld.xz, cameraPosition.xz)); // never a sheet on the lens
  float a = n * zf * side * near * uStrength;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createGardenLife(scene, settings, renderer) {
  const rand = mulberry32(0xc4e2a);
  const disposables = [];
  const objects = [];
  const add = (o) => { scene.add(o); objects.push(o); return o; };
  const s = settings.particleScale; // 1 high, less on medium / low
  const sway = s > 0.4 && !reducedMotion;
  const uTime = { value: 0 };

  // --- materials (shared) ---
  const bark = new MeshLambertMaterial({ vertexColors: true, emissive: 0x040304 });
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
      .replace('#include <common>', '#include <common>\nvarying vec3 vSgLocal;\nfloat sgCluster = 1.0;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  // soft blobs (no hard cells, so no facets up close)
  vec3 sgP = vSgLocal * 17.0;
  float sgH = sin(sgP.x) * sin(sgP.y * 1.3 + sgP.x * 0.4) * sin(sgP.z * 1.1 - sgP.y * 0.3);
  float sgSpeck = 0.9 + 0.14 * sgH;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 0.83, 0.89), 0.3) * sgSpeck;`)
      .replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= diffuseColor.rgb;')
      // Lacy rims: where a mass turns away from the viewer, irregular clusters
      // (about one blossom spray across) drop out, so each crown's outline breaks
      // into sprays with sky between them instead of a smooth pink balloon edge.
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    float sgFacing = abs(dot(normal, normalize(vViewPosition)));
    vec3 sgQ = vSgLocal * 8.0;
    float sgN = 0.5 + 0.5 * sin(sgQ.x * 1.7 + sin(sgQ.y * 2.3)) * sin(sgQ.y * 1.9 + sin(sgQ.z * 2.1)) * sin(sgQ.z * 1.6 + sgQ.x * 0.7);
    if (sgN < max(0.1, smoothstep(0.6, 0.08, sgFacing) * 0.85)) discard; // + a few gaps through
    sgCluster = smoothstep(0.15, 0.75, sgN);
  }`)
      // Shadowed pockets between the sprays (deeper rose), so a crown reads as many
      // blossom clusters rather than one smooth mass.
      .replace('#include <lights_fragment_begin>', `diffuseColor.rgb *= mix(0.5, 1.08, sgCluster);
  totalEmissiveRadiance *= mix(0.45, 1.1, sgCluster);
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
  const petalCount = Math.round((reducedMotion ? 12 : 56) * Math.max(0.45, s));
  const pPos = new Float32Array(petalCount * 3);
  const pSeed = new Float32Array(petalCount * 4);
  for (let i = 0; i < petalCount; i++) {
    const w = rand();
    if (w < 0.22) {
      // carried by the breeze into the foreground of the start view (every screen
      // shape sees these, portrait phones included)
      pPos[i * 3] = -4 + rand() * 13;
      pPos[i * 3 + 1] = 3.5 + rand() * 2.5;
      pPos[i * 3 + 2] = -2 + rand() * 9;
    } else {
      const src = w < 0.8 ? TREES[0] : TREES[1];
      const big = src === TREES[0];
      pPos[i * 3] = src[1] - (big ? 2 + rand() * 7 : rand() * 4);
      pPos[i * 3 + 1] = (big ? 4.5 : 3.2) + rand() * (big ? 4 : 2.5);
      pPos[i * 3 + 2] = src[2] - 2 + rand() * (big ? 9 : 5);
    }
    pSeed[i * 4] = rand() * 40;
    pSeed[i * 4 + 1] = (0.16 + rand() * 0.2) * (reducedMotion ? 0.4 : 1);
    pSeed[i * 4 + 2] = 0.3 + rand() * 0.8;
    pSeed[i * 4 + 3] = 2.4 + rand() * 1.8;
  }
  const petalGeo = new BufferGeometry();
  petalGeo.setAttribute('position', new BufferAttribute(pPos, 3));
  petalGeo.setAttribute('aSeed', new BufferAttribute(pSeed, 4));
  const petalMat = new ShaderMaterial({
    uniforms: { uTime, uPixelRatio: { value: 1 }, uFall: { value: 6 } },
    vertexShader: PETAL_VERT, fragmentShader: PETAL_FRAG,
    transparent: true, depthWrite: false,
  });
  const petals = add(new Points(petalGeo, petalMat));
  petals.name = 'petals';
  petals.frustumCulled = false;
  disposables.push(petalGeo, petalMat);

  // --- layered mist: a far bank, a middle drift, a thin low veil (high only) ---
  const mistGeo = new PlaneGeometry(64, 60);
  mistGeo.rotateX(-Math.PI / 2);
  disposables.push(mistGeo);
  const layers = [
    { y: 1.4, z: -30, color: [0.3, 0.32, 0.52], k: 0.26, drift: [0.03, 0.004], zr: [-14, -50] },
    { y: 0.6, z: -22, color: [0.28, 0.3, 0.5], k: 0.28, drift: [-0.024, 0.006], zr: [-6, -44] },
    { y: 0.25, z: -8, color: [0.26, 0.28, 0.46], k: 0.16, drift: [0.018, -0.004], zr: [6, -26] },
  ].slice(0, s > 0.8 ? 3 : 2);
  for (const L of layers) {
    const mat = new ShaderMaterial({
      uniforms: {
        uTime, uColor: { value: new Color(...L.color) }, uStrength: { value: L.k * (s > 0.4 ? 1 : 0.8) },
        uDrift: { value: L.drift }, uZ: { value: L.zr },
      },
      vertexShader: MIST_VERT, fragmentShader: MIST_FRAG,
      transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
    });
    const m = add(new Mesh(mistGeo, mat));
    m.name = 'mist';
    m.position.set(0, L.y, L.z);
    m.renderOrder = 2;
    disposables.push(mat);
  }

  // --- the Blender kit: trees and shoreline plants ---
  let dead = false;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.loadAsync(KIT_URL).then((gltf) => {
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
        m.layers.enable(REFLECT_LAYER);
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
      mesh.layers.enable(REFLECT_LAYER);
      add(mesh);
      disposables.push({ dispose: () => mesh.dispose() });
    }
  }

  return {
    update(dt, t) {
      uTime.value = t;
      petalMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    },
    dispose() {
      dead = true;
      for (const ob of objects) scene.remove(ob);
      for (const d of disposables) d.dispose();
    },
  };
}
