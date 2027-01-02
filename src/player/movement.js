// Star movement: smooth gliding (eased acceleration and deceleration, never a
// hard stop), from three inputs:
//   - keyboard: WASD / arrow keys (camera-relative; the camera always faces -z)
//   - click or tap on the water: glide there
//   - hold and drag (touch or mouse): the star keeps chasing the pointer
// The pond edge (and the pier / bridge footprints: no gliding under them)
// pushes back softly instead of acting as a wall, in a narrow band, and the star
// slides along it. Deliberate glides (a tap, Jump to) follow a planned path
// around the island and bridge (world/navPath.js) and always finish.
// Pointer Events only. Nothing is allocated in update().
import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import { navDist, navNormal, clampToWater, NAV_MARGIN } from '../world/pond.js';
import { spawnRipple } from '../world/water.js';
import { planPath } from '../world/navPath.js';

const MAX_SPEED = 9.5;        // units / second
const ACCEL = 6.5;            // easing rates (1/s): higher = snappier
const DECEL = 3.6;
const ARRIVE_GAIN = 3.2;      // slows down only in the last few units
const EDGE_MARGIN = NAV_MARGIN; // stay this far inside the shoreline
const EDGE_ZONE = 1.6;        // push-back ramps up over this distance (was 3.5: felt like a sticky wall)
const WAYPOINT_R = 1.6;       // a path's corner counts as passed this close
const STALL_R = 1.2, STALL_S = 0.35; // stopped this close for this long = arrived
const RIPPLE_SPACING = 1.6;   // units travelled between ripples
const MIN_RIPPLE_SPEED = 0.8;

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
};

