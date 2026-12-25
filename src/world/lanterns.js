// Paper lanterns, one per project in src/data/projects.json (nothing about any
// project is hardcoded here). Each HANGS, as the model was designed to: from a
// cedar arm, the west-bank deck frame or the pavilion eave (positions from
// world/lanternSupports.js; the structures themselves come from world/garden.js),
// and stays still. Unlit: visible paper with a cool teal rim glow and a slow
// pulse. Lit: the colour of the project's status. Proximity ignites; a pooled
// spark then flies up into the sky.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, CylinderGeometry,
  DynamicDrawUsage, Group, LatheGeometry, Mesh, MeshLambertMaterial, Points,
  PointLight, ShaderMaterial, Sphere, Sprite, SpriteMaterial, Vector2, Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { quality, reducedMotion } from '../core/quality.js';
import { COMP_FAR, LOOK_BLENDER } from '../core/look.js';
import { lanternLights, MAX_LANTERN_LIGHTS } from './water.js';
import { mulberry32 } from './sky.js';
import { lanternSlot, navDist, NAV_MARGIN } from './pond.js';
import { hangLantern } from './lanternSupports.js';
import { groundAt } from './shore.js';
import { REFLECT_LAYER } from './layers.js';
import { makeGlowTexture } from './glow.js';

// Tier sets the size only; where a lantern floats comes from the garden's
// composition slots (world/pond.js), filled in projects.json order.
const TIER = COMP_FAR ? {
  // ?look=blender&comp=far: smaller lanterns (the camera also sits further back).
  flagship: { scale: 1.1 },
  supporting: { scale: 0.9 },
  experiment: { scale: 0.65 },
} : {
  flagship: { scale: 1.35 },
  supporting: { scale: 1.0 },
  experiment: { scale: 0.7 },
};

const PALETTE = {
  gold: new Color(0xf0b429),
  cyan: new Color(0x4fd8e8),
  violet: new Color(0xb79cf0),
};
const TEAL = new Color(0x3fe0cf);
// Candlelight mixed (subtly) into a lit lantern's light on the water: gold stays
// gold, cyan stays visibly cyan, violet visibly violet.
const WARM = new Color(1.0, 0.72, 0.42);
const WARM_MIX = 0.18;
const GLOW_UNLIT = 1.9; // halo size while unlit (small: no aura in mid-air)

// ?look=blender: every lantern is warm candlelit paper (as in Blender). Unlit = a
// low ember that breathes slowly; lit (selected) = full candlelight, a warm halo
// and real light on the nearby supports, water and lotus. Project colours stay
// in the UI (card, HUD, Jump-to) and in the spark that becomes a NAJMA star.
const EMBER = new Color(1.0, 0.6, 0.3);       // paper / water tint while unlit
const CANDLE = new Color(1.0, 0.66, 0.33);    // lit: Blender's lantern lights
const GREET_S = 1.8;                          // s: opening greeting swell (greet())
const B_UNLIT = 0.5;                          // ember emission (+ up to 0.12 breathing)
const B_STATUS = {                            // lit emission (x MODEL_LIT_GAIN on the model)
  live: 2.9, 'repo-only': 2.9, 'in-progress': 2.5, planned: 2.2,
};
// Warm point lights (no shadows): one per lantern on high, the nearest few on
// medium, none on low (the water shader still gets every lantern's light).
const POINT_LIGHTS = { high: 6, medium: 3, low: 0 };
const PL_RANGE = 11;
const PL_LIT = 4.0;
const PL_EMBER = 0.35;

// How each status looks once lit: intensity (HDR, > 1 blooms) and flicker.
const STATUS_LOOK = {
  live: { intensity: 2.6, flicker: 0 },
  'repo-only': { intensity: 2.6, flicker: 0 },
  'in-progress': { intensity: 1.35, flicker: 1 },
  planned: { intensity: 0.85, flicker: 0, color: 'violet' },
};

const UNLIT_EMISSIVE = 0.38; // >= 0.35 (CLAUDE.md): never invisible

