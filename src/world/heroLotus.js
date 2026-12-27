// The Awakening lotus: one large bud floating at the spawn (the opening's focal
// point). Built procedurally so every petal can move on its own: three rings of
// cupped petals (one InstancedMesh, one draw call), a glowing seed pod, its leaf pad.
//   open(f)      0 = a closed bud .. 1 = a full bloom (inner rings stay more upright)
//   detach(i, t) an outer petal leaves the flower, spirals away on the breeze, lands
//                on the water and drifts
//   glow         the heart light (the star waking inside), 0..1
// After the opening it stays as a hero bloom in the foreground.
import {
  BufferAttribute, BufferGeometry, CircleGeometry, Color, DoubleSide, InstancedMesh, Matrix4, Mesh,
  MeshLambertMaterial, Object3D, Quaternion, Euler, Vector3, SphereGeometry,
} from 'three';
import { REFLECT_LAYER } from './layers.js';
import { reducedMotion } from '../core/quality.js';

export const HERO_LOTUS = { x: 0.7, z: 6.7 };

// [count, ring radius, petal length, width, closed tilt, open tilt]
const RINGS = [
  [6, 0.05, 0.42, 0.19, -0.16, 0.42],
  [8, 0.08, 0.5, 0.22, -0.2, 0.85],
  [9, 0.11, 0.54, 0.24, -0.24, 1.32],
];
const SEGS_U = 6, SEGS_V = 9;

