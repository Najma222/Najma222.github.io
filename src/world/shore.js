// The pond's readable edge: a terrain whose height comes from the distance to
// the shoreline (world/pond.js), so the waterline is one seamless curve around
// the pond and the island; a soft cyan waterline glow; stones and moss (the
// plants are the Blender kit, world/gardenLife.js)
// along the shore; and a distant ridge silhouetted on the horizon glow.
// Counts and terrain density scale with the quality tier.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color,
  DodecahedronGeometry, DoubleSide, InstancedMesh, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, Object3D, Group,
} from 'three';
import { mulberry32 } from './sky.js';
import { PAVILION_FLOOR_Y } from './lanternSupports.js';
import { REFLECT_LAYER } from './layers.js';
import { LOOK_BLENDER } from '../core/look.js';
import {
  ISLAND, POND_CENTRE, POND_REACH, SHORE_POINTS, OUTER_SHORE_COUNT, navDist, waterDist,
  BRIDGE, ZIGZAG, PIER,
} from './pond.js';

const RIDGE_RADIUS = 104;
const TERRAIN_REACH = 88; // from the pond centre; stays inside the ridge

// Height of the ground at a point `s` metres onto land (negative: under water).
function groundHeight(x, z, s) {
  if (s <= 0) return Math.max(-1.6, s * 0.4) - 0.05;
  const swell = 0.25 * Math.sin(x * 0.31 + z * 0.17) * Math.sin(z * 0.27 - x * 0.13);
  let h = 0.04 + 2.2 * Math.min(1, s / 12) ** 1.4 + swell * Math.min(1, s / 4);
  // The island is a low mound with a flat top where the pavilion stands.
  const di = Math.hypot(x - ISLAND.x, z - ISLAND.z) / ISLAND.r;
  if (di < 1) {
    h += 0.9 * (1 - di * di);
    const t = Math.min(1, Math.max(0, (0.78 - di) / 0.12)); // 1 inside the pavilion's footprint
    h += (PAVILION_FLOOR_Y - 0.02 - h) * t * t * (3 - 2 * t);
  }
  return h;
}

// Terrain height at (x, z) (for things planted on the bank).
export function groundAt(x, z) {
  return groundHeight(x, z, -waterDist(x, z));
}

