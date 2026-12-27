import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, Group,
  Mesh, Points, ShaderMaterial, SphereGeometry, SRGBColorSpace, TextureLoader, Vector3,
} from 'three';
import { reducedMotion, starCount } from '../core/quality.js';
import { REFLECT_LAYER } from './layers.js';
import { LOOK_BLENDER } from '../core/look.js';

export const SKY_RADIUS = 220;
const STAR_RADIUS = SKY_RADIUS * 0.97;

// Moon: ~17 degrees above the horizon, a little right of the starting view (-z).
const MOON_ELEV = 15.5 * Math.PI / 180; // above the island, inside the tilted-down view
const MOON_AZ = 14 * Math.PI / 180;
export const MOON_DIR = new Vector3(
  Math.sin(MOON_AZ) * Math.cos(MOON_ELEV),
  Math.sin(MOON_ELEV),
  -Math.cos(MOON_AZ) * Math.cos(MOON_ELEV),
).normalize();
// Tangent basis on the moon disc (for its soft "maria" markings).
const MOON_U = new Vector3().crossVectors(MOON_DIR, new Vector3(0, 1, 0)).normalize();
const MOON_V = new Vector3().crossVectors(MOON_U, MOON_DIR).normalize();

// Shared with water.js so the lake reflects exactly the same sky.
// Colours from CLAUDE.md "Visibility rules" (sRGB hex, converted to linear).
// ?look=blender: the world gradient of assets/prototypes/sg_garden_prototype.blend
// (linear values, read straight from its colour ramp), shown through AgX at
// exposure 1 with no gain, so it reaches the screen as it does in Blender.
const BLENDER_SKY = {
  zenith: new Color().setRGB(0.007, 0.010, 0.042),
  mid: new Color().setRGB(0.021, 0.03, 0.095), // a touch under Blender's ramp: our frame top sits lower
  glow: new Color().setRGB(0.075, 0.072, 0.20),
  violet: new Color().setRGB(0.16, 0.12, 0.30),
};
// Reflections of the sky (stars, NAJMA, moon column) are painted on the water at
// FIXED world positions: where the mirrored sky direction, seen from this anchor
// (the start viewpoint, set by main.js), meets the pond. Before, the mirrors were
// flipped copies inside the sky groups, which follow the camera, so they slid
// along with the player like a screen overlay.
export const mirrorAnchor = { value: new Vector3(0, 6, 22) };
export const mirrorTime = { value: 0 };
// The celestial objects live at fixed world points, MIRROR_R from the anchor: the
// moon at anchor + MOON_DIR * 140 m, NAJMA's figure on the same 140 m shell. The
// water reflections use exactly these points, so sky and reflection always agree.
export const CELESTIAL_R = 140;
const _moonPos = new Vector3(), _domeC = new Vector3(), _up = new Vector3(0, 1, 0);
export function updateMoon(domeCentre) {
  _moonPos.copy(mirrorAnchor.value).addScaledVector(MOON_DIR, CELESTIAL_R);
  skyUniforms.uMoonPos.value.copy(_moonPos);
  const d = skyUniforms.uMoonDir.value.copy(_moonPos).sub(domeCentre).normalize();
  skyUniforms.uMoonU.value.crossVectors(d, _up).normalize();
  skyUniforms.uMoonV.value.crossVectors(skyUniforms.uMoonU.value, d).normalize();
}
// Sky reflections are TRUE planar mirror images of world-fixed objects: each sky
// point is placed at anchor + direction * MIRROR_R (a fixed place in the world),
// mirrored through the water plane, and drawn where the line from the camera to
// that mirror image crosses the water. So the reflection keeps its shape (a
// recognisable, upside-down NAJMA), shifts naturally with perspective as the
// viewer moves, and belongs to one place in the world: it never rides along with
// the camera, and it never fades when the viewer turns.
export const MIRROR_GLSL = /* glsl */ `
uniform vec3 uMirrorAnchor;
uniform float uMirrorTime;
const float MIRROR_R = 140.0;
// p: a sky point relative to the dome centre. Returns the world point on the
// water where its reflection is seen; far = its distance from the camera.
vec3 mirrorOnWater(vec3 p, out float far) {
  vec3 obj = uMirrorAnchor + normalize(p) * MIRROR_R;
  vec3 img = vec3(obj.x, -obj.y, obj.z);
  vec3 c = cameraPosition;
  float t = (c.y - 0.03) / max(c.y - img.y, 1e-3);
  vec3 w = c + (img - c) * t;
  far = length(w.xz - c.xz);
  // Ripples: the image wavers sideways, more with distance (as on a real pond).
  float r = sin(w.z * 1.3 + uMirrorTime * 1.1) + 0.5 * sin(w.z * 2.9 - uMirrorTime * 1.7 + w.x * 0.4);
  w.x += r * (0.04 + far * 0.009);
  w.y = 0.03;
  return w;
}
// Broken shimmer of a reflection at water point w: drifting bands of ripples that
// catch and lose the light (0.25..1.25, average ~0.8).
float mirrorShimmer(vec3 w) {
  float a = sin(w.z * 2.3 + uMirrorTime * 1.9 + sin(w.x * 0.9 + uMirrorTime * 0.6) * 1.8);
  float b = sin(w.z * 5.1 - uMirrorTime * 2.6 + w.x * 0.7);
  return 0.75 + 0.35 * a + 0.15 * b;
}
`;

