// Lotus, natural clusters with more blooms than leaves: open flowers (pink,
// blush, ivory, some half open), buds at several stages, flat and raised leaves, from the Blender lotus
// kit (public/models/lotus_kit.glb; source in assets/prototypes/
// sg_garden_kit_source.blend). Placed by hand, irregularly, by the zigzag
// bridge, the island, the west cove and the east bank, plus two drifting leaves.
// The moonlight path, the spawn area and the water in front of every lantern
// stay open (checked at load; a dev warning names anything that strays in).
// Everything is merged into ONE mesh (one draw call); a gentle sway runs in the
// vertex shader on high / medium.
import { DoubleSide, Matrix4, Mesh, MeshLambertMaterial, Quaternion, Euler, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { reducedMotion } from '../core/quality.js';
import { MOON_DIR } from './sky.js';
import { activeLanternSlots, SPAWN, waterDist } from './pond.js';
import { BEHIND } from '../player/followCam.js';
import { buildRoute } from './boatRoute.js';
import { mulberry32 } from './sky.js';

const KIT_URL = `${import.meta.env.BASE_URL}models/garden/lotus_kit.glb`;

// Natural, restrained clusters (the approved Blender composition): flat and
// raised leaves of different sizes, one or two flowers and a bud or two each, kept
// clear of the boat's route, the moonlight path, the spawn area and every lantern's
// reflection. Seeded, so the garden looks the same on every visit.
// [cx, cz, leaves]
const CLUSTERS = [[15.8, -8.8, 7], [5.0, -33.4, 6], [-21.4, -24.6, 7], [-0.6, -33.6, 5], [18.6, -24.4, 6]];
// The boat's route for the lanterns that exist (pond.js activeLanternSlots), built
// once, when the lotus is first placed (after main.js has set the lantern count).
let routeSamples = null;
const clearOfRoute = (x, z, r) => {
  routeSamples ??= buildRoute(activeLanternSlots().length).curve.getSpacedPoints(300);
  return routeSamples.every((p) => (p.x - x) ** 2 + (p.z - z) ** 2 >= r * r);
};
// Open-water rules (same as the composition was designed with).
const CAM_Z = SPAWN.z + BEHIND;
const MOON_SLOPE = MOON_DIR.x / -MOON_DIR.z;
function strayReason(x, z) {
  if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 4.2) return 'spawn area';
  if (z < CAM_Z && Math.abs(x - (CAM_Z - z) * MOON_SLOPE) < 3) return 'moonlight path';
  for (const s of activeLanternSlots()) {
    if (z > s.z - 1 && z < s.z + 7 && Math.abs(x - s.x) < 1.9) return 'a lantern reflection';
  }
  if (waterDist(x, z) < 0.2) return 'land';
  return null;
}

