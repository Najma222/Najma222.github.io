// Entry: pick a quality tier, boot the scene, or fall back to the plain list.
import { Cache, Color, DefaultLoadingManager, Plane, Raycaster, Vector2, Vector3 } from 'three';
// Keep fetched files: a quality change rebuilds the world without downloading the
// models again (it re-fetched the 700 KB cherry kit), and repeated textures load once.
Cache.enabled = true;
import { loadPortfolio, gardenSplit } from './data/source.js';

// { owner, projects }: filled by loadPortfolio() before the garden boots.
let projects = { owner: null, projects: [], garden: [], more: [] }; // garden: lanterns; more: the rest
let loadError = null;
import './style.css';
import { createRenderer } from './core/renderer.js';
import { createLoop } from './core/loop.js';
import { quality, pickInitialTier, setTier, onTierChange, refineTier, watchFps, budgetScale } from './core/quality.js';
import { applyStartFraming, framing } from './core/framing.js';
import { getBrightness, setBrightness, onBrightnessChange, BRIGHTNESS_STEPS } from './core/brightness.js';
import { createSky, skyUniforms, mirrorAnchor } from './world/sky.js';
import { createWater } from './world/water.js';
import { createShore } from './world/shore.js';
import { createLighting } from './world/lighting.js';
import { createRidges } from './world/ridges.js';
import { createBoatJourney } from './player/boatJourney.js';
import { createStar, HOVER_HEIGHT } from './player/star.js';
import { createLookControls } from './player/lookControls.js';
import { createMovement } from './player/movement.js';
import { createFollowCam, BEHIND, ABOVE, LOOK_AHEAD, LOOK_UP } from './player/followCam.js';
import { SPAWN, MAX_GARDEN_LANTERNS, setActiveLanternSlots } from './world/pond.js';
import { VIEW_POINTS } from './world/boatRoute.js';
import { warmNavGraph } from './world/navPath.js';
import { createLanterns } from './world/lanterns.js';
import { openFinaleCard, isCardOpen, closeCard, STATUS_LABEL } from './ui/cards.js';
import { createInfoPanel } from './ui/infoPanel.js';
import { createShrine } from './world/shrine.js';
import { createPier } from './world/pier.js';
import { createHud } from './ui/hud.js';
import { createChimes } from './audio/chimes.js';
import { createFireflies, firefliesFade } from './world/fireflies.js';
import { playGardenIntro } from './ui/gardenIntro.js';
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
import { icon } from './ui/icons.js';
import { createLoader } from './ui/loader.js';
import { createContactCta } from './ui/contactCta.js';

