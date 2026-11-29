// Floating paper lanterns, one per project in src/data/projects.json (nothing
// about any project is hardcoded here). Unlit: visible paper with a cool teal
// rim glow and a slow pulse. Lit: the colour of the project's status.
// Proximity ignites; a pooled spark then flies up into the sky.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, CylinderGeometry,
  DynamicDrawUsage, Group, LatheGeometry, Mesh, MeshLambertMaterial, Points,
  ShaderMaterial, Sphere, Sprite, SpriteMaterial, Vector2, Vector3,
} from 'three';
import { reducedMotion } from '../core/quality.js';
import { lanternLights, MAX_LANTERN_LIGHTS } from './water.js';
import { mulberry32 } from './sky.js';
import { makeGlowTexture } from './glow.js';

const TIER = {
  flagship: { radius: 27, scale: 1.35 },
  supporting: { radius: 17, scale: 1.0 },
  experiment: { radius: 34, scale: 0.7 },
};

const PALETTE = {
  gold: new Color(0xf0b429),
  cyan: new Color(0x4fd8e8),
  violet: new Color(0xb79cf0),
};
const TEAL = new Color(0x3fe0cf);

// How each status looks once lit: intensity (HDR, > 1 blooms) and flicker.
const STATUS_LOOK = {
  live: { intensity: 2.6, flicker: 0 },
  'repo-only': { intensity: 2.6, flicker: 0 },
  'in-progress': { intensity: 1.35, flicker: 1 },
  planned: { intensity: 0.85, flicker: 0, color: 'violet' },
};

const UNLIT_EMISSIVE = 0.38; // >= 0.35 (CLAUDE.md): never invisible
const HOVER_Y = 1.3;

function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// Deterministic layout: evenly around the lake, starting straight ahead of the
// spawn (toward the moon), each tier on its own ring, a little seeded jitter.
export function layoutLanterns(projects) {
  const n = projects.length;
  return projects.map((p, i) => {
    const tier = TIER[p.tier] || TIER.supporting;
    const rand = mulberry32(hashString(p.id || p.title || String(i)));
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2 + (rand() - 0.5) * 0.25;
    const r = tier.radius + (rand() - 0.5) * 3;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r, scale: tier.scale, phase: rand() * Math.PI * 2 };
  });
}

const BODY_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vWorld;
varying float vH;
void main() {
  vH = position.y;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const BODY_FRAG = /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uSky;
uniform vec3 uGround;
uniform vec3 uEmissive;
uniform float uEmissiveI;
uniform vec3 uRim;
uniform float uRimI;
varying vec3 vN;
varying vec3 vWorld;
varying float vH;
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(cameraPosition - vWorld);
  float facing = max(dot(n, v), 0.0);
  // Paper ribs: thin darker bands around the lantern.
  float rib = smoothstep(0.06, 0.0, abs(fract(vH * 5.0) - 0.5) - 0.42);
  vec3 amb = mix(uGround, uSky, n.y * 0.5 + 0.5);
  vec3 col = uPaper * amb * (1.0 - 0.35 * rib);
  // Light from inside: brightest where the paper faces you.
  col += uEmissive * uEmissiveI * (0.55 + 0.45 * facing) * (1.0 - 0.5 * rib);
  col += uRim * uRimI * pow(1.0 - facing, 2.2);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// Lantern profile (radius, height), revolved into a rounded paper body.
function bodyGeometry() {
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const y = -0.8 + t * 1.6;
    const r = 0.18 + 0.44 * Math.sin(Math.PI * (0.08 + 0.84 * t));
    pts.push(new Vector2(r, y));
  }
  return new LatheGeometry(pts, 20);
}

