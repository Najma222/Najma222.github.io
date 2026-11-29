import { CircleGeometry, Color, Mesh, ShaderMaterial, Vector3, Vector4 } from 'three';
import { reducedMotion } from '../core/quality.js';
import { SKY_GLSL, skyUniforms } from './sky.js';

// The playable lake. world/shore.js draws its edge; Phase 3's boundary uses it too.
export const LAKE_RADIUS = 42;
const WATER_RADIUS = LAKE_RADIUS + 6; // runs a little under the shore

// The player star's light on the lake. The water is a custom shader (scene
// lights don't reach it), so player/star.js writes these each frame. Shared
// objects: they survive the water being rebuilt on a tier change.
export const lakeLight = {
  uLightPos: { value: new Vector3(0, -100, 0) },
  uLightColor: { value: new Color(0x9fefff) },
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

// Lantern light on the lake (pools + reflections), written by world/lanterns.js.
// xyz = lantern position, w = strength (0 = slot unused).
export const MAX_LANTERN_LIGHTS = 8;
export const lanternLights = {
  uLanternPos: { value: Array.from({ length: MAX_LANTERN_LIGHTS }, () => new Vector4(0, 0, 0, 0)) },
  uLanternCol: { value: Array.from({ length: MAX_LANTERN_LIGHTS }, () => new Color(0, 0, 0)) },
};

const VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

// Shared by both tiers: base colour, moon path, horizon haze.
const COMMON_GLSL = /* glsl */ `
${SKY_GLSL}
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
varying vec3 vWorld;

// Lantern pools of light + their reflections (a vertical streak toward the viewer).
vec3 lanternGlow(vec3 n, vec3 v) {
  vec3 c = vec3(0.0);
  for (int i = 0; i < ${MAX_LANTERN_LIGHTS}; i++) {
    vec4 L = uLanternPos[i];
    if (L.w <= 0.0) continue;
    vec3 d = L.xyz - vWorld;
    float d2 = dot(d, d);
    float s = pow(max(dot(reflect(v, n), normalize(d)), 0.0), 40.0);
    c += uLanternCol[i] * L.w * (0.1 / (1.0 + d2 * 0.06) + s * 0.45 / (1.0 + d2 * 0.008));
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

// Soft pool of light under the star, plus a glinting reflection of it.
vec3 starLight(vec3 n, vec3 v) {
  vec3 L = uLightPos - vWorld;
  float d2 = dot(L, L);
  vec3 c = uLightColor * (0.14 * uLightStrength / (1.0 + d2 * 0.12));
  float s = pow(max(dot(reflect(v, n), normalize(L)), 0.0), 60.0);
  c += uLightColor * (s * 0.55 * uLightStrength / (1.0 + d2 * 0.02));
  return c;
}

// Lighter-blue lake: #1b5a8a near the camera brightening to #3b86c4 far away.
vec3 waterBase(float dist) {
  return (mix(uNear, uFar, smoothstep(2.0, 50.0, dist)) + uLift * uGlow * 0.25) * uGain;
}

// Cheap travelling glints, in world space so they stay put on the water.
float glints(vec2 p, float dist) {
  float a = sin(dot(p, vec2(2.7, 1.3)) + uTime * 1.3);
  float b = sin(dot(p, vec2(-1.9, 3.6)) - uTime * 0.9);
  float s = pow(max(a * b, 0.0), 3.0);
  return mix(s, 0.35, smoothstep(15.0, 45.0, dist)); // calm (no aliasing) far away
}

// Moonlight path: a vertical lane on the water under the moon, widening
// toward the viewer, made of glints.
vec3 moonPath(vec3 v, float sparkle) {
  vec2 vh = normalize(v.xz);
  vec2 mh = normalize(uMoonDir.xz);
  float side = vh.x * mh.y - vh.y * mh.x;           // sin(angle off the moon's bearing)
  float width = 0.035 + 0.3 * clamp(-v.y, 0.0, 1.0);
  float lane = exp(-(side * side) / (width * width)) * step(0.0, dot(vh, mh));
  return uMoonColor * lane * (0.08 + 0.75 * sparkle);
}

vec3 haze(vec3 col, float dist) {
  // "Fog": the far water melts into the horizon glow.
  return mix(col, uGlow * uGain, smoothstep(30.0, 75.0, dist) * 0.45);
}
`;

// High / medium: analytic wave normals + fresnel reflection of the sky and moon.
const FRAG_SHADER = /* glsl */ `
${COMMON_GLSL}
vec2 wave(vec2 p, vec2 d, float k, float s, float a) {
  float ph = dot(d, p) * k + uTime * s;
  return d * (a * k * cos(ph)); // gradient of a * sin(ph)
}

void main() {
  vec3 toFrag = vWorld - cameraPosition;
  float dist = length(toFrag.xz);
  vec3 v = normalize(toFrag);
  vec2 p = vWorld.xz;

  vec2 g = wave(p, vec2(0.8, 0.6), 0.9, 0.7, 0.02)
         + wave(p, vec2(-0.514, 0.857), 1.7, 1.1, 0.012);
  #if WAVES > 2
  g += wave(p, vec2(0.302, -0.953), 3.1, 1.6, 0.007)
     + wave(p, vec2(-0.976, -0.217), 5.3, 2.3, 0.004);
  #endif
  g *= 1.0 - smoothstep(20.0, 60.0, dist);
  vec3 rip = ripples(p);
  g += rip.xy;

  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 r = reflect(v, n);
  r.y = abs(r.y);
  float cosT = clamp(dot(-v, n), 0.0, 1.0);
  float fres = 0.04 + 0.96 * pow(1.0 - cosT, 5.0);

  vec3 col = mix(waterBase(dist), skyColor(r), fres * 0.7);
  col += moonPath(v, glints(p, dist));
  col += starLight(n, v);
  col += lanternGlow(n, v);
  col += vec3(0.55, 0.75, 0.95) * (rip.z * 0.2);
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
  vec3 col = mix(waterBase(dist), skyColor(r), fres * 0.7);
  col += moonPath(v, glints(vWorld.xz, dist));
  col += starLight(vec3(0.0, 1.0, 0.0), v);
  col += lanternGlow(vec3(0.0, 1.0, 0.0), v);
  col += vec3(0.55, 0.75, 0.95) * (ripples(vWorld.xz).z * 0.32); // crests only, no normals
  gl_FragColor = vec4(haze(col, dist), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createWater(scene, settings) {
  const simple = settings.water === 'simple';
  const geo = new CircleGeometry(WATER_RADIUS, simple ? 48 : 96);
  geo.rotateX(-Math.PI / 2);

  const uniforms = {
    ...skyUniforms,
    ...lakeLight,
    ...rippleUniforms,
    ...lanternLights,
    uTime: { value: 0 },
    uNear: { value: new Color(0x1b5a8a) },
    uFar: { value: new Color(0x3b86c4) },
  };

  const mat = new ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: simple ? FRAG_SIMPLE : FRAG_SHADER,
    defines: simple ? {} : { WAVES: settings.waves },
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
