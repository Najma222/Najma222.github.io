// The garden's structures, from the Blender garden kit (public/models/garden/
// garden_kit.glb; source in assets/prototypes/sg_garden_kit_source.blend):
//   - each project lantern's support (cedar arms, the west-bank deck frame,
//     the pavilion eave), at the positions lanternSupports.js computed
//   - the low zigzag plank bridge and the stepping stone (procedural, simple)
//   - the island pavilion (About) and two snow-viewing stone lanterns
// Everything is static, so it is merged into one mesh per material (wood, roof,
// stone, warm glow): 4 draw calls in all. All of it is on the reflection layer.
// If the kit fails to load the lanterns still hang where they are and every
// interaction works; only the structures are missing (a console warning says so).
import {
  BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, IcosahedronGeometry, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, PointLight, Quaternion, Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KIT_HOOKS, PAVILION_SCALE, STONE_TOP, PAVILION_FLOOR_Y } from './lanternSupports.js';
import { BRIDGE, PAVILION, YUKIMI, ZIGZAG } from './pond.js';
import { groundAt } from './shore.js';
import { lanternLights, MAX_LANTERN_LIGHTS } from './water.js';
import { mulberry32 } from './sky.js';

import { REFLECT_LAYER } from './layers.js';
import { LOOK_BLENDER } from '../core/look.js';
const KIT_URL = `${import.meta.env.BASE_URL}models/garden/garden_kit.glb`;
// The moon-viewing pavilion (About): the approved azumaya / tea-house hybrid,
// source assets/prototypes/sg_pavilion_final.blend (scripts/sg_buildings.py).
// v2 = the approved pavilion + a moon-viewing platform and railing (sg_pavilion_v2.py)
const PAVILION_URL = `${import.meta.env.BASE_URL}models/garden/pavilion_v2.glb`;
const MAT_OF = {
  SG_DarkCedar: 'wood', SG_RoofBark: 'roof', SG_Granite: 'stone', SG_WarmGlow: 'glow',
  SG_Bldg_Timber: 'wood', SG_Bldg_TimberWorn: 'wood', SG_Bldg_Fascia: 'wood', SG_Bldg_Plaster: 'wood',
  SG_Bldg_Tatami: 'wood', SG_Bldg_Roof: 'roof', SG_Bldg_Bronze: 'roof', SG_Bldg_Shoji: 'shoji',
};
const YUKIMI_SCALE = 1.15;
const DECK_PLANK_Y = 0.3;

let kitPromise = null;
let pavilionPromise = null;
function loadPavilion() {
  if (!pavilionPromise) {
    pavilionPromise = new GLTFLoader().loadAsync(PAVILION_URL).then((gltf) => {
      const root = gltf.scene;
      root.updateMatrixWorld(true);
      const parts = [];
      let hook = null;
      root.traverse((o) => {
        if (o.isMesh) {
          const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
          for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
          parts.push({ mat: MAT_OF[o.material.name] || 'wood', geo: g });
        }
        else if (o.name.startsWith('SG_Bldg_Hook')) hook = new Vector3().setFromMatrixPosition(o.matrixWorld);
      });
      root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      return { parts, hook };
    });
  }
  return pavilionPromise;
}
// Loaded once: { pieces: { Kit_Arm: [{ mat, geo }], ... }, hooks: { Kit_Arm: Vector3 } }.
export function loadGardenKit() {
  if (!kitPromise) {
    kitPromise = new GLTFLoader().loadAsync(KIT_URL).then((gltf) => {
      const root = gltf.scene;
      root.updateMatrixWorld(true);
      const pieces = {}, hooks = {};
      for (const node of root.children) {
        if (!node.name.startsWith('Kit_')) continue;
        const list = pieces[node.name] = [];
        node.traverse((o) => {
          if (o.isMesh) {
            const geo = o.geometry.clone().applyMatrix4(o.matrixWorld); // kit piece origin = world origin
            list.push({ mat: MAT_OF[o.material.name] || 'wood', geo });
          } else if (o.name.endsWith('_Hook')) {
            hooks[node.name] = new Vector3().setFromMatrixPosition(o.matrixWorld);
          }
        });
      }
      root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      return { pieces, hooks };
    });
  }
  return kitPromise;
}