// Every lantern uses the Blender model (public/models), loaded ONCE and its static
// parts merged per material (mergeStaticParts): each lantern gets a clone that
// shares its geometry, textures and static materials (wood, gold, tassel) and
// owns only its paper material, so one lantern's glow can never change another's. The procedural meshes stay on each lantern (hidden) as the
// fallback, and are used as-is if the model fails to load. MODEL_ENABLED = false
// turns the model off; in dev, ?procedural does the same (for comparison).
const MODEL_URL = `${import.meta.env.BASE_URL}models/lantern_v2.glb`;
const MODEL_ENABLED = true;
const MODEL_SCALE = 0.935; // the GLB is 2.3 tall; 0.85 matched the procedural height, +10% for presence
const MODEL_WIDEN = 1.25;  // extra width (x/z only): reads closer to the rounder procedural lanterns
// Small lift (lantern-local units) so the tassel tip (y = -1.18 in the GLB) stays
// clear of the lake (y = 0) at the bottom of the bob. Lowest tip: flagship 0.16,
// supporting 0.12, experiment 0.08 units above the water.
const MODEL_LIFT = 0.1;
const MODEL_LIT_GAIN = 0.75; // its paper texture is already gold: lit glow = shader intensity x this

function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// Deterministic layout: the composed slots in order (foreground, middle
// distance, background); a seeded phase per project (its facing and pulse).
export function layoutLanterns(projects) {
  const n = projects.length;
  return projects.map((p, i) => {
    const tier = TIER[p.tier] || TIER.supporting;
    const rand = mulberry32(hashString(p.id || p.title || String(i)));
    const slot = lanternSlot(i, n);
    return {
      x: slot.x, z: slot.z, scale: tier.scale, phase: rand() * Math.PI * 2,
      slot,
    };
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

function disposeTree(obj) {
  obj.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.dispose();
    for (const m of [].concat(o.material)) {
      for (const k in m) if (m[k]?.isTexture) m[k].dispose();
      m.dispose();
    }
  });
}

// Prepare the loaded model once: returns its paper material (the template every
// lantern clones), or null if the file isn't the expected lantern.
function prepareModel(source) {
  let paper = null;
  source.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (m.name === 'Lantern_Paper') paper = m;
      // No environment map in this scene, so fully metallic gold would read near
      // black: make it a satin gold that the hemisphere and moon light can show.
      if (m.metalness > 0.5) { m.metalness = 0.35; m.roughness = Math.max(m.roughness, 0.45); }
    }
  });
  return paper;
}

// Static parts (everything but the paper) merged into one mesh per material, so
// a lantern is 4 draw calls (wood, gold, tassel, paper) instead of 10. Each part's
// transform is baked into its vertices (positions and normals, same as rendering
// it in place). The paper mesh is kept as-is: it carries the UVs and gets its own
// material per lantern. Returns a new source group (the old static geometries are
// disposed), or the original source unchanged if anything can't be merged safely.
function mergeStaticParts(source, paperMat) {
  source.updateMatrixWorld(true);
  const byMat = new Map(); // material -> the static meshes that use it
  let paperMesh = null;
  let ok = true;
  source.traverse((o) => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material) || o.isSkinnedMesh || o.isInstancedMesh ||
        o.geometry.morphAttributes.position) { ok = false; return; }
    if (o.material === paperMat) { paperMesh = o; return; }
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(o);
  });
  if (!ok || !paperMesh) return source;

  const merged = [];
  for (const [mat, meshes] of byMat) {
    const geos = meshes.map((m) => {
      const g = m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      return g; // every attribute kept (UVs too); mismatched sets make the merge fail safely
    });
    const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (geos.length > 1) for (const g of geos) g.dispose();
    if (!geo) { for (const m of merged) m.geometry.dispose(); return source; }
    const mesh = new Mesh(geo, mat);
    mesh.name = `${mat.name || 'static'}_merged`;
    merged.push(mesh);
  }

  const out = new Group();
  out.name = source.name;
  const paper = new Mesh(paperMesh.geometry, paperMat);
  paper.name = paperMesh.name;
  paperMesh.matrixWorld.decompose(paper.position, paper.quaternion, paper.scale);
  out.add(...merged, paper);
  // The originals are no longer used (their clones were baked into the merge).
  for (const meshes of byMat.values()) for (const m of meshes) m.geometry.dispose();
  return out;
}

