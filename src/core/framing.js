// Aspect-aware camera framing (CLAUDE.md cross-device rules). Keeps at least
// MIN_HFOV of horizontal view: first by widening the vertical FOV (up to
// MAX_VFOV), then by pulling the camera back and up. Computed, never hardcoded
// per device. Phase 3's follow cam will reuse `framing()`.
const DEG = Math.PI / 180;
const BASE_VFOV = 50 * DEG; // a touch tighter than 55: the garden reads closer, more intimate
const MAX_VFOV = 74 * DEG;
const MAX_VFOV_PORTRAIT = 82 * DEG; // tall phones: a little wider, so NAJMA + moon fit across
const MIN_HFOV = 64 * DEG;
// Portrait: the constellation sits left of the moon, so the narrow view turns a few
// degrees left (yaw) to hold NAJMA and the moon together. Under 5 degrees, so the
// keyboard / swipe directions still read as screen-relative.
const PORTRAIT_YAW = -4 * DEG;

const out = { fov: 55, back: 0, up: 0, yaw: 0 };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 0 = landscape .. 1 = tall phone (portrait compositions blend on this).
export const portraitness = (aspect) => smooth(1.0, 0.6, aspect);

export function framing(aspect) {
  const portrait = portraitness(aspect);
  const maxV = MAX_VFOV + (MAX_VFOV_PORTRAIT - MAX_VFOV) * portrait;
  const need = 2 * Math.atan(Math.tan(MIN_HFOV / 2) / aspect);
  const v = Math.min(maxV, Math.max(BASE_VFOV, need));
  const short = Math.max(0, need - v); // radians still missing after widening
  out.fov = v / DEG;
  out.back = short * 15;
  out.up = short * 3.5;
  out.yaw = PORTRAIT_YAW * portrait;
  return out;
}

// Static start view (Phase 1b). `look` is where the camera aims.
export function applyStartFraming(camera, aspect, base, look) {
  const f = framing(aspect);
  camera.fov = f.fov;
  camera.position.set(base.x, base.y + f.up, base.z + f.back);
  camera.lookAt(look.x + Math.tan(f.yaw) * (base.z + f.back - look.z), look.y, look.z);
  camera.updateProjectionMatrix();
}