const tmpM = new Matrix4(), tmpQ = new Quaternion(), tmpP = new Vector3(), tmpS = new Vector3();
const UP = new Vector3(0, 1, 0);
function placeMatrix(x, y, z, yaw, s) {
  return tmpM.compose(tmpP.set(x, y, z), tmpQ.setFromAxisAngle(UP, yaw), tmpS.setScalar(s));
}

// Plain geometry helpers: everything ends non-indexed, position + normal only.
function clean(g) {
  if (g.attributes.uv) g.deleteAttribute('uv');
  const n = g.index ? g.toNonIndexed() : g;
  if (n !== g) g.dispose();
  return n;
}
function beam(a, b, w, h) {
  const d = new Vector3().subVectors(b, a);
  const g = new BoxGeometry(d.length(), h, w);
  const yaw = Math.atan2(-d.z, d.x);
  g.applyMatrix4(placeMatrix((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, yaw, 1));
  return clean(g);
}
function post(x, z, y0, y1, w) {
  const g = new BoxGeometry(w, y1 - y0, w);
  g.translate(x, (y0 + y1) / 2, z);
  return clean(g);
}

// A natural flat-topped stone (the stepping stone under an arm, and its companions).
function flatStone(rand, x, z, rx, rz, top, depth) {
  const g = new IcosahedronGeometry(1, 1); // non-indexed already
  if (g.attributes.uv) g.deleteAttribute('uv');
  const pos = g.attributes.position;
  const seen = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    if (!seen.has(key)) seen.set(key, 0.85 + rand() * 0.25);
    const k = seen.get(key);
    const y = Math.min(pos.getY(i) * k, 0.55);
    pos.setXYZ(i, pos.getX(i) * k * rx, y * depth, pos.getZ(i) * k * rz);
  }
  g.computeVertexNormals();
  g.applyMatrix4(placeMatrix(x, top - 0.55 * depth, z, rand() * 6, 1));
  return g;
}

// Zigzag plank bridge: two parallel planks per span, a cross-beam and two short
// posts at every joint.
function zigzagParts(out) {
  const P = ZIGZAG.map(([x, z]) => new Vector3(x, DECK_PLANK_Y, z));
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1];
    const d = new Vector3().subVectors(b, a).normalize();
    const side = new Vector3(-d.z, 0, d.x);
    const ext = d.clone().multiplyScalar(0.18);
    for (const off of [-0.17, 0.17]) {
      const o = side.clone().multiplyScalar(off);
      out.wood.push(beam(a.clone().sub(ext).add(o), b.clone().add(ext).add(o), 0.3, 0.06));
    }
  }
  for (let i = 0; i < P.length; i++) {
    const a = P[i];
    const d = new Vector3().subVectors(P[Math.min(i + 1, P.length - 1)], P[Math.max(i - 1, 0)]).normalize();
    const side = new Vector3(-d.z, 0, d.x);
    const l = a.clone().addScaledVector(side, -0.45), r = a.clone().addScaledVector(side, 0.45);
    l.y = r.y = DECK_PLANK_Y - 0.07;
    out.wood.push(beam(l, r, 0.1, 0.08));
    for (const e of [l, r]) out.wood.push(post(e.x, e.z, -0.8, DECK_PLANK_Y - 0.03, 0.09));
  }
}

// A box from a to b (any slope), w wide, h thick: planks and rails on the arch.
const _x = new Vector3(), _y = new Vector3(), _z = new Vector3(), _basis = new Matrix4();
function slab(a, b, w, h) {
  const d = new Vector3().subVectors(b, a);
  const g = new BoxGeometry(d.length(), h, w);
  _x.copy(d).normalize();
  _z.crossVectors(_x, UP).normalize();
  _y.crossVectors(_z, _x);
  _basis.makeBasis(_x, _y, _z).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  g.applyMatrix4(_basis);
  return clean(g);
}