export const skyUniforms = {
  uZenith: { value: LOOK_BLENDER ? BLENDER_SKY.zenith : new Color(0x1a2766) },
  uMid: { value: LOOK_BLENDER ? BLENDER_SKY.mid : new Color(0x2f4398) },
  uGlow: { value: LOOK_BLENDER ? BLENDER_SKY.glow : new Color(0x7f8fe0) },
  uViolet: { value: LOOK_BLENDER ? BLENDER_SKY.violet : new Color(0xb79cf0) },
  // The moon is a FIXED point in the world (MOON_POS, below); these are written each
  // frame as seen from the sky dome's centre, so it keeps its place while you move.
  uMoonDir: { value: MOON_DIR.clone() },
  uMoonU: { value: MOON_U.clone() },
  uMoonV: { value: MOON_V.clone() },
  uMoonPos: { value: new Vector3() },
  uMoonColor: { value: new Color(0xfff1d6) },
  uMoonReflect: { value: 1 }, // the moon's column on the water (the opening brings it up)
  // Baked from the Blender moon (assets/prototypes/sg_moon_prototype.blend): ivory
  // highlands, silver maria, subtle craters. Until it loads (or if it fails) the
  // soft analytic disc below is used.
  uMoonTex: { value: new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1) },
  uMoonTexOn: { value: 0 },
  uLift: { value: 0 }, // Brightness setting: raises the darks a little
  // ACES at exposure >= 1.2 brightens everything ~2.5x (three scales by
  // exposure / 0.6). This gain is calibrated from screenshots so the colours
  // that reach the screen match the CLAUDE.md hex values.
  uGain: { value: LOOK_BLENDER ? 1.0 : 0.42 },
};

export const SKY_GLSL = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uMid;
uniform vec3 uGlow;
uniform vec3 uViolet;
uniform vec3 uMoonDir;
uniform vec3 uMoonPos;
uniform vec3 uMoonU;
uniform vec3 uMoonV;
uniform vec3 uMoonColor;
uniform float uMoonReflect;
uniform sampler2D uMoonTex;
uniform float uMoonTexOn;
uniform float uLift;
uniform float uGain;

// Twilight gradient: faint violet at the horizon line -> horizon glow -> mid -> zenith,
// a little brighter toward the moon.
vec3 skyBase(vec3 d) {
  float h = d.y;
  vec3 c = mix(uViolet, uGlow, smoothstep(${LOOK_BLENDER ? '-0.01, 0.03' : '-0.02, 0.07'}, h));
  c = mix(c, uMid, smoothstep(${LOOK_BLENDER ? '0.025, 0.2' : '0.06, 0.34'}, h));
  c = mix(c, uZenith, smoothstep(${LOOK_BLENDER ? '0.18, 0.8' : '0.3, 0.95'}, h));
  float m = max(dot(d, uMoonDir), 0.0);
  c += uGlow * (0.22 * pow(m, 8.0) + 0.06 * pow(m, 2.0)) * ${LOOK_BLENDER ? '0.45' : '1.0'};
  return (c + uLift * uGlow * 0.35) * uGain;
}

