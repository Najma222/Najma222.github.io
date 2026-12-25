// Look switches. The approved final direction is the DEFAULT:
//   the Blender garden_v5 look, the far camera (Version B) and the boat journey.
// Fallbacks / comparisons (read once at startup):
//   ?look=classic   the original bright-twilight look (kept as a fallback)
//   ?comp=near      the nearer camera with larger lanterns
//   ?boat=0         no boat journey (free star exploration only)
//   ?reflect=1      planar water reflection (independent; high / medium tiers)
const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');

export const LOOK_BLENDER = params.get('look') !== 'classic';
export const COMP_FAR = LOOK_BLENDER && params.get('comp') !== 'near';
export const BOAT_PROTO = params.get('boat') !== '0';
