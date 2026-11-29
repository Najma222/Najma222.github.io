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
};

const listeners = [];

export function setTier(name) {
  if (!TIERS[name] || name === quality.tier && quality.settings === TIERS[name]) return;
  quality.tier = name;
  quality.settings = TIERS[name];
  for (let i = 0; i < listeners.length; i++) listeners[i](quality.settings);
}

export function onTierChange(fn) {
  listeners.push(fn);
}

export function pickInitialTier() {
  const forced = new URLSearchParams(location.search).get('tier');
  if (TIERS[forced]) {
    quality.forced = true;
    return forced;
  }
  const coarse = mq('(pointer: coarse)');
  if (isSmallScreen()) return 'low';
  if (innerWidth >= 1024 && !coarse) return 'high';
  return 'medium';
}

export function pixelRatioFor(settings) {
  const cap = isSmallScreen() ? Math.min(1.5, settings.pixelRatioCap) : settings.pixelRatioCap;
  return Math.min(window.devicePixelRatio || 1, cap);
}

export function starCount(settings) {
  return Math.round(settings.stars * (reducedMotion ? 0.6 : 1));
}

// Resolves with the average fps over `durationMs`, after a warm-up that skips
// shader compilation. A long frame gap (tab hidden) restarts the measurement.
export function probeFps(loop, { warmupMs = 400, durationMs = 1000 } = {}) {
  return new Promise((resolve) => {
    let begin = performance.now() + warmupMs;
    let start = -1;
    let prev = 0;
    let frames = 0;
    const remove = loop.add(() => {
      const now = performance.now();
      if (prev && now - prev > 250) { start = -1; begin = now + warmupMs; }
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
export async function refineTier(loop) {
  if (quality.forced) return;
  while (quality.tier !== 'low') {
    const fps = await probeFps(loop);
    quality.probeFps = Math.round(fps);
    console.info(`[quality] ${quality.tier}: ${quality.probeFps} fps`);
    if (fps >= MIN_FPS[quality.tier]) return;
    setTier(ORDER[ORDER.indexOf(quality.tier) + 1]);
  }
}

// Runtime guard (CLAUDE.md): if fps stays under `floor` for `seconds` consecutive
// seconds, drop one tier. Never upgrades. Measures real time; a long gap
// (hidden tab, list view open) restarts the count.
export function watchFps(loop, { floor = 30, seconds = 3, graceSeconds = 2 } = {}) {
  let start = 0;
  let prev = 0;
  let frames = 0;
  let low = 0;
  let grace = graceSeconds;
  return loop.add(() => {
    const now = performance.now();
    if (!prev || now - prev > 250) { start = now; frames = 0; low = 0; }
    prev = now;
    frames++;
    if (now - start < 1000) return;
    const fps = (frames * 1000) / (now - start);
    start = now;
    frames = 0;
    if (grace > 0) { grace--; return; }
    low = fps < floor ? low + 1 : 0;
    if (low >= seconds && !quality.forced && quality.tier !== 'low') {
      console.info(`[quality] ${Math.round(fps)} fps for ${seconds}s, dropping from ${quality.tier}`);
      setTier(ORDER[ORDER.indexOf(quality.tier) + 1]);
      low = 0;
      grace = graceSeconds; // let the new tier warm up (shader compile)
    }
  });
}
