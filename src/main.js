// Entry: pick a quality tier, boot the scene, or fall back to the plain list.
import { Color, Vector3 } from 'three';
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
import { openCard, openFinaleCard, openAboutCard, openContactCard, isCardOpen, closeCard } from './ui/cards.js';
import { createShrine } from './world/shrine.js';
import { createPier } from './world/pier.js';
import { createHud } from './ui/hud.js';
import { createChimes } from './audio/chimes.js';
import { createFireflies } from './world/fireflies.js';
import { spawnRipple } from './world/water.js';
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
    const fireflies = createFireflies(ctx.scene, quality.settings, ctx.renderer);
    const off = loop.add((dt, t) => { sky.update(dt, t); water.update(dt, t); fireflies.update(dt, t); });
    world = { dispose() { off(); sky.dispose(); water.dispose(); shore.dispose(); fireflies.dispose(); } };
  }
  buildWorld();

  // The star outlives tier changes (its state matters); it only resizes its trail.
  const star = createStar(ctx.scene, quality.settings);
  // --- lanterns + project cards ---
  const lanterns = createLanterns(ctx.scene, projects.projects, { settings: quality.settings });
  // Focus returns here when a card closes; not a Tab stop (steering keys work
  // anywhere), so the first Tab lands on "Skip the game".
  ctx.canvas.tabIndex = -1;
  ctx.canvas.setAttribute('aria-label',
    'Lantern garden. Use WASD or arrow keys, or tap the water, to glide. Press Enter near a lit lantern, the shrine or the pier to open it. The Jump to menu reaches everything directly.');

  let hudUi = null;
  let intro = null;
  let devNoCards = false;
  // Any card pauses steering; closing it gives control back.
  function showDialog(open) {
    if (isCardOpen()) return;
    star.controlEnabled = false;
    movement.stop();
    hudUi?.closeMenu();
    hudUi?.hideHint();
    open({ returnFocus: ctx.canvas, onClose() { star.controlEnabled = true; } });
  }
  function showCard(project) {
    if (devNoCards) return;
    showDialog((o) => openCard(project, o));
  }

  // --- About (shrine) and Contact (pier) zones ---
  const shrine = createShrine(ctx.scene);
  const pier = createPier(ctx.scene, lanterns.list.map((l) => ({ x: l.x, z: l.z })));
  const wishTarget = new Vector3();
  const wishColor = new Color(0xf0b429);
  const zones = [
    { obj: shrine, open: () => showDialog((o) => openAboutCard(projects.owner, o)) },
    {
      obj: pier,
      open: () => showDialog((o) => openContactCard(projects.owner, {
        ...o,
        // Purely visual: a wish-lantern rises from the pier lamp. No data collected.
        onSend() {
          wishTarget.set(pier.lampPosition.x, pier.lampPosition.y + 80, pier.lampPosition.z - 40);
          lanterns.launchSpark(pier.lampPosition, wishTarget, wishColor);
        },
      })),
    },
  ];
  for (const z of zones) { z.visited = false; z.inside = false; }
  function openZone(z) { z.visited = true; z.open(); }
  const movement = createMovement({
    star, camera: ctx.camera, canvas: ctx.canvas,
    // Lit lantern: reopen its card. Unlit: glide to it (it ignites on arrival).
    interceptTap(ray) {
      const l = lanterns.pick(ray);
      if (l) {
        if (l.lit) showCard(l.project);
        else movement.glideTo(l.x, l.z);
        return true;
      }
      // Shrine / pier: open if close, otherwise glide there and open on arrival.
      for (const z of zones) {
        if (!ray.intersectsSphere(z.obj.hit)) continue;
        const d = Math.hypot(star.position.x - z.obj.position.x, star.position.z - z.obj.position.z);
        if (d < z.obj.radius * 1.6) openZone(z);
        else movement.glideTo(z.obj.position.x, z.obj.position.z, { arrive: () => openZone(z) });
        return true;
      }
      return false;
    },
  });
  follow = createFollowCam(ctx.camera, star);

  // Enter near a lit lantern reopens it (never automatically: no nagging).
  addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || isCardOpen() || !star.controlEnabled) return;
    if (e.target !== document.body && e.target !== ctx.canvas) return; // buttons keep Enter
    const l = lanterns.nearestLit(star.position.x, star.position.z);
    if (l) { e.preventDefault(); showCard(l.project); return; }
    for (const z of zones) {
      const d = Math.hypot(star.position.x - z.obj.position.x, star.position.z - z.obj.position.z);
      if (d < z.obj.radius * 1.6) { e.preventDefault(); openZone(z); return; }
    }
  });

  // --- constellation: each spark becomes the next star of NAJMA ---
  const constellation = createConstellation(ctx.scene, projects.projects.length, ctx);
  let sparksLaunched = 0;
  lanterns.setSparkTarget((l, out) => constellation.targetFor(sparksLaunched++, out));
  const total = lanterns.list.length;
  const chimes = createChimes(); // silent until the user turns sound on
  lanterns.onIgnite((project, l) => {
    hudUi?.setProgress(lanterns.litCount, total);
    chimes.chime(lanterns.list.indexOf(l));
    spawnRipple(l.x, l.z, 1);
    star.pulse(0.5);
    // Let the ignition and spark play for a moment, then show the card.
    setTimeout(() => showCard(project), reducedMotion ? 250 : 900);
  });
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
    for (const z of zones) { z.visited = false; z.inside = false; }
    hudUi?.setProgress(0, total);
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
    chimes.arpeggio();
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
    shrine.update(dt, t);
    pier.update(dt, t);
    // The finale waits for the last project card to be closed and the lines to finish.
    if (finaleState === 'pending' && !isCardOpen() && constellation.complete) startFinale();

    // Zones open by themselves on the first approach only (then: tap / Enter / menu).
    const free = star.controlEnabled && !isCardOpen();
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      const inside = Math.hypot(star.position.x - z.obj.position.x, star.position.z - z.obj.position.z) < z.obj.radius;
      if (free && inside && !z.inside && !z.visited) openZone(z);
      z.inside = inside;
    }

    // HUD: arrow to the nearest unlit lantern; the hint goes once the star moves.
    if (hudUi) {
      let best = null;
      let bestD = Infinity;
      for (let i = 0; i < lanterns.list.length; i++) {
        const l = lanterns.list[i];
        if (l.lit) continue;
        const dx = l.x - star.position.x, dz = l.z - star.position.z;
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = l; }
      }
      hudUi.updateArrow(ctx.camera, free && best ? best.root.position : null, viewW, viewH);
      if (movement.velocity.lengthSq() > 1) hudUi.hideHint();
    }
  });
  let viewW = innerWidth;
  let viewH = innerHeight;
  ctx.onResize((w, h) => { viewW = w; viewH = h; });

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

  // Sound: off by default, one toggle, remembered only for this visit.
  const sound = el('button', 'btn sound');
  sound.type = 'button';
  const note = el('span', 'icon', '♪');
  note.setAttribute('aria-hidden', 'true');
  const soundValue = el('span', 'label-long');
  sound.append(note, soundValue);
  function renderSound() {
    soundValue.textContent = chimes.enabled ? 'Sound on' : 'Sound off';
    sound.setAttribute('aria-pressed', String(chimes.enabled));
    sound.setAttribute('aria-label', 'Sound');
  }
  renderSound();
  sound.addEventListener('click', async () => {
    await chimes.setEnabled(!chimes.enabled); // creates/unlocks audio inside the tap (iOS)
    renderSound();
  });

  const topLeft = el('div', 'top-left');
  topLeft.append(bright, sound);
  const vignette = el('div', 'vignette');
  vignette.setAttribute('aria-hidden', 'true');
  ui.prepend(vignette);
  hud.append(skip, topLeft, title); // DOM order = Tab order: Skip first
  ui.append(hud);

  // Jump to: shrine, every project (in projects.json order), pier.
  const jumpTarget = new Vector3();
  const destinations = [
    { kind: 'About', label: 'Lotus Shrine', zone: zones[0] },
    ...lanterns.list.map((l) => ({ kind: 'Project', label: l.project.title, lantern: l })),
    { kind: 'Contact', label: 'Wishing Pier', zone: zones[1] },
  ];
  hudUi = createHud(hud, {
    destinations,
    onJump(d) {
      intro?.skip(); // works even before the intro has finished
      closeCard();
      let arrive;
      if (d.lantern) {
        const l = d.lantern;
        // Stop just short of the lantern, on the lake side.
        const r = Math.hypot(l.x, l.z) || 1;
        jumpTarget.set(l.x - (l.x / r) * 1.6, 0, l.z - (l.z / r) * 1.6);
        arrive = () => { if (l.lit) showCard(l.project); }; // unlit ones ignite on arrival
      } else {
        jumpTarget.copy(d.zone.obj.position);
        arrive = () => openZone(d.zone);
      }
      // Reduced motion: jump instantly (no auto-travel animation).
      movement.glideTo(jumpTarget.x, jumpTarget.z, { instant: reducedMotion, fast: true, arrive });
      ctx.canvas.focus({ preventScroll: true });
    },
  });
  hudUi.setProgress(0, total);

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
  intro = playIntro({
    star, camera: ctx.camera, loop, uiRoot: ui, look,
    lookStart: new Vector3(0, 22, -40),
    onDone() {
      follow.start(look);
      hudUi.showHint();
      // Dev-only test hook: ?glide=x,z sends the star somewhere after the intro.
      const g = import.meta.env.DEV && new URLSearchParams(location.search).get('glide');
      if (g) { const [x, z] = g.split(',').map(Number); movement.glideTo(x, z); }
      // Dev-only: ?ignite=0 lights lantern 0 straight away (tests cards / sparks).
      const ig = import.meta.env.DEV && new URLSearchParams(location.search).get('ignite');
      if (ig === 'all') {
        devNoCards = true; // straight to the constellation + finale
        lanterns.list.forEach((_, i) => lanterns.igniteIndex(i));
      } else if (ig) lanterns.igniteIndex(Number(ig));
      // Dev-only: ?jump=N runs Jump-to destination N (0 = shrine, last = pier).
      const jp = import.meta.env.DEV && new URLSearchParams(location.search).get('jump');
      if (jp) hudUi.jumpTo(Number(jp));
    },
  });

  // Dev-only: ?clean hides the overlay (used to render the social preview image).
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('clean')) ui.style.display = 'none';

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
