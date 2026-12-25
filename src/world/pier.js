// Wishing Pier (Contact zone): a wooden walkway running from the west cove's
// bank into the pond, with a warm lamp at its end. Its anchor comes from the
// garden layout (world/pond.js), which also keeps the star off the deck.
import {
  AdditiveBlending, BoxGeometry, Color, CylinderGeometry, Group, InstancedMesh,
  Mesh, MeshLambertMaterial, Object3D, Sphere, Sprite, SpriteMaterial, Vector3,
} from 'three';
import { PIER } from './pond.js';
import { makeGlowTexture } from './glow.js';
import { REFLECT_LAYER } from './layers.js';
import { LOOK_BLENDER } from '../core/look.js';

const DECK_Y = 0.45;
const STOP = 4; // the star waits this far past the end (clear of the deck boundary)

export function createPier(scene) {
  const WIDTH = PIER.width;
  const dx = PIER.end.x - PIER.start.x, dz = PIER.end.z - PIER.start.z;
  const len = Math.hypot(dx, dz);
  const dir = new Vector3(dx / len, 0, dz / len);   // bank -> water
  const angle = Math.atan2(-dir.z, -dir.x);          // as before: dir points back to the bank
  const origin = new Vector3(PIER.end.x, 0, PIER.end.z);

  const group = new Group();
  group.name = 'pier';

  // ?look=blender: the same dark cedar as the garden kit.
  const wood = new MeshLambertMaterial(LOOK_BLENDER ? { color: 0x4a3628, emissive: 0x050302 } : { color: 0xa98a6a, emissive: 0x2a1c14 });
  const plankGeo = new BoxGeometry(0.5, 0.1, WIDTH);
  const nPlanks = Math.round(len / 0.58);
  const planks = new InstancedMesh(plankGeo, wood, nPlanks);
  const tmp = new Object3D();
  const yaw = -angle;
  const back = new Vector3(-dir.x, 0, -dir.z); // from the end back toward the bank
  for (let i = 0; i < nPlanks; i++) {
    const r = i * 0.58 + 0.25;
    tmp.position.set(origin.x + back.x * r, DECK_Y + (Math.random() - 0.5) * 0.02, origin.z + back.z * r);
    tmp.rotation.set(0, yaw, (Math.random() - 0.5) * 0.03);
    tmp.updateMatrix();
    planks.setMatrixAt(i, tmp.matrix);
  }

  const postGeo = new CylinderGeometry(0.1, 0.12, 1.6, 8);
  const nPosts = Math.floor(len / 2.4) + 1;
  const posts = new InstancedMesh(postGeo, wood, nPosts * 2);
  const side = new Vector3(-dir.z, 0, dir.x).multiplyScalar(WIDTH / 2 - 0.1);
  for (let i = 0; i < nPosts; i++) {
    const r = 0.2 + i * 2.4;
    for (let s = -1; s <= 1; s += 2) {
      tmp.position.set(origin.x + back.x * r + side.x * s, DECK_Y - 0.35, origin.z + back.z * r + side.z * s);
      tmp.rotation.set(0, 0, 0);
      tmp.updateMatrix();
      posts.setMatrixAt(i * 2 + (s > 0 ? 1 : 0), tmp.matrix);
    }
  }

  // Lamp at the end.
  const end = new Vector3(origin.x + back.x * 0.6, 0, origin.z + back.z * 0.6);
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
  group.traverse((o) => o.layers.enable(REFLECT_LAYER));
  scene.add(group);

  return {
    group,
    // Where the star should stop: just off the end of the pier, on the water.
    position: new Vector3(origin.x + dir.x * STOP, 0, origin.z + dir.z * STOP),
    lampPosition: lamp.position,
    radius: 3.6,
    hit: new Sphere(new Vector3(origin.x + back.x * 3, DECK_Y, origin.z + back.z * 3), 4),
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
