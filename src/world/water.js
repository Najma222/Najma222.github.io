import { CircleGeometry, Color, Mesh, ShaderMaterial, Vector3, Vector4 } from 'three';
import { reducedMotion } from '../core/quality.js';
import { SKY_GLSL, skyUniforms, mirrorAnchor } from './sky.js';
import { POND_CENTRE, POND_REACH } from './pond.js';
import { LOOK_BLENDER } from '../core/look.js';
import { RIDGE_GLSL } from './ridges.js';

// The pond's water: a disc that encloses the whole outline (world/pond.js) and
// runs under the bank; the terrain (world/shore.js) rises above it everywhere
// that is land, which draws the shoreline.
const WATER_RADIUS = POND_REACH + 5;

// The player star's light on the lake. The water is a custom shader (scene
// lights don't reach it), so player/star.js writes these each frame. Shared
// objects: they survive the water being rebuilt on a tier change.
export const lakeLight = {
  uLightPos: { value: new Vector3(0, -100, 0) },
  uLightColor: { value: new Color(0xc4dcff) }, // moonlit white-blue: no cyan pool under the star
  uLightStrength: { value: 0 },
};

// Expanding ring ripples. A fixed pool of uniforms (no meshes): each slot is
// (x, z, start time, strength). spawnRipple() overwrites the oldest slot.
const MAX_RIPPLES = 12;
const RIPPLE_SLOTS = reducedMotion ? 6 : MAX_RIPPLES; // fewer when motion is reduced
const RIPPLE_LIFE = 2.6; // seconds
export const rippleUniforms = {
  uRipples: { value: Array.from({ length: MAX_RIPPLES }, () => new Vector4(0, 0, -1e4, 0)) },
  uClock: { value: 0 },
};
let nextRipple = 0;

export function spawnRipple(x, z, strength = 1) {
  rippleUniforms.uRipples.value[nextRipple].set(x, z, rippleUniforms.uClock.value, strength);
  nextRipple = (nextRipple + 1) % RIPPLE_SLOTS;
}

// The opening's meteor strike (ui/gardenIntro.js): the lake wakes from the point
// where the meteor entered the water. uWake = (x, z, start on uClock, strength):
// a flash pool, concentric silver / warm-gold rings that travel across the lake and
// a front of star-kissed shimmer behind them. uAwake (0..1) = how much of that
// shimmer stays once the rings have settled; uGloom (0..1) darkens the lake before
// the strike so the contrast reads. Shared objects (they survive a tier rebuild).
export const lakeWake = {
  uWake: { value: new Vector4(0, 0, -1e4, 0) },
  uAwake: { value: 0 },
  uGloom: { value: 0 },
};
export function wakeLake(x, z, strength = 1) {
  lakeWake.uWake.value.set(x, z, rippleUniforms.uClock.value, strength);
}

// Lantern light on the lake (pools + reflections), written by world/lanterns.js.
// xyz = lantern position, w = strength (0 = slot unused).
export const MAX_LANTERN_LIGHTS = 9; // 6 lanterns + the pavilion's shoji + 2 stone lanterns
export const lanternLights = {
  uLanternPos: { value: Array.from({ length: MAX_LANTERN_LIGHTS }, () => new Vector4(0, 0, 0, 0)) },
  uLanternCol: { value: Array.from({ length: MAX_LANTERN_LIGHTS }, () => new Color(0, 0, 0)) },
};

