// Damped follow camera: slightly above and behind the star, always facing -z
// (toward the moon), so keyboard directions stay screen-relative. Framing
// (FOV + pull-back) comes from core/framing.js, so portrait screens see more.
import { Vector3 } from 'three';
import { framing } from '../core/framing.js';
import { reducedMotion } from '../core/quality.js';

// Same relationship as the Phase 1b start view: camera 8 behind / 2 above the
// star, aiming well past it so the star sits in the lower third.
const BEHIND = 8;
const ABOVE = 2.05;
const LOOK_AHEAD = 46;
const LOOK_UP = 4.45;
const POS_RATE = 4.5;   // 1/s
const LOOK_RATE = 6;
const TILT_UP = 26;      // finale: aim this much higher (looks up at the name)
const TILT_RATE = 0.9;  // slow

export function createFollowCam(camera, star) {
  const want = new Vector3();
  const wantLook = new Vector3();
  const look = new Vector3();
  let active = false;
  let tilt = 0;
  let tiltTarget = 0;

  return {
    get active() { return active; },
    // Take over from the intro's camera without a jump.
    start(fromLook) {
      look.copy(fromLook);
      active = true;
    },
    // 0 = normal, 1 = looking up at the constellation. Instant with reduced motion.
    setTilt(v) { tiltTarget = v; if (reducedMotion) tilt = v; },
    update(dt) {
      if (!active) return;
      tilt += (tiltTarget - tilt) * (1 - Math.exp(-TILT_RATE * dt));
      const f = framing(camera.aspect);
      if (Math.abs(camera.fov - f.fov) > 0.01) {
        camera.fov = f.fov;
        camera.updateProjectionMatrix();
      }
      const p = star.position;
      want.set(p.x, p.y + ABOVE + f.up, p.z + BEHIND + f.back);
      wantLook.set(p.x, p.y + LOOK_UP + tilt * TILT_UP, p.z - LOOK_AHEAD);
      camera.position.lerp(want, 1 - Math.exp(-POS_RATE * dt));
      look.lerp(wantLook, 1 - Math.exp(-LOOK_RATE * dt));
      camera.lookAt(look);
    },
  };
}