// Large soft moon (~3 degree radius) with a two-layer halo.
vec3 moon(vec3 d) {
  float m = dot(d, uMoonDir);
  float disc = smoothstep(0.99825, 0.99868, m);
  vec2 q = vec2(dot(d, uMoonU), dot(d, uMoonV)) / 0.052; // -1..1 across the disc
  float maria = smoothstep(0.42, 0.0, length(q - vec2(-0.28, 0.22)))
              + smoothstep(0.32, 0.0, length(q - vec2(0.25, -0.12))) * 0.8
              + smoothstep(0.22, 0.0, length(q - vec2(0.05, 0.45))) * 0.6;
  float mc = max(m, 0.0);
  float halo = (pow(mc, 900.0) * 0.45 + pow(mc, 90.0) * 0.14) * uGain * ${LOOK_BLENDER ? '0.75' : '1.6'};
  vec3 analytic = uMoonColor * disc * (0.95 - 0.25 * maria);
  // Textured disc: the baked image spans q = -1..1 (the sphere touches its edges);
  // its alpha is the antialiased limb. Kept mid-range so the tone mapper does
  // not flatten the maria and craters to white.
  // Fixed mip level: no derivatives, so it is also safe where this runs inside a
  // loop (the water's reflection; D3D warned "gradient instruction in a loop").
  vec4 tex = textureLod(uMoonTex, clamp(q * 0.5 + 0.5, 0.0, 1.0), 0.0);
  vec3 textured = tex.rgb * tex.a * 0.78 * step(length(q), 1.02);
  vec3 discCol = mix(analytic, textured, uMoonTexOn);
  // Disc stays just under the bloom threshold (renderer.js): tone mapping still
  // renders it near-white, but bloom never smears it across the sky.
  return min(discCol + uMoonColor * halo, vec3(0.98));
}

