// Boat journey route (PROTOTYPE, ?boat=1): a smooth loop through the pond that
// stops at every project lantern in projects.json order (lantern slots 0..5),
// then the About pavilion and the Wishing Pier. Pure data + maths, no three.js
// objects in the scene: player/boatJourney.js drives the boat along it.
//
// Points are boat-centre positions on the water (x, z). `stop` marks a pause:
//   { lantern: i }   lights / shows project lantern i
//   { zone: 'about' | 'contact' }
// and `look` is what the camera turns to while paused there. The path between
// stops goes AROUND the low zigzag bridge (the boat can't pass under it), clear
// of the island, the arched-bridge channel, the pier, the arm posts and the lotus.
// tools: the dev check in boatJourney.js warns if any sample comes too close.
import { CatmullRomCurve3, Vector3 } from 'three';
import { LANTERN_SLOTS, PAVILION, PIER } from './pond.js';

const L = LANTERN_SLOTS;

// [x, z, stop?]
export const ROUTE = [
  [2.6, 4.2],                                               // moored right of the spawn
  [0.8, 1.8],
  [-1.4, -1.4, { lantern: 0, look: [L[0].x, L[0].z] }],     // glide past, lantern to starboard
  [-1.0, -4.4],
  [1.4, -5.4],
  [4.2, -4.2, { lantern: 1, look: [L[1].x, L[1].z] }],      // the stepping stone ahead
  [6.8, -5.6],
  [6.6, -9.6],
  [2.0, -13.6],
  [-4.0, -16.0],
  [-10.0, -15.8],
  [-14.4, -14.4],
  [-15.4, -11.6, { lantern: 2, look: [L[2].x, L[2].z] }],   // west-bank deck to port
  [-15.8, -8.0],                                            // a wide loop in the west bay
  [-13.4, -6.2],
  [-10.8, -7.8],
  [-11.0, -12.4],
  [-8.4, -16.0],
  [-5.6, -16.6],
  [-2.4, -14.6, { lantern: 3, look: [L[3].x, L[3].z] }],    // far end of the zigzag
  [1.6, -12.6],
  [8.0, -13.4],
  [16.0, -15.6, { lantern: 4, look: [L[4].x, L[4].z] }],    // east bank ahead
  [19.0, -17.4],                                            // wide turn by the east bank
  [18.8, -20.4],
  [16.4, -21.8],
  [13.6, -21.6],
  [10.4, -21.4, { lantern: 5, look: [L[5].x, L[5].z] }],    // the pavilion lantern to starboard
  [6.8, -21.4],
  [3.8, -22.8],
  [2.2, -25.6, { zone: 'about', look: [PAVILION.x, PAVILION.z] }], // the pavilion, from the west
  [0.4, -27.8],
  [-3.2, -27.4],
  [-7.4, -22.6],
  [-10.6, -19.6],
  [-13.4, -18.2, { zone: 'contact', look: [PIER.end.x, PIER.end.z] }], // the Wishing Pier
];

const v = (x, z) => new Vector3(x, 0, z);

// Chaikin corner-cutting: rounds every corner of the hand-placed polyline into a
// boat-like arc (the hand-placed points alone leave kinks a boat can't turn).
function chaikin(pts, iterations) {
  let p = pts;
  for (let k = 0; k < iterations; k++) {
    const out = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i], [bx, bz] = p[i + 1];
      out.push([0.75 * ax + 0.25 * bx, 0.75 * az + 0.25 * bz], [0.25 * ax + 0.75 * bx, 0.25 * az + 0.75 * bz]);
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p;
}

export function buildRoute() {
  const smooth = chaikin(ROUTE.map(([x, z]) => [x, z]), 4);
  const curve = new CatmullRomCurve3(smooth.map(([x, z]) => v(x, z)), false, 'centripetal', 0.5);
  curve.arcLengthDivisions = 2000;
  const length = curve.getLength();
  // Arc-length position of every stop: the nearest curve sample to its point.
  const N = 2000;
  const samples = curve.getSpacedPoints(N);
  const stops = [];
  for (const [x, z, stop] of ROUTE) {
    if (!stop) continue;
    let best = 0, bd = Infinity;
    for (let i = 0; i <= N; i++) {
      const d = (samples[i].x - x) ** 2 + (samples[i].z - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    stops.push({ ...stop, s: (best / N) * length, at: v(x, z), look: v(stop.look[0], stop.look[1]) });
  }
  stops.sort((a, b) => a.s - b.s);
  return { curve, length, stops };
}