// One petal: base at the origin, growing up +y, its inside facing -z (the centre).
function petalGeometry() {
  const pos = [], col = [], uv = [], idx = [];
  const base = new Color(0.97, 0.82, 0.87), tip = new Color(0.86, 0.3, 0.52), c = new Color();
  for (let j = 0; j <= SEGS_V; j++) {
    const v = j / SEGS_V;
    const w = Math.pow(Math.sin(Math.PI * Math.min(1, v * 0.92 + 0.04)), 0.85) * (1 - 0.25 * v * v);
    for (let i = 0; i <= SEGS_U; i++) {
      const u = (i / SEGS_U) * 2 - 1;
      const x = u * w * 0.5;
      // cupped across (edges toward the centre), bowed along, the tip turning in
      const z = -0.32 * (u * w) * (u * w) * 0.5 + 0.15 * Math.sin(Math.PI * Math.pow(v, 0.8)) - 0.05 * v * v;
      pos.push(x, v, z);
      c.copy(base).lerp(tip, Math.pow(v, 1.25));
      col.push(c.r, c.g, c.b);
      uv.push(u, v);
    }
  }
  const row = SEGS_U + 1;
  for (let j = 0; j < SEGS_V; j++) for (let i = 0; i < SEGS_U; i++) {
    const a = j * row + i, b = a + 1, d = a + row, e = d + 1;
    idx.push(a, d, b, b, d, e);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const ease = (x) => x * x * (3 - 2 * x);

export function createHeroLotus(scene, { scale = 1 } = {}) {
  const root = new Object3D();
  root.position.set(HERO_LOTUS.x, 0.02, HERO_LOTUS.z);
  root.name = 'heroLotus';
  scene.add(root);
  const uniforms = { uGlow: { value: 0 } };

  // Petals glow softly from within (pink stays pink under the blue moon), the
  // base warms with the heart light. Below the bloom threshold except the heart.
  const petalMat = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, emissive: 0x120c14 });
  petalMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGlow = uniforms.uGlow;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPetalUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvPetalUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGlow;\nvarying vec2 vPetalUv;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance += vColor.rgb * 0.18;
  float heart = (1.0 - smoothstep(0.0, 0.75, vPetalUv.y)) * (1.0 - 0.5 * abs(vPetalUv.x));
  totalEmissiveRadiance += vec3(1.0, 0.7, 0.4) * heart * uGlow * 0.7;
  float fr = pow(1.0 - saturate(abs(dot(normal, normalize(vViewPosition)))), 2.0);
  totalEmissiveRadiance += vec3(0.55, 0.5, 0.75) * fr * 0.1;`);
  };
  petalMat.customProgramCacheKey = () => 'heroLotusPetal';

  const petalGeo = petalGeometry();
  const petals = [];
  for (let r = 0; r < RINGS.length; r++) {
    const [count, rad, len, wid, closed, open] = RINGS[r];
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + r * 0.37;
      petals.push({ ring: r, a, rad, len, wid, closed, open, free: -1, fx: new Vector3(), fv: new Vector3(), spin: 0, landed: false });
    }
  }
  const mesh = new InstancedMesh(petalGeo, petalMat, petals.length);
  mesh.frustumCulled = false; // petals fly away from the root
  mesh.layers.enable(REFLECT_LAYER);
  root.add(mesh);

  // Seed pod + stamens (warm gold, they carry the heart light).
  const podMat = new MeshLambertMaterial({ color: 0xc9b45a, emissive: 0x3a2a08 });
  const pod = new Mesh(new SphereGeometry(0.075, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), podMat);
  pod.position.y = 0.1;
  pod.scale.set(1, 0.55, 1);
  root.add(pod);

  // Its leaf pad, a notched disc, and a smaller one beside it.
  const padMat = new MeshLambertMaterial({ color: 0x1d3d33, emissive: 0x040a09, side: DoubleSide });
  padMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  float fr = pow(1.0 - saturate(abs(dot(normal, normalize(vViewPosition)))), 3.0);
  totalEmissiveRadiance += vec3(0.22, 0.32, 0.5) * fr * 0.22;`);
  };
  padMat.customProgramCacheKey = () => 'heroLotusPad';
  const padGeo = new CircleGeometry(0.62, 28, 0.25, Math.PI * 2 - 0.5);
  padGeo.rotateX(-Math.PI / 2);
  const pad = new Mesh(padGeo, padMat);
  pad.position.y = -0.005;
  const pad2 = new Mesh(padGeo, padMat);
  pad2.position.set(-0.85, -0.008, 0.35);
  pad2.scale.setScalar(0.62);
  pad2.rotation.y = 2.1;
  root.add(pad, pad2);
  root.scale.setScalar(scale);

  const m = new Matrix4(), q = new Quaternion(), e = new Euler(), p = new Vector3(), s = new Vector3();
  const world = new Vector3();
  let openness = 0, time = 0;

  function layout() {
    for (let i = 0; i < petals.length; i++) {
      const P = petals[i];
      if (P.free >= 0) {
        if (P.landed) {
          // lying on the water, turning slowly as it drifts
          e.set(-Math.PI / 2 + 0.25, P.spin, 0, 'YXZ');
        } else {
          e.set(P.free * 2.3 + P.a, P.spin, Math.sin(P.free * 3.1 + P.a) * 0.8, 'YXZ');
        }
        q.setFromEuler(e);
        // fx is in world space; the mesh lives under root (scaled): convert
        p.copy(P.fx).sub(root.position).divideScalar(root.scale.x);
        m.compose(p, q, s.set(P.wid, P.len, P.wid));
      } else {
        // breathing a little, the rings open in turn (outer first)
        const lag = (2 - P.ring) * 0.12;
        const f = ease(Math.min(1, Math.max(0, (openness - lag) / (1 - lag))));
        const tilt = P.closed + (P.open - P.closed) * f + Math.sin(time * 0.8 + P.a) * 0.012;
        e.set(tilt, P.a, 0, 'YXZ');
        q.setFromEuler(e);
        p.set(Math.sin(P.a) * P.rad, 0.04, Math.cos(P.a) * P.rad);
        // closed: the petals overlap tightly (narrower), then spread
        const w = P.wid * (0.86 + 0.14 * f);
        m.compose(p, q, s.set(w, P.len * (0.74 + 0.26 * f), w));
      }
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  layout();

  // Outer petals that leave the flower, in this order.
  const outer = petals.map((P, i) => (P.ring === 2 ? i : -1)).filter((i) => i >= 0);

  return {
    root,
    position: root.position,
    get openness() { return openness; },
    setOpen(f) { openness = Math.max(0, Math.min(1, f)); },
    setGlow(g) { uniforms.uGlow.value = g; },
    // The k-th outer petal leaves on the breeze (wind toward -x, a little up).
    detach(k) {
      const i = outer[k % outer.length];
      const P = petals[i];
      if (P.free >= 0) return;
      P.free = 0;
      mesh.getMatrixAt(i, m);
      world.setFromMatrixPosition(m).multiplyScalar(root.scale.x).add(root.position);
      P.fx.copy(world);
      P.fx.y += P.len * root.scale.x * 0.6;
      P.fv.set(-0.55 - Math.random() * 0.3, 0.32 + Math.random() * 0.2, (Math.random() - 0.4) * 0.5);
      P.spin = P.a;
    },
    get outerCount() { return outer.length; },
    // Final state at once (skip / reduced motion): open, the loose petals floating.
    settle(detached = 4) {
      openness = 1;
      for (let k = 0; k < detached; k++) {
        const P = petals[outer[k]];
        if (P.free >= 0) continue;
        P.free = 6;
        P.landed = true;
        P.fx.set(root.position.x - 0.9 - k * 0.55, 0.012, root.position.z + 0.2 - k * 0.35 + (k % 2) * 0.5);
        P.spin = k * 1.7;
      }
      layout();
    },
    update(dt) {
      time += dt;
      let moving = openness > 0 && openness < 1;
      for (const P of petals) {
        if (P.free < 0) continue;
        P.free += dt;
        if (!P.landed) {
          moving = true;
          // breeze + gravity after the first lift, a slow spiral
          P.fv.y -= dt * 0.38;
          P.fv.x += Math.sin(P.free * 2.2 + P.a) * dt * 0.4;
          P.fv.z += Math.cos(P.free * 1.7 + P.a) * dt * 0.3;
          P.fx.addScaledVector(P.fv, dt);
          P.spin += dt * 2.4;
          if (P.fx.y <= 0.012) { P.fx.y = 0.012; P.landed = true; }
        } else if (P.free < 90) {
          // floating, drifting slowly downwind
          moving = true;
          P.fx.x -= dt * 0.05;
          P.fx.z += Math.sin(P.free * 0.3 + P.a) * dt * 0.02;
          P.spin += dt * 0.08;
        }
      }
      if (moving || time < 0.1 || !reducedMotion) layout(); // 23 matrices: cheap
    },
    dispose() {
      scene.remove(root);
      petalGeo.dispose(); petalMat.dispose(); pod.geometry.dispose(); podMat.dispose(); padGeo.dispose(); padMat.dispose();
      mesh.dispose();
    },
  };
}