vec3 skyColor(vec3 d) {
  return skyBase(d) + moon(d);
}
// What the water mirrors: the sky and a faint moon halo, but no hard moon disc
// (a mirrored disc read as a white pool). The moon's reflection is drawn by the
// water itself as narrow broken streaks (water.js moonPath / moonGlint).
vec3 skyReflectColor(vec3 d) {
  return skyBase(d); // no view-dependent moon halo either: it would follow the viewer
}
`;

// Deterministic RNG: the sky looks identical on every visit, and lower tiers get
// a subset of the same stars.
export function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// [hex, cumulative probability]
const STAR_TINTS = [[0xf5f5fa, 0.7], [0xbfefff, 0.85], [0xffe2a8, 0.95], [0xd9ccff, 1]];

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
    c.setHex(hex).multiplyScalar(0.6 + 0.4 * rand());
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;

    size[i] = 1.7 + Math.pow(rand(), 6) * 3.6;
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
${MIRROR_GLSL}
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
  float h = position.y / uRadius;
  // Twilight: the bright horizon glow washes out low stars.
  float fade = smoothstep(0.05, 0.4, h);
  #ifdef MIRROR
    // Reflection: a fixed spot on the pond (see mirrorOnWater); fades out
    // beyond the far shore and straight below the viewpoint.
    float far;
    vec3 w = mirrorOnWater(p, far);
    fade *= (1.0 - 0.75 * smoothstep(0.35, 0.9, h)) * (1.0 - smoothstep(55.0, 90.0, far));
  #endif
  float tw = 1.0 - uTwinkle + uTwinkle * (0.5 + 0.5 * sin(uTime * aTwinkle.y + aTwinkle.x));
  vAlpha = tw * fade * uIntensity;
  vColor = aColor;
  gl_PointSize = aSize * uPixelRatio;
  #ifdef MIRROR
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  #else
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  #endif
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
      uIntensity: { value: mirror ? 0.35 : 1 },
      uRadius: { value: STAR_RADIUS },
      uMirrorAnchor: mirrorAnchor,
      uMirrorTime: mirrorTime,
    },
    defines: mirror ? { MIRROR: '' } : {},
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    blending: AdditiveBlending,
    depthWrite: false,
    // Mirrored stars sit "under" the opaque water, so they skip the depth test
    // and draw right after it (see renderOrder below). The shore, drawn later,
    // covers any that fall outside the lake.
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
  gl_FragColor = vec4(skyColor(normalize(vDir)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// Draw order inside the opaque pass: dome, stars, water (-8, in water.js),
// mirrored stars, then everything else at the default 0.
let moonTexRequested = false;
function loadMoonTexture() {
  if (moonTexRequested) return;
  moonTexRequested = true;
  new TextureLoader().load(`${import.meta.env.BASE_URL}textures/moon.webp`, (tex) => {
    tex.colorSpace = SRGBColorSpace;
    skyUniforms.uMoonTex.value = tex;
    skyUniforms.uMoonTexOn.value = 1;
  }, undefined, () => console.warn('Moon texture failed to load; using the soft analytic moon.'));
}

export function createSky(scene, settings, { camera, renderer }) {
  loadMoonTexture();
  const group = new Group();
  group.name = 'sky';

  const domeGeo = new SphereGeometry(SKY_RADIUS, 48, 24);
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
  dome.layers.enable(REFLECT_LAYER); // the moon and sky in the planar reflection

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
      tA.value = t; tB.value = t; mirrorTime.value = t;
      prA.value = prB.value = renderer.getPixelRatio();
      // The star field is "infinitely" far: keep it centred on the camera
      // horizontally. The moon (drawn on the dome) is NOT: it is a fixed world point,
      // re-aimed from the dome's centre every frame.
      group.position.x = camera.position.x;
      group.position.z = camera.position.z;
      updateMoon(_domeC.set(group.position.x, group.position.y, group.position.z));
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

// ---------------------------------------------------------------------------
// Constellation: the name NAJMA, drawn into the sky one lantern at a time.
// The figure's strokes are split into `count` chunks (one per lantern, in
// ignition order). Each chunk has a key star where that lantern's spark lands;
// its line segments then draw in. Unlit, the figure shows as faint hint dots.
// Mirrored onto the water like the other stars. Built once (survives tier changes).

// Letters as polylines in "letter units" (y 0 = baseline, 1 = cap height).
const A_STROKES = [[[0, 0], [0.4, 1], [0.8, 0]], [[0.17, 0.42], [0.63, 0.42]]];
const GLYPHS = {
  N: { w: 0.7, strokes: [[[0, 0], [0, 1], [0.7, 0], [0.7, 1]]] },
  A: { w: 0.8, strokes: A_STROKES },
  J: { w: 0.6, strokes: [[[0.6, 1], [0.6, 0.22], [0.36, 0], [0.06, 0.12]]] },
  M: { w: 0.85, strokes: [[[0, 0], [0, 1], [0.425, 0.45], [0.85, 1], [0.85, 0]]] },
};
const WORD = 'NAJMA';
const LETTER_GAP = 0.34;
// Placement on the sky (degrees). Left of and above the moon (az +14, el 15.5),
// inside the start view on portrait phones (>= 64 deg wide) and landscape.
const C_AZ_LEFT = -24.5;
const C_DEG_PER_UNIT = 6.1; // NAJMA spans ~31 deg: with the moon it fits a tall phone (core/framing.js)
const C_EL_BASE = 12.5; // clear of the top HUD buttons with the camera's slight down-tilt; above the hills
const C_EL_PER_UNIT = 6.8;
const C_RADIUS = SKY_RADIUS * 0.94;
const RIBBON_HALF_WIDTH = 0.0036; // radians: ~0.4 deg wide line

function skyPoint(az, el, out) {
  const a = az * Math.PI / 180, e = el * Math.PI / 180;
  return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).multiplyScalar(C_RADIUS);
}

function buildFigure(count) {
  // 1. Strokes -> segments in reading order, with deduplicated vertices.
  const verts = [];
  const index = new Map();
  const segs = [];
  let x0 = 0;
  for (const ch of WORD) {
    const g = GLYPHS[ch];
    for (const stroke of g.strokes) {
      let prev = -1;
      for (const [u, v] of stroke) {
        const key = `${(x0 + u).toFixed(3)},${v.toFixed(3)}`;
        let id = index.get(key);
        if (id === undefined) {
          id = verts.length;
          index.set(key, id);
          verts.push(skyPoint(C_AZ_LEFT + (x0 + u) * C_DEG_PER_UNIT, C_EL_BASE + v * C_EL_PER_UNIT, new Vector3()));
        }
        if (prev >= 0) segs.push({ a: prev, b: id, len: verts[prev].distanceTo(verts[id]) });
        prev = id;
      }
    }
    x0 += g.w + LETTER_GAP;
  }
  // 2. Split segments into `count` contiguous chunks of similar total length.
  const chunks = Math.max(1, Math.min(count, segs.length));
  const total = segs.reduce((s, g) => s + g.len, 0);
  const groups = Array.from({ length: chunks }, () => ({ segs: [], key: -1, verts: [] }));
  let acc = 0;
  for (const s of segs) {
    s.group = Math.min(chunks - 1, Math.floor((acc + s.len / 2) / (total / chunks)));
    acc += s.len;
  }
  // A long segment can leave a chunk empty: then split evenly by count instead.
  const used = new Set(segs.map((s) => s.group));
  if (used.size < chunks) segs.forEach((s, i) => { s.group = Math.floor((i * chunks) / segs.length); });
  for (const s of segs) groups[s.group].segs.push(s);
  // 3. Each vertex belongs to the first chunk that uses it; key star = the
  //    chunk's last new vertex (or its last vertex).
  const owner = new Array(verts.length).fill(-1);
  groups.forEach((g, gi) => {
    for (const s of g.segs) {
      for (const v of [s.a, s.b]) if (owner[v] < 0) { owner[v] = gi; g.verts.push(v); }
    }
    g.key = g.verts.length ? g.verts[g.verts.length - 1] : g.segs[g.segs.length - 1].b;
    g.segs.forEach((s, k) => { s.order = k / g.segs.length; });
  });
  return { verts, segs, groups };
}

const CSTAR_VERT = /* glsl */ `
${MIRROR_GLSL}
varying float vMirrorFade;
varying float vShim;
attribute float aLit;
attribute float aKey;
attribute float aPulse;
uniform float uPixelRatio;
uniform float uFinale;
varying float vLit;
varying float vPulse;
void main() {
  vec3 p = position;
  vMirrorFade = 1.0;
  vShim = 1.0;
  #ifdef MIRROR
    float far;
    vec3 w = mirrorOnWater(p, far); // a fixed spot on the pond, not camera-relative
    vMirrorFade = (1.0 - smoothstep(55.0, 90.0, far));
    vShim = mirrorShimmer(w);
  #endif
  vLit = aLit;
  vPulse = aPulse;
  float base = mix(6.0, 9.0 + 5.0 * aKey, aLit) + 4.0 * uFinale * aLit;
  gl_PointSize = (base + aPulse * 22.0) * uPixelRatio;
  #ifdef MIRROR
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  #else
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  #endif
}
`;

const CSTAR_FRAG = /* glsl */ `
varying float vMirrorFade;
varying float vShim;
uniform vec3 uColor;
uniform float uIntensity;
uniform float uFinale;
varying float vLit;
varying float vPulse;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float core = smoothstep(0.5, 0.0, d);
  float a = core * mix(0.45, 1.0, vLit) * uIntensity;
  #ifdef MIRROR
    // Unlit stars on the water are as legible as in the sky: dark water has no
    // sky glow to compete with, but the image is smaller and broken by ripples.
    a *= mix(1.9, 1.2, vLit) * vMirrorFade * vShim;
  #endif
  if (a < 0.003) discard;
  // Lit stars are HDR (they bloom); hints stay soft white.
  vec3 c = mix(vec3(1.0, 0.92, 0.75), uColor * (1.0 + core * 1.2 + vPulse * 2.5 + uFinale * 0.8), vLit);
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const RIBBON_VERT = /* glsl */ `
${MIRROR_GLSL}
varying float vMirrorFade;
varying vec3 vW;
attribute vec2 aUv;
attribute float aProg;
varying vec2 vUv;
varying float vProg;
void main() {
  vUv = aUv;
  vProg = aProg;
  vec3 p = position;
  vMirrorFade = 1.0;
  #ifdef MIRROR
    float far;
    vec3 w = mirrorOnWater(p, far); // a fixed spot on the pond, not camera-relative
    vMirrorFade = (1.0 - smoothstep(55.0, 90.0, far));
    vW = w;
  #else
    vW = vec3(0.0);
  #endif
  #ifdef MIRROR
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  #else
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  #endif
}
`;