// Approved garden paths (Blender composition prototype): a low arched dark-wood
// bridge over the island <-> east-bank channel, a mossy path along the east bank
// and a few stepping stones at two shore landings (never across the pond).
function gardenPaths(out, rand) {
  // --- arched bridge (soribashi) on the BRIDGE footprint (already a star blocker)
  const A = new Vector3(BRIDGE.start.x, 0, BRIDGE.start.z), B = new Vector3(BRIDGE.end.x, 0, BRIDGE.end.z);
  const ya = Math.max(0.45, groundAt(A.x, A.z) + 0.05), yb = Math.max(0.45, groundAt(B.x, B.z) + 0.05);
  const dir = new Vector3().subVectors(B, A); const L = dir.length(); dir.normalize();
  const side = new Vector3(-dir.z, 0, dir.x);
  const deck = (t) => new Vector3(A.x + dir.x * L * t, ya + (yb - ya) * t + 1.15 * Math.sin(Math.PI * t), A.z + dir.z * L * t);
  const N = 26;
  for (let i = 0; i < N; i++) out.wood.push(slab(deck(i / N), deck((i + 0.92) / N), 1.9, 0.07));
  for (const s of [-1, 1]) {
    const off = side.clone().multiplyScalar(s * 0.98);
    for (let i = 0; i < 16; i++) {
      const a = deck(i / 16).add(off), b = deck((i + 1) / 16).add(off);
      out.wood.push(slab(a.clone().setY(a.y - 0.08), b.clone().setY(b.y - 0.08), 0.14, 0.16));   // stringer
      out.wood.push(slab(a.clone().setY(a.y + 0.82), b.clone().setY(b.y + 0.82), 0.08, 0.07));   // hand rail
    }
    for (let i = 0; i <= 16; i += 2) {
      const p = deck(i / 16).add(off);
      out.wood.push(post(p.x, p.z, p.y - 0.06, p.y + 0.86, 0.09));
    }
    for (const t of [0.22, 0.5, 0.78]) {
      const p = deck(t).add(side.clone().multiplyScalar(s * 0.75));
      out.wood.push(post(p.x, p.z, -0.7, p.y - 0.08, 0.16));                                     // piles
    }
  }
  // --- mossy path along the east bank, from the bridge foot toward the east lantern
  const keys = [[24.6, -29.2], [25.6, -25.4], [25.4, -21.6], [24.4, -18.8]];
  const pts = [];
  for (let i = 0; i < keys.length - 1; i++) {
    for (let k = 0; k < 8; k++) {
      const t = k / 8;
      pts.push([keys[i][0] + (keys[i + 1][0] - keys[i][0]) * t, keys[i][1] + (keys[i + 1][1] - keys[i][1]) * t]);
    }
  }
  pts.push(keys[keys.length - 1]);
  const pos = [];
  const edge = (i, s) => {
    const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    const w = 0.55 + 0.12 * Math.sin(i * 1.7);
    const x = pts[i][0] + (-dz / l) * w * s, z = pts[i][1] + (dx / l) * w * s;
    return [x, groundAt(x, z) + 0.04, z];
  };
  for (let i = 0; i < pts.length - 1; i++) {
    const a0 = edge(i, -1), a1 = edge(i, 1), b0 = edge(i + 1, -1), b1 = edge(i + 1, 1);
    pos.push(...a0, ...a1, ...b1, ...a0, ...b1, ...b0);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // both windings: the strip reads from above whatever its orientation
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  out.moss.push(g);
  // --- stepping stones: the island's west landing and the west bank by the pier
  for (const [x, z, rx, rz] of [[5.9, -27.1, 0.55, 0.45], [5.1, -27.8, 0.45, 0.4], [5.7, -28.6, 0.4, 0.35]]) {
    out.stone.push(flatStone(rand, x, z, rx, rz, Math.max(0.12, groundAt(x, z) + 0.1), 0.6));
  }
  for (const [x, z, rx, rz] of [[-24.6, -16.6, 0.55, 0.45], [-25.4, -15.0, 0.5, 0.42], [-25.9, -13.4, 0.45, 0.4]]) {
    out.stone.push(flatStone(rand, x, z, rx, rz, Math.max(0.12, groundAt(x, z) + 0.1), 0.6));
  }
}

export function createGarden(scene, lanterns, settings = {}) {
  const group = [];
  const disposables = [];
  let dead = false;
  // The pavilion's warm shoji light: a soft point light that reaches its floor and
  // the water just in front (not on low, like the lanterns' lights), and its warm
  // streak on the water (a lake-shader light slot, all tiers). Added now, at boot,
  // so the light count never changes after the shaders are compiled.
  let shojiLight = null;
  if (LOOK_BLENDER && settings.name && settings.name !== 'low') {
    shojiLight = new PointLight(0xffb05a, 3.4, 9.5, 2);
    shojiLight.name = 'pavilionLight';
    shojiLight.position.set(PAVILION.x - 0.3 * PAVILION_SCALE, PAVILION_FLOOR_Y + 1.1 * PAVILION_SCALE, PAVILION.z - 0.6 * PAVILION_SCALE);
    scene.add(shojiLight);
  }
  const SHOJI_SLOT = MAX_LANTERN_LIGHTS - 1 - YUKIMI.length;
  if (SHOJI_SLOT >= lanterns.length) {
    lanternLights.uLanternPos.value[SHOJI_SLOT].set(PAVILION.x, PAVILION_FLOOR_Y + 0.9 * PAVILION_SCALE, PAVILION.z + 1.6 * PAVILION_SCALE, 0.45);
    lanternLights.uLanternCol.value[SHOJI_SLOT].setRGB(1.0, 0.66, 0.34);
  }
  // ?look=blender: the Blender kit's own albedos (SG_DarkCedar, SG_RoofBark,
  // SG_Granite) and no emissive lift: moonlight and the lanterns model them.
  const mats = LOOK_BLENDER ? {
    wood: new MeshLambertMaterial({ color: new Color().setRGB(0.07, 0.046, 0.033) }),
    roof: new MeshLambertMaterial({ color: new Color().setRGB(0.045, 0.048, 0.056) }),
    stone: new MeshLambertMaterial({ color: new Color().setRGB(0.16, 0.17, 0.18), flatShading: true }),
    glow: new MeshBasicMaterial({ color: new Color(1.9, 1.15, 0.5) }),
    shoji: new MeshBasicMaterial({ color: new Color(1.05, 0.68, 0.36) }),   // warm paper, lit from within
    moss: new MeshLambertMaterial({ color: new Color().setRGB(0.045, 0.085, 0.055) }),
  } : {
    wood: new MeshLambertMaterial({ color: 0x4a3628, emissive: 0x140d08 }),
    roof: new MeshLambertMaterial({ color: 0x2c2f38, emissive: 0x0b0d14 }),
    stone: new MeshLambertMaterial({ color: 0x8a8f9e, emissive: 0x141829, flatShading: true }),
    glow: new MeshBasicMaterial({ color: new Color(1.9, 1.15, 0.5) }), // stone-lantern fire (HDR)
    shoji: new MeshBasicMaterial({ color: new Color(1.1, 0.75, 0.45) }),
    moss: new MeshLambertMaterial({ color: 0x3d5f5a }),
  };
  disposables.push(...Object.values(mats));

  // Resolves true once the structures are in the scene, false if the kit failed.
  const ready = Promise.all([loadGardenKit(), loadPavilion()]).then(([{ pieces, hooks }, pavilion]) => {
    if (dead) return false;
    // Hook positions in the models must match the numbers lanternSupports.js uses.
    hooks.Pavilion = pavilion.hook && new Vector3(pavilion.hook.x, pavilion.hook.y, pavilion.hook.z);
    const expect = { Kit_Arm: KIT_HOOKS.arm, Kit_DeckFrame: KIT_HOOKS.deck, Pavilion: KIT_HOOKS.eave };
    for (const [name, h] of Object.entries(expect)) {
      const got = hooks[name];
      if (!got || Math.abs(got.x - h.x) + Math.abs(got.y - h.y) + Math.abs(got.z - h.z) > 0.02) {
        console.warn(`garden_kit.glb: ${name} hook moved (${got?.toArray()}); update KIT_HOOKS in lanternSupports.js`);
      }
    }
    const out = { wood: [], roof: [], stone: [], glow: [], shoji: [], moss: [] };
    const add = (name, m) => {
      for (const { mat, geo } of pieces[name] || []) out[mat].push(clean(geo.clone().applyMatrix4(m)));
    };
    const rand = mulberry32(0x9a7de);

    for (const l of lanterns) {
      const h = l.hang;
      if (h.kind === 'arm') {
        add('Kit_Arm', placeMatrix(h.base.x, h.base.y, h.base.z, h.yaw, h.k));
        if (l.slot.base === 'stone') {
          out.stone.push(flatStone(rand, h.base.x, h.base.z, 1.05, 0.9, STONE_TOP, 0.9));
          // two smaller stepping stones leading off toward the bank
          out.stone.push(flatStone(rand, h.base.x + 1.7, h.base.z + 1.3, 0.55, 0.45, 0.16, 0.6));
          out.stone.push(flatStone(rand, h.base.x + 2.9, h.base.z + 2.6, 0.45, 0.4, 0.12, 0.6));
        }
      } else if (h.kind === 'deck') {
        add('Kit_DeckFrame', placeMatrix(h.base.x, h.base.y, h.base.z, h.yaw, h.k));
      }
      // The cord from the hook to the finial.
      const hx = h.kind === 'arm' ? h.base.x + Math.cos(h.yaw) * KIT_HOOKS.arm.x * h.k : l.x;
      const hz = h.kind === 'arm' ? h.base.z - Math.sin(h.yaw) * KIT_HOOKS.arm.x * h.k : l.z;
      out.wood.push(post(hx, hz, h.hookY - h.cord - 0.02, h.hookY, 0.025));
    }
    const pm = placeMatrix(PAVILION.x, PAVILION_FLOOR_Y - 0.03, PAVILION.z, PAVILION.yaw, PAVILION_SCALE);
    for (const { mat, geo } of pavilion.parts) out[mat].push(clean(geo.clone().applyMatrix4(pm)));
    gardenPaths(out, rand);
    YUKIMI.forEach((y, i) => {
      add('Kit_Yukimi', placeMatrix(y.x, groundAt(y.x, y.z) - 0.05, y.z, y.yaw, YUKIMI_SCALE));
      // Its warm light on the water: the free lantern-light slots (only if unused).
      const slot = MAX_LANTERN_LIGHTS - 1 - i;
      if (slot >= lanterns.length) {
        lanternLights.uLanternPos.value[slot].set(y.x, groundAt(y.x, y.z) + 0.9, y.z, 0.45);
        lanternLights.uLanternCol.value[slot].setRGB(1.0, 0.62, 0.3);
      }
    });
    zigzagParts(out);

    for (const [key, list] of Object.entries(out)) {
      if (!list.length) continue;
      const geo = mergeGeometries(list);
      for (const g of list) g.dispose();
      if (!geo) { console.warn(`garden: could not merge ${key}`); continue; }
      const mesh = new Mesh(geo, mats[key]);
      mesh.name = `garden:${key}`;
      mesh.layers.enable(REFLECT_LAYER);
      scene.add(mesh);
      group.push(mesh);
      disposables.push(geo);
    }
    return true;
  }).catch((err) => {
    console.warn('Garden kit failed to load; lanterns keep working without their supports.', err);
    return false;
  });

  // The intro wakes the pavilion: 0 = dark paper, 1 = its normal warm light.
  const shojiBase = mats.shoji.color.clone();
  const shojiSlotW = SHOJI_SLOT >= lanterns.length ? lanternLights.uLanternPos.value[SHOJI_SLOT].w : 0;
  function setGlow(f) {
    const k = Math.max(0, Math.min(1, f));
    mats.shoji.color.copy(shojiBase).multiplyScalar(0.12 + 0.88 * k);
    if (shojiLight) shojiLight.intensity = 3.4 * k;
    if (SHOJI_SLOT >= lanterns.length) lanternLights.uLanternPos.value[SHOJI_SLOT].w = shojiSlotW * k;
  }

  return {
    ready,
    setGlow,
    dispose() {
      dead = true;
      for (const m of group) scene.remove(m);
      for (const d of disposables) d.dispose();
      for (let i = 0; i < YUKIMI.length; i++) {
        const slot = MAX_LANTERN_LIGHTS - 1 - i;
        if (slot >= lanterns.length) lanternLights.uLanternPos.value[slot].w = 0;
      }
      if (SHOJI_SLOT >= lanterns.length) lanternLights.uLanternPos.value[SHOJI_SLOT].w = 0;
      if (shojiLight) scene.remove(shojiLight);
    },
  };
}
