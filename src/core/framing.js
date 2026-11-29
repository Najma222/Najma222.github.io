// Aspect-aware camera framing (CLAUDE.md cross-device rules). Keeps at least
// MIN_HFOV of horizontal view: first by widening the vertical FOV (up to
// MAX_VFOV), then by pulling the camera back and up. Computed, never hardcoded
// per device. Phase 3's follow cam will reuse `framing()`.
const DEG = Math.PI / 180;
const BASE_VFOV = 55 * DEG;
const MAX_VFOV = 74 * DEG;
const MIN_HFOV = 64 * DEG;

const out = { fov: 55, back: 0, up: 0 };

export function framing(aspect) {
  const need = 2 * Math.atan(Math.tan(MIN_HFOV / 2) / aspect);
  const v = Math.min(MAX_VFOV, Math.max(BASE_VFOV, need));
  const short = Math.max(0, need - v); // radians still missing after widening
  out.fov = v / DEG;
  out.back = short * 15;
  out.up = short * 3.5;
  return out;
}

// Static start view (Phase 1b). `look` is where the camera aims.
export function applyStartFraming(camera, aspect, base, look) {
  const f = framing(aspect);
  camera.fov = f.fov;
  camera.position.set(base.x, base.y + f.up, base.z + f.back);
  camera.lookAt(look);
  camera.updateProjectionMatrix();
}