// ?perf=1: time each boot stage (console + window.__perf), to find slow starts.
const PERF = new URLSearchParams(location.search).has('perf');
// The opening: The Garden Between Stars (ui/gardenIntro.js).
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
  // Five layered distant ridges and low mist (Blender garden_v5).
  const ridges = createRidges(ctx.scene);
  loop.add((dt, t) => ridges.update(t)); // the fog between the ranges drifts

  let viewW = innerWidth;
  let viewH = innerHeight;
  let world = null;
  function buildWorld() {
    if (world) world.dispose();
    const sky = createSky(ctx.scene, quality.settings, ctx);
    perf('sky');
    const water = createWater(ctx.scene, quality.settings);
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
      treesReady: life.ready,
      gust: (v) => life.gust(v),
      mistGlow: (f) => atmo.glow(f),
      dispose() { off(); sky.dispose(); water.dispose(); shore.dispose(); fireflies.dispose(); lotus.dispose(); life.dispose(); atmo.dispose(); },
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
  const lanterns = createLanterns(ctx.scene, projects.garden, { settings: quality.settings });
  perf('star+lanterns');
  // Focus returns here when a card closes; not a Tab stop (steering keys work
  // anywhere), so the first Tab lands on "Skip the game".
  ctx.canvas.tabIndex = -1;
  ctx.canvas.setAttribute('aria-label',
    'Lantern garden. Use WASD or arrow keys, or tap the water, to glide. Press Enter near a lit lantern, the shrine or the pier to open it. The Jump to menu reaches everything directly.');

  let hudUi = null;
  let awSound = null; // the opening screen's sound switch (built with the HUD)
  let devNoCards = false;
  // The one selection state for cards: a Jump to trip in progress (its destination)
  // and the card a lantern's ignition will show. A new choice cancels both, so an
  // old timer or a lantern passed on the way can never open a card later.
  let jumpDest = null;          // { lantern } or { zone } while Jump to is carrying the star
  let pendingCard = 0;          // timer: the ignited lantern's card, after its spark
  function cancelPendingCard() { clearTimeout(pendingCard); pendingCard = 0; }
  let journey = null;           // boat journey prototype (?boat=1)
  // Stage 4: projects, About and Contact show in ONE non-modal panel (ui/infoPanel.js,
  // created with the HUD): the star and the boat keep their controls, nothing is
  // dimmed. Only the finale is a centred modal card (cards.js, isCardOpen()).
  let info = null;
  function showPanel(key, data) {
    cancelPendingCard();
    if (!info || finaleState === 'playing') return; // the finale owns the screen
    hudUi?.closeMenu();
    hudUi?.hideHint();
    if (info.key !== key || !info.open) chimes.uiOpen();
    info.show(key, data);
  }
  function showCard(project) {
    if (devNoCards) return;
    showPanel(`project:${project.id}`, projectPanel(project));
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
  function showGarden() {
    if (shown) return;
    shown = true;
    perf('first draw');
    drawing = true; // frames are drawn (and new shaders warmed) behind the veil
    loader?.compiled();
    // The opening starts on the sakura: wait for the trees (at most 8 s more), or it
    // would open on an empty sky and the tree would pop in.
    const treesIn = Promise.race([world?.treesReady ?? Promise.resolve(), new Promise((r) => setTimeout(r, 8000))]);
    treesIn.then(() => requestAnimationFrame(() => requestAnimationFrame(() => {
      perf(`scene visible, programs ${ctx.renderer.info.programs?.length}`);
      markReady();
      if (loader) {
        // The opening: the sakura, the falling star, the lake, NAJMA, the lanterns.
        // It places its camera first; the veil lifts two drawn frames later, so the
        // final view is never seen before the sakura shot.
        intro = playGardenIntro({
          root: loaderEl, loop, camera: ctx.camera, star, look, lotus: heroLotus, fx, garden, lanterns, constellation, journey,
          fireflies: firefliesFade, setReveal, gust: (v) => { world?.gust?.(v); chimes.gust(v); },
          isDrawing: () => drawing && !rewarming,
          flare: (f, dir) => lighting.flare(f, dir), hurried: RETURNING,
          lakeGlow: (f) => { lighting.wake(f); world?.mistGlow?.(f); },
          sfx: chimes, extra: [awSound], websiteHref: `${import.meta.env.BASE_URL}website/`,
          onReveal() { loader?.ready(); markOpened(); store(() => localStorage.setItem('sg-intro-seen', '1')); },
          onDone: afterIntro,
        });
        if (PERF) { window.__aw = intro; window.__fx = fx; window.__chimes = chimes; }
        // Lift the veil only after two frames were really DRAWN from the sakura camera
        // (a shader warm-up pauses drawing; the old frame would show the final view).
        let drawn = 0;
        const offVeil = loop.add(() => {
          if (!drawing || rewarming || ++drawn < 3) return;
          queueMicrotask(offVeil); // not mid-iteration of the update list
          loader?.sceneVisible();
        });
      }
      // The fps probe only counts frames that are really drawn.
      refineTier(loop, { active: () => drawing && !rewarming })
        .then(() => watchFps(loop, { active: () => drawing && !rewarming }));
    })));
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
    { obj: shrine, open: () => showPanel('about', aboutPanel()) },
    {
      obj: pier,
      open: () => showPanel('contact', contactPanel()),
    },
  ];
  for (const z of zones) { z.visited = false; z.inside = false; }
  function openZone(z) { z.visited = true; z.open(); }

  // --- what the info panel shows (all from the published data) ---
  // Every project in one order: the garden's lanterns, then "More projects".
  const allProjects = [...lanterns.list.map((l) => l.project), ...projects.more];
  const realBio = () => (Array.isArray(projects.owner.bio) ? projects.owner.bio : projects.owner.bio ? [projects.owner.bio] : [])
    .filter((t) => t && !/^TODO/i.test(t));
  function projectPanel(p) {
    const i = allProjects.indexOf(p);
    const li = lanterns.list.findIndex((l) => l.project === p);
    const links = [];
    if (p.links?.demo) links.push({ label: 'Live demo', href: p.links.demo, primary: true });
    if (p.links?.repo) links.push({ label: 'Code', href: p.links.repo, primary: !p.links?.demo });
    for (const o of p.links?.other || []) if (o?.href && o?.label) links.push({ label: o.label, href: o.href });
    return {
      kind: 'project', accent: p.color || 'gold',
      kicker: [li >= 0 ? `Lantern ${li + 1}` : 'More projects', p.category].filter(Boolean).join(' · '),
      status: p.status ? { label: STATUS_LABEL[p.status] || p.status, cls: p.status } : null,
      title: p.title, tagline: p.tagline, image: p.image, desc: p.description,
      tech: p.tech, links, note: p.note, numeral: String(i + 1).padStart(2, '0'),
      nav: allProjects.length > 1 ? { pos: i + 1, total: allProjects.length, onPrev: () => stepProject(i, -1), onNext: () => stepProject(i, 1) } : null,
    };
  }
  // Previous / next: show it at once, and travel there like Jump to (same selection state).
  function stepProject(i, dir) {
    const n = allProjects.length;
    const p = allProjects[(i + dir + n) % n];
    showCard(p);
    const di = destinations.findIndex((d) => d.lantern?.project === p || d.project === p);
    if (di >= 0 && !destinations[di].project) hudUi?.jumpTo(di);
  }
  function ownerLinks() {
    const o = projects.owner, links = [];
    if (o.github) links.push({ label: 'GitHub', href: o.github });
    if (o.linkedin) links.push({ label: 'LinkedIn', href: o.linkedin });
    if (o.resume) links.push({ label: 'Résumé', href: o.resume });
    return links;
  }
  function aboutPanel() {
    const o = projects.owner;
    return {
      kind: 'about', accent: 'cyan', kicker: 'About · the Moon Pavilion',
      title: o.name, tagline: o.tagline, desc: realBio(), note: o.nameMeaning, links: ownerLinks(),
    };
  }
  function contactPanel() {
    const o = projects.owner;
    const links = [];
    if (o.email) {
      links.push({
        label: 'Email me', href: `mailto:${o.email}`, external: false, primary: true,
        // Purely visual: a wish-lantern rises from the pier lamp. No data collected.
        onClick() {
          wishTarget.set(pier.lampPosition.x, pier.lampPosition.y + 80, pier.lampPosition.z - 40);
          lanterns.launchSpark(pier.lampPosition, wishTarget, wishColor);
        },
      });
    }
    return {
      kind: 'contact', accent: 'gold', kicker: 'Contact · the Wishing Pier',
      title: "Let's work together", tagline: 'Roles, projects or a collaboration: the quickest way to reach me is email.',
      email: o.email, links: [...links, ...ownerLinks()], contactLink: false,
    };
  }
  const movement = createMovement({
    star, camera: ctx.camera, canvas: ctx.canvas,
    viewYaw: () => follow?.lookYaw ?? 0, // keys follow the look-around view
    // Lit lantern: reopen its card. Unlit: glide to it (it ignites on arrival).
    interceptTap(ray) {
      if (journey?.tapBoat(ray)) return true; // the boat: board it and sail on
      const l = lanterns.pick(ray);
      if (l) {
        if (l.lit) showCard(l.project);
        else hudUi?.jumpToLantern(l); // like Jump to: only this lantern opens its card
        return true;
      }
      // Shrine / pier: open if close, otherwise glide there and open on arrival.
      for (const z of zones) {
        if (!ray.intersectsSphere(z.obj.hit)) continue;
        const d = Math.hypot(star.position.x - z.obj.position.x, star.position.z - z.obj.position.z);
        if (d < z.obj.radius * 1.6) openZone(z);
        else hudUi?.jumpToZone(z); // like Jump to: its viewing point, no detours
        return true;
      }
      return false;
    },
  });
  follow = createFollowCam(ctx.camera, star);
  warmNavGraph(); // Jump to / tap paths around the island (built in idle time)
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
  const constellation = createConstellation(ctx.scene, projects.garden.length, ctx);
  let sparksLaunched = 0;
  lanterns.setSparkTarget((l, out) => constellation.targetFor(sparksLaunched++, out));
  const total = lanterns.list.length;
  // Sound: ON by default (owner, 2026-12-27), one mute toggle. Browsers only allow
  // audio after a first gesture: boot() tries at once, then the first tap / click /
  // key anywhere starts it (except on the sound switch itself, which decides).
  const chimes = createChimes();
  chimes.boot();
  let soundUi = () => {};
  const unlockEvents = ['pointerdown', 'keydown', 'touchend'];
  function unlockAudio(e) {
    if (e.target?.closest?.('.sound, .aw-sound')) return;
    chimes.unlock().then((ok) => {
      soundUi();
      if (ok) for (const ev of unlockEvents) removeEventListener(ev, unlockAudio, true);
    });
  }
  for (const ev of unlockEvents) addEventListener(ev, unlockAudio, true);
  // a quiet tick for the interface's buttons and links (the sound switch has its own)
  addEventListener('click', (e) => {
    const b = e.target?.closest?.('button, a');
    if (b && !b.closest('.sound, .aw-sound')) chimes.uiTap();
  }, true);
  lanterns.onIgnite((project, l) => {
    hudUi?.setProgress(lanterns.litCount, total);
    hudUi?.setLit(lanterns.list.map((x) => x.lit));
    chimes.chime(lanterns.list.indexOf(l));
    chimes.kindle(lanterns.list.indexOf(l));
    spawnRipple(l.x, l.z, 1);
    star.pulse(0.5);
    // Let the ignition and spark play for a moment, then show the card.
    // While sailing, the journey presents the lantern in its own (non-modal) panel.
    // During Jump to, only the destination opens its card (on arrival, see onJump);
    // lanterns passed on the way light up without one.
    if (journey?.sailing || jumpDest) return;
    cancelPendingCard();
    pendingCard = setTimeout(() => { pendingCard = 0; if (!jumpDest && !isCardOpen()) showCard(project); }, reducedMotion ? 250 : 900);
  });
  let finaleState = 'waiting'; // waiting -> pending -> playing -> done
  lanterns.onSparkArrive(() => {
    constellation.lightNext();
    chimes.twinkle();
    if (lanterns.litCount === lanterns.list.length) finaleState = 'pending';
  });

  function replay() {
    closeCard();
    info?.close();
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
    info?.close(); // the finale owns the screen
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
    if (finaleState === 'pending' && !isCardOpen() && !info?.open && !jumpDest && !pendingCard && constellation.complete && !journey?.sailing) startFinale(); // after the boat journey, once the panel is put away (as the old card had to be closed)

    // Zones open by themselves on the first approach only (then: tap / Enter / menu).
    if (jumpDest && !movement.gliding) jumpDest = null; // the visitor took over mid-trip
    const free = star.controlEnabled && !isCardOpen();
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      const inside = Math.hypot(star.position.x - z.obj.position.x, star.position.z - z.obj.position.z) < z.obj.radius;
      // Not while Jump-to is carrying the star to a lantern: the pavilion lantern
      // sits behind the About zone, which would otherwise stop the trip short.
      const jumping = !!jumpDest && movement.gliding; // Jump to opens its own destination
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
  ctx.onResize((w, h) => { viewW = w; viewH = h; });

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
  // The name card is a real button: it opens About.
  const title = el('button', 'title glass');
  title.type = 'button';
  title.setAttribute('aria-label', `About ${projects.owner.name}`);
  title.append(el('span', 'title-name', firstName), el('span', 'title-tag', projects.owner.tagline), el('span', 'title-about', 'About'));
  title.addEventListener('click', () => { zones[0].visited = true; showPanel('about', aboutPanel()); });

  // The one non-3D way in: the conventional website (the plain list is kept only as
  // the automatic fallback when WebGL fails or the context is lost).
  const skip = el('a', 'btn skip');
  skip.href = `${import.meta.env.BASE_URL}website/`;
  skip.setAttribute('aria-label', 'Open the portfolio website (no 3D)');
  skip.append(el('span', 'label-long', 'Website — no 3D'), el('span', 'label-short', 'Website'));
  // "Let's work together": always one tap from the email (beside the Website link).
  const contactCta = createContactCta(projects.owner.email, { onOpen: () => hudUi?.closeMenu() });
  const topRight = el('div', 'top-right');
  topRight.append(contactCta.el, skip);

  // Brightness: a bare sun icon; tapping it shows the three steps beside it.
  const brightWrap = el('div', 'bright-wrap');
  const bright = el('button', 'btn bare brightness');
  bright.type = 'button';
  bright.setAttribute('aria-expanded', 'false');
  bright.setAttribute('aria-controls', 'bright-menu');
  const sun = el('span', 'icon sun-icon');
  sun.append(icon('sun'));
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

  // Sound: on by default, one toggle, remembered only for this visit.
  const sound = el('button', 'btn bare sound');
  sound.type = 'button';
  const note = el('span', 'icon music-icon');
  note.setAttribute('aria-hidden', 'true');
  note.append(icon('sound', 'ico-on'), icon('muted', 'ico-off'));
  sound.append(note);
  // The same switch on the opening screen (the Awakening has its own sounds).
  awSound = el('button', 'aw-sound');
  awSound.type = 'button';
  const awIcons = [icon('sound', 'ico-on'), icon('muted', 'ico-off')];
  const awLabel = el('span', '');
  awSound.append(...awIcons, awLabel);
  function renderSound() {
    // on + waiting for the browser = "Tap for sound" (a tap anywhere starts it)
    const on = chimes.enabled, waiting = on && !chimes.playing;
    sound.classList.toggle('is-muted', !on);
    sound.setAttribute('aria-pressed', String(on));
    sound.setAttribute('aria-label', waiting ? 'Sound on: tap to start it' : on ? 'Sound on (press to mute)' : 'Sound off (press to play)');
    sound.title = waiting ? 'Tap for sound' : on ? 'Sound on' : 'Sound off';
    awLabel.textContent = waiting ? 'Tap for sound' : on ? 'Sound on' : 'Sound off';
    awSound.classList.toggle('is-muted', !on);
    awSound.setAttribute('aria-pressed', String(on));
    awSound.setAttribute('aria-label', waiting ? 'Sound on: tap to start it' : on ? 'Sound on (press to mute)' : 'Sound off (press to play the garden’s sounds)');
  }
  renderSound();
  soundUi = renderSound;
  async function toggleSound(e) {
    e?.stopPropagation();
    // on but not yet allowed to play: this tap starts it (it does not mute)
    if (chimes.enabled && !chimes.playing) await chimes.unlock();
    else await chimes.setEnabled(!chimes.enabled); // inside the tap (iOS)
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
  const replayIcon = el('span', 'icon replay-icon');
  replayIcon.append(icon('replay'));
  replayIcon.setAttribute('aria-hidden', 'true');
  replayBtn.append(replayIcon);
  replayBtn.addEventListener('click', () => { store(() => sessionStorage.setItem('sg-replay', '1')); location.reload(); });

  const topLeft = el('div', 'top-left');
  topLeft.append(brightWrap, sound, replayBtn);
  const vignette = el('div', 'vignette');
  vignette.setAttribute('aria-hidden', 'true');
  ui.prepend(vignette);
  hud.append(topRight, topLeft, title); // DOM order = Tab order: Contact, Website first
  // Escape while roaming minimises the panel (while sailing Escape leaves the boat).
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || journey?.sailing || isCardOpen() || !info?.open) return;
    if (e.target.closest?.('[role="menu"], .contact-pop, input, textarea')) return;
    info.minimize();
  });
  info = createInfoPanel(hud, {
    onContact: () => contactCta.open(),
    // keep what the panel describes in the open part of the screen: desktop aims a
    // little right (the scene moves left of the panel), portrait a little lower
    // (the scene rises above the sheet); the boat's own camera ignores this.
    onChange(cur) {
      const portrait = viewH > viewW;
      follow.setPanelOffset(cur ? (portrait ? 0 : 0.2) : 0, cur && portrait ? 6 : 0); // ~9 deg down at the 38 m look distance
    },
  });
  ui.append(hud);

  // Jump to: shrine, every project (in projects.json order), pier.
  const jumpTarget = new Vector3();
  const destinations = [
    { kind: 'About', label: 'The Moon Pavilion', zone: zones[0] },
    ...lanterns.list.map((l) => ({ kind: 'Project', label: l.project.title, lantern: l, color: l.project.color || 'gold' })),
    { kind: 'Contact', label: 'Wishing Pier', zone: zones[1] },
    // Projects without a lantern (not featured, or beyond the garden's spots): their card.
    ...projects.more.map((p) => ({ kind: 'More projects', label: p.title, project: p, color: p.color || 'gold' })),
  ];
  hudUi = createHud(hud, {
    destinations,
    onJump(d) {
      intro?.skip(); // works even before the intro has finished
      journey?.closeOpening(); // a choice was made: the title moment steps aside
      cancelPendingCard();
      if (d.project) { jumpDest = null; showCard(d.project); return; } // no lantern: just its card
      // While sailing, Jump to sails the boat to that stop (the journey keeps going).
      // A new destination replaces what the panel shows (unless it already shows it,
      // e.g. the panel's own previous / next arrows).
      const dKey = d.lantern ? `project:${d.lantern.project.id}` : d.zone === zones[0] ? 'about' : 'contact';
      if (info && info.key !== dKey) info.close();
      if (journey?.sailing) {
        jumpDest = null;
        if (d.lantern) journey.goToLantern(lanterns.list.indexOf(d.lantern));
        else journey.goToZone(d.zone === zones[0] ? 'about' : 'contact');
        return;
      }
      // The destination's one viewing point (world/boatRoute.js VIEW_POINTS, the same
      // spot the boat stops at): open water with the lantern / zone in view.
      const key = d.lantern ? `lantern${lanterns.list.indexOf(d.lantern)}` : d.zone === zones[0] ? 'about' : 'contact';
      const vp = VIEW_POINTS[key];
      const dest = { lantern: d.lantern, zone: d.zone };
      jumpDest = dest;
      const focus = d.lantern ? d.lantern : d.zone.obj.position;
      const arrive = () => {
        if (jumpDest !== dest) return; // a newer choice replaced this trip
        jumpDest = null;
        follow.lookToward(focus.x, focus.z); // turn gently to face it
        if (d.lantern) {
          const l = d.lantern;
          const wasLit = l.lit;
          if (!wasLit) lanterns.igniteIndex(lanterns.list.indexOf(l)); // its spark, chime, progress
          cancelPendingCard();
          // a fresh ignition plays for a moment first; an already lit lantern opens at once
          if (wasLit) showCard(l.project);
          else pendingCard = setTimeout(() => { pendingCard = 0; if (!jumpDest) showCard(l.project); }, reducedMotion ? 250 : 900);
        } else openZone(d.zone);
      };
      if (vp) jumpTarget.set(vp.x, 0, vp.z);
      else if (d.lantern) jumpTarget.set(d.lantern.x, 0, d.lantern.z + 2.2 * d.lantern.scale);
      else jumpTarget.copy(d.zone.obj.position);
      // Reduced motion: jump instantly (no auto-travel animation).
      movement.glideTo(jumpTarget.x, jumpTarget.z, { instant: reducedMotion, fast: true, arrive });
      // focus back to the garden (keys steer), except from the panel's own arrows
      if (!info?.el.contains(document.activeElement)) ctx.canvas.focus({ preventScroll: true });
    },
  });
  hudUi.setProgress(0, total);
  topLeft.append(hudUi.helpButton); // "?" reopens the how-to-explore card

  // Boat journey prototype: optional, never on unless ?boat=1.
  const pickRay = new Raycaster();
  const pickNdc = new Vector2();
  const waterPlane = new Plane(new Vector3(0, 1, 0), 0);
  const roamHit = new Vector3();
  const owner = projects.owner;
  journey = createBoatJourney({
    scene: ctx.scene, canvas: ctx.canvas, camera: ctx.camera, star, follow, uiRoot: hud, isCardOpen,
    lanternCount: lanterns.list.length,
    // What each stop shows: the same info panel as everywhere (key + data).
    info,
    describeStop(st) {
      if (st.lantern !== undefined) {
        const p = lanterns.list[st.lantern]?.project;
        if (!p) return { key: `lantern:${st.lantern}`, title: 'Lantern' };
        return { key: `project:${p.id}`, ...projectPanel(p) };
      }
      if (st.zone === 'about') return { key: 'about', ...aboutPanel() };
      return { key: 'contact', ...contactPanel() };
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
    onLeave() { chimes.board(true); },
    onBoard() { chimes.board(); intro?.skip(); hudUi?.hideHint(); hudUi?.closeMenu(); follow.resetLook(); }, // the boat takes the camera at once
    opening: loaderEl ? {
      element: loaderEl,
      actions: loaderEl.querySelector('.loader-actions'),
      whenReady: openingDone,
      onClose: revealGarden,
      onExplore: () => { intro?.skip(); hudUi?.showHint(); },
    } : null,
  });
  if (import.meta.env.DEV || PERF) { window.__journey = journey; window.__camera = ctx.camera; window.__star = star; window.__movement = movement; window.__constellation = constellation; } // test hooks (dev, or ?perf=1)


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
  if (PERF) window.__sg = { hud: () => hudUi, journey: () => journey, movement, star, lanterns, follow, isCardOpen, intro: () => intro, info: () => info };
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

  function afterIntro() {
    {
      follow.start(look);
      // The star takes keys / taps from here on.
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
  const split = gardenSplit(data.projects, MAX_GARDEN_LANTERNS);
  projects = { owner: data.owner, projects: data.projects, ...split };
  setActiveLanternSlots(split.garden.length); // before the world is built (supports, plants, route)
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
