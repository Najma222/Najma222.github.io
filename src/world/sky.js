import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, Group,
  Mesh, Points, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { reducedMotion, starCount } from '../core/quality.js';

export const SKY_RADIUS = 220;
const STAR_RADIUS = SKY_RADIUS * 0.97;

// Shared with water.js so the lake reflects exactly the same sky.
export const skyUniforms = {
  uZenith: { value: new Color(0x05040d) },
  uHorizon: { value: new Color(0x170d36) },
  uNebula: { value: new Color(0x3a1c71) },
  uNebulaDir: { value: new Vector3(-0.45, 0.3, -1).normalize() },
};

export const SKY_GLSL = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uNebula;
uniform vec3 uNebulaDir;
vec3 skyColor(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 c = mix(uHorizon, uZenith, pow(h, 0.55));
  float n = max(dot(d, uNebulaDir), 0.0);
  c += uNebula * (pow(n, 10.0) * 0.9 + pow(n, 3.0) * 0.18);
  return c;
}
`;

// Deterministic RNG: the sky looks identical on every visit, and lower tiers get
// a subset of the same stars.
function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// [hex, cumulative probability]
const STAR_TINTS = [[0xf5f5fa, 0.7], [0xbfefff, 0.85], [0xffe2a8, 0.95], [0xc9b6ff, 1]];

function buildStarGeometry(count) {
  const rand = mulberry32(0x4e414a4d);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const twinkle = new Float32Array(count * 2); // phase, speed
  const c = new Color();

  for (let i = 0; i < count; i++) {
    const y = 0.03 + 0.97 * rand(); // uniform over the upper cap
    const theta = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    pos[i * 3] = r * Math.cos(theta) * STAR_RADIUS;
    pos[i * 3 + 1] = y * STAR_RADIUS;
    pos[i * 3 + 2] = r * Math.sin(theta) * STAR_RADIUS;

    const pick = rand();
    let hex = STAR_TINTS[0][0];
    for (const [h, p] of STAR_TINTS) { if (pick <= p) { hex = h; break; } }
    c.setHex(hex).multiplyScalar(0.55 + 0.45 * rand());
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;

    size[i] = 1.6 + Math.pow(rand(), 6) * 3.6;
    twinkle[i * 2] = rand() * Math.PI * 2;
    twinkle[i * 2 + 1] = 0.6 + rand() * 1.8;
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new BufferAttribute(col, 3));
  geo.setAttribute('aSize', new BufferAttribute(size, 1));
  geo.setAttribute('aTwinkle', new BufferAttribute(twinkle, 2));
  return geo;
}

const STAR_VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
attribute vec2 aTwinkle;
uniform float uTime;
uniform float uPixelRatio;
uniform float uTwinkle;
uniform float uIntensity;
uniform float uRadius;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec3 p = position;
  float fade = 1.0;
  #ifdef MIRROR
    // Reflection: flip below the water plane. Fade out near the horizon (far
    // water) and soften straight below the camera, where water reflects little.
    float h = position.y / uRadius;
    p.y = -p.y;
    fade = smoothstep(0.03, 0.12, h) * (1.0 - 0.75 * smoothstep(0.35, 0.9, h));
  #endif
  float tw = 1.0 - uTwinkle + uTwinkle * (0.5 + 0.5 * sin(uTime * aTwinkle.y + aTwinkle.x));
  vAlpha = tw * fade * uIntensity;
  vColor = aColor;
  gl_PointSize = aSize * uPixelRatio;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const STAR_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.05, d) * vAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function starMaterial(mirror) {
  return new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uTwinkle: { value: reducedMotion ? 0.12 : 0.35 },
      uIntensity: { value: mirror ? 0.42 : 1 },
      uRadius: { value: STAR_RADIUS },
    },
    defines: mirror ? { MIRROR: '' } : {},
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    blending: AdditiveBlending,
    depthWrite: false,
    // Mirrored stars sit "under" the opaque water, so they skip the depth test
    // and draw right after it (see renderOrder below).
    depthTest: !mirror,
  });
}

const DOME_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DOME_FRAG = /* glsl */ `
${SKY_GLSL}
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 c = mix(skyColor(d), uZenith, smoothstep(0.0, 0.2, -d.y));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// Draw order inside the opaque pass: dome, stars, water (-8, in water.js),
// mirrored stars, then everything else at the default 0.
export function createSky(scene, settings, { camera, renderer }) {
  const group = new Group();
  group.name = 'sky';

  const domeGeo = new SphereGeometry(SKY_RADIUS, 32, 16);
  const domeMat = new ShaderMaterial({
    uniforms: skyUniforms,
    vertexShader: DOME_VERT,
    fragmentShader: DOME_FRAG,
    side: BackSide,
    depthWrite: false,
  });
  const dome = new Mesh(domeGeo, domeMat);
  dome.name = 'skyDome';
  dome.renderOrder = -10;
  dome.frustumCulled = false;

  const starGeo = buildStarGeometry(starCount(settings));
  const starMat = starMaterial(false);
  const mirrorMat = starMaterial(true);

  const stars = new Points(starGeo, starMat);
  stars.name = 'stars';
  stars.renderOrder = -9;
  stars.frustumCulled = false;

  const mirror = new Points(starGeo, mirrorMat); // shares geometry
  mirror.name = 'starReflections';
  mirror.renderOrder = -7;
  mirror.frustumCulled = false;

  group.add(dome, stars, mirror);
  scene.add(group);

  const tA = starMat.uniforms.uTime, tB = mirrorMat.uniforms.uTime;
  const prA = starMat.uniforms.uPixelRatio, prB = mirrorMat.uniforms.uPixelRatio;

  return {
    update(dt, t) {
      tA.value = t; tB.value = t;
      prA.value = prB.value = renderer.getPixelRatio();
      // The sky is "infinitely" far: keep it centred on the camera horizontally.
      group.position.x = camera.position.x;
      group.position.z = camera.position.z;
    },
    dispose() {
      scene.remove(group);
      domeGeo.dispose();
      domeMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      mirrorMat.dispose();
    },
  };
}