const VERT = /* glsl */ `
varying vec3 vWorld;
#ifdef REFLECT
uniform mat4 uReflectMatrix;
varying vec4 vReflUv;
#endif
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  #ifdef REFLECT
  vReflUv = uReflectMatrix * w;
  #endif
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

// Shared by both tiers: base colour, moon path, horizon haze.
const COMMON_GLSL = /* glsl */ `
${LOOK_BLENDER ? '#define LOOK_BLENDER' : ''}
${SKY_GLSL}
${LOOK_BLENDER ? RIDGE_GLSL : ''}
uniform float uTime;
uniform vec3 uNear;
uniform vec3 uFar;
uniform vec3 uLightPos;
uniform vec3 uLightColor;
uniform float uLightStrength;
uniform vec4 uRipples[${MAX_RIPPLES}];
uniform vec4 uLanternPos[${MAX_LANTERN_LIGHTS}];
uniform vec3 uLanternCol[${MAX_LANTERN_LIGHTS}];
uniform float uClock;
uniform vec4 uWake;
uniform float uAwake;
uniform float uGloom;
uniform vec3 uMirrorAnchor;
varying vec3 vWorld;

// The moon's reflection is the mirror image of the moon placed, exactly like
// NAJMA's stars (sky.js MIRROR_GLSL), at a fixed point in the world: anchor + moon
// direction * 140 m. Its image sits where the line from the camera to that mirror
// point meets the water, so the moon's reflection and NAJMA's stay together and
// shift with the same parallax. The glitter column then runs, as real moonlight
// on rippled water does, from the far water through the image toward the viewer:
// a vertical column under the moon from every viewpoint, never a beam across the
// pond. (The old fixed lane looked like a searchlight from the side.)
// Returns 0..1 across the column; widthScale widens it (the glints use a wider mask).
vec3 moonObject() { return uMoonPos; } // the moon's fixed world point (sky.js updateMoon)
float moonLane(vec3 v, float widthScale) {
  vec3 obj = moonObject();
  vec3 c = cameraPosition;
  float t = c.y / max(c.y + obj.y, 1e-3);              // camera -> mirror image meets y = 0
  vec2 m = c.xz + (obj.xz - c.xz) * t;
  vec2 ax = normalize(m - c.xz);
  vec2 rel = vWorld.xz - c.xz;
  float along = dot(rel, ax);
  float side = rel.x * ax.y - rel.y * ax.x;
  float mDist = length(m - c.xz);
  // About the same width on screen at every distance (world width grows with it).
  float width = (0.5 + along * 0.065) * widthScale;
  float lane = exp(-(side * side) / (width * width));
  // Full from the image out to the far water, thinning toward the viewer.
  float lengthwise = mix(0.45, 1.0, smoothstep(0.25 * mDist, mDist, along))
                   * smoothstep(1.5, 6.0, along) * (1.0 - smoothstep(60.0, 80.0, along));
  return lane * lengthwise * uMoonReflect;
}

// Lantern pools of light + their reflections. The reflection is a streak: narrow
// across (about the lantern's width) and long toward the viewer, as light on
// gently moving water looks; the wave normals break it into shimmer.
vec3 lanternGlow(vec3 n, vec3 v) {
  vec3 c = vec3(0.0);
  vec3 r = reflect(v, n);
  vec2 rh = normalize(r.xz);
  for (int i = 0; i < ${MAX_LANTERN_LIGHTS}; i++) {
    vec4 L = uLanternPos[i];
    if (L.w <= 0.0) continue;
    vec3 d = L.xyz - vWorld;
    float d2 = dot(d, d);
    vec3 dl = d * inversesqrt(d2);
    float s = pow(max(dot(r, dl), 0.0), ${LOOK_BLENDER ? '300.0' : '40.0'});
    float hd = length(d.xz);
    vec2 lh = d.xz / max(hd, 0.001);
    float across = rh.x * lh.y - rh.y * lh.x;       // sideways angle off the lantern
    float wA = 0.55 / max(hd, 1.0) + 0.006;         // ~ the lantern's half-width
    float along = r.y - dl.y;                       // up/down angle off it
    #ifdef LOOK_BLENDER
    // Black mirror water: no diffuse pool, just the lantern's reflection --
    // a narrow column of light running toward the viewer, broken by the ripples.
    // Tuned by eye against garden_v5: narrow and short vertically, so each lantern
    // lights only its own reflection column, not the water around it.
    wA = 0.32 / max(hd, 1.0) + 0.004;
    float streak = exp(-(across * across) / (wA * wA) - (along * along) / 0.012)
                 * step(0.0, dot(rh, lh));
    float brk = 0.35 + 0.65 * smoothstep(-0.2, 0.6, sin(vWorld.z * 5.1 + uTime * 1.7 + vWorld.x * 0.6) * sin(vWorld.z * 2.3 - uTime * 1.1));
    c += uLanternCol[i] * L.w * (0.01 / (1.0 + d2 * 0.12) + s * 0.25 / (1.0 + d2 * 0.008)
                                 + streak * brk * 0.9 / (1.0 + d2 * 0.004));
    #else
    float streak = exp(-(across * across) / (wA * wA) - (along * along) / 0.03)
                 * step(0.0, dot(rh, lh));
    c += uLanternCol[i] * L.w * (0.1 / (1.0 + d2 * 0.06) + s * 0.45 / (1.0 + d2 * 0.008)
                                 + streak * 0.42 / (1.0 + d2 * 0.004));
    #endif
  }
  return c;
}

