// Lotus Shrine (About zone): a floating stone dais with lotus petals and a
// glowing heart, right beside the spawn point.
import {
  AdditiveBlending, Color, CylinderGeometry, Group, InstancedMesh, Mesh,
  MeshLambertMaterial, Object3D, Sphere, SphereGeometry, Sprite, SpriteMaterial, Vector3,
} from 'three';
import { reducedMotion } from '../core/quality.js';
import { makeGlowTexture } from './glow.js';

export const SHRINE_POS = new Vector3(-5, 0, 1.5); // just left of the spawn (0, 6)

export function createShrine(scene) {
  const group = new Group();
  group.name = 'shrine';
  group.position.copy(SHRINE_POS);

  const baseGeo = new CylinderGeometry(1.7, 1.9, 0.35, 28);
  const baseMat = new MeshLambertMaterial({ color: 0x8a93c0, emissive: 0x1a2048 });
  const base = new Mesh(baseGeo, baseMat);
  base.position.y = 0.12;

  // Petals: flattened spheres, two rings (instanced: one draw call).
  const petalGeo = new SphereGeometry(1, 12, 8);
  const petalMat = new MeshLambertMaterial({ color: 0xf2c6e6, emissive: 0x5a2a6a });
  const petals = new InstancedMesh(petalGeo, petalMat, 14);
  const tmp = new Object3D();
  let k = 0;
  for (const [n, r, tilt, size, off] of [[8, 1.15, 0.55, 1, 0], [6, 0.6, 0.95, 0.75, 0.3]]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + off;
      tmp.position.set(Math.cos(a) * r, 0.5, Math.sin(a) * r);
      tmp.rotation.set(0, -a, 0);
      tmp.rotateZ(tilt);
      tmp.scale.set(0.75 * size, 0.16 * size, 0.38 * size);
      tmp.updateMatrix();
      petals.setMatrixAt(k++, tmp.matrix);
    }
  }

  const heartGeo = new SphereGeometry(0.22, 16, 12);
  const heartMat = new MeshLambertMaterial({ color: 0x000000, emissive: new Color(1.6, 2.4, 2.6) });
  const heart = new Mesh(heartGeo, heartMat);
  heart.position.y = 0.85;

  const glowTex = makeGlowTexture();
  const glowMat = new SpriteMaterial({
    map: glowTex, color: new Color(0.5, 0.9, 1.0), blending: AdditiveBlending,
    depthWrite: false, transparent: true, opacity: 0.8,
  });
  const glow = new Sprite(glowMat);
  glow.scale.setScalar(2.6);
  glow.position.y = 0.85;

  group.add(base, petals, heart, glow);
  scene.add(group);

  return {
    group,
    position: SHRINE_POS,
    radius: 3.4,
    hit: new Sphere(new Vector3(SHRINE_POS.x, 0.6, SHRINE_POS.z), 2.2),
    update(dt, t) {
      const s = reducedMotion ? 0.02 : 0.06;
      group.position.y = Math.sin(t * 0.8) * s;
      glow.scale.setScalar(2.6 + Math.sin(t * 1.7) * 0.25);
    },
    dispose() {
      scene.remove(group);
      baseGeo.dispose(); baseMat.dispose();
      petalGeo.dispose(); petalMat.dispose(); petals.dispose();
      heartGeo.dispose(); heartMat.dispose();
      glowTex.dispose(); glowMat.dispose();
    },
  };
}
