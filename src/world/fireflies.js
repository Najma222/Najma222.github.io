// Fireflies near the shore and over the reeds. All motion runs in the vertex
// shader from a fixed buffer (no per-frame CPU work or uploads). Count scales
// with the tier, and halves with reduced motion (which also slows them).
import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial } from 'three';
import { reducedMotion } from '../core/quality.js';
import { mulberry32 } from './sky.js';
import { shoreRadius } from './shore.js';

const VERT = /* glsl */ `
attribute vec4 aSeed; // phase, speed, wander radius, blink speed
uniform float uTime;
uniform float uPixelRatio;
varying float vBlink;
void main() {
  float t = uTime * aSeed.y + aSeed.x;
  vec3 p = position + vec3(sin(t) * aSeed.z, sin(t * 1.7 + 1.3) * 0.35, cos(t * 0.8) * aSeed.z);
  vBlink = pow(0.5 + 0.5 * sin(uTime * aSeed.w + aSeed.x * 3.0), 3.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = (3.0 + 5.0 * vBlink) * uPixelRatio * (28.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
varying float vBlink;
void main() {
  float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)) * (0.25 + 0.75 * vBlink);
  if (a < 0.01) discard;
  gl_FragColor = vec4(vec3(1.4, 1.6, 0.6) * (0.6 + vBlink), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createFireflies(scene, settings, renderer) {
  const count = Math.round(90 * settings.particleScale * (reducedMotion ? 0.5 : 1));
  const rand = mulberry32(0xf12ef1);
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2;
    // Most hug the waterline; a third drift out over the lake.
    const r = rand() < 0.35 ? 8 + rand() * 26 : shoreRadius(a) - 4 + rand() * 6;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = 0.6 + rand() * 2.4;
    pos[i * 3 + 2] = Math.sin(a) * r;
    seed[i * 4] = rand() * 100;
    seed[i * 4 + 1] = (0.15 + rand() * 0.35) * (reducedMotion ? 0.4 : 1);
    seed[i * 4 + 2] = 0.4 + rand() * 1.6;
    seed[i * 4 + 3] = 0.6 + rand() * 1.8;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new BufferAttribute(seed, 4));
  const mat = new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const points = new Points(geo, mat);
  points.name = 'fireflies';
  points.frustumCulled = false;
  scene.add(points);

  return {
    update(dt, t) {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    },
    dispose() {
      scene.remove(points);
      geo.dispose();
      mat.dispose();
    },
  };
}