// Sum of live ripples at p: xy = slope (tilts the normal), z = crest brightness.
vec3 ripples(vec2 p) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 rp = uRipples[i];
    float age = uClock - rp.z;
    if (age < 0.0 || age > ${RIPPLE_LIFE.toFixed(2)}) continue;
    vec2 d = p - rp.xy;
    float dist = length(d);
    float x = (dist - (0.25 + age * 1.9)) / (0.16 + age * 0.07);
    float fade = 1.0 - age / ${RIPPLE_LIFE.toFixed(2)};
    fade *= fade * rp.w;
    float e = exp(-x * x);
    acc.xy += (d / max(dist, 0.001)) * (-2.0 * x * e) * fade * 0.1;
    acc.z += e * fade;
  }
  return acc;
}

// The meteor strike's light on the water (see lakeWake). Everything is centred on
// the real impact point in world space; returns light to add.
float wHash(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
vec3 wakeLight(vec2 p, float dist) {
  float age = uClock - uWake.z;
  if (uWake.w <= 0.0 || age < 0.0) return vec3(0.0);
  float d = length(p - uWake.xy);
  vec3 silver = vec3(0.70, 0.82, 1.0), gold = vec3(1.0, 0.74, 0.42);
  vec3 c = vec3(0.0);
  float front = 1e4; // long after the strike the whole lake is "behind the rings"
  if (age < 14.0) { // the flash and the rings (afterwards only the shimmer is left: cheaper)
  // the flash: a bright pool where it entered, fading in about a second
  // (a gentle landing: a soft pool that blooms out slowly rather than a burst)
  c = mix(silver, vec3(1.0), 0.3) * (0.6 * exp(-d * d / (1.0 + age * 3.0)) * smoothstep(0.0, 0.25, age) * exp(-age * 1.2));
  // concentric rings, born one after another, travelling out and widening
  front = 0.0;
  for (int k = 0; k < 3; k++) {
    float ak = age - float(k) * 0.6;
    if (ak <= 0.0) continue;
    float R = 2.6 * pow(ak, 0.7); // small, slow, calm rings
    float w = 0.2 + ak * 0.07;
    float x = (d - R) / w;
    float band = exp(-x * x) * exp(-ak * 0.5) * (1.0 - float(k) * 0.2) * smoothstep(0.0, 0.3, ak);
    c += mix(silver, gold, mod(float(k), 2.0) * 0.55) * band * 0.32;
    if (k == 0) front = R;
  }
  }
  // behind the first ring the water stays awake: a soft silver lift and
  // star-kissed glints that twinkle (fine cells, a few lit at a time)
  float lit = 1.0 - smoothstep(front - 4.0, front + 0.5, d);
  vec2 q = p * 3.2, cell = floor(q);
  float h = wHash(cell);
  // one small round glint per lit cell, at a random spot in it (never a square)
  vec2 off = vec2(wHash(cell + 7.1), wHash(cell + 3.7)) * 0.5 + 0.25;
  float spot = exp(-dot(fract(q) - off, fract(q) - off) * 90.0);
  float tw = spot * pow(max(0.0, sin(uTime * (1.3 + h * 2.2) + h * 40.0)), 8.0) * step(0.7, h);
  float fall = exp(-d * 0.035) * (1.0 - smoothstep(25.0, 70.0, dist));
  float stay = mix(exp(-age * 0.5), 1.0, uAwake);
  c += (silver * 0.012 + mix(silver, gold, h) * tw * 0.9) * lit * fall * stay;
  return c * uWake.w;
}

// Soft pool of light under the star, plus a glinting reflection of it.
vec3 starLight(vec3 n, vec3 v) {
  vec3 L = uLightPos - vWorld;
  float d2 = dot(L, L);
  #ifdef LOOK_BLENDER
  // Small and quiet: a faint glow right below the star, a tight glint.
  vec3 c = uLightColor * (0.018 * uLightStrength / (1.0 + d2 * 0.35));
  float s = pow(max(dot(reflect(v, n), normalize(L)), 0.0), 120.0);
  c += uLightColor * (s * 0.12 * uLightStrength / (1.0 + d2 * 0.05));
  #else
  vec3 c = uLightColor * (0.07 * uLightStrength / (1.0 + d2 * 0.12)); // soft: the water stays navy
  float s = pow(max(dot(reflect(v, n), normalize(L)), 0.0), 60.0);
  c += uLightColor * (s * 0.32 * uLightStrength / (1.0 + d2 * 0.02));
  #endif
  return c;
}

// The sky as the deep water sees it: darker and bluer (no lavender-grey sheen).
#ifdef LOOK_BLENDER
#define REFL_TINT vec3(0.7, 0.74, 0.9)
#else
#define REFL_TINT vec3(0.52, 0.6, 0.86)
#endif

// What the water reflects of the world: the sky, or (Blender look) the dark
// ridges that hide the bright horizon from it.
vec3 reflectSky(vec3 r) {
  #ifdef LOOK_BLENDER
  return ridgeReflect(r, skyReflectColor(r)) * REFL_TINT;
  #else
  return skyReflectColor(r) * REFL_TINT;
  #endif
}

// Deep navy lake (uNear near the camera -> uFar far away).
vec3 waterBase(float dist) {
  return (mix(uNear, uFar, smoothstep(2.0, 50.0, dist)) + uLift * uGlow * 0.25) * uGain;
}

// Glints of the moon path, in world space. The pattern stays where it is (the
// moon's reflection must not slide around the pond); each dash only shimmers
// gently in place, at its own phase.
float glints(vec2 p, float dist) {
  #ifdef LOOK_BLENDER
  // Irregular: three warped waves instead of a regular lattice of ovals, stretched
  // along the line of sight, so they read as short broken vertical dashes from
  // any viewpoint (from the side they would otherwise lie across the view).
  vec2 vd = normalize(p - cameraPosition.xz);
  p = vec2(p.x * vd.y - p.y * vd.x, dot(p, vd)) * vec2(1.5, 0.35);
  float a = sin(dot(p, vec2(2.7, 1.3)) + 1.7 * sin(p.y * 0.73));
  float b = sin(dot(p, vec2(-1.9, 3.6)) + 1.3 * sin(p.x * 0.61));
  float c = sin(dot(p, vec2(3.3, -2.2)));
  float s = pow(max((a * b + 0.6 * b * c + 0.4 * a * c) * 0.5, 0.0), 3.0);
  s *= 0.7 + 0.3 * sin(uTime * 0.9 + p.y * 2.3 + p.x * 1.1);
  return mix(s, 0.42, smoothstep(15.0, 45.0, dist)); // far: a steady broken shimmer, still visible
  #else
  float a = sin(dot(p, vec2(2.7, 1.3)));
  float b = sin(dot(p, vec2(-1.9, 3.6)));
  float s = pow(max(a * b, 0.0), 3.0);
  s *= 0.7 + 0.3 * sin(uTime * 0.9 + p.y * 2.3 + p.x * 1.1);
  return mix(s, 0.35, smoothstep(15.0, 45.0, dist)); // calm (no aliasing) far away
  #endif
}

// Moonlight path: a vertical lane on the water under the moon, widening
// toward the viewer, made of glints.
vec3 moonPath(vec3 v, float sparkle) {
  float lane = moonLane(v, 1.0);
  #ifdef LOOK_BLENDER
  // Narrow and broken: the moon's reflection breaks into vertical dashes.
  // A soft silver core (so the column always reads) broken into bright dashes.
  // Slow drifting bands so the column shimmers as a whole, not only per glint.
  float band = 0.8 + 0.2 * sin(vWorld.z * 1.7 + uTime * 1.3 + sin(vWorld.x * 2.1 + uTime * 0.7));
  return uMoonColor * lane * (0.3 + 2.6 * sparkle * sparkle) * band;
  #else
  return uMoonColor * lane * (0.035 + 0.38 * sparkle); // soft: a path, not a spotlight
  #endif
}

vec3 haze(vec3 col, float dist) {
  // "Fog": the far water melts into the horizon glow.
  return mix(col, uGlow * uGain, smoothstep(30.0, 75.0, dist) * ${LOOK_BLENDER ? '0.35' : '0.45'});
}
`;

// The moon's glitter stays just under the bloom threshold (renderer.js): bright
// silver dashes, but bloom never smears the column into a milky veil over the pond.
const MOON_CAP = '0.7';

// High / medium: analytic wave normals + fresnel reflection of the sky and moon.
// With REFLECT (the planar-reflection experiment): the mirrored scene instead,
// distorted by the same wave normals.
const FRAG_SHADER = /* glsl */ `
${COMMON_GLSL}
#ifdef REFLECT
uniform sampler2D tReflect;
varying vec4 vReflUv;
#endif
vec2 wave(vec2 p, vec2 d, float k, float s, float a) {
  float ph = dot(d, p) * k + uTime * s;
  return d * (a * k * cos(ph)); // gradient of a * sin(ph)
}

void main() {
  vec3 toFrag = vWorld - cameraPosition;
  float dist = length(toFrag.xz);
  vec3 v = normalize(toFrag);
  vec2 p = vWorld.xz;
  #ifdef LOOK_BLENDER
  // Gentle ripples, elongated across the view (long low swells, as in Blender's
  // stretched bump noise): they break reflections into vertical streaks.
  vec2 g = wave(p, vec2(0.15, 0.989), 1.3, 0.6, 0.014)
         + wave(p, vec2(-0.26, 0.966), 2.3, 0.9, 0.008);
  #if WAVES > 2
  g += wave(p, vec2(0.34, 0.94), 4.1, 1.4, 0.0045)
     + wave(p, vec2(-0.1, 0.995), 6.7, 2.0, 0.0025);
  #endif
  #else
  vec2 g = wave(p, vec2(0.8, 0.6), 0.9, 0.7, 0.02)
         + wave(p, vec2(-0.514, 0.857), 1.7, 1.1, 0.012);
  #if WAVES > 2
  g += wave(p, vec2(0.302, -0.953), 3.1, 1.6, 0.007)
     + wave(p, vec2(-0.976, -0.217), 5.3, 2.3, 0.004);
  #endif
  #endif
  g *= 1.0 - smoothstep(20.0, 60.0, dist);
  vec3 rip = ripples(p);
  g += rip.xy * ${LOOK_BLENDER ? '0.35' : '1.0'}; // Blender look: a softer wake on the dark mirror

  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 r = reflect(v, n);
  r.y = abs(r.y);
  float cosT = clamp(dot(-v, n), 0.0, 1.0);
  float fres = 0.04 + 0.96 * pow(1.0 - cosT, 5.0);
  #ifdef LOOK_BLENDER
  // The moon's own reflection, broken by fine ripples (mostly along the view, so
  // the glints stack into a narrow vertical column under the moon, as in Blender).
  // Slow fine ripples, and only a quarter of the swell: the glints shimmer in
  // place instead of travelling. Ripples from the star / boat still break it.
  vec2 gm = wave(p, vec2(0.05, 0.999), 9.0, 0.35, 0.0018)
          + wave(p, vec2(-0.22, 0.975), 14.0, 0.45, 0.0012)
          + wave(p, vec2(0.31, 0.95), 21.0, 0.55, 0.0008);
  gm *= 1.0 - smoothstep(15.0, 45.0, dist);
  vec2 gs = (g - rip.xy * 0.35) * 0.25 + rip.xy * 0.35;
  vec3 nm = normalize(vec3(-(gs.x + gm.x), 1.0, -(gs.y + gm.y)));
  // Sparkles: fine ripples catching the moon (seen at its fixed place, moonObject()).
  vec3 toMoon = normalize(moonObject() - vWorld);
  vec3 moonGlint = uMoonColor * pow(max(dot(reflect(v, nm), toMoon), 0.0), 700.0) * 3.0 * moonLane(v, 1.6);
  #endif

  #ifdef REFLECT
  // Mirrored scene, nudged by the ripples (stronger up close, calmer far away).
  vec4 ru = vReflUv;
  #ifdef LOOK_BLENDER
  // Mostly up/down on screen (light on water streaks vertically), little sideways.
  ru.xy += vec2(n.x * 0.25, -n.z) * ru.w * mix(0.06, 0.02, smoothstep(10.0, 60.0, dist));
  #else
  ru.xy += n.xz * ru.w * mix(0.07, 0.025, smoothstep(10.0, 60.0, dist));
  #endif
  // 4 taps: softens the half-res image like light on a slightly rough surface.
  vec2 px = vec2(1.6) / vec2(textureSize(tReflect, 0)) * ru.w;
  vec3 refl = 0.25 * (texture2DProj(tReflect, ru + vec4(px.x, px.y, 0.0, 0.0)).rgb
                    + texture2DProj(tReflect, ru + vec4(-px.x, px.y, 0.0, 0.0)).rgb
                    + texture2DProj(tReflect, ru + vec4(px.x, -px.y, 0.0, 0.0)).rgb
                    + texture2DProj(tReflect, ru + vec4(-px.x, -px.y, 0.0, 0.0)).rgb);
  // Water is not a mirror: a navy tint and less reflection up close (fresnel).
  #ifdef LOOK_BLENDER
  vec3 col = mix(waterBase(dist), refl * REFL_TINT, clamp(fres * 0.9 + 0.03, 0.0, 0.95));
  #else
  vec3 col = mix(waterBase(dist), refl * vec3(0.78, 0.84, 0.98), clamp(fres * 0.8 + 0.04, 0.0, 0.9));
  #endif
  #ifdef LOOK_BLENDER
  col += min(moonPath(v, glints(p, dist)) * 0.6 + moonGlint, vec3(${MOON_CAP}));
  #else
  col += moonPath(v, glints(p, dist)) * 0.45;
  #endif
  #else
  vec3 col = mix(waterBase(dist), reflectSky(r), fres * ${LOOK_BLENDER ? '0.7' : '0.62'});
  #ifdef LOOK_BLENDER
  col += min(moonPath(v, glints(p, dist)) * 0.75 + moonGlint, vec3(${MOON_CAP}));
  #else
  col += moonPath(v, glints(p, dist));
  #endif
  #endif
  col += starLight(n, v);
  col += lanternGlow(n, v);
  col += vec3(0.55, 0.7, 0.95) * (rip.z * ${LOOK_BLENDER ? '0.045' : '0.16'});
  col *= 1.0 - 0.6 * uGloom;
  col += wakeLight(p, dist);
  gl_FragColor = vec4(haze(col, dist), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// Low: flat mirror (sky gradient + mirrored moon) over the gradient base, plus the
// same moon path. Mirrored star points come from sky.js. No Reflector.
const FRAG_SIMPLE = /* glsl */ `
${COMMON_GLSL}
void main() {
  vec3 toFrag = vWorld - cameraPosition;
  float dist = length(toFrag.xz);
  vec3 v = normalize(toFrag);
  vec3 r = vec3(v.x, -v.y, v.z);
  float fres = 0.04 + 0.96 * pow(1.0 - clamp(-v.y, 0.0, 1.0), 5.0);
  vec3 col = mix(waterBase(dist), reflectSky(r), fres * ${LOOK_BLENDER ? '0.7' : '0.62'});
  // No wave normals here, so the moon's column gets a little more: a soft silver
  // lane under brighter broken highlights (still a trail, not a white stripe).
  float gl = glints(vWorld.xz, dist);
  col += min(moonPath(v, gl) * 1.3 + uMoonColor * moonLane(v, 0.5) * (0.02 + 0.05 * gl), vec3(0.95)); // no bloom on low: may go brighter
  col += starLight(vec3(0.0, 1.0, 0.0), v);
  col += lanternGlow(vec3(0.0, 1.0, 0.0), v);
  col += vec3(0.55, 0.75, 0.95) * (ripples(vWorld.xz).z * ${LOOK_BLENDER ? '0.12' : '0.32'}); // crests only, no normals
  col *= 1.0 - 0.6 * uGloom;
  col += wakeLight(vWorld.xz, dist);
  gl_FragColor = vec4(haze(col, dist), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createWater(scene, settings, reflection = null) {
  const simple = settings.water === 'simple';
  const geo = new CircleGeometry(WATER_RADIUS, simple ? 48 : 96);
  geo.rotateX(-Math.PI / 2);
  geo.translate(POND_CENTRE.x, 0, POND_CENTRE.z);

  const uniforms = {
    ...skyUniforms,
    uMirrorAnchor: mirrorAnchor,
    ...lakeLight,
    ...rippleUniforms,
    ...lanternLights,
    ...lakeWake,
    uTime: { value: 0 },
    // Deep navy / indigo (CLAUDE.md): dark near the camera, a little lighter far
    // away where it melts into the horizon haze. The sky / moon reflection does
    // the rest.
    // ?look=blender: near-black navy, calibrated by eye against garden_v5 (its
    // water reads ~(4, 10, 26) on screen near the viewer). Linear values.
    uNear: { value: LOOK_BLENDER ? new Color().setRGB(0.0009, 0.0026, 0.0075) : new Color(0x0a1a36) },
    uFar: { value: LOOK_BLENDER ? new Color().setRGB(0.004, 0.007, 0.02) : new Color(0x1a3260) },
    ...(reflection && !simple ? reflection.uniforms : {}),
  };

  const mat = new ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: simple ? FRAG_SIMPLE : FRAG_SHADER,
    defines: simple ? {} : reflection ? { WAVES: settings.waves, REFLECT: '' } : { WAVES: settings.waves },
  });

  const mesh = new Mesh(geo, mat);
  mesh.name = 'lake';
  mesh.renderOrder = -8;
  scene.add(mesh);

  const speed = reducedMotion ? 0.4 : 1;

  return {
    mesh,
    update(dt, t) {
      uniforms.uTime.value = t * speed;
      rippleUniforms.uClock.value = t; // real time: ripples expand at a steady rate
    },
    dispose() {
      scene.remove(mesh);
      geo.dispose();
      mat.dispose();
    },
  };
}