// Proportions (kit sizes: leaf pads 2 m across, raised leaf 1.25 m tall, an open
// flower 0.7 m tall on its stem): as on a real lotus the flower is held ABOVE its
// leaves. Flowers are placed first, a little larger and with slightly taller stems
// (scaleY); raised leaves are smaller and keep their distance from the flowers, so
// they never swallow a bloom; flat pads vary from small to medium.
const FLOWER_STEM = 1.22;                       // flower / bud height stretch
const RAISED_GAP = 1.5;                         // raised leaf <-> flower, metres
// [piece, x, y, z, scale, yaw, tiltX, tiltZ, scaleY?]
function placements() {
  const rand = mulberry32(0x10705);
  const out = [];
  const ok = (x, z, r) => waterDist(x, z) >= 0.7 && clearOfRoute(x, z, r) && !strayReason(x, z);
  const blooms = [];                            // flower positions (raised leaves keep away)
  const nearBloom = (x, z, d) => blooms.some((b) => Math.hypot(b[0] - x, b[1] - z) < d);
  for (const [cx, cz, leaves] of CLUSTERS) {
    if (!ok(cx, cz, 3.0)) continue;
    const put = (piece, r0, r1, s0, s1, y0, y1, tilt, sy = 1, avoid = 0) => {
      for (let tries = 0; tries < 10; tries++) {
        const a = rand() * Math.PI * 2, r = r0 + rand() * (r1 - r0);
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        if (!ok(x, z, 1.9) || (avoid && nearBloom(x, z, avoid))) continue;
        out.push([piece, x, y0 + rand() * (y1 - y0), z, s0 + rand() * (s1 - s0), rand() * 6.28, (rand() - 0.5) * tilt, (rand() - 0.5) * tilt, sy]);
        return [x, z];
      }
      return null;
    };
    // open flowers and buds first: they are the point of the cluster
    // (v3 balance: more blooms than before, fewer leaves) open flowers in pink,
    // blush and ivory, some only half open; buds at different stages
    const flowers = 2 + (rand() < 0.55 ? 1 : 0);
    for (let i = 0; i < flowers; i++) {
      const at = put(rand() < 0.55 ? 'Kit_FlowerPink' : 'Kit_FlowerIvory', 0.2, 1.1, 1.25, 1.6, 0, 0.08, 0.1, FLOWER_STEM * (0.95 + rand() * 0.3));
      if (at) { blooms.push(at); out[out.length - 1].push(pickTint(rand), rand() < 0.3); }
    }
    const buds = 2 + (rand() < 0.5 ? 1 : 0);
    for (let i = 0; i < buds; i++) {
      // small closed buds low down, larger ones higher (about to open)
      const big = rand() < 0.5;
      put('Kit_Bud', 0.4, 1.5, big ? 1.05 : 0.7, big ? 1.35 : 0.95, 0, 0.1, 0.16, FLOWER_STEM * (big ? 1.15 : 0.9));
    }
    // pads around them: mostly flat and varied, a few small raised ones further out
    for (let i = 0; i < Math.round(leaves * 0.65); i++) {
      if (rand() < 0.25) put('Kit_LeafRaised', 0.9, 2.0, 0.45, 0.68, 0.02, 0.12, 0.2, 1, RAISED_GAP);
      else put(rand() < 0.5 ? 'Kit_LeafFlat' : 'Kit_LeafFlat2', 0.3, 2.0, 0.32, 0.8, 0, 0, 0);
    }
  }
  // Hero blooms (approved 2026-12-24): 3-4 larger flowers, pink and ivory, each
  // with big leaves and a bud, by the foreground shore and the pavilion. The
  // first candidates that pass the open-water rules are used (never evenly spaced).
  let heroes = 0;
  for (const [hx, hz, kind] of HERO_CANDIDATES) {
    if (heroes >= 6) break;
    if (!ok(hx, hz, 2.6)) continue;
    heroes++;
    // A large open bloom held high on its stem, wide pads around (not over) it,
    // one small raised leaf behind, and a bud.
    out.push([kind, hx, 0.02, hz, 2.0 + rand() * 0.35, rand() * 6.28, (rand() - 0.5) * 0.1, (rand() - 0.5) * 0.08, FLOWER_STEM]);
    for (let i = 0; i < 3; i++) {
      const raised = i === 0;
      const a = rand() * 6.28, r = raised ? 1.9 + rand() * 0.6 : 1.0 + rand() * 0.9;
      const x = hx + Math.cos(a) * r, z = hz + Math.sin(a) * r;
      if (!ok(x, z, 1.6)) continue;
      out.push([raised ? 'Kit_LeafRaised' : (rand() < 0.5 ? 'Kit_LeafFlat' : 'Kit_LeafFlat2'), x, raised ? 0.02 : 0, z,
        raised ? 0.7 + rand() * 0.15 : 0.75 + rand() * 0.35, rand() * 6.28, raised ? (rand() - 0.5) * 0.2 : 0, raised ? (rand() - 0.5) * 0.2 : 0]);
    }
    const a = rand() * 6.28;
    const bx = hx + Math.cos(a) * 1.2, bz = hz + Math.sin(a) * 1.2;
    if (ok(bx, bz, 1.6)) out.push(['Kit_Bud', bx, 0.02, bz, 1.4 + rand() * 0.3, rand() * 6.28, 0.12, -0.08, FLOWER_STEM]);
  }
  if (import.meta.env.DEV && heroes < 3) console.warn(`lotus: only ${heroes} hero blooms found open water`);
  return out;
}
// [x, z, flower]: foreground shore first, then around the pavilion island.
// Tints for open flowers: none (as modelled), blush, deeper pink, warm ivory.
const TINTS = [null, [1.0, 0.86, 0.9], [0.96, 0.72, 0.82], [1.0, 0.97, 0.9]];
function pickTint(rand) { return TINTS[Math.floor(rand() * TINTS.length)]; }
const HERO_CANDIDATES = [
  [-9.2, 9.8, 'Kit_FlowerPink'], [-12.5, 2.2, 'Kit_FlowerIvory'],
  [11.8, 3.4, 'Kit_FlowerPink'], [3.2, -26.2, 'Kit_FlowerPink'], [15.6, -27.2, 'Kit_FlowerIvory'],
  [3.6, -35.6, 'Kit_FlowerIvory'], [14.8, -35.0, 'Kit_FlowerPink'],
  [-16.5, -3.5, 'Kit_FlowerPink'], [12.6, -12.5, 'Kit_FlowerIvory'], [-11.5, -30.5, 'Kit_FlowerPink'],
];
const PLACEMENTS = placements();
// The hero blooms actually placed ([x, z] each): the opening aims its meteor beside one.
export const HERO_BLOOMS = PLACEMENTS.filter((p) => /^Kit_Flower/.test(p[0]) && p[4] >= 2.0).map((p) => [p[1], p[3]]);

