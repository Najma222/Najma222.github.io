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
import { createMovement } from './player/movement.js';
import { createFollowCam } from './player/followCam.js';
import { createLanterns } from './world/lanterns.js';
import { openCard, openFinaleCard, isCardOpen, closeCard } from './ui/cards.js';
import { createConstellation } from './world/sky.js';
import { reducedMotion } from './core/quality.js';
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

  // Start view (used by the intro); after it, the follow cam owns the camera.
  const camBase = new Vector3(0, 2.6, 14);
  const look = new Vector3(0, 5, -40);
  let follow = null;
  ctx.onResize((w, h) => {
    if (!follow?.active) applyStartFraming(ctx.camera, w / h, camBase, look);
  });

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
  // --- lanterns + project cards ---
  const lanterns = createLanterns(ctx.scene, projects.projects, { settings: quality.settings });
  ctx.canvas.tabIndex = 0; // focus returns here when a card closes
  ctx.canvas.setAttribute('aria-label',
    'Lantern garden. Use WASD or arrow keys, or tap the water, to glide. Press Enter near a lit lantern to reopen it.');

  let devNoCards = false;
  function showCard(project) {
    if (isCardOpen() || devNoCards) return;
    star.controlEnabled = false;
    movement.stop();
    openCard(project, {
      returnFocus: ctx.canvas,
      onClose() { star.controlEnabled = true; },
    });
  }
  lanterns.onIgnite((project) => {
    // Let the ignition and spark play for a moment, then show the card.
    setTimeout(() => showCard(project), reducedMotion ? 250 : 900);
  });

  const movement = createMovement({
    star, camera: ctx.camera, canvas: ctx.canvas,
    // Lit lantern: reopen its card. Unlit: glide to it (it ignites on arrival).
    interceptTap(ray) {
      const l = lanterns.pick(ray);
      if (!l) return false;
      if (l.lit) showCard(l.project);
      else movement.glideTo(l.x, l.z);
      return true;
    },
  });
  follow = createFollowCam(ctx.camera, star);

  // Enter near a lit lantern reopens it (never automatically: no nagging).
  addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || isCardOpen() || !star.controlEnabled) return;
    if (e.target !== document.body && e.target !== ctx.canvas) return; // buttons keep Enter
    const l = lanterns.nearestLit(star.position.x, star.position.z);
    if (l) { e.preventDefault(); showCard(l.project); }
  });

  // --- constellation: each spark becomes the next star of NAJMA ---
  const constellation = createConstellation(ctx.scene, projects.projects.length, ctx);
  let sparksLaunched = 0;
  lanterns.setSparkTarget((l, out) => constellation.targetFor(sparksLaunched++, out));
  let finaleState = 'waiting'; // waiting -> pending -> playing -> done
  lanterns.onSparkArrive(() => {
    constellation.lightNext();
    if (lanterns.litCount === lanterns.list.length) finaleState = 'pending';
  });

  function replay() {
    closeCard();
    lanterns.reset();
    constellation.reset();
    sparksLaunched = 0;
    finaleState = 'waiting';
    follow.setTilt(0);
    movement.glideTo(0, 6, { instant: true });
    star.controlEnabled = true;
    ctx.canvas.focus({ preventScroll: true });
  }

  function startFinale() {
    finaleState = 'playing';
    star.controlEnabled = false;
    movement.stop();
    follow.setTilt(1);
    constellation.setFinale(true);
    setTimeout(() => {
      openFinaleCard(projects.owner, {
        returnFocus: ctx.canvas,
        onReplay: replay,
        onClose() {
          if (finaleState !== 'playing') return; // replay already reset things
          finaleState = 'done';
          follow.setTilt(0);
          star.controlEnabled = true;
        },
      });
    }, reducedMotion ? 300 : 2600);
  }

  // Order matters: move, ignite, draw the star (trail), then the camera follows.
  loop.add((dt, t) => {
    movement.update(dt);
    lanterns.update(dt, t, star, ctx.renderer);
    star.update(dt, t, ctx.renderer);
    follow.update(dt);
    constellation.update(dt, t);
    // The finale waits for the last project card to be closed and the lines to finish.
    if (finaleState === 'pending' && !isCardOpen() && constellation.complete) startFinale();
  });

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
    movement.stop(); // no keys stuck "down" while the list is open
    hud.hidden = true;
    list = showListView(ui, projects, opts);
  }
  function closeList() {
    list.close();
    list = null;
    movement.stop();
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
    onDone() {
      follow.start(look);
      // Dev-only test hook: ?glide=x,z sends the star somewhere after the intro.
      const g = import.meta.env.DEV && new URLSearchParams(location.search).get('glide');
      if (g) { const [x, z] = g.split(',').map(Number); movement.glideTo(x, z); }
      // Dev-only: ?ignite=0 lights lantern 0 straight away (tests cards / sparks).
      const ig = import.meta.env.DEV && new URLSearchParams(location.search).get('ignite');
      if (ig === 'all') {
        devNoCards = true; // straight to the constellation + finale
        lanterns.list.forEach((_, i) => lanterns.igniteIndex(i));
      } else if (ig) lanterns.igniteIndex(Number(ig));
    },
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
