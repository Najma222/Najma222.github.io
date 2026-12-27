// How each project lantern hangs (the lantern_v2 model was designed to hang:
// finial on top, tassel below). Pure maths, no geometry: lanterns.js uses it to
// place the lanterns at once; garden.js builds the supports from the Blender
// garden kit at the same positions once it has loaded.
//
// Kit hook points (glTF units, measured from each kit piece's origin) -- checked
// against the hook nodes in garden_kit.glb when it loads (garden.js warns if
// they ever drift apart).
export const KIT_HOOKS = {
  arm: { x: 1.55, y: 3.88, z: 0 },      // tip of the cedar arm (the arm reaches +x)
  deck: { x: 0, y: 3.78, z: 0 },        // centre of the frame's beam
  eave: { x: 0, y: 3.44, z: 2.96 },     // bracket under the moon pavilion's front eave (pavilion_v2.glb, +z)
};
export const ARM_SCALE = 0.88;   // arm / deck kit scale per unit of lantern scale
// pavilion_v2.glb is modelled in metres; shown 22% larger (2026-12-26) so the Moon
// Pavilion reads as the garden's landmark from the start view and the boat.
export const PAVILION_SCALE = 1.22;
export const CORD = 0.22;        // kit units, scaled with the support

// Lantern origin -> top of its finial, in lantern units (GLB y 1.12, x0.935 + lift 0.1).
export const FINIAL_TOP = 1.12 * 0.935 + 0.1;

export const STONE_TOP = 0.3;        // flat stepping stone under an arm
const WATER_FOOT = -0.22;            // arm footing partly under water beside the bridge
export const PAVILION_FLOOR_Y = 1.2; // island plateau (shore.js flattens it to this)

// For a hanging slot and lantern scale s: the support's base (world), kit scale,
// yaw, hook height and the lantern root height. groundAt(x, z) = terrain height
// (for arms planted on the bank).
export function hangLantern(slot, s, groundAt) {
  const kind = slot.support || 'arm';
  const yaw = slot.yaw || 0;
  let k, hook, base;
  if (kind === 'eave') {
    k = PAVILION_SCALE;
    hook = KIT_HOOKS.eave;
    base = { x: slot.x, z: slot.z - hook.z * k, y: PAVILION_FLOOR_Y };
  } else if (kind === 'deck') {
    k = ARM_SCALE * s;
    hook = KIT_HOOKS.deck;
    base = { x: slot.x, z: slot.z, y: 0 };
  } else {
    k = ARM_SCALE * s;
    hook = KIT_HOOKS.arm;
    const r = hook.x * k;
    const bx = slot.x - Math.cos(yaw) * r, bz = slot.z + Math.sin(yaw) * r;
    const by = slot.base === 'stone' ? STONE_TOP
      : slot.base === 'bank' ? groundAt(bx, bz) - 0.08
      : WATER_FOOT;
    base = { x: bx, z: bz, y: by };
  }
  const hookY = base.y + hook.y * k;
  const cord = CORD * k;
  const rootY = hookY - cord - FINIAL_TOP * s;
  return { kind, k, yaw, base, hookY, cord, rootY };
}
