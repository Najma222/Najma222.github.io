// Entry: pick a quality tier, boot the scene, or fall back to the plain list.
import { Vector3 } from 'three';
import projects from './data/projects.json';
import './style.css';
import { createRenderer } from './core/renderer.js';
import { createLoop } from './core/loop.js';
import { quality, pickInitialTier, setTier, onTierChange, refineTier, watchFps } from './core/quality.js';
import { applyStartFraming } from './core/framing.js';
import { getBrightness, cycleBrightness, onBrightnessChange } from './core/brightness.js';
import { createSky, skyUniforms } from './world/sky.js';
import { createWater } from './world/water.js';
import { createShore } from './world/shore.js';
import { createLighting } from './world/lighting.js';
import { createStar } from './player/star.js';
import { playIntro } from './player/intro.js';
import { showListView } from './ui/listView.js';
import { el } from './ui/dom.js';

const app = document.getElementById('app');
const ui = document.getElementById('ui');

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

function showFallback(notice) {
  app.replaceChildren();
  ui.replaceChildren();
  showListView(ui, projects, { notice });
}

function boot() {
  setTier(pickInitialTier());

  const ctx = createRenderer(app, quality.settings, { antialias: quality.tier !== 'low' });

  // Start view; Phase 3 replaces it with a follow cam.
  const camBase = new Vector3(0, 2.6, 14);
  const look = new Vector3(0, 5, -40);
  ctx.onResize((w, h) => applyStartFraming(ctx.camera, w / h, camBase, look));

  // Prevent double-tap zoom / long-press menus / pull-to-refresh on the canvas.
  ctx.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  const loop = createLoop(ctx.render);
  const lighting = createLighting(ctx.scene);

  let world = null;
  function buildWorld() {
    if (world) world.dispose();
    const sky = createSky(ctx.scene, quality.settings, ctx);
    const water = createWater(ctx.scene, quality.settings);
    const shore = createShore(ctx.scene, quality.settings);
    const off = loop.add((dt, t) => { sky.update(dt, t); water.update(dt, t); });
    world = { dispose() { off(); sky.dispose(); water.dispose(); shore.dispose(); } };
  }
  buildWorld();

  // The star outlives tier changes (its state matters); it only resizes its trail.
  const star = createStar(ctx.scene, quality.settings);
  loop.add((dt, t) => star.update(dt, t, ctx.renderer));

  onTierChange((settings) => {
    ctx.applyQuality(settings);
    buildWorld();
    star.applyQuality(settings);
  });

  const SKY_GAIN = skyUniforms.uGain.value; // calibrated base (sky.js)
  function applyBrightness(b) {
    ctx.renderer.toneMappingExposure = b.exposure;
    skyUniforms.uLift.value = b.lift;
    skyUniforms.uGain.value = SKY_GAIN * b.gain;
  }
  applyBrightness(getBrightness());

  // --- HTML overlay ---
  const hud = el('div', 'hud');
  const firstName = projects.owner.name.split(' ')[0].toUpperCase();
  const title = el('div', 'title glass');
  title.append(el('h1', '', `✦ ${firstName}`), el('p', '', projects.owner.tagline));

  const skip = el('button', 'btn skip', 'Skip the game — view as list');
  skip.type = 'button';

  const bright = el('button', 'btn brightness');
  bright.type = 'button';
  const sun = el('span', 'icon', '☀');
  sun.setAttribute('aria-hidden', 'true');
  const brightValue = el('span');
  bright.append(sun, el('span', 'label-long', 'Brightness:'), brightValue);
  function renderBrightness(b) {
    brightValue.textContent = b.label;
    bright.setAttribute('aria-label', `Brightness: ${b.label}. Press to change.`);
  }
  renderBrightness(getBrightness());
  bright.addEventListener('click', cycleBrightness);
  onBrightnessChange((b) => { applyBrightness(b); renderBrightness(b); });

  hud.append(title, bright, skip);
  ui.append(hud);

  let list = null;
  function openList(opts = {}) {
    if (list) return;
    loop.stop();
    hud.hidden = true;
    list = showListView(ui, projects, opts);
  }
  function closeList() {
    list.close();
    list = null;
    hud.hidden = false;
    if (!contextLost) loop.start();
    skip.focus();
  }
  skip.addEventListener('click', () => openList({ onBack: closeList }));

  // --- WebGL context loss: never a blank screen ---
  // A twilight-coloured cover with a message replaces the blank canvas. If the
  // context comes back, three re-uploads everything and we resume; if not, the
  // plain list takes over.
  let contextLost = false;
  let giveUp = 0;
  const cover = el('div', 'context-cover');
  cover.setAttribute('role', 'status');
  cover.append(el('p', 'glass', 'Reconnecting the 3D view…'));
  cover.hidden = true;
  ui.prepend(cover);

  ctx.canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); // allows webglcontextrestored to fire
    contextLost = true;
    loop.stop();
    cover.hidden = false;
    clearTimeout(giveUp);
    giveUp = setTimeout(() => {
      cover.hidden = true;
      if (list) { list.close(); list = null; }
      openList({ notice: 'The 3D view stopped working on this device, so here is the plain version.' });
    }, 5000);
  });
  ctx.canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    clearTimeout(giveUp);
    cover.hidden = true;
    if (!list) loop.start();
  });

  loop.start();
  refineTier(loop).then(() => watchFps(loop));
  playIntro({
    star, camera: ctx.camera, loop, uiRoot: ui, look,
    lookStart: new Vector3(0, 22, -40),
  });

  if (import.meta.env.DEV) {
    import('./core/devStats.js').then((m) => m.attachDevStats(ui, loop, ctx.renderer, ctx));
  }
}

if (!webglAvailable()) {
  showFallback('Your browser can’t show the 3D garden, so here is the plain version.');
} else {
  try {
    boot();
  } catch (err) {
    console.error(err);
    showFallback('The 3D garden couldn’t start, so here is the plain version.');
  }
}
