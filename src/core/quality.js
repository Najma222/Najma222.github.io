// Quality tiers. A first guess comes from screen size; a short fps probe can then
// step it down. Other modules read `quality.settings` and never guess on their own.

export const TIERS = {
  high:   { name: 'high',   pixelRatioCap: 2,    stars: 1500, water: 'shader', waves: 4, bloom: true,  bloomScale: 1,   particleScale: 1 },
  medium: { name: 'medium', pixelRatioCap: 1.5,  stars: 1100, water: 'shader', waves: 2, bloom: true,  bloomScale: 0.6, particleScale: 0.6 },
  low:    { name: 'low',    pixelRatioCap: 1.25, stars: 550,  water: 'simple', waves: 0, bloom: false, bloomScale: 0,   particleScale: 0.35 },
};

const ORDER = ['high', 'medium', 'low'];

// Below this fps (measured on the current tier) we drop one tier.
const MIN_FPS = { high: 50, medium: 40, low: 0 };

const mq = (q) => typeof matchMedia === 'function' && matchMedia(q).matches;

export const reducedMotion = mq('(prefers-reduced-motion: reduce)');

export function isSmallScreen() {
  return Math.min(innerWidth, innerHeight) < 600;
}

export const quality = {
  tier: 'medium',
  settings: TIERS.medium,
  forced: false, // true when set by ?tier=..., disables the probe
  probeFps: null,
  // Render scale (0.55..1) on top of the tier's pixel-ratio cap. The garden is
  // fill-rate bound (every pixel runs the sky / water / mist shaders): on an Intel
  // HD laptop half the pixels gave 2.5x the fps. Lowering it is instant (no rebuild),
  // so it is tried before dropping a tier, and it recovers when there is headroom.
  scale: 1,
  maxScale: 1,
};

// Pixels each tier aims to draw per frame (canvas CSS px x pixel ratio, squared).
const PIXEL_BUDGET = { high: 3.2e6, medium: 1.6e6, low: 0.75e6 };
// The lowest render scale: on a phone's dense screen 0.55 still looks sharp; on a
// laptop / desktop it looked visibly blurry (owner 2026-12-29), so they stop at 0.7.
const minScale = () => (isSmallScreen() ? 0.55 : 0.7);
const scaleListeners = [];
export function onScaleChange(fn) { scaleListeners.push(fn); }
export function setScale(v) {
  const s = Math.round(Math.max(minScale(), Math.min(quality.maxScale, v)) * 100) / 100;
  if (s === quality.scale) return;
  quality.scale = s;
  for (let i = 0; i < scaleListeners.length; i++) scaleListeners[i](s);
}
// The starting scale for a tier: fit its pixel budget (never above 1).
export function budgetScale(settings, w = innerWidth, h = innerHeight) {
  const pr = Math.min(window.devicePixelRatio || 1, isSmallScreen() ? Math.min(1.5, settings.pixelRatioCap) : settings.pixelRatioCap);
  const px = w * h * pr * pr;
  return Math.max(minScale(), Math.min(1, Math.sqrt(PIXEL_BUDGET[settings.name] / px)));
}

const listeners = [];

export function setTier(name) {
  if (!TIERS[name] || name === quality.tier && quality.settings === TIERS[name]) return;
  quality.tier = name;
  quality.settings = TIERS[name];
  if (!quality.forcedScale) { quality.maxScale = 1; quality.scale = budgetScale(quality.settings); }
  for (let i = 0; i < listeners.length; i++) listeners[i](quality.settings);
}

export function onTierChange(fn) {
  listeners.push(fn);
}

// What the device can do, read once at startup: the GPU name (when the browser
// tells it; Firefox and Safari round it), memory and CPU cores. Screen size alone
// put weak laptops with big screens on "high".
export function deviceProfile() {
  let gpu = '';
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch { /* unknown */ }
  const g = gpu.toLowerCase();
  return {
    gpu,
    software: /swiftshader|llvmpipe|softpipe|software|basic render/.test(g),
    // Dedicated or Apple-silicon GPUs; everything else counts as integrated / mobile.
    strongGpu: /nvidia|geforce|rtx|quadro|radeon (rx|pro)|radeon\(tm\) rx|apple m\d|apple gpu/.test(g),
    // Intel integrated graphics (HD / UHD / Iris Xe; not Arc): measured 8-10 fps on
    // medium at 1366x768 (Iris Xe, Chrome and Firefox). Starting them on low avoids
    // a full world rebuild a few seconds into the visit; the render scale then
    // keeps the frame rate up.
    weakIntegrated: /intel/.test(g) && !/\barc\b/.test(g),
    weakMobileGpu: /mali-[gt]?[1-7]\d\b|adreno \(tm\) [1-5]\d\d|adreno [1-5]\d\d|powervr|sgx/.test(g),
    memory: navigator.deviceMemory || 0,           // GB, Chromium only (0 = unknown)
    cores: navigator.hardwareConcurrency || 0,
    coarse: mq('(pointer: coarse)'),
  };
}

