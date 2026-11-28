// Entry: pick a quality tier, boot the scene, or fall back to the plain list.
import projects from './data/projects.json';
import './style.css';
import { createRenderer } from './core/renderer.js';
import { createLoop } from './core/loop.js';
import { quality, pickInitialTier, setTier, onTierChange, refineTier } from './core/quality.js';
import { createSky } from './world/sky.js';
import { createWater } from './world/water.js';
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
  ctx.camera.position.set(0, 2.6, 14);
  ctx.camera.lookAt(0, 5, -40);

  const loop = createLoop(ctx.render);

  let world = null;
  function buildWorld() {
    if (world) world.dispose();
    const sky = createSky(ctx.scene, quality.settings, ctx);
    const water = createWater(ctx.scene, quality.settings);
    const off = loop.add((dt, t) => { sky.update(dt, t); water.update(dt, t); });
    world = { dispose() { off(); sky.dispose(); water.dispose(); } };
  }
  buildWorld();

  onTierChange((settings) => {
    ctx.applyQuality(settings);
    buildWorld();
  });

  // --- HTML overlay ---
  const hud = el('div', 'hud');
  const firstName = projects.owner.name.split(' ')[0].toUpperCase();
  const title = el('div', 'title');
  title.append(el('h1', '', `✦ ${firstName}`), el('p', '', projects.owner.tagline));

  const skip = el('button', 'btn skip', 'Skip the game — view as list');
  skip.type = 'button';
  hud.append(title, skip);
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
    loop.start();
    skip.focus();
  }
  skip.addEventListener('click', () => openList({ onBack: closeList }));

  ctx.canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (list) { list.close(); list = null; }
    openList({ notice: 'The 3D view stopped working on this device, so here is the plain version.' });
  });

  loop.start();
  refineTier(loop);

  if (import.meta.env.DEV) {
    import('./core/devStats.js').then((m) => m.attachDevStats(ui, loop, ctx.renderer));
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
