// Damped follow camera: slightly above and behind the star, facing -z (toward the
// moon) by default. The visitor may look around (right-drag, Q / E, two-finger
// drag: addLook): the camera orbits the star up to +-75 deg (pitch -8..+18 deg) and
// keyboard directions follow the view (movement.js reads lookYaw). Framing
// (FOV + pull-back) comes from core/framing.js, so portrait screens see more.
import { Vector3 } from 'three';
import { framing } from '../core/framing.js';
import { reducedMotion } from '../core/quality.js';

// Camera 6.5 behind / 2.4 above the star, aiming ~30 ahead with a slight
// downward tilt (~2.5 deg): the pond and its lanterns fill most of the frame,
// the moon and NAJMA stay in the upper part. main.js derives the start view
// from the same numbers, so the intro hands over without a jump.
// The far composition: a little back and up from the star, with smaller
// lanterns (world/lanterns.js), as in Blender's framing.
export const BEHIND = 8.4;
export const ABOVE = 2.55;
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
  const MAX_YAW = 1.31, MIN_PITCH = -0.14, MAX_PITCH = 0.31;
  let yawT = 0, pitchT = 0, yaw = 0, pitch = 0; // look-around: target and eased
  let lookRate = 8; // 1/s; lookToward() turns gently (2.2), hands-on look is quick
  // the info panel: aim a little right (rad) / lower (m) so the scene clears it; eased
  let shiftT = 0, shift = 0, dropT = 0, drop = 0;

  return {
    get active() { return active; },
    get lookYaw() { return yaw; },
    // Look around (radians, + = right / up). Clamped; eased in update().
    addLook(dYaw, dPitch) {
      lookRate = 8;
      yawT = Math.max(-MAX_YAW, Math.min(MAX_YAW, yawT + dYaw));
      pitchT = Math.max(MIN_PITCH, Math.min(MAX_PITCH, pitchT + dPitch));
      if (reducedMotion) { yaw = yawT; pitch = pitchT; }
    },
    // Turn the view (eased, clamped like addLook) so the point (x, z) is ahead of the star.
    lookToward(x, z) {
      const dx = x - star.position.x, dz = z - star.position.z;
      if (dx * dx + dz * dz < 0.01) return;
      // part of the way (60%, at most 50 deg): the target sits in the frame while the
      // view keeps the garden's main direction and the camera stays out of the trees
      const A = 0.87;
      yawT = Math.max(-A, Math.min(A, 0.6 * Math.atan2(dx, -dz)));
      pitchT = 0;
      lookRate = 2.2;
      if (reducedMotion) { yaw = yawT; pitch = pitchT; }
    },
    setPanelOffset(yawRad, downM) { shiftT = yawRad; dropT = downM; if (reducedMotion) { shift = shiftT; drop = dropT; } },
    resetLook() { yawT = 0; pitchT = 0; if (reducedMotion) { yaw = 0; pitch = 0; } },
    get looking() { return Math.abs(yawT) > 0.02 || Math.abs(pitchT) > 0.02; },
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
      const kl = 1 - Math.exp(-lookRate * dt);
      yaw += (yawT - yaw) * kl; pitch += (pitchT - pitch) * kl;
      const ks = 1 - Math.exp(-2.5 * dt);
      shift += (shiftT - shift) * ks; drop += (dropT - drop) * ks;
      if (!rates) {
        // orbit around the star: forward = (sin yaw, -cos yaw), right = (cos yaw, sin yaw)
        const sy = Math.sin(yaw), cy = Math.cos(yaw), back = BEHIND + f.back;
        const side = Math.tan(f.yaw + shift) * (LOOK_AHEAD + back);
        want.set(p.x - sy * back, p.y + ABOVE + f.up, p.z + cy * back);
        wantLook.set(p.x + sy * LOOK_AHEAD + cy * side, p.y + LOOK_UP - drop + tilt * TILT_UP + Math.tan(pitch) * LOOK_AHEAD, p.z - cy * LOOK_AHEAD + sy * side);
      }
      // While ramping the camera rides the curve tightly (the speed ramp IS the ease).
      camera.position.lerp(want, 1 - Math.exp(-(fast ? 14 : rates ? rates.pos : POS_RATE) * dt));
      look.lerp(wantLook, 1 - Math.exp(-(fast ? 14 : rates ? rates.look : LOOK_RATE) * dt));
      camera.lookAt(look);
    },
  };
}