export function createLanterns(scene, projects, { settings }) {
  const group = new Group();
  group.name = 'lanterns';
  const layout = layoutLanterns(projects);

  const bodyGeo = bodyGeometry();
  const capGeo = new CylinderGeometry(0.24, 0.3, 0.16, 16);
  const capMat = new MeshLambertMaterial({ color: 0x4a3148 });
  const glowTex = makeGlowTexture();

  // Hemisphere light, as the lantern shader sees it (CLAUDE.md values).
  const sky = new Color(0x8fa4ff).multiplyScalar(0.55);
  const ground = new Color(0x1b3a5c).multiplyScalar(0.55);

  const lanterns = projects.map((project, i) => {
    const L = layout[i];
    const status = STATUS_LOOK[project.status] || STATUS_LOOK['repo-only'];
    const litColor = (PALETTE[status.color || project.color] || PALETTE.gold).clone();

    const mat = new ShaderMaterial({
      uniforms: {
        uPaper: { value: new Color(0xe8dcc4) },
        uSky: { value: sky },
        uGround: { value: ground },
        uEmissive: { value: TEAL.clone() },
        uEmissiveI: { value: UNLIT_EMISSIVE },
        uRim: { value: TEAL.clone() },
        uRimI: { value: 0.8 },
      },
      vertexShader: BODY_VERT,
      fragmentShader: BODY_FRAG,
    });

    const root = new Group();
    root.name = `lantern:${project.id}`;
    root.position.set(L.x, HOVER_Y * L.scale, L.z);
    root.scale.setScalar(L.scale);

    const body = new Mesh(bodyGeo, mat);
    const top = new Mesh(capGeo, capMat);
    top.position.y = 0.84;
    const bottom = new Mesh(capGeo, capMat);
    bottom.position.y = -0.84;
    bottom.rotation.x = Math.PI;

    const glowMat = new SpriteMaterial({
      map: glowTex, color: TEAL.clone(), blending: AdditiveBlending,
      depthWrite: false, transparent: true, opacity: 0.35,
    });
    const glow = new Sprite(glowMat);
    glow.scale.setScalar(3.2);

    root.add(body, top, bottom, glow);
    group.add(root);

    return {
      project, root, mat, glowMat, glow, litColor, status,
      x: L.x, z: L.z, scale: L.scale, phase: L.phase,
      baseY: HOVER_Y * L.scale,
      hit: new Sphere(new Vector3(L.x, HOVER_Y * L.scale, L.z), 1.25 * L.scale),
      igniteRadius: 2.4 + L.scale * 0.9,
      lit: false,
      litT: 0, // 0..1 ignition blend
      slot: i < MAX_LANTERN_LIGHTS ? i : -1,
    };
  });

  scene.add(group);

  // --- sparks: pooled sprite heads + one shared trail buffer ---
  const SPARKS = 4;
  const TRAIL = Math.round(140 * settings.particleScale * (reducedMotion ? 0.5 : 1)) + 20;
  const sparkHeads = [];
  for (let i = 0; i < SPARKS; i++) {
    const m = new SpriteMaterial({
      map: glowTex, color: new Color(), blending: AdditiveBlending,
      depthWrite: false, transparent: true,
    });
    const s = new Sprite(m);
    s.visible = false;
    s.scale.setScalar(1.4);
    group.add(s);
    sparkHeads.push({
      sprite: s, mat: m, active: false, t: 0, dur: 1,
      from: new Vector3(), to: new Vector3(), onArrive: null,
    });
  }
  const tPos = new Float32Array(TRAIL * 3);
  const tLife = new Float32Array(TRAIL);
  const tCol = new Float32Array(TRAIL * 3);
  const trailGeo = new BufferGeometry();
  const posAttr = new BufferAttribute(tPos, 3).setUsage(DynamicDrawUsage);
  const lifeAttr = new BufferAttribute(tLife, 1).setUsage(DynamicDrawUsage);
  const colAttr = new BufferAttribute(tCol, 3).setUsage(DynamicDrawUsage);
  trailGeo.setAttribute('position', posAttr);
  trailGeo.setAttribute('aLife', lifeAttr);
  trailGeo.setAttribute('aColor', colAttr);
  const trailMat = new ShaderMaterial({
    uniforms: { uPixelRatio: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aLife;
      attribute vec3 aColor;
      uniform float uPixelRatio;
      varying float vLife;
      varying vec3 vColor;
      void main() {
        vLife = aLife;
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aLife <= 0.0 ? 0.0 : 5.0 * uPixelRatio * (0.4 + 0.6 * aLife) * (20.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vLife;
      varying vec3 vColor;
      void main() {
        float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)) * vLife * vLife;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vColor, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const trail = new Points(trailGeo, trailMat);
  trail.frustumCulled = false;
  trail.name = 'sparkTrails';
  group.add(trail);
  let tNext = 0;

  function emitTrail(p, c) {
    const i = tNext;
    tNext = (tNext + 1) % TRAIL;
    tPos[i * 3] = p.x + (Math.random() - 0.5) * 0.2;
    tPos[i * 3 + 1] = p.y;
    tPos[i * 3 + 2] = p.z + (Math.random() - 0.5) * 0.2;
    tCol[i * 3] = c.r * 1.6; tCol[i * 3 + 1] = c.g * 1.6; tCol[i * 3 + 2] = c.b * 1.6;
    tLife[i] = 1;
  }

  // Launch a spark from `from` to `to`; Phase 5 aims these at constellation stars.
  function launchSpark(from, to, color, onArrive = null) {
    const s = sparkHeads.find((h) => !h.active) || sparkHeads[0];
    s.active = true;
    s.t = 0;
    s.dur = reducedMotion ? 0.9 : 1.8;
    s.from.copy(from);
    s.to.copy(to);
    s.onArrive = onArrive;
    s.mat.color.copy(color).multiplyScalar(2.2);
    s.sprite.position.copy(from);
    s.sprite.visible = true;
  }

  const sparkTarget = new Vector3();
  const tmp = new Vector3();
  let onIgnite = null;
  let sparkTargetFn = null;  // (lantern, outVec3) -> where its spark flies
  let onSparkArrive = null;

  function ignite(l) {
    if (l.lit) return;
    l.lit = true;
    l.litT = 0;
    l.mat.uniforms.uEmissive.value.copy(l.litColor);
    l.glowMat.color.copy(l.litColor);
    if (sparkTargetFn) sparkTargetFn(l, sparkTarget);
    else sparkTarget.set(l.x, l.baseY + 70, l.z - 20);
    tmp.set(l.x, l.root.position.y + 0.9 * l.scale, l.z);
    launchSpark(tmp, sparkTarget, l.litColor, () => onSparkArrive?.(l));
    onIgnite?.(l.project, l);
  }

  // Publish slot strengths/colours for the lake shader.
  function writeLight(l, strength, color) {
    if (l.slot < 0) return;
    lanternLights.uLanternPos.value[l.slot].set(l.x, l.root.position.y, l.z, strength);
    lanternLights.uLanternCol.value[l.slot].copy(color);
  }
  const lightCol = new Color();

  return {
    group,
    list: lanterns,
    get litCount() { let n = 0; for (const l of lanterns) if (l.lit) n++; return n; },
    onIgnite(fn) { onIgnite = fn; },
    setSparkTarget(fn) { sparkTargetFn = fn; },
    onSparkArrive(fn) { onSparkArrive = fn; },
    reset() {
      for (const l of lanterns) {
        l.lit = false;
        l.litT = 0;
        l.mat.uniforms.uEmissive.value.copy(TEAL);
        l.mat.uniforms.uRim.value.copy(TEAL);
        l.glowMat.color.copy(TEAL);
        l.glow.scale.setScalar(3.2);
      }
    },
    launchSpark,
    igniteIndex(i) { if (lanterns[i]) ignite(lanterns[i]); },

    // Ray pick (Raycaster.ray). Returns the nearest lantern hit, or null.
    pick(ray) {
      let best = null, bestD = Infinity;
      for (const l of lanterns) {
        if (ray.intersectSphere(l.hit, tmp)) {
          const d = tmp.distanceToSquared(ray.origin);
          if (d < bestD) { bestD = d; best = l; }
        }
      }
      return best;
    },

    // Nearest lit lantern within `factor` x its ignite radius of (x, z).
    nearestLit(x, z, factor = 1.6) {
      let best = null, bestD = Infinity;
      for (const l of lanterns) {
        if (!l.lit) continue;
        const d = Math.hypot(l.x - x, l.z - z);
        if (d < l.igniteRadius * factor && d < bestD) { bestD = d; best = l; }
      }
      return best;
    },

    update(dt, t, star, renderer) {
      const bob = reducedMotion ? 0.05 : 0.18;
      for (let i = 0; i < lanterns.length; i++) {
        const l = lanterns[i];
        const y = l.baseY + Math.sin(t * 0.9 + l.phase) * bob * l.scale;
        l.root.position.y = y;
        l.root.rotation.y = t * 0.15 + l.phase;
        l.hit.center.y = y;

        const u = l.mat.uniforms;
        if (!l.lit) {
          // Slow teal pulse: a hint, never invisible.
          const pulse = 0.5 + 0.5 * Math.sin(t * 1.3 + l.phase);
          u.uEmissiveI.value = UNLIT_EMISSIVE + 0.1 * pulse;
          u.uRimI.value = 0.65 + 0.35 * pulse;
          l.glowMat.opacity = 0.22 + 0.15 * pulse;
          writeLight(l, 0.25 + 0.1 * pulse, TEAL);

          if (star.controlEnabled) {
            const d = Math.hypot(star.position.x - l.x, star.position.z - l.z);
            if (d < l.igniteRadius) ignite(l);
          }
        } else {
          l.litT = Math.min(1, l.litT + dt / 0.7);
          const e = l.litT * l.litT * (3 - 2 * l.litT);
          let k = 1;
          if (l.status.flicker) {
            k = 0.78 + 0.12 * Math.sin(t * 7.3 + l.phase) + 0.1 * Math.sin(t * 13.1 + l.phase * 2);
          }
          // Brief over-bright flash at the moment of ignition.
          const flash = (1 - e) * 1.5 * Math.min(1, l.litT * 6);
          const I = UNLIT_EMISSIVE + (l.status.intensity * k - UNLIT_EMISSIVE) * e + flash;
          u.uEmissiveI.value = I;
          u.uRimI.value = 0.25;
          u.uRim.value.copy(l.litColor);
          l.glowMat.opacity = Math.min(1, 0.35 + 0.4 * e + flash * 0.3);
          l.glow.scale.setScalar(3.2 + 1.2 * e + flash);
          lightCol.copy(l.litColor);
          writeLight(l, 0.4 + 1.4 * e * k * (l.status.intensity / 2.6), lightCol);
        }
      }

      // Sparks.
      for (let i = 0; i < SPARKS; i++) {
        const s = sparkHeads[i];
        if (!s.active) continue;
        s.t += dt / s.dur;
        const u = Math.min(1, s.t);
        const e = u * u * (3 - 2 * u);
        const p = s.sprite.position;
        p.lerpVectors(s.from, s.to, e);
        p.y += Math.sin(u * Math.PI) * 4; // slight arc
        s.sprite.scale.setScalar(1.4 + 9 * e); // stays visible as it flies far away
        s.mat.opacity = u < 0.85 ? 1 : (1 - u) / 0.15;
        emitTrail(p, s.mat.color);
        emitTrail(p, s.mat.color);
        if (u >= 1) {
          s.active = false;
          s.sprite.visible = false;
          const cb = s.onArrive;
          s.onArrive = null;
          cb?.();
        }
      }
      const decay = dt / 0.9;
      for (let i = 0; i < TRAIL; i++) if (tLife[i] > 0) tLife[i] -= decay;
      posAttr.needsUpdate = true;
      lifeAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      trailMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    },

    dispose() {
      scene.remove(group);
      bodyGeo.dispose();
      capGeo.dispose();
      capMat.dispose();
      glowTex.dispose();
      for (const l of lanterns) { l.mat.dispose(); l.glowMat.dispose(); }
      for (const s of sparkHeads) s.mat.dispose();
      trailGeo.dispose();
      trailMat.dispose();
      for (const p of lanternLights.uLanternPos.value) p.w = 0;
    },
  };
}