export function pickInitialTier() {
  const q = new URLSearchParams(location.search);
  const sc = Number(q.get('scale'));
  if (sc > 0) { quality.forcedScale = true; quality.scale = quality.maxScale = Math.min(1, sc); }
  const forced = q.get('tier');
  if (TIERS[forced]) {
    quality.forced = true;
    return forced;
  }
  const d = deviceProfile();
  quality.device = d;
  // Clearly weak: software rendering, very little memory or very few cores.
  if (d.software || (d.memory && d.memory <= 2) || (d.cores && d.cores <= 2) || d.weakMobileGpu || d.weakIntegrated) return 'low';
  if (isSmallScreen()) return 'low'; // phones: the fps probe keeps it honest
  if (d.coarse) return (d.memory && d.memory <= 4) ? 'low' : 'medium'; // tablets
  // Laptops / desktops: "high" (bloom at full size, 4 waves) only with a strong GPU
  // or plenty of memory and cores; integrated graphics start on medium.
  if (innerWidth >= 1024 && (d.strongGpu || (!d.gpu && d.memory >= 8 && d.cores >= 8))) return 'high';
  return 'medium';
}

export function pixelRatioFor(settings) {
  const cap = isSmallScreen() ? Math.min(1.5, settings.pixelRatioCap) : settings.pixelRatioCap;
  return Math.min(window.devicePixelRatio || 1, cap) * quality.scale;
}

export function starCount(settings) {
  return Math.round(settings.stars * (reducedMotion ? 0.6 : 1));
}

// Resolves with the average fps over `durationMs`, after a warm-up that skips
// shader compilation. A long frame gap (tab hidden) restarts the measurement, and
// so does active() turning false (frames not really drawn: warm-up, fps cap).
const always = () => true;
export function probeFps(loop, { warmupMs = 400, durationMs = 1000, active = always } = {}) {
  return new Promise((resolve) => {
    let begin = performance.now() + warmupMs;
    let start = -1;
    let prev = 0;
    let frames = 0;
    const remove = loop.add(() => {
      const now = performance.now();
      if ((prev && now - prev > 250) || !active()) { start = -1; begin = now + warmupMs; }
      prev = now;
      if (now < begin) return;
      if (start < 0) { start = now; frames = 0; return; }
      frames++;
      if (now - start >= durationMs) {
        remove();
        resolve((frames * 1000) / (now - start));
      }
    });
  });
}

// Probe, and step down one tier at a time until the current tier holds up.
export async function refineTier(loop, { active = always } = {}) {
  if (quality.forced) return;
  while (quality.tier !== 'low') {
    const fps = await probeFps(loop, { active });
    quality.probeFps = Math.round(fps);
    console.info(`[quality] ${quality.tier}: ${quality.probeFps} fps`);
    if (fps >= MIN_FPS[quality.tier]) return;
    setTier(ORDER[ORDER.indexOf(quality.tier) + 1]);
  }
}

// Runtime guard (CLAUDE.md): if fps stays under `floor` for `seconds` consecutive
// seconds, drop one tier. Never upgrades. Measures real time; a long gap
// (hidden tab, list view open) restarts the count.
export function watchFps(loop, { floor = 30, scaleFloor = 26, seconds = 3, graceSeconds = 2, active = always } = {}) {
  let scaleLow = 0;
  let start = 0;
  let prev = 0;
  let frames = 0;
  let low = 0;
  let high = 0;
  let grace = graceSeconds;
  return loop.add(() => {
    const now = performance.now();
    // (prev = now here: setting it to 0 made every frame a reset, so this guard never ran)
    if (!prev || now - prev > 250 || !active()) { start = now; frames = 0; low = 0; prev = now; return; }
    prev = now;
    frames++;
    if (now - start < 1000) return;
    const fps = (frames * 1000) / (now - start);
    start = now;
    frames = 0;
    if (grace > 0) { grace--; return; }
    low = fps < floor ? low + 1 : 0;
    // Sharpness comes back when there is clear headroom (it was > 55 fps, which a
    // laptop that once dipped never reached, so it stayed blurry for the whole visit).
    high = fps > 45 ? high + 1 : 0;
    if (!quality.forcedScale) {
      // Resolution first: instant, no rebuild. Two slow seconds -> 10% fewer pixels,
      // only below `scaleFloor` fps (a little under the tier floor: a blurry garden
      // looks worse than a 26 fps one).
      const slow = fps < scaleFloor;
      scaleLow = slow ? scaleLow + 1 : 0;
      if (scaleLow >= 2 && quality.scale > minScale() + 0.01) {
        console.info(`[quality] ${Math.round(fps)} fps, render scale ${quality.scale} -> ${Math.max(minScale(), quality.scale - 0.1).toFixed(2)}`);
        setScale(quality.scale - 0.1); scaleLow = 0; low = 0; grace = 1; return;
      }
      if (high >= 4 && quality.scale < quality.maxScale) { setScale(quality.scale + 0.1); high = 0; grace = 1; return; }
    }
    if (low >= seconds && !quality.forced && quality.tier !== 'low') {
      console.info(`[quality] ${Math.round(fps)} fps for ${seconds}s, dropping from ${quality.tier}`);
      setTier(ORDER[ORDER.indexOf(quality.tier) + 1]);
      low = 0;
      grace = graceSeconds; // let the new tier warm up (shader compile)
    }
  });
}
