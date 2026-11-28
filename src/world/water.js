import { CircleGeometry, Color, Mesh, ShaderMaterial } from 'three';
import { reducedMotion } from '../core/quality.js';
import { SKY_GLSL, skyUniforms } from './sky.js';

export const WATER_RADIUS = 190;

const VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

// High / medium: analytic wave normals + fresnel reflection of the sky gradient.
const FRAG_SHADER = /* glsl */ `
${SKY_GLSL}
uniform float uTime;
uniform vec3 uDeep;
varying vec3 vWorld;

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
  g *= 1.0 - smoothstep(25.0, 110.0, dist); // calm far water: no shimmer/aliasing

  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 r = reflect(v, n);
  r.y = abs(r.y);
  float cosT = clamp(dot(-v, n), 0.0, 1.0);
  float fres = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);

  vec3 col = mix(uDeep, skyColor(r), fres);
  col = mix(col, uHorizon, smoothstep(70.0, 185.0, dist));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// Low: a plain distance gradient. Star reflections come from sky.js's mirrored points.
const FRAG_SIMPLE = /* glsl */ `
${SKY_GLSL}
uniform vec3 uDeep;
varying vec3 vWorld;
void main() {
  float dist = length(vWorld.xz - cameraPosition.xz);
  vec3 col = mix(uDeep, uHorizon, smoothstep(4.0, 160.0, dist));
  col += uNebula * 0.12 * smoothstep(40.0, 160.0, dist);
  gl_FragColor = vec4(col, 1.0);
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
    uTime: { value: 0 },
    uDeep: { value: new Color(0x070614) },
  };

  const mat = new ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: simple ? FRAG_SIMPLE : FRAG_SHADER,
    defines: simple ? {} : { WAVES: settings.waves },
  });

  const mesh = new Mesh(geo, mat);
  mesh.name = 'water';
  mesh.renderOrder = -8;
  scene.add(mesh);

  const speed = reducedMotion ? 0.5 : 1;

  return {
    mesh,
    update(dt, t) {
      uniforms.uTime.value = t * speed;
    },
    dispose() {
      scene.remove(mesh);
      geo.dispose();
      mat.dispose();
    },
  };
}