// Polar grid around the pond centre: dense rings where the shoreline runs,
// sparse toward the far hills.
function terrainGeometry(segments) {
  // Dense from r = 4: the lantern islets and promontories sit in that band too.
  const rings = [0, 2];
  for (let r = 4; r <= POND_REACH + 3.5; r += 0.8) rings.push(r);
  for (const r of [POND_REACH + 6, POND_REACH + 10, 46, 56, 70, TERRAIN_REACH]) {
    if (r > rings[rings.length - 1] + 1) rings.push(r);
  }
  const R = rings.length;
  const pos = new Float32Array((segments + 1) * R * 3);
  const col = new Float32Array((segments + 1) * R * 3);
  // ?look=blender: dark earth and moss (Blender's banks are nearly black; the
  // moonlight and the lanterns model them).
  const wet = new Color(LOOK_BLENDER ? 0x2a2e38 : 0x6f7aa8);
  const sand = new Color(LOOK_BLENDER ? 0x3c3d48 : 0x9aa6d6);
  const grass = new Color(LOOK_BLENDER ? 0x2a3a3a : 0x4a5a96);
  const c = new Color();
  let k = 0;
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    for (let j = 0; j < R; j++) {
      const x = POND_CENTRE.x + ca * rings[j];
      const z = POND_CENTRE.z + sa * rings[j];
      const s = -waterDist(x, z); // metres onto land
      pos[k * 3] = x;
      pos[k * 3 + 1] = groundHeight(x, z, s);
      pos[k * 3 + 2] = z;
      if (s < 0.5) c.copy(wet).lerp(sand, Math.max(0, (s + 0.5)));
      else c.copy(sand).lerp(grass, Math.min(1, (s - 0.5) / 3.5));
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
      k++;
    }
  }
  const idx = [];
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < R - 1; j++) {
      const a = i * R + j, b = (i + 1) * R + j;
      idx.push(a, b, a + 1, b, b + 1, a + 1); // counter-clockwise from above
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('color', new BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// Additive strip at the waterline: black -> faint moonlit silver -> black, so its
// edges are soft. Just enough to read the edge; no bright cyan pool rim.
// One closed loop for the outer bank, one for the island.
function glowGeometry() {
  const offs = [-1.2, -0.25, 0.3]; // along the outward normal (into the water is -)
  const bright = [0, 1, 0];
  const cyan = new Color(0xaab8e6).multiplyScalar(LOOK_BLENDER ? 0.1 : 0.28);
  const loops = [
    SHORE_POINTS.slice(0, OUTER_SHORE_COUNT),
    SHORE_POINTS.slice(OUTER_SHORE_COUNT),
  ];
  const pos = [];
  const col = [];
  const idx = [];
  for (const loop of loops) {
    const base = pos.length / 3;
    const n = loop.length;
    for (let i = 0; i <= n; i++) {
      const p = loop[i % n];
      for (let j = 0; j < 3; j++) {
        pos.push(p.x + p.nx * offs[j], 0.05, p.z + p.nz * offs[j]);
        col.push(cyan.r * bright[j], cyan.g * bright[j], cyan.b * bright[j]);
      }
    }
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 2; j++) {
        const a = base + i * 3 + j, b = base + (i + 1) * 3 + j;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  geo.setIndex(idx);
  return geo;
}

// Distant ridge: a wall whose top undulates, seen from inside.
function ridgeGeometry() {
  const n = 128;
  const pos = new Float32Array((n + 1) * 2 * 3);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const h = 4 + 2.6 * Math.sin(2 * a + 0.5) + 1.8 * Math.sin(5 * a + 1.3) + 0.9 * Math.sin(11 * a + 2.1);
    const x = Math.cos(a) * RIDGE_RADIUS, z = Math.sin(a) * RIDGE_RADIUS;
    pos.set([x, -2, z, x, Math.max(1.5, h), z], i * 6);
  }
  const idx = [];
  for (let i = 0; i < n; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setIndex(idx);
  return geo;
}

// A shoreline spot for dressing, kept clear of the pier and bridge.
function shoreSpot(rand) {
  for (let tries = 0; tries < 12; tries++) {
    // Outer bank most of the time, the island in proportion to its length.
    const p = SHORE_POINTS[Math.floor(rand() * SHORE_POINTS.length)];
    const wx = p.x - p.nx * 2.5, wz = p.z - p.nz * 2.5; // a little out on the water
    if (navDist(wx, wz) < waterDist(wx, wz) - 0.05) continue; // near a pier / bridge
    return p;
  }
  return SHORE_POINTS[0];
}

export function createShore(scene, settings) {
  const group = new Group();
  group.name = 'shore';
  const disposables = [];
  const keep = (...xs) => { disposables.push(...xs); return xs[0]; };
  const s = settings.particleScale;

  const bank = new Mesh(
    keep(terrainGeometry(s >= 1 ? 192 : s >= 0.5 ? 160 : 120)),
    keep(new MeshLambertMaterial({ vertexColors: true, emissive: LOOK_BLENDER ? 0x020308 : 0x161f45 })),
  );
  bank.name = 'shoreBank';

  const glow = new Mesh(
    keep(glowGeometry()),
    keep(new MeshBasicMaterial({
      vertexColors: true, blending: AdditiveBlending, transparent: true,
      depthWrite: false, fog: false, side: DoubleSide, // the two loops wind oppositely
    })),
  );
  glow.name = 'shoreGlow';

  const ridge = new Mesh(
    keep(ridgeGeometry()),
    keep(new MeshBasicMaterial({ color: LOOK_BLENDER ? 0x10142a : 0x2b3775, side: DoubleSide, fog: false })),
  );
  ridge.name = 'ridge';

  group.add(bank, glow, ridge);

  // Stones and moss (instanced, one draw call each).
  const rand = mulberry32(0x570e5);
  const tmp = new Object3D();

  const stoneCount = Math.round(90 * s) + 18;
  const stones = new InstancedMesh(
    keep(new DodecahedronGeometry(1, 0)),
    keep(new MeshLambertMaterial(LOOK_BLENDER
      ? { color: 0x6e7178, emissive: 0x020306, flatShading: true } // granite, as in Blender
      : { color: 0x8794c4, emissive: 0x1a2550, flatShading: true })),
    stoneCount,
  );
  stones.name = 'stones';
  for (let i = 0; i < stoneCount; i++) {
    const p = shoreSpot(rand);
    const off = -0.6 + rand() * 1.8; // a little in the water to a little up the bank
    const sc = 0.35 + rand() ** 2 * 1.0;
    tmp.position.set(p.x + p.nx * off, 0.02, p.z + p.nz * off);
    tmp.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    tmp.scale.set(sc * (0.9 + rand() * 0.6), sc * (0.4 + rand() * 0.35), sc * (0.9 + rand() * 0.6));
    tmp.updateMatrix();
    stones.setMatrixAt(i, tmp.matrix);
  }

  // Moss where stone meets water, gathered at the landings (bridge ends, the
  // zigzag bridge's ends, the pier) so those joins read as grown-in. Grass, reeds
  // and iris are the Blender plants in gardenLife.js.
  const landings = [BRIDGE.start, BRIDGE.end, { x: ZIGZAG[0][0], z: ZIGZAG[0][1] },
    { x: ZIGZAG[ZIGZAG.length - 1][0], z: ZIGZAG[ZIGZAG.length - 1][1] }, PIER.start];
  const mossCount = Math.round(60 * s) + 16;
  const moss = new InstancedMesh(stones.geometry, keep(new MeshLambertMaterial({
    color: LOOK_BLENDER ? 0x3d5f5a : 0x5f8a86, emissive: 0x020504, flatShading: true,
  })), mossCount);
  moss.name = 'moss';
  for (let i = 0; i < mossCount; i++) {
    const L = i % 3 === 0 ? landings[i % landings.length] : null;
    let x, z;
    if (L) { const a = rand() * 6.28, r = 0.8 + rand() * 2; x = L.x + Math.cos(a) * r; z = L.z + Math.sin(a) * r; }
    else { const p = shoreSpot(rand); const off = -0.2 + rand() * 1.4; x = p.x + p.nx * off; z = p.z + p.nz * off; }
    const sc = 0.45 + rand() * 0.9;
    tmp.position.set(x, Math.max(0, groundAt(x, z)) - 0.05, z);
    tmp.rotation.set(0, rand() * 3, 0);
    tmp.scale.set(sc * (1 + rand()), 0.08 + rand() * 0.08, sc * (0.8 + rand())); // low cushions
    tmp.updateMatrix();
    moss.setMatrixAt(i, tmp.matrix);
  }

  group.add(stones, moss);
  // Bank, ridge, stones and moss show in the planar reflection; not the glow line.
  for (const o of [bank, ridge, stones, moss]) o.layers.enable(REFLECT_LAYER);
  scene.add(group);

  return {
    group,
    dispose() {
      scene.remove(group);
      stones.dispose();
      moss.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
