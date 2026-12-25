// The player: a fallen star. Emissive core + additive halo sprite + a soft
// PointLight (for lit materials such as the lanterns) + the lake light pool
// (water.js) + a pooled particle trail. Movement arrives in Phase 3; for now
// other code drives `star.position` (the intro does, in player/intro.js).
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color,
  DynamicDrawUsage, Group, Mesh, MeshBasicMaterial, PointLight, Points,
  ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial, Vector3,
} from 'three';
import { reducedMotion } from '../core/quality.js';
import { lakeLight } from '../world/water.js';
import { makeGlowTexture } from '../world/glow.js';
import { SPAWN } from '../world/pond.js';
import { LOOK_BLENDER } from '../core/look.js';
import { REFLECT_LAYER } from '../world/layers.js';

export const HOVER_HEIGHT = 0.55;

const CORE_RADIUS = 0.16;
const HALO_SIZE = 1.25;
const TRAIL_MAX = 220;        // buffer size; each tier uses a share of it
const TRAIL_LIFE = 1.1;       // seconds
const TRAIL_SPACING = 0.09;   // world units between particles while moving
const IDLE_RATE = 9;          // particles / second while still
const MAX_EMIT_PER_FRAME = 24;

// Linear HDR colours: values above 1 are what the bloom pass picks up.
const CORE_COLOR = new Color(4.2, 4.0, 3.4);
const HALO_COLOR = new Color(0.45, 0.85, 1.0);
const LIGHT_COLOR = 0x9fefff;
// ?look=blender: a quieter star (smaller glow, softer cool light on the garden).
const HALO_OPACITY = LOOK_BLENDER ? 0.42 : 1;
const LIGHT_BASE = LOOK_BLENDER ? 3 : 6;


const TRAIL_VERT = /* glsl */ `
attribute float aLife;
uniform float uPixelRatio;
uniform float uSize;
varying float vLife;
void main() {
  vLife = aLife;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aLife <= 0.0 ? 0.0 : uSize * uPixelRatio * (0.35 + 0.65 * aLife) * (20.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}
`;

