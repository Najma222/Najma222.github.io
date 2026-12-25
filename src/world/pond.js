// The garden's layout: the pond outline, the island, structures the star may not
// pass (pier, bridge), the About / Contact anchors and the lantern composition
// slots. Everything that needs "where is water?" asks this module: movement,
// shore, water, fireflies, pier, lanterns. Built once at import (cheap).
//
// Coordinates: the camera always faces -z (toward the moon). The star spawns at
// (0, 6), in the south part; the pond runs ~48 wide (x) and ~63 deep (z).
import { CatmullRomCurve3, Vector3 } from 'three';

export const SPAWN = { x: 0, z: 6 };

// Pond outline, clockwise from the south bank (closed, smoothed). The west cove
// shelters the Wishing Pier; the island sits in the north-east, with a narrow
// channel to the east bank for the bridge.
// The south bay reaches z ~ 20.5 so that portrait framing (which pulls the
// camera back ~9 units) still keeps the camera over water, not the bank.
const OUTLINE_KEYS = [
  [0, 20.5], [10.5, 17.5], [17, 6], [21.5, -6], [23, -18], [21.5, -29],
  [16, -38.5], [4, -43], [-9, -41], [-19, -34], [-23, -26], [-25.5, -20],
  [-23, -13.5], [-20.5, -5], [-16, 5], [-9.5, 17],
];
const OUTLINE_SAMPLES = 240;

// The island (future pavilion, Phase D): a softly irregular disc.
export const ISLAND = { x: 9.5, z: -30.5, r: 5 };
function islandRadius(a) {
  return ISLAND.r + 0.55 * Math.sin(3 * a + 1.1) + 0.3 * Math.sin(5 * a + 0.4);
}

// Things that stand over the water and must not be glided through/under.
// Capsules: segment (ax, az) -> (bx, bz), radius r.
export const PIER = { start: { x: -28, z: -20 }, end: { x: -17.5, z: -20 }, width: 2.2 };
// Bridge (Phase E builds it): island east shore -> east bank, over the channel.
export const BRIDGE = { start: { x: 13, z: -30.2 }, end: { x: 23.5, z: -29.5 }, width: 2.4 };
const BLOCKERS = [
  { a: PIER.start, b: PIER.end, r: PIER.width / 2 + 0.2 },
  { a: BRIDGE.start, b: BRIDGE.end, r: BRIDGE.width / 2 + 0.4 },
];

// How far the star stays from any shore or blocker (movement.js uses it too).
export const NAV_MARGIN = 2.2;

// About zone: just in front of the island, facing its pavilion.
export const ABOUT_POS = { x: 8.5, z: -22.5 };

// The island pavilion (About; one lantern hangs under its front eave). It faces
// the camera (+z). Built from the Blender garden kit (world/garden.js).
export const PAVILION = { x: ISLAND.x, z: ISLAND.z, yaw: 0 };

// Low zigzag plank bridge (yatsuhashi) from the south-west bank into the pond:
// a leading line into the composition. It is low enough that the star simply
// floats over its planks, so it is not a movement blocker (its lantern posts are).
export const ZIGZAG = [[-14.8, 7.6], [-9, 4.5], [-8.6, -1.4], [-3.6, -5.4], [-5.1, -11]];

// Snow-viewing stone lanterns (decoration, not projects): pier bank, island shore.
export const YUKIMI = [{ x: -26.2, z: -17.3, yaw: 0.4 }, { x: 5.6, z: -28.2, yaw: -0.3 }];

