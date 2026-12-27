// Entry: pick a quality tier, boot the scene, or fall back to the plain list.
import { Cache, Color, DefaultLoadingManager, Plane, Raycaster, Vector2, Vector3 } from 'three';
// Keep fetched files: a quality change rebuilds the world without downloading the
// models again (it re-fetched the 700 KB cherry kit), and repeated textures load once.
Cache.enabled = true;
import { loadPortfolio } from './data/source.js';

// { owner, projects }: filled by loadPortfolio() before the garden boots.
let projects = { owner: null, projects: [] };
let loadError = null;
import './style.css';
import { createRenderer } from './core/renderer.js';
import { createLoop } from './core/loop.js';
import { quality, pickInitialTier, setTier, onTierChange, refineTier, watchFps, reflectionSwitch, budgetScale } from './core/quality.js';
import { createReflection } from './world/reflection.js';
import { applyStartFraming, framing } from './core/framing.js';
import { getBrightness, setBrightness, onBrightnessChange, BRIGHTNESS_STEPS } from './core/brightness.js';
import { createSky, skyUniforms, mirrorAnchor } from './world/sky.js';
import { createWater } from './world/water.js';
import { createShore } from './world/shore.js';
import { createLighting } from './world/lighting.js';
import { createRidges } from './world/ridges.js';
import { BOAT_PROTO, LOOK_BLENDER } from './core/look.js';
import { createBoatJourney } from './player/boatJourney.js';
import { createStar, HOVER_HEIGHT } from './player/star.js';
import { playIntro } from './player/intro.js';
import { createLookControls } from './player/lookControls.js';
import { createMovement } from './player/movement.js';
import { createFollowCam, BEHIND, ABOVE, LOOK_AHEAD, LOOK_UP } from './player/followCam.js';
import { SPAWN } from './world/pond.js';
import { createLanterns } from './world/lanterns.js';
import { openCard, openFinaleCard, openAboutCard, openContactCard, isCardOpen, closeCard } from './ui/cards.js';
import { createShrine } from './world/shrine.js';
import { createPier } from './world/pier.js';
import { createHud } from './ui/hud.js';
import { createChimes } from './audio/chimes.js';
import { createFireflies, firefliesFade } from './world/fireflies.js';
import { playOpeningShow } from './ui/openingShow.js';
import { playAwakening } from './ui/awakening.js';
import { playStarfall } from './ui/starfall.js';
import { playGardenIntro } from './ui/gardenIntro.js';
import { createCelestialSignal } from './world/celestialSignal.js';
import { createHeroLotus } from './world/heroLotus.js';
import { createStarfallFx } from './world/starfallFx.js';
import { createLotus } from './world/lotus.js';
import { createGarden } from './world/garden.js';
import { createGardenLife } from './world/gardenLife.js';
import { createAtmosphere } from './world/atmosphere.js';
import { spawnRipple } from './world/water.js';
import { createConstellation } from './world/sky.js';
import { reducedMotion } from './core/quality.js';
import { showListView } from './ui/listView.js';
import { el } from './ui/dom.js';
import { createLoader } from './ui/loader.js';

// ?perf=1: time each boot stage (console + window.__perf), to find slow starts.
const PERF = new URLSearchParams(location.search).has('perf');
// ?intro=classic: the earlier opening (the star falls into the lake) instead of the Awakening.
// The opening: the Starfall Awakening (default); ?intro=lotus = the lotus version,
// ?intro=classic = the original dolly (both kept for comparison).
const INTRO = new URLSearchParams(location.search).get('intro') || 'between'; // between | starfall | lotus | classic
const CLASSIC_INTRO = INTRO === 'classic';
// A returning visitor sees the opening hurried (~2.5 s; one tap ends it); Replay
// asks for the full one on the next load. Only these two flags are stored.
const store = (fn) => { try { return fn(); } catch { return null; } };
const REPLAYING = store(() => sessionStorage.getItem('sg-replay')) === '1';
store(() => sessionStorage.removeItem('sg-replay'));
const RETURNING = !REPLAYING && !new URLSearchParams(location.search).has('intro') && store(() => localStorage.getItem('sg-intro-seen')) === '1';
const perfLog = [];
if (PERF) window.__perfLog = perfLog;
let perfT = performance.now();
function perf(label) {
  if (!PERF) return;
  const n = performance.now();
  perfLog.push(`${label} +${Math.round(n - perfT)}ms (t=${Math.round(n)})`);
  console.info('[perf]', perfLog[perfLog.length - 1]);
  perfT = n;
}
if (PERF) window.__perf = perfLog;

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
  document.getElementById('loader')?.remove();
  app.replaceChildren();
  ui.replaceChildren();
  showListView(ui, projects, { notice: [notice, loadError].filter(Boolean).join(' ') });
}