const TRAIL_FRAG = /* glsl */ `
uniform vec3 uFresh;
uniform vec3 uOld;
varying float vLife;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d) * vLife * vLife;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(uOld, uFresh, vLife), a); // additive: src * alpha
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createStar(scene, settings) {
  const root = new Group();
  root.name = 'playerRig';

  // --- orb ---
  const coreGeo = new SphereGeometry(CORE_RADIUS, 24, 16);
  const coreMat = new MeshBasicMaterial({ color: CORE_COLOR });
  const core = new Mesh(coreGeo, coreMat);
  core.name = 'player';

  const haloTex = makeGlowTexture();
  const haloMat = new SpriteMaterial({
    map: haloTex, color: HALO_COLOR, blending: AdditiveBlending,
    depthWrite: false, transparent: true,
  });
  const halo = new Sprite(haloMat);
  halo.scale.setScalar(HALO_SIZE);

  const light = new PointLight(LIGHT_COLOR, 6, 14, 2);
  // Blender look: every light is also on the reflection layer, so the mirrored
  // render (?reflect=1) sees the same light set as the main view. A different set
  // (6 lantern lights there, 7 here) made three.js compile a second shader for
  // every lit material, each the first time it appeared in the mirror.
  if (LOOK_BLENDER) light.layers.enable(REFLECT_LAYER);

  const orb = new Group(); // bobs; root carries the gameplay position
  orb.add(core, halo, light);
  root.add(orb);

  // --- trail (world space, so it is not parented to the moving rig) ---
  const trailPos = new Float32Array(TRAIL_MAX * 3);
  const trailLife = new Float32Array(TRAIL_MAX);
  const trailVel = new Float32Array(TRAIL_MAX * 3);
  const trailGeo = new BufferGeometry();
  const posAttr = new BufferAttribute(trailPos, 3).setUsage(DynamicDrawUsage);
  const lifeAttr = new BufferAttribute(trailLife, 1).setUsage(DynamicDrawUsage);
  trailGeo.setAttribute('position', posAttr);
  trailGeo.setAttribute('aLife', lifeAttr);

  const trailMat = new ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: 1 },
      uSize: { value: 5.5 },
      uFresh: { value: new Color(1.5, 1.9, 2.0) },
      uOld: { value: new Color(0.35, 0.16, 0.7) },
    },
    vertexShader: TRAIL_VERT,
    fragmentShader: TRAIL_FRAG,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const trail = new Points(trailGeo, trailMat);
  trail.name = 'playerTrail';
  trail.frustumCulled = false;

  scene.add(root, trail);

  // --- state (all reused; nothing is allocated per frame) ---
  const position = root.position; // gameplay position (x, z on the lake; y = hover)
  position.set(SPAWN.x, HOVER_HEIGHT, SPAWN.z);
  const orbWorld = new Vector3();
  const lastEmit = new Vector3().copy(position);
  let trailCap = 0;
  let next = 0;        // ring-buffer cursor
  let idleAcc = 0;
  let pulse = 0;       // 1 right after landing, decays to 0
  let visible = 1;     // intro fades the star in
  let haloBoost = 1;   // no bloom on the low tier: a bigger halo does the glowing
  const bobAmp = reducedMotion ? 0.015 : 0.06;

  function setTrailCap(s) {
    haloBoost = s.bloom ? 1 : 1.6;
    trailCap = Math.max(16, Math.round(TRAIL_MAX * s.particleScale * (reducedMotion ? 0.5 : 1)));
    trailLife.fill(0);
    next = 0;
    trailGeo.setDrawRange(0, trailCap);
    lifeAttr.needsUpdate = true;
  }
  setTrailCap(settings);

  function emit(x, y, z, spread, rise) {
    const i = next;
    next = (next + 1) % trailCap;
    trailPos[i * 3] = x + (Math.random() - 0.5) * spread;
    trailPos[i * 3 + 1] = y + (Math.random() - 0.5) * spread;
    trailPos[i * 3 + 2] = z + (Math.random() - 0.5) * spread;
    trailVel[i * 3] = (Math.random() - 0.5) * 0.25;
    trailVel[i * 3 + 1] = rise * (0.5 + Math.random());
    trailVel[i * 3 + 2] = (Math.random() - 0.5) * 0.25;
    trailLife[i] = 1;
  }

  return {
    root,
    position,
    controlEnabled: false,

    // Glow burst (landing, later ignitions).
    pulse(amount = 1) { pulse = Math.max(pulse, amount); },
    setVisible(v) { visible = v; },
    // After a teleport, so the trail doesn't draw a streak across the lake.
    resetTrail() { orb.getWorldPosition(lastEmit); },

    applyQuality(s) { setTrailCap(s); },

    update(dt, t, renderer) {
      // Bob + breathe.
      orb.position.y = Math.sin(t * 1.6) * bobAmp;
      pulse = Math.max(0, pulse - dt * 1.2);
      const p = pulse * pulse;
      const breathe = 1 + Math.sin(t * 2.3) * (reducedMotion ? 0.02 : 0.06);
      halo.scale.setScalar(HALO_SIZE * haloBoost * breathe * (1 + p * 2.2) * visible);
      core.scale.setScalar(Math.max(0.001, visible) * (1 + p * 0.5));
      haloMat.opacity = visible * HALO_OPACITY;
      light.intensity = (LIGHT_BASE + p * 30) * visible;

      orb.getWorldPosition(orbWorld);
      lakeLight.uLightPos.value.copy(orbWorld);
      lakeLight.uLightStrength.value = (1 + p * 4) * visible;

      // Trail: one particle every TRAIL_SPACING along the path travelled this
      // frame (so a fast streak stays continuous), plus a slow idle shimmer.
      if (visible > 0.05) {
        const dx = orbWorld.x - lastEmit.x;
        const dy = orbWorld.y - lastEmit.y;
        const dz = orbWorld.z - lastEmit.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        let n = Math.min(MAX_EMIT_PER_FRAME, Math.floor(dist / TRAIL_SPACING));
        if (n > 0) {
          for (let k = 1; k <= n; k++) {
            const f = k / n;
            emit(lastEmit.x + dx * f, lastEmit.y + dy * f, lastEmit.z + dz * f, 0.08, 0.05);
          }
          lastEmit.copy(orbWorld);
          idleAcc = 0;
        } else {
          idleAcc += dt * IDLE_RATE;
          while (idleAcc >= 1) {
            idleAcc -= 1;
            emit(orbWorld.x, orbWorld.y, orbWorld.z, 0.22, 0.25);
          }
        }
      } else {
        lastEmit.copy(orbWorld);
      }

      const decay = dt / TRAIL_LIFE;
      for (let i = 0; i < trailCap; i++) {
        if (trailLife[i] <= 0) continue;
        trailLife[i] -= decay;
        trailPos[i * 3] += trailVel[i * 3] * dt;
        trailPos[i * 3 + 1] += trailVel[i * 3 + 1] * dt;
        trailPos[i * 3 + 2] += trailVel[i * 3 + 2] * dt;
      }
      posAttr.needsUpdate = true;
      lifeAttr.needsUpdate = true;
      trailMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    },

    dispose() {
      scene.remove(root, trail);
      light.dispose();
      coreGeo.dispose();
      coreMat.dispose();
      haloTex.dispose();
      haloMat.dispose();
      trailGeo.dispose();
      trailMat.dispose();
      lakeLight.uLightStrength.value = 0;
    },
  };
}