export function createLotus(scene, settings) {
  const sway = settings.particleScale > 0.4; // high / medium; still on low
  const amp = (reducedMotion ? 0.3 : 1).toFixed(2);
  const uniforms = { uTime: { value: 0 } };
  const mat = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, emissive: 0x0e1418 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    if (sway) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  // World-space (the mesh sits at the origin): taller parts sway more.
  float w = clamp(position.y * 2.0, 0.0, 1.0) * ${amp};
  float ph = position.x * 0.7 + position.z * 0.5;
  transformed.x += sin(uTime * 0.9 + ph) * 0.02 * w;
  transformed.z += cos(uTime * 0.7 + ph) * 0.016 * w;`);
    }
    // Petals (bright, red-leaning vertex colours) glow softly from within so pink
    // stays pink and ivory stays ivory under the blue moonlight; leaves are waxy
    // and catch the sky at grazing angles. Both stay below the bloom threshold.
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  float petal = smoothstep(0.45, 0.8, vColor.r);
  totalEmissiveRadiance += vColor.rgb * 0.32 * petal;
  float fr = pow(1.0 - saturate(abs(dot(normal, normalize(vViewPosition)))), 3.0);
  totalEmissiveRadiance += vec3(0.22, 0.32, 0.5) * fr * 0.45 * (1.0 - petal);`);
  };
  mat.customProgramCacheKey = () => (sway ? 'lotusKitSway' : 'lotusKitStill');

  let mesh = null, geo = null, dead = false;
  new GLTFLoader().loadAsync(KIT_URL).then((gltf) => {
    if (dead) return;
    gltf.scene.updateMatrixWorld(true);
    const kit = {};
    for (const node of gltf.scene.children) {
      const parts = [];
      node.traverse((o) => { if (o.isMesh) parts.push(o.geometry.clone().applyMatrix4(o.matrixWorld)); });
      kit[node.name] = parts;
    }
    const m = new Matrix4(), q = new Quaternion(), e = new Euler(), p = new Vector3(), sc = new Vector3();
    const list = [];
    for (const [name, x, y, z, s, yaw, tx, tz, sy = 1, tint = null, half = false] of PLACEMENTS) {
      // half open: the bloom drawn in (narrower, a little taller)
      const w = half ? 0.72 : 1;
      m.compose(p.set(x, y, z), q.setFromEuler(e.set(tx, yaw, tz, 'YXZ')), sc.set(s * w, s * sy * (half ? 1.12 : 1), s * w));
      for (const g of kit[name] || []) {
        const c = g.clone().applyMatrix4(m);
        const col = c.getAttribute('color');
        if (tint && col) {
          for (let i = 0; i < col.count; i++) {
            if (col.getX(i) < 0.45) continue; // petals only (leaves / stems keep their green)
            col.setXYZ(i, col.getX(i) * tint[0], col.getY(i) * tint[1], col.getZ(i) * tint[2]);
          }
        }
        list.push(c);
      }
    }
    geo = mergeGeometries(list);
    for (const g of list) g.dispose();
    for (const parts of Object.values(kit)) for (const g of parts) g.dispose();
    gltf.scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    if (!geo) { console.warn('lotus: could not merge the kit'); return; }
    mesh = new Mesh(geo, mat);
    mesh.name = 'lotus';
    scene.add(mesh);
  }).catch((err) => console.warn('Lotus kit failed to load (the pond just has no lotus).', err));

  return {
    update(dt, t) { uniforms.uTime.value = t; },
    dispose() {
      dead = true;
      if (mesh) scene.remove(mesh);
      geo?.dispose();
      mat.dispose();
    },
  };
}