// Give one lantern entry its own copy of the model. Object3D.clone() shares
// geometry and materials; only the paper is swapped for this lantern's own
// material, which also gets the procedural shader's teal rim (a few shader
// lines). syncModel() mirrors the shader's glow onto it every frame.
function attachModel(l, source, paperTemplate) {
  const obj = source.clone(true);
  const paper = paperTemplate.clone(); // shares the texture, owns its state

  // uUnlit (1 = unlit, 0 = lit): unlit, the paper's own gold glow is swapped for
  // the same teal hint the procedural lanterns use (keeping the texture's grain),
  // so an unlit model never reads as already lit. Ignition blends it to the
  // lantern's lit colour: the paper's own gold for gold projects, otherwise the
  // status colour (cyan / violet) the procedural lanterns used, so projects
  // keep their colour identity.
  const rim = {
    uRim: { value: TEAL.clone() }, uRimI: { value: LOOK_BLENDER ? 0 : 0.8 },
    uHint: { value: TEAL.clone() }, uUnlit: { value: LOOK_BLENDER ? 0 : 1 },
    uLitTint: { value: l.litColor.clone() },
    // Blender look: always the paper's own warm texture (no tint).
    uLitMix: { value: LOOK_BLENDER || l.litColor.equals(PALETTE.gold) ? 0 : 1 },
  };
  paper.emissive.setRGB(1, 1, 1); // the emissive map carries the colour
  paper.emissiveIntensity = UNLIT_EMISSIVE;
  paper.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, rim);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRim;\nuniform float uRimI;\nuniform vec3 uHint;\nuniform float uUnlit;\nuniform vec3 uLitTint;\nuniform float uLitMix;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  float hintLum = dot(totalEmissiveRadiance, vec3(0.2126, 0.7152, 0.0722));
  vec3 litGlow = mix(totalEmissiveRadiance, uLitTint * hintLum * 2.0, uLitMix);
  totalEmissiveRadiance = mix(litGlow, uHint * hintLum * 2.0, uUnlit);
  totalEmissiveRadiance += uRim * uRimI * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.2);`);
  };
  paper.customProgramCacheKey = () => 'lanternPaperRim'; // one shader program for all six

  obj.traverse((o) => { if (o.isMesh && o.material === paperTemplate) o.material = paper; });

  // Wider, same height: the whole model scales together, so roof, frame, base
  // and tassel stay aligned; the origin is the body centre (plus a small lift).
  obj.scale.set(MODEL_SCALE * MODEL_WIDEN, MODEL_SCALE, MODEL_SCALE * MODEL_WIDEN);
  obj.position.y = MODEL_LIFT;
  for (const p of l.parts) p.visible = false;
  obj.traverse((o) => o.layers.enable(REFLECT_LAYER));
  l.root.add(obj);
  l.model = { obj, paper, rim };
}

function syncModel(l) {
  const u = l.mat.uniforms;
  const m = l.model;
  // Unlit keeps the procedural floor (>= 0.35); lit is scaled for the gold texture.
  m.paper.emissiveIntensity = l.lit ? u.uEmissiveI.value * MODEL_LIT_GAIN : u.uEmissiveI.value;
  if (LOOK_BLENDER) return; // warm paper texture always; no teal hint or rim
  const t = l.lit ? l.litT : 0;
  m.rim.uUnlit.value = 1 - t * t * (3 - 2 * t); // same ease as the ignition blend
  m.rim.uRimI.value = u.uRimI.value;
  m.rim.uRim.value.copy(u.uRim.value);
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
    // The physical light: warm candle in the Blender look, else the project colour.
    const glowColor = LOOK_BLENDER ? CANDLE.clone() : litColor.clone();
    const unlitColor = LOOK_BLENDER ? EMBER : TEAL;

    const mat = new ShaderMaterial({
      uniforms: {
        uPaper: { value: new Color(0xe8dcc4) },
        uSky: { value: sky },
        uGround: { value: ground },
        uEmissive: { value: unlitColor.clone() },
        uEmissiveI: { value: UNLIT_EMISSIVE },
        uRim: { value: unlitColor.clone() },
        uRimI: { value: LOOK_BLENDER ? 0.15 : 0.8 },
      },
      vertexShader: BODY_VERT,
      fragmentShader: BODY_FRAG,
    });

    const root = new Group();
    root.name = `lantern:${project.id}`;
    // Hanging height: hook - cord - finial, at this lantern's scale.
    const hang = hangLantern(L.slot, L.scale, groundAt);
    const baseY = hang.rootY;
    root.position.set(L.x, baseY, L.z);
    root.rotation.y = L.phase;
    root.scale.setScalar(L.scale);

    const body = new Mesh(bodyGeo, mat);
    const top = new Mesh(capGeo, capMat);
    top.position.y = 0.84;
    const bottom = new Mesh(capGeo, capMat);
    bottom.position.y = -0.84;
    bottom.rotation.x = Math.PI;

    const glowMat = new SpriteMaterial({
      map: glowTex, color: unlitColor.clone(), blending: AdditiveBlending,
      depthWrite: false, transparent: true, opacity: 0.35,
    });
    const glow = new Sprite(glowMat);
    glow.scale.setScalar(GLOW_UNLIT);

    root.add(body, top, bottom, glow);
    group.add(root);

    return {
      project, root, mat, glowMat, glow, litColor, glowColor, unlitColor, status,
      litLevel: LOOK_BLENDER ? (B_STATUS[project.status] || B_STATUS['repo-only']) : status.intensity,
      parts: [body, top, bottom], // procedural meshes (hidden if a model replaces them)
      model: null,
      x: L.x, z: L.z, scale: L.scale, phase: L.phase, greetT: -1,
      slot: L.slot, hang,
      baseY,
      hit: new Sphere(new Vector3(L.x, baseY, L.z), 1.25 * L.scale),
      // The star keeps NAV_MARGIN from islets / shore slabs / boards: ignite from
      // wherever it can actually get to, so every lantern stays easy to light.
      // (+1.6: a Jump-to glide stops a little outside NAV_MARGIN, e.g. ~0.9 further
      // out in front of the pavilion; 0.9 here left that lantern unlit by millimetres.)
      igniteRadius: Math.max(2.4 + L.scale * 0.9, NAV_MARGIN - navDist(L.x, L.z) + 1.6),
      lit: false,
      litT: 0, // 0..1 ignition blend
      slot: i < MAX_LANTERN_LIGHTS ? i : -1,
    };
  });

  // Blender look: warm point lights, reassigned each frame to the lanterns that
  // matter (all of them on high; the nearest to the star on medium).
  const pointLights = [];
  if (LOOK_BLENDER) {
    const n = Math.min(lanterns.length, POINT_LIGHTS[settings.name] ?? 0);
    for (let i = 0; i < n; i++) {
      const pl = new PointLight(CANDLE, 0, PL_RANGE, 2);
      pl.name = `lanternLight:${i}`;
      pointLights.push(pl);
      group.add(pl);
    }
  }
  const plOrder = lanterns.map((_, i) => i);
  const plDist = new Float32Array(lanterns.length);
  const byDist = (a, b) => plDist[a] - plDist[b];

  // On the reflection layer too (planar reflection, when it is switched on).
  group.traverse((o) => o.layers.enable(REFLECT_LAYER));

  scene.add(group);

  // --- lantern model: loaded once, swapped in for every lantern; until then
  // (or on failure) the procedural lanterns show ---
  let disposed = false;
  let modelSource = null; // owns the shared geometry, textures and static materials
  const useModel = MODEL_ENABLED &&
    !(import.meta.env.DEV && new URLSearchParams(location.search).has('procedural'));
  if (useModel) {
    new GLTFLoader().load(
      MODEL_URL,
      (gltf) => {
        if (disposed) { disposeTree(gltf.scene); return; }
        const paperTemplate = prepareModel(gltf.scene);
        if (!paperTemplate) {
          console.warn('Lantern model has no Lantern_Paper material; keeping the procedural lanterns.');
          disposeTree(gltf.scene);
          return;
        }
        modelSource = mergeStaticParts(gltf.scene, paperTemplate);
        for (const l of lanterns) attachModel(l, modelSource, paperTemplate);
      },
      undefined,
      (err) => console.warn('Lantern model failed to load; keeping the procedural lanterns.', err),
    );
  }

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
    l.mat.uniforms.uEmissive.value.copy(l.glowColor);
    l.glowMat.color.copy(l.glowColor);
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

  // --- Blender look: ember / candle state of one lantern (no allocations) ---
  function blenderLantern(l, u, dt, t, star) {
    if (!l.lit) {
      // A low ember that breathes slowly (about an 8 s cycle): alive, not lit.
      const breath = 0.5 + 0.5 * Math.sin(t * 0.8 + l.phase);
      // Opening greeting: a warm swell that settles back to the ember (not "lit").
      let g = 0;
      if (l.greetT >= 0) {
        l.greetT += dt;
        const x = l.greetT / GREET_S;
        g = x < 0.25 ? x / 0.25 : Math.max(0, 1 - (x - 0.25) / 0.75);
        g = g * g * (3 - 2 * g);
        if (x >= 1) l.greetT = -1;
      }
      u.uEmissiveI.value = B_UNLIT + 0.12 * breath + 1.1 * g;
      u.uRimI.value = 0.1 + 0.08 * breath;
      l.glowMat.opacity = 0.05 + 0.05 * breath + 0.22 * g;
      l.glow.scale.setScalar(GLOW_UNLIT * (1 + 0.4 * g));
      l.light = PL_EMBER * (0.8 + 0.4 * breath + 3 * g);
      writeLight(l, 0.14 + 0.05 * breath + 0.5 * g, EMBER);
      if (star.controlEnabled) {
        const d = Math.hypot(star.position.x - l.x, star.position.z - l.z);
        if (d < l.igniteRadius) ignite(l);
      }
      return;
    }
    l.litT = Math.min(1, l.litT + dt / 0.7);
    const e = l.litT * l.litT * (3 - 2 * l.litT);
    let k = 1;
    if (l.status.flicker) {
      k = 0.86 + 0.08 * Math.sin(t * 7.3 + l.phase) + 0.06 * Math.sin(t * 13.1 + l.phase * 2);
    }
    const flash = (1 - e) * 1.2 * Math.min(1, l.litT * 6);
    u.uEmissiveI.value = B_UNLIT + (l.litLevel * k - B_UNLIT) * e + flash;
    u.uRimI.value = 0.2;
    u.uRim.value.copy(l.glowColor);
    l.glowMat.opacity = Math.min(0.75, 0.1 + 0.4 * e + flash * 0.3);
    l.glow.scale.setScalar(GLOW_UNLIT + 2.2 * e + flash);
    l.light = PL_EMBER + (PL_LIT * k * (l.litLevel / 2.9) - PL_EMBER) * e + flash * 2;
    writeLight(l, 0.3 + 1.3 * e * k * (l.litLevel / 2.9), l.glowColor);
  }

  // Point lights follow the lanterns that matter: on high there is one per
  // lantern; on medium the nearest to the star (lit ones first). The tier can
  // only go down at runtime, so spare lights are switched off, never added.
  function placePointLights(star) {
    const want = Math.min(pointLights.length, POINT_LIGHTS[quality.settings.name] ?? 0);
    if (want < lanterns.length) {
      for (let i = 0; i < lanterns.length; i++) {
        const l = lanterns[i];
        plDist[i] = Math.hypot(l.x - star.position.x, l.z - star.position.z) - (l.lit ? 12 : 0);
      }
      plOrder.sort(byDist);
    }
    for (let i = 0; i < pointLights.length; i++) {
      const pl = pointLights[i];
      if (i >= want) { pl.intensity = 0; continue; }
      const l = lanterns[plOrder[i]];
      pl.position.copy(l.root.position);
      pl.intensity = l.light || 0;
    }
  }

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
        l.mat.uniforms.uEmissive.value.copy(l.unlitColor);
        l.mat.uniforms.uRim.value.copy(l.unlitColor);
        l.glowMat.color.copy(l.unlitColor);
        l.glow.scale.setScalar(GLOW_UNLIT);
      }
    },
    launchSpark,
    igniteIndex(i) { if (lanterns[i]) ignite(lanterns[i]); },
    // Dev only (?lit=all): show lantern i lit, with no spark, card or progress.
    // Opening: lantern i swells warmly and settles back to its ember.
    greet(i) { const l = lanterns[i]; if (l && !l.lit) l.greetT = 0; },
    endGreet() { for (const l of lanterns) l.greetT = -1; },
    devLight(i) {
      const l = lanterns[i];
      if (!l || l.lit) return;
      l.lit = true;
      l.litT = 1;
      l.mat.uniforms.uEmissive.value.copy(l.glowColor);
      l.glowMat.color.copy(l.glowColor);
    },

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
      for (let i = 0; i < lanterns.length; i++) {
        const l = lanterns[i];
        // Hanging lanterns stay still (no bob, no spin).
        const u = l.mat.uniforms;
        if (LOOK_BLENDER) {
          blenderLantern(l, u, dt, t, star);
        } else if (!l.lit) {
          // Slow teal pulse: a hint, never invisible.
          const pulse = 0.5 + 0.5 * Math.sin(t * 1.3 + l.phase);
          u.uEmissiveI.value = UNLIT_EMISSIVE + 0.1 * pulse;
          u.uRimI.value = 0.65 + 0.35 * pulse;
          l.glowMat.opacity = 0.12 + 0.08 * pulse;
          writeLight(l, 0.1 + 0.05 * pulse, TEAL); // faint: no cyan pools on the dark water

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
          l.glow.scale.setScalar(GLOW_UNLIT + 2.5 * e + flash);
          lightCol.copy(l.litColor).lerp(WARM, WARM_MIX);
          writeLight(l, 0.4 + 1.4 * e * k * (l.status.intensity / 2.6), lightCol);
        }
        if (l.model) syncModel(l);
      }
      if (pointLights.length) placePointLights(star);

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
      disposed = true;
      scene.remove(group);
      // Per-lantern papers, then the shared geometry / textures / materials once.
      for (const l of lanterns) if (l.model) l.model.paper.dispose();
      if (modelSource) disposeTree(modelSource);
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
