// Damped follow camera: slightly above and behind the star, always facing -z
// (toward the moon), so keyboard directions stay screen-relative. Framing
// (FOV + pull-back) comes from core/framing.js, so portrait screens see more.
import { Vector3 } from 'three';
import { framing } from '../core/framing.js';

// Same relationship as the Phase 1b start view: camera 8 behind / 2 above the
// star, aiming well past it so the star sits in the lower third.
const BEHIND = 8;
const ABOVE = 2.05;
const LOOK_AHEAD = 46;
const LOOK_UP = 4.45;
const POS_RATE = 2.6;   // 1/s
const LOOK_RATE = 3.5;

export function createFollowCam(camera, star) {
  const want = new Vector3();
  const wantLook = new Vector3();
  const look = new Vector3();
  let active = false;

  return {
    get active() { return active; },
    // Take over from the intro's camera without a jump.
    start(fromLook) {
      look.copy(fromLook);
      active = true;
    },
    update(dt) {
      if (!active) return;
      const f = framing(camera.aspect);
      if (Math.abs(camera.fov - f.fov) > 0.01) {
        camera.fov = f.fov;
        camera.updateProjectionMatrix();
      }
      const p = star.position;
      want.set(p.x, p.y + ABOVE + f.up, p.z + BEHIND + f.back);
      wantLook.set(p.x, p.y + LOOK_UP, p.z - LOOK_AHEAD);
      camera.position.lerp(want, 1 - Math.exp(-POS_RATE * dt));
      look.lerp(wantLook, 1 - Math.exp(-LOOK_RATE * dt));
      camera.lookAt(look);
    },
  };
}