const isTyping = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export function createMovement({ star, camera, canvas, interceptTap = null, viewYaw = () => 0 }) {
  const vel = new Vector3();
  const desired = new Vector3();
  const target = new Vector3();
  let hasTarget = false;
  let travelled = 0;
  let speedCap = MAX_SPEED;   // raised for "Jump to" glides
  let onArrive = null;        // called once when a glideTo() target is reached
  let path = null, pathI = 0;  // waypoints of the current deliberate glide (target = path[pathI])
  let stallT = 0;
  let brakeT = 0;              // after a deliberate arrival: settle on the spot (no 2 m coast)
  const keys = { up: false, down: false, left: false, right: false };

  const edgeN = { x: 0, z: 0 }; // reused: direction into open water

  // Keep a point inside the soft boundary.
  function clampInside(v, extra = 0) {
    clampToWater(v, EDGE_MARGIN + extra);
  }

  // --- keyboard ---
  function onKey(e, down) {
    const k = KEYMAP[e.code];
    if (!k || isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    keys[k] = down;
    if (down) {
      hasTarget = false; // keys take over from a tap target
      if (e.code.startsWith('Arrow')) e.preventDefault();
    }
  }
  const keydown = (e) => onKey(e, true);
  const keyup = (e) => onKey(e, false);
  const releaseAll = () => { keys.up = keys.down = keys.left = keys.right = false; };
  addEventListener('keydown', keydown);
  addEventListener('keyup', keyup);
  addEventListener('blur', releaseAll);

  // --- pointer: tap to glide, hold/drag to steer ---
  const ndc = new Vector2();
  const raycaster = new Raycaster();
  const water = new Plane(new Vector3(0, 1, 0), 0);
  const hit = new Vector3();
  let activePointer = null;
  // touches on the canvas right now (two fingers = look around, never a glide)
  let touches = 0;
  const touchDown = (e) => { if (e.pointerType === 'touch') touches++; };
  const touchUp = (e) => {
    if (e.pointerType !== 'touch') return;
    touches = Math.max(0, touches - 1);
    if (touches > 0 && activePointer !== null) { hasTarget = false; activePointer = null; }
  };
  canvas.addEventListener('pointerdown', touchDown, true);
  canvas.addEventListener('pointerup', touchUp, true);
  canvas.addEventListener('pointercancel', touchUp, true);

  function setRay(e) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
  }

  function aim(e) {
    setRay(e);
    if (!raycaster.ray.intersectPlane(water, hit)) return false; // sky: ignore
    target.set(hit.x, 0, hit.z);
    clampInside(target, 0.3);
    hasTarget = true;
    onArrive = null;
    speedCap = MAX_SPEED;
    return true;
  }

  // A glide to target along a planned path (around the island / bridge if needed).
  function routeTo() {
    path = planPath(star.position.x, star.position.z, target.x, target.z);
    path[path.length - 1].x = target.x; path[path.length - 1].z = target.z;
    pathI = 0;
    stallT = 0;
  }

  function onDown(e) {
    if (!star.controlEnabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.pointerType === 'touch' && touches > 1) { hasTarget = false; activePointer = null; return; } // two fingers: looking around
    // Taps on scene objects (lanterns) are handled by their owner instead.
    setRay(e);
    if (interceptTap?.(raycaster.ray)) return;
    activePointer = e.pointerId;
    canvas.setPointerCapture?.(e.pointerId);
    if (aim(e)) { routeTo(); spawnRipple(target.x, target.z, 0.5); } // shows where you tapped
  }
  function onMove(e) {
    if (e.pointerId === activePointer && aim(e)) path = null; // dragging steers straight
  }
  function onUp(e) {
    if (e.pointerId !== activePointer) return;
    activePointer = null;
    canvas.releasePointerCapture?.(e.pointerId);
  }
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  return {
    velocity: vel,

    // Programmatic glide ("Jump to" menu). instant = teleport (reduced motion);
    // fast = a quicker cruise for long trips; arrive() runs when it gets there.
    glideTo(x, z, { instant = false, fast = false, arrive = null } = {}) {
      target.set(x, 0, z);
      clampInside(target, 0.3);
      onArrive = arrive;
      if (instant) {
        star.position.x = target.x;
        star.position.z = target.z;
        vel.set(0, 0, 0);
        hasTarget = false;
        star.resetTrail();
        const cb = onArrive; onArrive = null; cb?.();
      } else {
        hasTarget = true;
        speedCap = fast ? MAX_SPEED * 1.8 : MAX_SPEED;
        routeTo();
      }
    },

    stop() { hasTarget = false; path = null; onArrive = null; speedCap = MAX_SPEED; releaseAll(); },
    // True while a glideTo() trip is still under way.
    get gliding() { return hasTarget; },

    update(dt) {
      if (!star.controlEnabled) return;
      const p = star.position;

      // 1. What velocity do the inputs ask for?
      const ix = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      const iz = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
      if (ix || iz) {
        onArrive = null; // the player took over
        speedCap = MAX_SPEED;
        const len = Math.hypot(ix, iz);
        // camera-relative: rotate the input by the look-around yaw
        const yw = viewYaw(), c = Math.cos(yw), s = Math.sin(yw);
        const lx = ix / len, lz = iz / len;
        desired.set((lx * c - lz * s) * MAX_SPEED, 0, (lx * s + lz * c) * MAX_SPEED);
      } else if (hasTarget) {
        // the next corner of the path, or the target itself
        while (path && pathI < path.length - 1 &&
          Math.hypot(path[pathI].x - p.x, path[pathI].z - p.z) < WAYPOINT_R) pathI++;
        const corner = path && pathI < path.length - 1;
        const gx = corner ? path[pathI].x : target.x, gz = corner ? path[pathI].z : target.z;
        const dx = gx - p.x, dz = gz - p.z;
        const d = Math.hypot(dx, dz);
        // Arrived: on the spot, or held still just short of it (a shore or a
        // blocker in the way), so a deliberate glide always finishes.
        if (!corner && d < STALL_R && Math.hypot(vel.x, vel.z) < 0.4) stallT += dt; else stallT = 0;
        if (!corner && (d < 0.25 || stallT > STALL_S) && activePointer === null) {
          hasTarget = false;
          path = null;
          brakeT = 0.8;
          desired.set(0, 0, 0);
          speedCap = MAX_SPEED;
          const cb = onArrive; onArrive = null; cb?.();
        } else {
          const sp = corner ? speedCap : Math.min(speedCap, d * ARRIVE_GAIN);
          desired.set((dx / (d || 1)) * sp, 0, (dz / (d || 1)) * sp);
        }
      } else {
        desired.set(0, 0, 0);
      }

      // 2. Ease toward it (exponential smoothing: frame-rate independent).
      const speeding = desired.lengthSq() > vel.lengthSq();
      // a deliberate glide brakes harder near its end, so it stops where it was sent
      if (brakeT > 0) brakeT -= dt;
      const decel = hasTarget || brakeT > 0 ? DECEL * 2.4 : DECEL;
      const k = 1 - Math.exp(-(speeding ? ACCEL : decel) * dt);
      vel.x += (desired.x - vel.x) * k;
      vel.z += (desired.z - vel.z) * k;

      // 3. Soft shore: a growing inward push near the edge, and outward speed bleeds off
      // (tangential speed is kept, so the star slides along). Not on a deliberate
      // glide: its target is already inside the water and the clamp below still holds.
      if (!hasTarget) {
        const over = EDGE_MARGIN + EDGE_ZONE - navDist(p.x, p.z);
        if (over > 0) {
          navNormal(p.x, p.z, edgeN);
          const nx = -edgeN.x, nz = -edgeN.z; // outward, toward the shore
          const out = vel.x * nx + vel.z * nz;
          const t = Math.min(1, over / EDGE_ZONE);
          if (out > 0) { vel.x -= nx * out * t * 0.9; vel.z -= nz * out * t * 0.9; }
          vel.x -= nx * t * t * 6 * dt;
          vel.z -= nz * t * t * 6 * dt;
        }
      }

      // 4. Integrate (+ a safety clamp that should never be reached in practice).
      p.x += vel.x * dt;
      p.z += vel.z * dt;
      clampInside(p, -0.6);

      // 5. Ripples while moving.
      const speed = Math.hypot(vel.x, vel.z);
      if (speed > MIN_RIPPLE_SPEED) {
        travelled += speed * dt;
        if (travelled >= RIPPLE_SPACING) {
          travelled = 0;
          spawnRipple(p.x, p.z, Math.min(1, 0.35 + speed / MAX_SPEED));
        }
      } else {
        travelled = RIPPLE_SPACING * 0.6; // first ripple comes quickly on the next start
      }
    },

    dispose() {
      removeEventListener('keydown', keydown);
      removeEventListener('keyup', keyup);
      removeEventListener('blur', releaseAll);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('pointerdown', touchDown, true);
      canvas.removeEventListener('pointerup', touchUp, true);
      canvas.removeEventListener('pointercancel', touchUp, true);
    },
  };
}