const HINT = 0.26; // strength of the unlit NAJMA guide lines (sky; x3.6 on the water)

const RIBBON_FRAG = /* glsl */ `
${MIRROR_GLSL}
varying vec3 vW;
uniform vec3 uColor;
uniform float uIntensity;
uniform float uFinale;
varying vec2 vUv;
varying float vProg;
varying float vMirrorFade;
uniform float uPreview;  // opening: every line draws in at once (0..1)...
uniform float uPreviewA; // ...at this strength, then fades back to the hints
uniform float uHint;     // the unlit lines: a faint silver guide, so NAJMA (and its
                         // reflection) can be read from the first view
void main() {
  bool drawn = vUv.x <= vProg;                      // lit by a lantern (draw-in)
  float pre = vUv.x <= uPreview ? uPreviewA : 0.0;
  #ifdef MIRROR
  float hint = uHint * 4.2;                         // dark water: thin foreshortened lines need more
  #else
  float hint = uHint;
  #endif
  float k = drawn ? 1.0 : max(pre, hint);
  if (k < 0.002) discard;
  float edge = 1.0 - abs(vUv.y);
  float a = edge * edge * (0.55 + 0.45 * uFinale) * uIntensity * vMirrorFade * k;
  #ifdef MIRROR
  a *= mirrorShimmer(vW);                           // broken into drifting ripple bands
  #endif
  float head = smoothstep(0.12, 0.0, vProg - vUv.x) * step(vProg, 0.999);
  vec3 gold = uColor * (0.9 + 0.9 * uFinale + head * 1.5);
  vec3 col = drawn ? gold : mix(vec3(0.8, 0.86, 1.0), gold, clamp(pre / max(k, 1e-3), 0.0, 1.0));
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createConstellation(scene, count, { camera, renderer }) {
  const { verts, segs, groups } = buildFigure(count);
  const group = new Group();
  group.name = 'constellation';

  // Stars.
  const nV = verts.length;
  const sPos = new Float32Array(nV * 3);
  verts.forEach((v, i) => v.toArray(sPos, i * 3));
  const sLit = new Float32Array(nV);
  const sKey = new Float32Array(nV);
  const sPulse = new Float32Array(nV);
  for (const g of groups) sKey[g.key] = 1;
  const starGeo = new BufferGeometry();
  starGeo.setAttribute('position', new BufferAttribute(sPos, 3));
  const litAttr = new BufferAttribute(sLit, 1);
  const pulseAttr = new BufferAttribute(sPulse, 1);
  starGeo.setAttribute('aLit', litAttr);
  starGeo.setAttribute('aKey', new BufferAttribute(sKey, 1));
  starGeo.setAttribute('aPulse', pulseAttr);

  // Ribbons: one quad per segment in the sky's tangent plane.
  const nS = segs.length;
  const rPos = new Float32Array(nS * 4 * 3);
  const rUv = new Float32Array(nS * 4 * 2);
  const rProg = new Float32Array(nS * 4);
  const rIdx = [];
  const side = new Vector3();
  const tmp = new Vector3();
  segs.forEach((s, i) => {
    const A = verts[s.a], B = verts[s.b];
    side.crossVectors(tmp.subVectors(B, A), A).normalize().multiplyScalar(RIBBON_HALF_WIDTH * C_RADIUS);
    const quad = [[A, 1, 0], [A, -1, 0], [B, 1, 1], [B, -1, 1]];
    quad.forEach(([P, sgn, along], k) => {
      const o = (i * 4 + k) * 3;
      rPos[o] = P.x + side.x * sgn; rPos[o + 1] = P.y + side.y * sgn; rPos[o + 2] = P.z + side.z * sgn;
      rUv[(i * 4 + k) * 2] = along;
      rUv[(i * 4 + k) * 2 + 1] = sgn;
    });
    const b = i * 4;
    rIdx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
  });
  const ribbonGeo = new BufferGeometry();
  ribbonGeo.setAttribute('position', new BufferAttribute(rPos, 3));
  ribbonGeo.setAttribute('aUv', new BufferAttribute(rUv, 2));
  const progAttr = new BufferAttribute(rProg, 1);
  ribbonGeo.setAttribute('aProg', progAttr);
  ribbonGeo.setIndex(rIdx);

  const color = new Color(1.45, 1.2, 0.72); // warm starlight gold (HDR)
  const shared = { uColor: { value: color }, uFinale: { value: 0 }, uPixelRatio: { value: 1 }, uMirrorAnchor: mirrorAnchor, uMirrorTime: mirrorTime,
    uPreview: { value: 0 }, uPreviewA: { value: 0 }, uHint: { value: HINT } };
  let previewT = -1; // s since preview() started; -1 = none
  const mk = (vert, frag, mirror) => new ShaderMaterial({
    uniforms: { ...shared, uIntensity: { value: mirror ? 0.75 : 1 } },
    vertexShader: vert,
    fragmentShader: frag,
    defines: mirror ? { MIRROR: '' } : {},
    blending: AdditiveBlending,
    // Not "transparent": stays in the opaque pass with the other stars, so the
    // renderOrder below holds and the shore (drawn later) covers reflections.
    transparent: false,
    depthWrite: false,
    depthTest: !mirror,
    side: DoubleSide,
  });
  const mats = [mk(CSTAR_VERT, CSTAR_FRAG, false), mk(CSTAR_VERT, CSTAR_FRAG, true),
    mk(RIBBON_VERT, RIBBON_FRAG, false), mk(RIBBON_VERT, RIBBON_FRAG, true)];
  const stars = new Points(starGeo, mats[0]);
  const starsMirror = new Points(starGeo, mats[1]);
  const ribbons = new Mesh(ribbonGeo, mats[2]);
  const ribbonsMirror = new Mesh(ribbonGeo, mats[3]);
  stars.renderOrder = ribbons.renderOrder = -6;
  starsMirror.renderOrder = ribbonsMirror.renderOrder = -7; // right after the water
  for (const o of [stars, starsMirror, ribbons, ribbonsMirror]) o.frustumCulled = false;
  stars.name = 'constellationStars';
  ribbons.name = 'constellationLines';
  group.add(ribbons, ribbonsMirror, stars, starsMirror);
  scene.add(group);

  // Per-chunk animation: `t` seconds since its key star appeared.
  const state = groups.map(() => ({ lit: false, t: 0 }));
  const segGroup = new Int16Array(nS);
  const segOrder = new Float32Array(nS);
  segs.forEach((s, i) => { segGroup[i] = s.group; segOrder[i] = s.order; });
  let litGroups = 0;
  let finale = 0;
  let finaleTarget = 0;
  let animating = false;
  const STAR_IN = 0.5; // s: chunk stars fade in
  const LINES = 1.1;   // s: chunk lines draw in after the key star

  return {
    group,
    get litCount() { return litGroups; },
    get total() { return groups.length; },
    get complete() { return litGroups >= groups.length && !animating; },

    // World position of chunk i's key star (where the i-th spark should fly).
    targetFor(i, out) {
      const gi = Math.min(i, groups.length - 1);
      return out.copy(verts[groups[gi].key]).multiplyScalar(CELESTIAL_R / C_RADIUS).add(mirrorAnchor.value);
    },

    // Light the next chunk (a spark just arrived). Lanterns beyond the number
    // of chunks just pulse the last key star.
    lightNext() {
      const gi = Math.min(litGroups, groups.length - 1);
      if (litGroups < groups.length) { state[gi].lit = true; state[gi].t = 0; litGroups++; }
      sPulse[groups[gi].key] = 1;
      animating = true;
    },

    setFinale(on) { finaleTarget = on ? 1 : 0; },

    // Opening: NAJMA draws itself in the sky (and on the water), then fades back
    // to the faint hint stars. end() stops it at once.
    preview() { previewT = 0; shared.uHint.value = 0; }, // the guide appears as the drawing fades
    // Opening (ui/awakening.js): no guide at all until NAJMA draws itself.
    hideHints() { previewT = -1; shared.uPreview.value = 0; shared.uPreviewA.value = 0; shared.uHint.value = 0; },
    endPreview() { previewT = -1; shared.uPreview.value = 0; shared.uPreviewA.value = 0; shared.uHint.value = HINT; },

    reset() {
      for (const s of state) { s.lit = false; s.t = 0; }
      litGroups = 0;
      sLit.fill(0); sPulse.fill(0); rProg.fill(0);
      litAttr.needsUpdate = true;
      pulseAttr.needsUpdate = true;
      progAttr.needsUpdate = true;
      finaleTarget = 0;
      animating = false;
    },

    update(dt, t) {
      // NAJMA is a FIXED constellation in the world: its figure sits on the 140 m
      // shell around the anchor (where its water reflection is computed), never
      // moved with the camera, so it shifts with parallax like any real object.
      group.position.copy(mirrorAnchor.value);
      group.scale.setScalar(CELESTIAL_R / C_RADIUS);
      shared.uPixelRatio.value = renderer.getPixelRatio();
      finale += (finaleTarget - finale) * (1 - Math.exp(-1.5 * dt));
      shared.uFinale.value = finale * (0.85 + 0.15 * Math.sin(t * 2.2));
      if (previewT >= 0) {
        previewT += dt;
        const draw = Math.min(1, previewT / 1.6);
        shared.uPreview.value = draw * draw * (3 - 2 * draw);
        const fade = Math.max(0, Math.min(1, (previewT - 2.4) / 1.8));
        shared.uPreviewA.value = 0.75 * (1 - fade * fade * (3 - 2 * fade));
        shared.uHint.value = HINT * fade;
        if (fade >= 1) { previewT = -1; shared.uPreview.value = 0; shared.uPreviewA.value = 0; shared.uHint.value = HINT; }
      }
      if (!animating) return;

      let busy = false;
      for (let gi = 0; gi < groups.length; gi++) {
        const s = state[gi];
        if (!s.lit || s.t >= STAR_IN + LINES) continue;
        s.t += dt;
        busy = true;
        const g = groups[gi];
        const a = Math.min(1, s.t / STAR_IN);
        for (let k = 0; k < g.verts.length; k++) sLit[g.verts[k]] = a;
        sLit[g.key] = 1;
      }
      for (let i = 0; i < nS; i++) {
        const s = state[segGroup[i]];
        if (!s.lit) continue;
        // Segments in a chunk draw one after another.
        const local = (s.t - STAR_IN * 0.4) / LINES;
        const n = groups[segGroup[i]].segs.length;
        const p = Math.min(1, Math.max(0, (local - segOrder[i]) * n));
        rProg[i * 4] = rProg[i * 4 + 1] = rProg[i * 4 + 2] = rProg[i * 4 + 3] = p;
      }
      for (let i = 0; i < nV; i++) {
        if (sPulse[i] > 0) { sPulse[i] = Math.max(0, sPulse[i] - dt * 1.2); busy = true; }
      }
      litAttr.needsUpdate = true;
      pulseAttr.needsUpdate = true;
      progAttr.needsUpdate = true;
      animating = busy;
    },

    dispose() {
      scene.remove(group);
      starGeo.dispose();
      ribbonGeo.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