function boot() {
  setTier(pickInitialTier());
  if (!quality.forcedScale) quality.scale = budgetScale(quality.settings); // fit the tier's pixel budget
  if (PERF) console.info(`[quality] start ${quality.tier}, scale ${quality.scale.toFixed(2)}${quality.device?.gpu ? ' · ' + quality.device.gpu : ''}`);

  perf('boot start');
  const ctx = createRenderer(app, quality.settings, { antialias: quality.tier !== 'low' });
  perf('renderer');

  // Start view (used by the intro); after it, the follow cam owns the camera.
  // Same offsets as the follow cam, around the spawn (star at (0, hover, 6)).
  const camBase = new Vector3(SPAWN.x, HOVER_HEIGHT + ABOVE, SPAWN.z + BEHIND);
  const look = new Vector3(SPAWN.x, HOVER_HEIGHT + LOOK_UP, SPAWN.z - LOOK_AHEAD);
  // Sky reflections (moon column, stars, NAJMA) are laid out on the pond as seen
  // from the start view, then stay put in world space (sky.js mirrorOnWater).
  mirrorAnchor.value.copy(camBase);
  let follow = null;
  let intro = null; // the opening being played (declared before the resize hook uses it)
  ctx.onResize((w, h) => {
    if (follow?.active) return;
    // While an opening plays it places the camera itself every frame: only the lens
    // follows the new shape (a render-scale change mid-opening must not jump the shot).
    if (intro?.playing) { ctx.camera.fov = framing(w / h).fov; ctx.camera.updateProjectionMatrix(); return; }
    applyStartFraming(ctx.camera, w / h, camBase, look);
  });

  // Prevent double-tap zoom / long-press menus / pull-to-refresh on the canvas.
  ctx.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Drawing starts once the essential shaders are compiled (renderer.warmup, in
  // slices): drawing first made the very first frame compile everything at once,
  // which froze the tab for many seconds in Firefox. Models that arrive later are
  // warmed the same way before the first frame that shows them (watchingModels).
  let drawing = false;
  let loader = null;
  let watchingModels = true;
  let rewarming = false;
  const loop = createLoop((dt) => {
    if (!drawing) return;
    if (watchingModels && !rewarming && ctx.hasUnwarmed()) {
      rewarming = true; // the last frame stays on screen meanwhile
      ctx.warmup().finally(() => { rewarming = false; });
    }
    if (rewarming) return;
    ctx.render(dt);
  });
  const lighting = createLighting(ctx.scene);
  // ?look=blender: three layered distant ridges and low mist (Blender garden_v5).
  if (LOOK_BLENDER) {
    const ridges = createRidges(ctx.scene);
    loop.add((dt, t) => ridges.update(t)); // the fog between the ranges drifts
    document.documentElement.classList.add('look-blender');
  }

  let viewW = innerWidth;
  let viewH = innerHeight;
  let world = null;
  function buildWorld() {
    if (world) world.dispose();
    const sky = createSky(ctx.scene, quality.settings, ctx);
    // Planar reflection: only with ?reflect=1, and only on tiers that allow it.
    const reflection = reflectionSwitch && quality.settings.reflect > 0
      ? createReflection(ctx.renderer, ctx.scene, ctx.camera, quality.settings.reflect) : null;
    if (reflection) reflection.setSize(viewW, viewH);
    perf('sky');
    const water = createWater(ctx.scene, quality.settings, reflection);
    perf('water');
    const shore = createShore(ctx.scene, quality.settings);
    perf('shore');
    const fireflies = createFireflies(ctx.scene, quality.settings, ctx.renderer);
    const lotus = createLotus(ctx.scene, quality.settings);
    // Cherry trees, drifting petals and mist (final polish).
    const life = createGardenLife(ctx.scene, quality.settings, ctx.renderer);
    // Visible mist: pond layers, lake banks, puffs (the mountain fog is in ridges.js).
    const atmo = createAtmosphere(ctx.scene, quality.settings);
    perf('fireflies+lotus+life');
    const off = loop.add((dt, t) => { sky.update(dt, t); water.update(dt, t); fireflies.update(dt, t); lotus.update(dt, t); life.update(dt, t); atmo.update(dt, t); });
    world = {
      reflection,
      gust: (v) => life.gust(v),
      mistGlow: (f) => atmo.glow(f),
      dispose() { off(); sky.dispose(); water.dispose(); shore.dispose(); fireflies.dispose(); lotus.dispose(); life.dispose(); atmo.dispose(); reflection?.dispose(); },
    };
  }
  buildWorld();

  // The star outlives tier changes (its state matters); it only resizes its trail.
  const star = createStar(ctx.scene, quality.settings);
  // The Awakening's lotus (it stays as a foreground bloom) and its effects; like
  // the star they outlive tier changes.
  const heroLotus = createHeroLotus(ctx.scene, { scale: 1.25 });
  const fx = createStarfallFx(ctx.scene, ctx);
  loop.add((dt) => { heroLotus.update(dt); fx.tick(dt); });
  // --- lanterns + project cards ---
  const lanterns = createLanterns(ctx.scene, projects.projects, { settings: quality.settings });
  perf('star+lanterns');
  // Focus returns here when a card closes; not a Tab stop (steering keys work
  // anywhere), so the first Tab lands on "Skip the game".
  ctx.canvas.tabIndex = -1;
  ctx.canvas.setAttribute('aria-label',
    'Lantern garden. Use WASD or arrow keys, or tap the water, to glide. Press Enter near a lit lantern, the shrine or the pier to open it. The Jump to menu reaches everything directly.');

  let hudUi = null;
  let awSound = null; // the opening screen's sound switch (built with the HUD)
  let devNoCards = false;
  let jumpingToLantern = false; // the last Jump-to went to a lantern (see the zone loop)
  let journey = null;           // boat journey prototype (?boat=1)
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
  const pier = createPier(ctx.scene);
  // Lantern supports, zigzag bridge, pavilion, stone lanterns (Blender garden kit).
  const garden = createGarden(ctx.scene, lanterns.list, quality.settings);
  garden.ready.then((ok) => { if (ok) shrine.usePavilion(); });
  perf('shrine+pier+garden');
  // The opening (index.html #loader): title + choices over the garden. Its static
  // text is there for an instant first paint; the data is the truth.
  const loaderEl = document.getElementById('loader');
  if (loaderEl) firefliesFade.value = 0; // they arrive with the opening sequence
  if (loaderEl) {
    const role = String(projects.owner.tagline || '').split('·')[0].trim();
    loaderEl.querySelector('.loader-kicker').textContent = [projects.owner.name, role || 'Portfolio'].join(' · ');
  }
  loader = createLoader(loaderEl, {
    // Recovery: the plain list, if the garden is slow to appear.
    onList() { location.href = `${import.meta.env.BASE_URL}website/`; },
  });
  let markReady;
  const gardenReady = new Promise((r) => { markReady = r; });
  // The opening (the Awakening) has reached its title: the ways in appear.
  let markOpened;
  const openingDone = new Promise((r) => { markOpened = r; });
  // The garden is drawn as soon as its essential shaders are compiled; models keep
  // arriving after that (see watchingModels) and never hold the choices back.
  let shown = false;
  let signal = null; // the opening's celestial signal (world/celestialSignal.js)
  function showGarden() {
    if (shown) return;
    shown = true;
    perf('first draw');
    drawing = true;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      perf(`scene visible, programs ${ctx.renderer.info.programs?.length}`);
      loader?.sceneVisible();
      markReady();
      if (loader && !CLASSIC_INTRO) {
        // The Awakening: the lotus, the star, the meteor, NAJMA, the lanterns.
        const play = INTRO === 'lotus' ? playAwakening : INTRO === 'starfall' ? playStarfall : playGardenIntro;
        // ?meteor=0: the quieter celestial signal (the default meteor uses fx)
        if (play === playGardenIntro && !signal && new URLSearchParams(location.search).get('meteor') === '0') signal = createCelestialSignal(ctx.scene);
        intro = play({
          root: loaderEl, loop, camera: ctx.camera, star, look, lotus: heroLotus, fx, signal, garden, lanterns, constellation, journey,
          fireflies: firefliesFade, setReveal, gust: (v) => world?.gust?.(v), pixelRatio: () => ctx.renderer.getPixelRatio(),
          isDrawing: () => drawing && !rewarming,
          flare: (f, dir) => lighting.flare(f, dir), hurried: RETURNING,
          lakeGlow: (f) => { lighting.wake(f); world?.mistGlow?.(f); },
          sfx: chimes, extra: [awSound], websiteHref: `${import.meta.env.BASE_URL}website/`,
          onReveal() { loader?.ready(); markOpened(); store(() => localStorage.setItem('sg-intro-seen', '1')); },
          onDone: afterIntro,
        });
        if (PERF) { window.__aw = intro; window.__fx = fx; }
      } else {
        loader?.ready();
        markOpened();
        startIntro(); // ?intro=classic: the star falls into the lake as the garden appears
        // ...while fireflies, the lanterns, NAJMA and the boat come to life.
        if (loader) playOpeningShow({ root: loaderEl, loop, lanterns, constellation, journey, fireflies: firefliesFade });
      }
      // The fps probe only counts frames that are really drawn.
      refineTier(loop, { active: () => drawing && !rewarming })
        .then(() => watchFps(loop, { active: () => drawing && !rewarming }));
    }));
  }
  // Stop watching for new models a few seconds after the last one arrived (their
  // parse and set-up run after the download), or after 45 s in any case.
  const prevModelsDone = DefaultLoadingManager.onLoad;
  DefaultLoadingManager.onLoad = () => {
    prevModelsDone?.();
    perf('all models loaded');
    setTimeout(() => {
      if (!watchingModels) return;
      watchingModels = false;
      // Hidden things (sparks, constellation, boat wake...) compile in idle moments,
      // before anyone needs them.
      ctx.warmup(null, { idle: true });
    }, 4000);
  };
  setTimeout(() => { if (watchingModels) { watchingModels = false; ctx.warmup(null, { idle: true }); } }, 45000);
  // The reveal: the text slides away, the shade fades, the camera eases in.
  function revealGarden() {
    loader?.reveal();
    follow.rampIn();
  }
  openingDone.then(() => { if (!journey) revealGarden(); });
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
    viewYaw: () => follow?.lookYaw ?? 0, // keys follow the look-around view
    // Lit lantern: reopen its card. Unlit: glide to it (it ignites on arrival).
    interceptTap(ray) {
      if (journey?.tapBoat(ray)) return true; // the boat: board it and sail on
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
  if (loader) follow.holdWide(); // wide and pulled back behind the loading screen
  // Look around in free exploration (right-drag, Q / E, two-finger drag).
  const lookCtl = createLookControls({
    canvas: ctx.canvas, follow,
    enabled: () => follow.active && star.controlEnabled && !journey?.sailing && !isCardOpen(),
  });
  loop.add((dt) => lookCtl.update(dt));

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
    hudUi?.setLit(lanterns.list.map((x) => x.lit));
    chimes.chime(lanterns.list.indexOf(l));
    spawnRipple(l.x, l.z, 1);
    star.pulse(0.5);
    // Let the ignition and spark play for a moment, then show the card.
    // While sailing, the journey presents the lantern in its own (non-modal) panel.
    if (!journey?.sailing) setTimeout(() => showCard(project), reducedMotion ? 250 : 900);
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
    hudUi?.setLit([]);
    follow.setTilt(0);
    movement.glideTo(SPAWN.x, SPAWN.z, { instant: true });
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
    journey?.update(dt); // first: while sailing it owns the star's position
    movement.update(dt);
    lanterns.update(dt, t, star, ctx.renderer);
    star.update(dt, t, ctx.renderer);
    follow.update(dt);
    constellation.update(dt, t);
    shrine.update(dt, t);
    pier.update(dt, t);
    // The finale waits for the last project card to be closed and the lines to finish.
    if (finaleState === 'pending' && !isCardOpen() && constellation.complete && !journey?.sailing) startFinale(); // after the boat journey

    // Zones open by themselves on the first approach only (then: tap / Enter / menu).
    const free = star.controlEnabled && !isCardOpen();
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      const inside = Math.hypot(star.position.x - z.obj.position.x, star.position.z - z.obj.position.z) < z.obj.radius;
      // Not while Jump-to is carrying the star to a lantern: the pavilion lantern
      // sits behind the About zone, which would otherwise stop the trip short.
      const jumping = jumpingToLantern && movement.gliding;
      if (free && inside && !z.inside && !z.visited && !jumping) openZone(z);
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
  // After the camera has moved this frame: render the planar reflection (if on).
  loop.add(() => world?.reflection?.update());
  ctx.onResize((w, h) => { viewW = w; viewH = h; world?.reflection?.setSize(w, h); });

  onTierChange((settings) => {
    ctx.applyQuality(settings);
    buildWorld();
    star.applyQuality(settings);
    // New shaders: compile them in slices while the last frame stays on screen.
    if (drawing) {
      drawing = false;
      ctx.warmup().finally(() => { drawing = true; });
    }
  });

  const SKY_GAIN = skyUniforms.uGain.value; // calibrated base (sky.js)
  // The Awakening starts dim and brightens as the camera pulls back (0..1).
  let reveal = 1;
  function setReveal(f) { reveal = f; ctx.renderer.toneMappingExposure = getBrightness().exposure * (0.5 + 0.5 * f); }
  function applyBrightness(b) {
    ctx.renderer.toneMappingExposure = b.exposure * (0.5 + 0.5 * reveal);
    skyUniforms.uLift.value = b.lift;
    skyUniforms.uGain.value = SKY_GAIN * b.gain;
  }
  applyBrightness(getBrightness());

  // --- HTML overlay ---
  const hud = el('div', 'hud');
  const firstName = projects.owner.name.split(' ')[0].toUpperCase();
  const title = el('div', 'title glass');
  title.append(el('h1', '', `✦ ${firstName}`), el('p', '', projects.owner.tagline));

  // The one non-3D way in: the conventional website (the plain list is kept only as
  // the automatic fallback when WebGL fails or the context is lost).
  const skip = el('a', 'btn skip');
  skip.href = `${import.meta.env.BASE_URL}website/`;
  skip.setAttribute('aria-label', 'Open the portfolio website (no 3D)');
  skip.append(el('span', 'label-long', 'Website — no 3D'), el('span', 'label-short', 'Website'));

  // Brightness: a bare sun icon; tapping it shows the three steps beside it.
  const brightWrap = el('div', 'bright-wrap');
  const bright = el('button', 'btn bare brightness');
  bright.type = 'button';
  bright.setAttribute('aria-expanded', 'false');
  bright.setAttribute('aria-controls', 'bright-menu');
  const sun = el('span', 'icon sun-icon', '☀');
  sun.setAttribute('aria-hidden', 'true');
  bright.append(sun);
  const brightMenu = el('div', 'bright-menu');
  brightMenu.id = 'bright-menu';
  brightMenu.setAttribute('role', 'group');
  brightMenu.setAttribute('aria-label', 'Brightness');
  brightMenu.hidden = true;
  const stepBtns = BRIGHTNESS_STEPS.map((st) => {
    const b = el('button', 'btn bare bright-step', st.label);
    b.type = 'button';
    b.addEventListener('click', () => { setBrightness(st.id); closeBright(true); });
    brightMenu.append(b);
    return b;
  });
  brightWrap.append(bright, brightMenu);
  function closeBright(refocus = false) {
    if (brightMenu.hidden) return;
    brightMenu.hidden = true;
    bright.setAttribute('aria-expanded', 'false');
    if (refocus) bright.focus();
  }
  bright.addEventListener('click', () => {
    const open = brightMenu.hidden;
    brightMenu.hidden = !open;
    bright.setAttribute('aria-expanded', String(open));
  });
  brightWrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeBright(true); } });
  addEventListener('pointerdown', (e) => { if (!brightWrap.contains(e.target)) closeBright(); });
  function renderBrightness(b) {
    bright.setAttribute('aria-label', `Brightness: ${b.label}. Press to change.`);
    bright.title = `Brightness: ${b.label}`;
    bright.dataset.level = b.id;
    stepBtns.forEach((x, i) => x.setAttribute('aria-pressed', String(BRIGHTNESS_STEPS[i].id === b.id)));
  }
  renderBrightness(getBrightness());
  onBrightnessChange((b) => { applyBrightness(b); renderBrightness(b); });

  // Sound: off by default, one toggle, remembered only for this visit.
  const sound = el('button', 'btn bare sound');
  sound.type = 'button';
  const note = el('span', 'icon music-icon', '♫');
  note.setAttribute('aria-hidden', 'true');
  sound.append(note);
  // The same switch on the opening screen (the Awakening has its own sounds).
  awSound = el('button', 'aw-sound');
  awSound.type = 'button';
  function renderSound() {
    sound.classList.toggle('is-muted', !chimes.enabled);
    sound.setAttribute('aria-pressed', String(chimes.enabled));
    sound.setAttribute('aria-label', chimes.enabled ? 'Sound on (press to mute)' : 'Sound off (press to play)');
    sound.title = chimes.enabled ? 'Sound on' : 'Sound off';
    awSound.textContent = chimes.enabled ? '♫ Sound on' : '♫ Sound off';
    awSound.setAttribute('aria-pressed', String(chimes.enabled));
    awSound.setAttribute('aria-label', chimes.enabled ? 'Sound on (press to mute)' : 'Sound off (press to play the garden’s sounds)');
  }
  renderSound();
  async function toggleSound(e) {
    e?.stopPropagation();
    await chimes.setEnabled(!chimes.enabled); // creates/unlocks audio inside the tap (iOS)
    renderSound();
  }
  sound.addEventListener('click', toggleSound);
  awSound.addEventListener('click', toggleSound);
  // Livelier water while the star / boat moves.
  const lastStar = new Vector3().copy(star.position);
  loop.add((dt) => {
    if (!chimes.enabled || dt <= 0) return;
    const v = lastStar.distanceTo(star.position) / dt;
    lastStar.copy(star.position);
    chimes.setMotion(Math.min(1, v / 6));
  });

  // Replay the opening (a fresh start of the garden).
  const replayBtn = el('button', 'btn bare replay');
  replayBtn.type = 'button';
  replayBtn.setAttribute('aria-label', 'Replay the intro');
  replayBtn.title = 'Replay the intro';
  const replayIcon = el('span', 'icon replay-icon', '↺');
  replayIcon.setAttribute('aria-hidden', 'true');
  replayBtn.append(replayIcon);
  replayBtn.addEventListener('click', () => { store(() => sessionStorage.setItem('sg-replay', '1')); location.reload(); });

  const topLeft = el('div', 'top-left');
  topLeft.append(brightWrap, sound, replayBtn);
  const vignette = el('div', 'vignette');
  vignette.setAttribute('aria-hidden', 'true');
  ui.prepend(vignette);
  hud.append(skip, topLeft, title); // DOM order = Tab order: Skip first
  ui.append(hud);

  // Jump to: shrine, every project (in projects.json order), pier.
  const jumpTarget = new Vector3();
  const destinations = [
    { kind: 'About', label: 'The Moon Pavilion', zone: zones[0] },
    ...lanterns.list.map((l) => ({ kind: 'Project', label: l.project.title, lantern: l, color: l.project.color || 'gold' })),
    { kind: 'Contact', label: 'Wishing Pier', zone: zones[1] },
  ];
  hudUi = createHud(hud, {
    destinations,
    onJump(d) {
      intro?.skip(); // works even before the intro has finished
      journey?.closeOpening(); // a choice was made: the title moment steps aside
      // While sailing, Jump to sails the boat to that stop (the journey keeps going).
      if (journey?.sailing) {
        closeCard();
        if (d.lantern) journey.goToLantern(lanterns.list.indexOf(d.lantern));
        else journey.goToZone(d.zone === zones[0] ? 'about' : 'contact');
        return;
      }
      closeCard();
      let arrive;
      if (d.lantern) {
        const l = d.lantern;
        // Stop just short of the lantern, on the camera side (the camera faces -z),
        // so it floats right ahead in the frame.
        jumpTarget.set(l.x, 0, l.z + 2.2 * l.scale);
        jumpingToLantern = true;
        arrive = () => { if (l.lit) showCard(l.project); }; // unlit ones ignite on arrival
      } else {
        jumpingToLantern = false;
        jumpTarget.copy(d.zone.obj.position);
        arrive = () => openZone(d.zone);
      }
      // Reduced motion: jump instantly (no auto-travel animation).
      movement.glideTo(jumpTarget.x, jumpTarget.z, { instant: reducedMotion, fast: true, arrive });
      ctx.canvas.focus({ preventScroll: true });
    },
  });
  hudUi.setProgress(0, total);
  topLeft.append(hudUi.helpButton); // "?" reopens the how-to-explore card

  // Boat journey prototype: optional, never on unless ?boat=1.
  if (BOAT_PROTO) {
    const pickRay = new Raycaster();
    const pickNdc = new Vector2();
    const waterPlane = new Plane(new Vector3(0, 1, 0), 0);
    const roamHit = new Vector3();
    const owner = projects.owner;
    journey = createBoatJourney({
      scene: ctx.scene, canvas: ctx.canvas, camera: ctx.camera, star, follow, uiRoot: hud, isCardOpen,
      lanternCount: lanterns.list.length,
      // What each stop's panel says (all from projects.json).
      describeStop(st) {
        const bio = (owner.bio || []).filter((t) => t && !/^TODO/i.test(t));
        if (st.lantern !== undefined) {
          const p = lanterns.list[st.lantern]?.project;
          if (!p) return { kicker: 'Lantern', title: 'Lantern' };
          const links = [];
          if (p.links?.demo) links.push({ label: 'Live demo', href: p.links.demo });
          if (p.links?.repo) links.push({ label: 'Code', href: p.links.repo });
          return {
            kicker: p.category || 'Project', title: p.title, text: p.tagline, desc: p.description, note: p.note,
            image: p.image, className: `glass-${p.color || 'gold'}`,
            chips: (p.tech || []).filter((t) => t && t !== 'TODO').slice(0, 5), links,
            detailsLabel: 'Details', onDetails: () => showCard(p),
          };
        }
        if (st.zone === 'about') {
          const links = [];
          if (owner.github) links.push({ label: 'GitHub', href: owner.github });
          if (owner.linkedin) links.push({ label: 'LinkedIn', href: owner.linkedin });
          if (owner.resume) links.push({ label: 'Résumé', href: owner.resume });
          return {
            kicker: 'About · the Moon Pavilion', title: owner.name, text: owner.tagline, desc: bio[0] || owner.nameMeaning,
            links, detailsLabel: 'About me', onDetails: () => { zones[0].visited = true; showDialog((o) => openAboutCard(owner, o)); },
          };
        }
        const links = [];
        if (owner.email) links.push({ label: 'Email me', href: `mailto:${owner.email}` });
        if (owner.github) links.push({ label: 'GitHub', href: owner.github });
        if (owner.linkedin) links.push({ label: 'LinkedIn', href: owner.linkedin });
        return {
          kicker: 'Contact · the Wishing Pier', title: 'Make a wish: say hello', text: owner.email || '',
          desc: 'Thank you for sailing through the garden.', links,
          detailsLabel: 'Send a wish', onDetails: () => openZone(zones[1]),
        };
      },
      // The boat glides into a stop: light its lantern (sparks fly to NAJMA).
      onArrive(st) {
        chimes.arrive();
        if (st.lantern !== undefined) {
          const l = lanterns.list[st.lantern];
          if (l && !l.lit) lanterns.igniteIndex(st.lantern);
        } else {
          (st.zone === 'about' ? zones[0] : zones[1]).visited = true;
        }
      },
      pickLantern(x, y) {
        const r = ctx.canvas.getBoundingClientRect();
        pickNdc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
        pickRay.setFromCamera(pickNdc, ctx.camera);
        const l = lanterns.pick(pickRay.ray);
        return l ? lanterns.list.indexOf(l) : -1;
      },
      // Tap on open water while sailing: off the boat, and glide to where they tapped.
      onRoam(x, y) {
        const r = ctx.canvas.getBoundingClientRect();
        pickNdc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
        pickRay.setFromCamera(pickNdc, ctx.camera);
        if (pickRay.ray.intersectPlane(waterPlane, roamHit)) { movement.glideTo(roamHit.x, roamHit.z); spawnRipple(roamHit.x, roamHit.z, 0.5); }
        hudUi?.showHint();
      },
      onBoard() { intro?.skip(); hudUi?.hideHint(); hudUi?.closeMenu(); follow.resetLook(); }, // the boat takes the camera at once
      opening: loaderEl ? {
        element: loaderEl,
        actions: loaderEl.querySelector('.loader-actions'),
        whenReady: openingDone,
        onClose: revealGarden,
        onExplore: () => { intro?.skip(); hudUi?.showHint(); },
      } : null,
    });
    if (import.meta.env.DEV || PERF) { window.__journey = journey; window.__camera = ctx.camera; window.__star = star; window.__movement = movement; window.__constellation = constellation; } // test hooks (dev, or ?perf=1)
  }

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

  perf('boot end');
  if (PERF) window.__ctx = ctx;
  if (PERF) {
    let n = 0, prev = 0;
    loop.add(() => {
      const now = performance.now(), gap = prev ? now - prev : 0; prev = now;
      if (n < 6 || (gap > 250 && n < 60)) { n++; perf(`frame gap ${Math.round(gap)}ms, programs ${ctx.renderer.info.programs?.length}`); }
    });
  }
  loop.start();
  // Stage 1: compile what the first frame needs (sky, water, shore, the lanterns'
  // procedural stand-ins...), in slices, then draw. Never wait long: after 8 s a
  // recovery line offers the list; after 12 s the garden is drawn regardless.
  Promise.race([
    ctx.warmup((i, n) => loader?.compileProgress(i, n), { visibleOnly: true }),
    new Promise((r) => setTimeout(r, 12000)),
  ]).then(showGarden);
  setTimeout(() => loader?.recover(), 8000);

  function startIntro() {
  if (intro) return;
  intro = playIntro({
    star, camera: ctx.camera, loop, uiRoot: ui, look, veil: !loader,
    lookStart: new Vector3(0, 22, -40),
    onDone: afterIntro,
  });
  }
  function afterIntro() {
    {
      follow.start(look);
      // The star takes keys / taps from here (only intro.js, the classic opening,
      // used to switch this on: after the other openings the star did not move
      // until a card had been opened and closed).
      if (!journey?.sailing) star.controlEnabled = true;
      if (!journey?.opening) hudUi.showHint(); // the opening offers the way in first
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
      // Dev-only: ?lit=all shows every lantern lit (visual comparison; no sparks).
      if (import.meta.env.DEV && new URLSearchParams(location.search).get('lit') === 'all') {
        lanterns.list.forEach((_, i) => lanterns.devLight(i));
      }
      const jp = import.meta.env.DEV && new URLSearchParams(location.search).get('jump');
      if (jp) hudUi.jumpTo(Number(jp));
    }
  }

  // Dev-only: ?clean hides the overlay (used to render the social preview image).
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('clean')) ui.style.display = 'none';

  if (import.meta.env.DEV) {
    import('./core/devStats.js').then((m) => m.attachDevStats(ui, loop, ctx.renderer, ctx));
  }
}

loadPortfolio().then((data) => {
  projects = { owner: data.owner, projects: data.projects };
  loadError = data.error;
  if (!webglAvailable()) {
    showFallback('Your browser can’t show the 3D garden, so here is the plain version.');
    return;
  }
  try {
    boot();
  } catch (err) {
    console.error(err);
    showFallback('The 3D garden couldn’t start, so here is the plain version.');
  }
});
