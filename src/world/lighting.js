// Scene-wide light and fog (CLAUDE.md "Visibility rules"). Custom shader
// materials (sky, lake) ignore these; lit materials (shore, lanterns, shrine,
// pier) get readable silhouettes even when unlit.
import { DirectionalLight, Fog, HemisphereLight } from 'three';
import { MOON_DIR, skyUniforms } from './sky.js';

export function createLighting(scene) {
  const hemi = new HemisphereLight(0x8fa4ff, 0x1b3a5c, 0.9);
  hemi.name = 'hemiLight';

  // Cool moonlight from the moon's direction: rim-lights shore silhouettes.
  const moon = new DirectionalLight(0xc8d2ff, 0.7);
  moon.name = 'moonLight';
  moon.position.copy(MOON_DIR).multiplyScalar(100);

  scene.add(hemi, moon);
  scene.fog = new Fog(skyUniforms.uGlow.value.clone(), 40, 170); // = horizon glow
  scene.background = skyUniforms.uGlow.value.clone();

  return {
    dispose() {
      scene.remove(hemi, moon);
      hemi.dispose();
      moon.dispose();
      scene.fog = null;
    },
  };
}
