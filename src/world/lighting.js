// Scene-wide light and fog (CLAUDE.md "Visibility rules"). Custom shader
// materials (sky, lake) ignore these; lit materials (shore, lanterns, shrine,
// pier) get readable silhouettes even when unlit.
import { Color, DirectionalLight, Fog, HemisphereLight } from 'three';
import { MOON_DIR, skyUniforms } from './sky.js';
import { LOOK_BLENDER } from '../core/look.js';
import { REFLECT_LAYER } from './layers.js';

export function createLighting(scene) {
  // ?look=blender: Blender's world gives almost no fill; the moon is the key and
  // the lanterns are the only warm light, so most of the garden stays dark.
  const hemi = new HemisphereLight(0x8fa4ff, 0x1b3a5c, LOOK_BLENDER ? 0.22 : 0.9);
  hemi.name = 'hemiLight';

  // Cool moonlight from the moon's direction: rim-lights shore silhouettes.
  const moon = new DirectionalLight(0xc8d2ff, LOOK_BLENDER ? 0.75 : 0.7);
  if (LOOK_BLENDER) moon.color.setRGB(0.75, 0.82, 1.0); // Blender's SG_Moonlight
  moon.name = 'moonLight';
  moon.position.copy(MOON_DIR).multiplyScalar(100);

  // Blender look: also on the reflection layer, so the mirrored render
  // (?reflect=1) is lit the same way as the scene.
  if (LOOK_BLENDER) {
    hemi.layers.enable(REFLECT_LAYER);
    moon.layers.enable(REFLECT_LAYER);
  }
  scene.add(hemi, moon);
  if (LOOK_BLENDER) {
    // Dark indigo haze: distant things sink into it instead of washing out.
    scene.fog = new Fog(new Color().setRGB(0.07, 0.068, 0.17), 30, 140);
    scene.background = new Color().setRGB(0.07, 0.068, 0.17);
  } else {
    scene.fog = new Fog(skyUniforms.uGlow.value.clone(), 40, 170); // = horizon glow
    scene.background = skyUniforms.uGlow.value.clone();
  }

  // The opening's meteor lights the garden for a moment: the key light swings
  // toward it, brightens and cools (f 0..1; dir = direction to the meteor).
  // wake(f): the lake it struck glows, so light comes UP from the water: the
  // hemisphere's ground colour (the light that reaches downward-facing surfaces:
  // the undersides of the cherry limbs, the pavilion's eaves, the bridge) lifts
  // toward silver with a touch of gold. No extra lights (no shader recompiles).
  const baseI = moon.intensity, baseHemi = hemi.intensity, baseCol = moon.color.clone();
  const baseGround = hemi.groundColor.clone();
  const flareCol = new Color().setRGB(0.85, 0.92, 1.0);
  const wakeGround = new Color().setRGB(0.62, 0.66, 0.86);
  let fF = 0, wF = 0;
  function apply() {
    hemi.intensity = baseHemi * (1 + 0.8 * fF + 1.6 * wF);
    hemi.groundColor.copy(baseGround).lerp(wakeGround, Math.min(1, wF * 1.2));
  }
  return {
    flare(f, dir) {
      fF = f;
      moon.intensity = baseI * (1 + 2.2 * f);
      moon.color.copy(baseCol).lerp(flareCol, f);
      moon.position.copy(MOON_DIR).multiplyScalar(100);
      if (f > 0 && dir) moon.position.normalize().lerp(dir, f).normalize().multiplyScalar(100);
      apply();
    },
    wake(f) { wF = f; apply(); },
    dispose() {
      scene.remove(hemi, moon);
      hemi.dispose();
      moon.dispose();
      scene.fog = null;
    },
  };
}
