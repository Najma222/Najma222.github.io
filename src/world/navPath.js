// Paths for deliberate glides (Jump to, taps across the pond): a straight line
// when the water between is open, otherwise the shortest way through the boat
// route's points (they are hand-placed in open water and checked against the
// island, bridge, pier and supports). Pure maths, no allocation per frame: a path
// is planned once per jump / tap.
import { navDist, NAV_MARGIN } from './pond.js';
import { ROUTE_POINTS, VIEW_POINTS } from './boatRoute.js';

// A leg is open when every point on it keeps this far from the shore / blockers.
const CLEAR = NAV_MARGIN - 0.5;
const STEP = 0.4;

export function segmentClear(ax, az, bx, bz, clear = CLEAR) {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 1e-6) return navDist(ax, az) >= clear;
  const ux = (bx - ax) / len, uz = (bz - az) / len;
  // navDist is a distance field: step by the free space left (sphere tracing),
  // never less than STEP, so open water costs a few samples instead of dozens.
  for (let s = 0; ; ) {
    const d = navDist(ax + ux * s, az + uz * s);
    if (d < clear) return false;
    if (s >= len) return true;
    s = Math.min(len, s + Math.max(STEP, (d - clear) * 0.9));
  }
}

// Graph nodes: every route point plus every viewing point (deduplicated).
const nodes = [];
for (const [x, z] of ROUTE_POINTS) nodes.push({ x, z });
for (const k of Object.keys(VIEW_POINTS)) nodes.push({ x: VIEW_POINTS[k].x, z: VIEW_POINTS[k].z });
// The node graph (~0.5 s of checks) is built in idle slices after boot
// (warmNavGraph); a jump before it is done finishes the rest at once.
let edges = null, nextRow = 0;
function buildRow(i) {
  for (let j = i + 1; j < nodes.length; j++) {
    const a = nodes[i], b = nodes[j];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d > 30) continue; // long legs are never needed and cost checks
    if (segmentClear(a.x, a.z, b.x, b.z)) { edges[i].push([j, d]); edges[j].push([i, d]); }
  }
}
function buildEdges(deadline = Infinity) {
  if (!edges) edges = nodes.map(() => []);
  while (nextRow < nodes.length && performance.now() < deadline) buildRow(nextRow++);
  return nextRow >= nodes.length;
}
export function warmNavGraph() {
  const idle = globalThis.requestIdleCallback || ((f) => setTimeout(() => f({ timeRemaining: () => 8 }), 50));
  const slice = (dl) => { if (!buildEdges(performance.now() + Math.min(8, dl.timeRemaining()))) idle(slice); };
  idle(slice);
}

// Waypoints from (ax, az) to (bx, bz), ending with the goal: [{x, z}, ...].
export function planPath(ax, az, bx, bz) {
  if (segmentClear(ax, az, bx, bz)) return [{ x: bx, z: bz }];
  buildEdges(); // no-op once warmed
  const n = nodes.length, S = n, G = n + 1;
  const dist = new Float64Array(n + 2).fill(Infinity);
  const prev = new Int32Array(n + 2).fill(-1);
  const done = new Uint8Array(n + 2);
  const startLinks = [], goalLinks = [];
  for (let i = 0; i < n; i++) {
    const p = nodes[i];
    // the star may be close to a shore: a slightly smaller clearance for its first leg
    if (segmentClear(ax, az, p.x, p.z, CLEAR - 0.8)) startLinks.push([i, Math.hypot(p.x - ax, p.z - az)]);
    if (segmentClear(p.x, p.z, bx, bz, CLEAR - 0.8)) goalLinks.push(i);
  }
  if (!startLinks.length || !goalLinks.length) return [{ x: bx, z: bz }]; // nothing better known
  const goalSet = new Set(goalLinks);
  dist[S] = 0;
  for (;;) {
    let u = -1, best = Infinity;
    for (let i = 0; i < n + 2; i++) if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
    if (u < 0 || u === G) break;
    done[u] = 1;
    const links = u === S ? startLinks : edges[u];
    for (const [v, w] of links) {
      if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; }
    }
    if (u < n && goalSet.has(u)) {
      const w = Math.hypot(bx - nodes[u].x, bz - nodes[u].z);
      if (dist[u] + w < dist[G]) { dist[G] = dist[u] + w; prev[G] = u; }
    }
  }
  if (!Number.isFinite(dist[G])) return [{ x: bx, z: bz }];
  const out = [{ x: bx, z: bz }];
  for (let u = prev[G]; u !== S && u >= 0; u = prev[u]) out.push({ x: nodes[u].x, z: nodes[u].z });
  return out.reverse();
}