// Lantern composition, as seen from the spawn camera: foreground, middle
// distance, background. Filled in projects.json order (no project is named here).
// x, z = where the lantern hangs. Every lantern HANGS (the model was designed to):
//   arm  - from a dark cedar arm; its post stands on `base`:
//          'water' (beside the zigzag bridge), 'stone' (a flat stepping stone),
//          'bank' (planted on the shore). `yaw`: the direction the arm reaches.
//   deck - from a simple frame on a low wooden deck at the west bank
//   eave - under the front eave of the island pavilion
export const LANTERN_SLOTS = [
  { x: -6.2, z: -0.6, support: 'arm', base: 'water', yaw: 0 },        // foreground left, by the zigzag bridge
  { x: 7.3, z: -3.6, support: 'arm', base: 'stone', yaw: Math.PI },   // foreground right, beside the moon path
  { x: -19.4, z: -12, support: 'deck' },                              // middle left, west bank
  { x: -2.6, z: -11.6, support: 'arm', base: 'water', yaw: 0 },       // middle centre, end of the zigzag bridge
  { x: 21.0, z: -17.2, support: 'arm', base: 'bank', yaw: Math.PI },  // middle right, east bank
  { x: PAVILION.x, z: PAVILION.z + 2.96, support: 'eave' },          // background, under the moon
];
const BACKGROUND_EXTRA = [
  { x: 2.5, z: -36, support: 'arm', base: 'water', yaw: 0 },
  { x: -15, z: -26, support: 'arm', base: 'water', yaw: 0 },
  { x: 16, z: -7, support: 'arm', base: 'water', yaw: Math.PI },
];
// Arm reach for the largest lantern (garden.js scales the kit by lantern size):
// blockers sit at the estimated post position, generous enough for every size.
export const ARM_REACH_MAX = 1.55 * 0.88 * 1.35;

for (const s of LANTERN_SLOTS) {
  if (s.support === 'arm') {
    const bx = s.x - Math.cos(s.yaw) * ARM_REACH_MAX, bz = s.z + Math.sin(s.yaw) * ARM_REACH_MAX;
    // post: the star keeps ~0.9 from it; stepping stone: ~1.6 (covers the stone)
    BLOCKERS.push({ a: { x: bx, z: bz }, b: { x: bx, z: bz }, r: s.base === 'stone' ? -0.6 : -1.3 });
  } else if (s.support === 'deck') {
    BLOCKERS.push({ a: { x: s.x - 1.3, z: s.z }, b: { x: s.x + 1.3, z: s.z }, r: 0 });
  }
}

// No extra landforms: islets and promontories were replaced by hanging supports.
function landformDist() { return Infinity; }

// --- outline sampling ---
const curve = new CatmullRomCurve3(
  OUTLINE_KEYS.map(([x, z]) => new Vector3(x, 0, z)), true, 'centripetal',
);
const pts = curve.getSpacedPoints(OUTLINE_SAMPLES).slice(0, OUTLINE_SAMPLES);
const OX = new Float32Array(OUTLINE_SAMPLES);
const OZ = new Float32Array(OUTLINE_SAMPLES);
for (let i = 0; i < OUTLINE_SAMPLES; i++) { OX[i] = pts[i].x; OZ[i] = pts[i].z; }

// Point in polygon (even-odd).
function insideOutline(x, z) {
  let inside = false;
  for (let i = 0, j = OUTLINE_SAMPLES - 1; i < OUTLINE_SAMPLES; j = i++) {
    if ((OZ[i] > z) !== (OZ[j] > z) &&
        x < ((OX[j] - OX[i]) * (z - OZ[i])) / (OZ[j] - OZ[i]) + OX[i]) inside = !inside;
  }
  return inside;
}

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-9) return Math.hypot(px - ax, pz - az); // a point (floating-board blocker)
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

// Signed distance to the outer shoreline: + inside the pond, - outside.
function outlineDist(x, z) {
  let d = Infinity;
  for (let i = 0, j = OUTLINE_SAMPLES - 1; i < OUTLINE_SAMPLES; j = i++) {
    const s = segDist(x, z, OX[j], OZ[j], OX[i], OZ[i]);
    if (s < d) d = s;
  }
  return insideOutline(x, z) ? d : -d;
}

// Signed distance to the island shore: + in the water around it, - on it.
function islandDist(x, z) {
  const dx = x - ISLAND.x, dz = z - ISLAND.z;
  return Math.hypot(dx, dz) - islandRadius(Math.atan2(dz, dx));
}

