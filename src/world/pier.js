// Wishing Pier (Contact zone): a wooden walkway running from the shore into
// the lake, with a warm lamp at its end. Placed in the widest gap between
// lanterns (computed from the lantern layout, so it follows projects.json).
import {
  AdditiveBlending, BoxGeometry, Color, CylinderGeometry, Group, InstancedMesh,
  Mesh, MeshLambertMaterial, Object3D, Sphere, Sprite, SpriteMaterial, Vector3,
} from 'three';
import { shoreRadius } from './shore.js';
import { makeGlowTexture } from './glow.js';

const LENGTH = 11;
const WIDTH = 2.2;
const DECK_Y = 0.45;

// Angle (from the lake centre) halfway across the widest gap between lanterns.
function pierAngle(lanternXZ) {
  if (!lanternXZ.length) return Math.PI / 2;
  const angles = lanternXZ.map(({ x, z }) => Math.atan2(z, x)).sort((a, b) => a - b);
  let best = 0, bestGap = -1;
  for (let i = 0; i < angles.length; i++) {
    const a = angles[i];
    const b = i + 1 < angles.length ? angles[i + 1] : angles[0] + Math.PI * 2;
    if (b - a > bestGap) { bestGap = b - a; best = a + (b - a) / 2; }
  }
  return best;
}

export function createPier(scene, lanternXZ) {
  const angle = pierAngle(lanternXZ);
  const dir = new Vector3(Math.cos(angle), 0, Math.sin(angle));
  const shore = shoreRadius(angle);
  const start = shore + 1.5;      // a little up the bank
  const endR = shore - LENGTH;    // out over the water

  const group = new Group();
  group.name = 'pier';

  const wood = new MeshLambertMaterial({ color: 0xa98a6a, emissive: 0x2a1c14 });
  const plankGeo = new BoxGeometry(0.5, 0.1, WIDTH);
  const nPlanks = Math.round((start - endR) / 0.58);
  const planks = new InstancedMesh(plankGeo, wood, nPlanks);
  const tmp = new Object3D();
  const yaw = -angle;
  for (let i = 0; i < nPlanks; i++) {
    const r = endR + i * 0.58 + 0.25;
    tmp.position.set(dir.x * r, DECK_Y + (Math.random() - 0.5) * 0.02, dir.z * r);
    tmp.rotation.set(0, yaw, (Math.random() - 0.5) * 0.03);
    tmp.updateMatrix();
    planks.setMatrixAt(i, tmp.matrix);
  }

  const postGeo = new CylinderGeometry(0.1, 0.12, 1.6, 8);
  const nPosts = Math.floor((start - endR) / 2.4) + 1;
  const posts = new InstancedMesh(postGeo, wood, nPosts * 2);
  const side = new Vector3(-dir.z, 0, dir.x).multiplyScalar(WIDTH / 2 - 0.1);
  for (let i = 0; i < nPosts; i++) {
    const r = endR + 0.2 + i * 2.4;
    for (let s = -1; s <= 1; s += 2) {
      tmp.position.set(dir.x * r + side.x * s, DECK_Y - 0.35, dir.z * r + side.z * s);
      tmp.rotation.set(0, 0, 0);
      tmp.updateMatrix();
      posts.setMatrixAt(i * 2 + (s > 0 ? 1 : 0), tmp.matrix);
    }
  }

  // Lamp at the end.
  const end = new Vector3(dir.x * (endR + 0.6), 0, dir.z * (endR + 0.6));
  const poleGeo = new CylinderGeometry(0.06, 0.07, 1.8, 8);
  const pole = new Mesh(poleGeo, wood);
  pole.position.set(end.x + side.x, DECK_Y + 0.9, end.z + side.z);
  const lampGeo = new BoxGeometry(0.3, 0.38, 0.3);
  const lampMat = new MeshLambertMaterial({ color: 0x000000, emissive: new Color(2.4, 1.7, 0.7) });
  const lamp = new Mesh(lampGeo, lampMat);
  lamp.position.set(pole.position.x, DECK_Y + 1.95, pole.position.z);
  const glowTex = makeGlowTexture();
  const glowMat = new SpriteMaterial({
    map: glowTex, color: new Color(1.0, 0.72, 0.35), blending: AdditiveBlending,
    depthWrite: false, transparent: true, opacity: 0.9,
  });
  const glow = new Sprite(glowMat);
  glow.scale.setScalar(2.4);
  glow.position.copy(lamp.position);

  group.add(planks, posts, pole, lamp, glow);
  scene.add(group);

  return {
    group,
    // Where the star should stop: just off the end of the pier, on the water.
    position: new Vector3(dir.x * (endR - 1.5), 0, dir.z * (endR - 1.5)),
    lampPosition: lamp.position,
    radius: 3.6,
    hit: new Sphere(new Vector3(dir.x * (endR + 3), DECK_Y, dir.z * (endR + 3)), 4),
    update(dt, t) {
      glow.scale.setScalar(2.4 + Math.sin(t * 2.1) * 0.15);
    },
    dispose() {
      scene.remove(group);
      wood.dispose(); plankGeo.dispose(); planks.dispose();
      postGeo.dispose(); posts.dispose(); poleGeo.dispose();
      lampGeo.dispose(); lampMat.dispose(); glowTex.dispose(); glowMat.dispose();
    },
  };
}
