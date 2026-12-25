// Damped follow camera: slightly above and behind the star, always facing -z
// (toward the moon), so keyboard directions stay screen-relative. Framing
// (FOV + pull-back) comes from core/framing.js, so portrait screens see more.
import { Vector3 } from 'three';
import { framing } from '../core/framing.js';
import { reducedMotion } from '../core/quality.js';
import { COMP_FAR } from '../core/look.js';

// Camera 6.5 behind / 2.4 above the star, aiming ~30 ahead with a slight
// downward tilt (~2.5 deg): the pond and its lanterns fill most of the frame,
// the moon and NAJMA stay in the upper part. main.js derives the start view
// from the same numbers, so the intro hands over without a jump.
// ?look=blender&comp=far (composition experiment): a little further back and
// higher, with smaller lanterns (world/lanterns.js), nearer Blender's framing.
export const BEHIND = COMP_FAR ? 8.4 : 6.5;
export const ABOVE = COMP_FAR ? 2.55 : 2.4;
export const LOOK_AHEAD = 30;
export const LOOK_UP = 0.8;
const POS_RATE = 4.5;   // 1/s
const LOOK_RATE = 6;
const TILT_UP = 19;      // finale: aim this much higher (looks up at the name)
const TILT_RATE = 0.9;  // slow
// Loading-screen reveal: the camera waits wide and pulled back, then speed-ramps
// (expo.inOut) into the hero framing.
// Behind the opening the garden itself is the backdrop: only a gentle pull-back.
const RAMP_FOV = 5, RAMP_BACK = 3, RAMP_UP = 0.6, RAMP_S = 1.4;
const expoInOut = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 2 ** (20 * x - 10) / 2 : (2 - 2 ** (-20 * x + 10)) / 2);

export function createFollowCam(camera, star) {
  const want = new Vector3();
  const wantLook = new Vector3();
  const look = new Vector3();
  let active = false;
  let tilt = 0;
  let tiltTarget = 0;
  // Optional director (boat journey): fn(want, wantLook, framing, dt) fills the
  // camera position / aim and returns { pos, look } rates, or null to fall back.
  let director = null;
  let wide = 0;        // 1 = loading-screen framing, 0 = hero framing
  let rampT = -1;      // >= 0 while ramping in
  const fr = { fov: 55, back: 0, up: 0, yaw: 0 };

  return {
    get active() { return active; },
    // Take over from the intro's camera without a jump.
    start(fromLook) {
      look.copy(fromLook);
      // the intro aimed with the portrait yaw (core/framing.js): continue from there
      const f = framing(camera.aspect);
      look.x += Math.tan(f.yaw) * (LOOK_AHEAD + BEHIND + f.back);
      active = true;
    },
    // 0 = normal, 1 = looking up at the constellation. Instant with reduced motion.
    setTilt(v) { tiltTarget = v; if (reducedMotion) tilt = v; },
    setDirector(fn) { director = fn; },
    // Hold the wide loading-screen framing / ramp into the hero shot.
    holdWide() { wide = reducedMotion ? 0 : 1; rampT = -1; },
    rampIn() { if (wide > 0 && rampT < 0) rampT = 0; },
    update(dt) {
      if (!active) return;
      tilt += (tiltTarget - tilt) * (1 - Math.exp(-TILT_RATE * dt));
      const f0 = framing(camera.aspect);
      let fast = false;
      if (rampT >= 0) {
        rampT += dt / RAMP_S;
        wide = 1 - expoInOut(Math.min(1, rampT));
        fast = true;
        if (rampT >= 1) { rampT = -1; wide = 0; }
      }
      fr.fov = f0.fov + RAMP_FOV * wide; fr.back = f0.back + RAMP_BACK * wide; fr.up = f0.up + RAMP_UP * wide;
      fr.yaw = f0.yaw;
      const f = fr;
      if (Math.abs(camera.fov - f.fov) > 0.01) {
        camera.fov = f.fov;
        camera.updateProjectionMatrix();
      }
      const p = star.position;
      const rates = director ? director(want, wantLook, f, dt) : null;
      if (!rates) {
        want.set(p.x, p.y + ABOVE + f.up, p.z + BEHIND + f.back);
        wantLook.set(p.x + Math.tan(f.yaw) * (LOOK_AHEAD + BEHIND + f.back), p.y + LOOK_UP + tilt * TILT_UP, p.z - LOOK_AHEAD);
      }
      // While ramping the camera rides the curve tightly (the speed ramp IS the ease).
      camera.position.lerp(want, 1 - Math.exp(-(fast ? 14 : rates ? rates.pos : POS_RATE) * dt));
      look.lerp(wantLook, 1 - Math.exp(-(fast ? 14 : rates ? rates.look : LOOK_RATE) * dt));
      camera.lookAt(look);
    },
  };
}