// Water: + in open water (metres to the nearest shore), - on land.
export function waterDist(x, z) {
  return Math.min(outlineDist(x, z), islandDist(x, z), landformDist(x, z));
}

// Where the star may be: water minus the pier and bridge footprints.
export function navDist(x, z) {
  let d = waterDist(x, z);
  for (let i = 0; i < BLOCKERS.length; i++) {
    const b = BLOCKERS[i];
    const s = segDist(x, z, b.a.x, b.a.z, b.b.x, b.b.z) - b.r;
    if (s < d) d = s;
  }
  return d;
}

// Gradient of navDist (points into open water), written to out {x, z}.
const H = 0.15;
export function navNormal(x, z, out) {
  const gx = navDist(x + H, z) - navDist(x - H, z);
  const gz = navDist(x, z + H) - navDist(x, z - H);
  const len = Math.hypot(gx, gz) || 1;
  out.x = gx / len;
  out.z = gz / len;
  return out;
}

// Shoreline samples with outward (toward land) normals, for dressing the edge:
// the outer bank, then the island. Each entry: { x, z, nx, nz }.
export const SHORE_POINTS = [];
for (let i = 0; i < OUTLINE_SAMPLES; i++) {
  const a = (i + OUTLINE_SAMPLES - 1) % OUTLINE_SAMPLES, b = (i + 1) % OUTLINE_SAMPLES;
  let nx = OZ[b] - OZ[a], nz = -(OX[b] - OX[a]);
  const l = Math.hypot(nx, nz) || 1;
  nx /= l; nz /= l;
  if (insideOutline(OX[i] + nx * 0.3, OZ[i] + nz * 0.3)) { nx = -nx; nz = -nz; }
  SHORE_POINTS.push({ x: OX[i], z: OZ[i], nx, nz, island: false });
}
const ISLAND_SAMPLES = 48;
for (let i = 0; i < ISLAND_SAMPLES; i++) {
  const a = (i / ISLAND_SAMPLES) * Math.PI * 2;
  const r = islandRadius(a);
  SHORE_POINTS.push({
    x: ISLAND.x + Math.cos(a) * r, z: ISLAND.z + Math.sin(a) * r,
    nx: -Math.cos(a), nz: -Math.sin(a), island: true,
  });
}
export const OUTER_SHORE_COUNT = OUTLINE_SAMPLES;

// Centre and radius that enclose the whole pond (for the water disc / terrain).
export const POND_CENTRE = { x: 0, z: -13.5 };
export const POND_REACH = (() => {
  let m = 0;
  for (let i = 0; i < OUTLINE_SAMPLES; i++) m = Math.max(m, Math.hypot(OX[i] - POND_CENTRE.x, OZ[i] - POND_CENTRE.z));
  return m;
})();

// Lantern positions for n projects: the composed slots first, then extras.
export function lanternSlot(i, n) {
  if (i < LANTERN_SLOTS.length) return LANTERN_SLOTS[i];
  const k = i - LANTERN_SLOTS.length;
  if (k < BACKGROUND_EXTRA.length) return BACKGROUND_EXTRA[k];
  // Far arc for anything beyond that, kept in open water.
  const extra = n - LANTERN_SLOTS.length - BACKGROUND_EXTRA.length;
  const t = extra > 1 ? (k - BACKGROUND_EXTRA.length) / (extra - 1) : 0.5;
  const p = { x: -18 + 30 * t, z: -38 + 6 * Math.sin(t * Math.PI) };
  return clampToWater(p, 4);
}

// Push a point {x, z} into open water, at least `margin` from any shore/blocker.
const tmpN = { x: 0, z: 0 };
export function clampToWater(p, margin) {
  for (let i = 0; i < 4; i++) {
    const d = navDist(p.x, p.z);
    if (d >= margin) break;
    navNormal(p.x, p.z, tmpN);
    p.x += tmpN.x * (margin - d + 0.01);
    p.z += tmpN.z * (margin - d + 0.01);
  }
  return p;
}
