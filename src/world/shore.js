// The lake's readable edge: a rising bank, a soft cyan waterline glow, stones and
// reed clumps along the shore, and a distant ridge silhouetted on the horizon glow.
// Counts scale with the quality tier.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, ConeGeometry,
  DodecahedronGeometry, DoubleSide, InstancedMesh, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, Object3D, Group,
} from 'three';
import { LAKE_RADIUS } from './water.js';
import { mulberry32 } from './sky.js';

const BANK_WIDTH = 40;
const RIDGE_RADIUS = 104;

// Irregular, deterministic shoreline radius at angle a.
export function shoreRadius(a) {
  return LAKE_RADIUS + 1.1 * Math.sin(3 * a + 1.0) + 0.7 * Math.sin(7 * a + 2.0) + 0.35 * Math.sin(13 * a);
}

const SEG = 160; // around the lake

function bankGeometry() {
  const rows = [0, 0.6, 2, 5, 10, 20, BANK_WIDTH]; // metres from the waterline
  const pos = new Float32Array((SEG + 1) * rows.length * 3);
  const col = new Float32Array((SEG + 1) * rows.length * 3);
  const sand = new Color(0x9aa6d6);
  const grass = new Color(0x4a5a96);
  const c = new Color();
  const rand = mulberry32(0xba4c);
  let k = 0;
  for (let i = 0; i <= SEG; i++) {
    const a = (i / SEG) * Math.PI * 2;
    const edge = shoreRadius(a) - 0.4;
    for (let j = 0; j < rows.length; j++) {
      const d = rows[j];
      const r = edge + d;
      const rise = d === 0 ? 0.04 : 0.04 + 2.2 * Math.min(1, d / 12) ** 1.4 + (d > 3 ? (rand() - 0.5) * 0.5 : 0);
      pos[k * 3] = Math.cos(a) * r;
      pos[k * 3 + 1] = rise;
      pos[k * 3 + 2] = Math.sin(a) * r;
      c.copy(sand).lerp(grass, Math.min(1, d / 4));
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
      k++;
    }
  }
  const idx = [];
  const R = rows.length;
  for (let i = 0; i < SEG; i++) {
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

// Additive strip at the waterline: black -> cyan -> black, so its edges are soft.
function glowGeometry() {
  const offs = [-2.4, -0.45, 0.35];
  const bright = [0, 1, 0];
  const cyan = new Color(0x4fd8e8).multiplyScalar(1.5); // HDR: blooms in Phase 2
  const pos = new Float32Array((SEG + 1) * 3 * 3);
  const col = new Float32Array((SEG + 1) * 3 * 3);
  let k = 0;
  for (let i = 0; i <= SEG; i++) {
    const a = (i / SEG) * Math.PI * 2;
    const edge = shoreRadius(a) - 0.4;
    for (let j = 0; j < 3; j++) {
      const r = edge + offs[j];
      pos[k * 3] = Math.cos(a) * r;
      pos[k * 3 + 1] = 0.05;
      pos[k * 3 + 2] = Math.sin(a) * r;
      col[k * 3] = cyan.r * bright[j];
      col[k * 3 + 1] = cyan.g * bright[j];
      col[k * 3 + 2] = cyan.b * bright[j];
      k++;
    }
  }
  const idx = [];
  for (let i = 0; i < SEG; i++) {
    for (let j = 0; j < 2; j++) {
      const a = i * 3 + j, b = (i + 1) * 3 + j;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('color', new BufferAttribute(col, 3));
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

export function createShore(scene, settings) {
  const group = new Group();
  group.name = 'shore';
  const disposables = [];
  const keep = (...xs) => { disposables.push(...xs); return xs[0]; };

  const bank = new Mesh(
    keep(bankGeometry()),
    keep(new MeshLambertMaterial({ vertexColors: true, emissive: 0x161f45 })),
  );
  bank.name = 'shoreBank';

  const glow = new Mesh(
    keep(glowGeometry()),
    keep(new MeshBasicMaterial({
      vertexColors: true, blending: AdditiveBlending, transparent: true,
      depthWrite: false, fog: false,
    })),
  );
  glow.name = 'shoreGlow';

  const ridge = new Mesh(
    keep(ridgeGeometry()),
    keep(new MeshBasicMaterial({ color: 0x2b3775, side: DoubleSide, fog: false })),
  );
  ridge.name = 'ridge';

  group.add(bank, glow, ridge);

  // Stones and reeds (instanced, one draw call each).
  const rand = mulberry32(0x570e5);
  const tmp = new Object3D();
  const s = settings.particleScale;

  const stoneCount = Math.round(110 * s) + 20;
  const stones = new InstancedMesh(
    keep(new DodecahedronGeometry(1, 0)),
    keep(new MeshLambertMaterial({ color: 0x8794c4, emissive: 0x1a2550, flatShading: true })),
    stoneCount,
  );
  stones.name = 'stones';
  for (let i = 0; i < stoneCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = shoreRadius(a) - 0.6 + rand() * 1.8;
    const sc = 0.35 + rand() ** 2 * 1.0;
    tmp.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r);
    tmp.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    tmp.scale.set(sc * (0.9 + rand() * 0.6), sc * (0.4 + rand() * 0.35), sc * (0.9 + rand() * 0.6));
    tmp.updateMatrix();
    stones.setMatrixAt(i, tmp.matrix);
  }

  const reedGeo = keep(new ConeGeometry(0.035, 1, 4, 1));
  reedGeo.translate(0, 0.5, 0);
  const clumps = Math.round(60 * s) + 12;
  const perClump = 9;
  const reeds = new InstancedMesh(
    reedGeo,
    keep(new MeshLambertMaterial({ color: 0x7fa3a8, emissive: 0x16303a })),
    clumps * perClump,
  );
  reeds.name = 'reeds';
  let ri = 0;
  for (let c = 0; c < clumps; c++) {
    const a = rand() * Math.PI * 2;
    const r = shoreRadius(a) - 0.2 + rand() * 1.6;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    for (let k = 0; k < perClump; k++) {
      tmp.position.set(cx + (rand() - 0.5) * 1.1, 0, cz + (rand() - 0.5) * 1.1);
      tmp.rotation.set((rand() - 0.5) * 0.35, rand() * 3, (rand() - 0.5) * 0.35);
      const h = 1.1 + rand() * 1.8;
      tmp.scale.set(1, h, 1);
      tmp.updateMatrix();
      reeds.setMatrixAt(ri++, tmp.matrix);
    }
  }

  group.add(stones, reeds);
  scene.add(group);

  return {
    group,
    dispose() {
      scene.remove(group);
      stones.dispose();
      reeds.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
