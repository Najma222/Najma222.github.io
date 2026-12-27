// Boat journey PROTOTYPE (?boat=1): a scroll-driven way through the garden.
// The star rides on the bow of a wooden boat that sails a fixed route
// (world/boatRoute.js) past every project lantern in projects.json order, then
// the About pavilion and the Wishing Pier.
//
// Scrolling IS the journey. The scroll position P (metres of "virtual scroll")
// maps onto the route; every stop owns a short plateau of P where the boat holds
// still, so a visitor who keeps scrolling glides in, sees the lantern light and
// its panel appear, and glides on -- no buttons to press. Scrolling up sails back.
//   desktop: wheel / trackpad over the 3D view (a first scroll down boards the boat)
//   phone:   vertical swipe on the water, with a little momentum
//   keys:    Arrow Up / PageDown / Space = next stop, Arrow Down / PageUp = previous,
//            Escape = leave; WASD / Arrow Left / Right = leave and roam
//   rail:    one dot per stop (buttons) to sail straight there
// Optional: the star stays free until the visitor scrolls or presses "Sail the
// garden"; "Leave the boat", Escape and the normal controls hand it back. Wheel
// and touch over cards, panels, menus and buttons never reach the canvas, so they
// are never captured. Reduced motion: one gesture = one stop, instantly.
import { DoubleSide, Group, Mesh, MeshLambertMaterial, Raycaster, Vector2, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildRoute } from '../world/boatRoute.js';
import { clampToWater, NAV_MARGIN } from '../world/pond.js';
import { reducedMotion } from '../core/quality.js';
import { el } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { HOVER_HEIGHT } from './star.js';

// The approved boat (v2: 4.2 m, sculling oar). Source: assets/prototypes/sg_boat_prototype_v2.blend.
const V1 = false;
const MODEL_URL = `${import.meta.env.BASE_URL}models/garden/boat_v2.glb`;
const ANCHOR = 'SG_Boat2_StarAnchor';
// Albedos (linear) from the Blender prototypes. glTF can't carry the mix node that
// multiplies the hull's plank-tone vertex colours, so base colours are set by name.
const BOAT_COLOURS = {
  SG_BoatCedar: [0.085, 0.058, 0.04], SG_BoatDark: [0.035, 0.024, 0.018], SG_BoatBamboo: [0.16, 0.13, 0.07],
  SG_Boat2Cedar: [0.085, 0.058, 0.04], SG_Boat2Dark: [0.03, 0.021, 0.016], SG_Boat2Thwart: [0.12, 0.085, 0.058],
};
const DRAFT = V1 ? 0.12 : 0.14;

// Feel. P and s are in metres; the route is ~134 m.
const PLATEAU = 3.2;          // virtual-scroll metres each stop holds the boat
const WHEEL_M_PER_PX = 0.02;  // one 100 px wheel notch = 2 m
const TOUCH_M_PER_PX = 0.06;  // a 300 px swipe = 18 m
const FOLLOW_RATE = 3.4;      // 1/s: how quickly the boat catches up with the scroll
const MAX_SPEED = 9;          // m/s along the route (a long scroll never teleports)
const FLING_DECAY = 2.6;      // 1/s: touch momentum
const STAR_ABOVE_BOW = -0.1;
const CAM_BEHIND = 7.6, CAM_ABOVE = 3.0, CAM_AHEAD = 12;
const FOCUS_RANGE = 8;        // m of P before a stop where the camera turns to it
const PANEL_RANGE = 2.2;      // m of P around a plateau where its panel shows
const DWELL = 0.8;           // s: entering a stop absorbs input briefly (momentum never skips it)

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function wrap(d) { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }

export function createBoatJourney({
  scene, canvas, camera, star, follow, uiRoot, isCardOpen, describeStop, onArrive, pickLantern, onBoard, onLeave,
  onRoam, // (clientX, clientY): a tap on open water while sailing = leave the boat and glide there
  boardLabel = 'Board the boat', // the floating button over the boat in free exploration
  opening = null, // { name, tagline, onList, onExplore }: the first-screen title moment
  lanternCount = 6, // projects in the garden: stops only for lanterns that exist
}) {
  const built = buildRoute();
  const { curve, length } = built;
  const stops = built.stops.filter((st) => st.lantern === undefined || st.lantern < lanternCount);
  const n = stops.length;
  // Plateaus in P: stop k holds the boat for P in [pa[k], pb[k]].
  const pa = stops.map((st, k) => st.s + k * PLATEAU);
  const pb = pa.map((p) => p + PLATEAU);
  const P_END = length + n * PLATEAU;
  const sFromP = (P) => {
    let k = 0;
    while (k < n && P >= pb[k]) k++;
    if (k < n && P >= pa[k]) return stops[k].s;
    return Math.min(length, Math.max(0, P - k * PLATEAU));
  };
  const plateauMid = (k) => (pa[k] + pb[k]) / 2;

  // --- boat model ---
  const boat = new Group();
  boat.name = 'boat';
  const bowAnchor = new Vector3(V1 ? 1.79 : 2.25, V1 ? 1.25 : 1.52, 0);
  const disposables = [];
  new GLTFLoader().loadAsync(MODEL_URL).then((gltf) => {
    gltf.scene.updateMatrixWorld(true);
    const byMat = new Map();
    gltf.scene.traverse((o) => {
      if (o.name === ANCHOR) bowAnchor.setFromMatrixPosition(o.matrixWorld);
      if (!o.isMesh) return;
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
      const key = o.material.name;
      if (!byMat.has(key)) byMat.set(key, { src: o.material, list: [] });
      byMat.get(key).list.push(g);
    });
    for (const { src, list } of byMat.values()) {
      const hasColor = list.every((g) => g.attributes.color);
      if (!hasColor) for (const g of list) if (g.attributes.color) g.deleteAttribute('color');
      const geo = mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));
      const mat = new MeshLambertMaterial({ vertexColors: hasColor, side: DoubleSide });
      const c = BOAT_COLOURS[src.name];
      if (c) mat.color.setRGB(c[0], c[1], c[2]); else mat.color.copy(src.color);
      const m = new Mesh(geo, mat);
      boat.add(m);
      disposables.push(geo, mat);
    }
    gltf.scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  }).catch((err) => console.warn('Boat model failed to load (the journey still works, without a boat).', err));
  scene.add(boat);

  // --- state ---
  let P = 0, target = 0, fling = 0, hold = 0;
  let seeking = false; // a goTo() trip (Jump to, rail, tap, keys): sails straight there, no detents
  let openingEl = null; // the loading screen / title moment (see below)
  let exploring = false; // the visitor chose free exploration: scrolling never boards
  let sailing = false;
  let boarding = 1;
  const arrived = new Array(n).fill(false);
  let shownStop = -1;
  const hopFrom = new Vector3();
  const pos = new Vector3(), tan = new Vector3(), fwd = new Vector3();
  const bow = new Vector3(), tmp = new Vector3(), focus = new Vector3();
  let yaw = 0, roll = 0, time = 0, s = 0;
  const GLIDE_S = 3.2, GLIDE_BACK = 7; // opening glide-in (glideIn())
  let glideT = -1;

  function place(dt, snap) {
    s = sFromP(P);
    const u = Math.min(1, s / length);
    curve.getPointAt(u, pos);
    curve.getTangentAt(u, tan);
    const want = Math.atan2(-tan.z, tan.x); // model bow = +x
    const d = snap ? wrap(want - yaw) : wrap(want - yaw) * (1 - Math.exp(-7 * dt));
    yaw += d;
    roll += (Math.max(-0.06, Math.min(0.06, -d * 3)) - roll) * Math.min(1, dt * 4);
    // Opening: the boat glides in along its course from a few metres back.
    let back = 0;
    if (glideT >= 0) {
      glideT += dt;
      const g = Math.min(1, glideT / GLIDE_S);
      back = GLIDE_BACK * (1 - g * g * (3 - 2 * g));
      if (g >= 1) glideT = -1;
    }
    boat.position.set(pos.x - tan.x * back, -DRAFT + Math.sin(time * 1.1) * 0.02, pos.z - tan.z * back);
    boat.rotation.set(Math.sin(time * 0.8) * 0.012 + roll, yaw, Math.sin(time * 0.6 + 1) * 0.008, 'YXZ');
    boat.updateMatrixWorld();
    bow.copy(bowAnchor).applyMatrix4(boat.matrixWorld);
    bow.y += STAR_ABOVE_BOW;
    fwd.set(Math.cos(yaw), 0, -Math.sin(yaw));
  }
  place(0, true);

  // --- UI: start chip, progress rail, stop panel ---
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  // Free mode: one small button brings the boat back (no recurring hint chip).
  const startChip = el('div', 'boat-start');
  const startBtn = el('button', 'btn bare boat-take');
  startBtn.append(icon('boat'), ' Boat');
  startBtn.type = 'button';
  startBtn.setAttribute('aria-label', 'Sail the garden by boat');
  startChip.append(startBtn);

  const rail = el('nav', 'boat-rail');
  rail.setAttribute('aria-label', 'Journey stops');
  const railFill = el('span', 'boat-rail-fill');
  railFill.setAttribute('aria-hidden', 'true');
  rail.append(railFill);
  const dots = stops.map((st, k) => {
    const b = el('button', 'boat-dot');
    b.type = 'button';
    b.setAttribute('aria-label', `Sail to ${describeStop(st).title}`);
    b.style.top = `${(plateauMid(k) / P_END) * 100}%`;
    b.addEventListener('click', () => goTo(k));
    rail.append(b);
    return b;
  });
  const leaveBtn = el('button', 'btn bare boat-leave', 'Leave the boat');
  leaveBtn.type = 'button';
  const sailHint = el('p', 'boat-sailhint glass', coarse ? 'Swipe up to sail on · tap the water to roam' : 'Scroll to sail on · click the water to roam');
  // Keyboard users: a quiet second line, shown only once a key has been used
  // (or on a device with a keyboard-first pointer), so it never clutters touch.
  const keyHint = el('span', 'boat-keyhint', '↑ / Space next · ↓ back · Esc leave');
  if (!coarse) sailHint.append(keyHint);
  sailHint.setAttribute('aria-hidden', 'true');

  const panel = el('aside', 'boat-stop glass');
  panel.setAttribute('aria-live', 'polite');
  panel.hidden = true;

  uiRoot.append(startChip, rail, leaveBtn, sailHint, panel);

  // --- opening: the loading screen (index.html #loader) becomes the way in ---
  // Until the garden is ready it shows progress; then Begin / Explore appear and
  // the first scroll down (or swipe up) also begins the journey.
  let openingReady = false;
  if (opening?.element) {
    openingEl = opening.element;
    // The two ways in (the Awakening ends here): the immersive garden (a guided boat
    // journey past every project) or the conventional website; roaming freely stays
    // as a quieter third choice.
    const begin = el('button', 'ld-enter', 'Enter the Garden');
    begin.type = 'button';
    begin.setAttribute('aria-label', 'Enter the Garden: a guided boat journey past every project');
    const site = el('a', 'ld-free ld-site', 'Explore the Website');
    site.href = `${import.meta.env.BASE_URL}website/`;
    site.setAttribute('aria-label', 'Explore the Website: the conventional portfolio, no 3D');
    const explore = el('button', 'ld-roam', 'or roam the garden freely');
    explore.type = 'button';
    explore.setAttribute('aria-label', 'Roam freely: glide around the garden yourself');
    const cue = el('p', 'opening-cue', 'Scroll to explore · Swipe on mobile');
    cue.setAttribute('aria-hidden', 'true');
    opening.actions.append(begin, site, explore);
    opening.actions.after(cue);
    cue.hidden = true;
    begin.addEventListener('click', () => { closeOpening(); board(); goTo(0); });
    explore.addEventListener('click', () => { closeOpening(); exploring = true; refreshChrome(); opening.onExplore?.(); canvas.focus({ preventScroll: true }); });
    openingEl.addEventListener('wheel', (e) => onWheel(e), { passive: false });
    openingEl.addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) onDown(e); });
    openingEl.addEventListener('pointermove', (e) => onMove(e));
    openingEl.addEventListener('pointerup', (e) => onUp(e));
    addEventListener('keydown', onOpeningKey);
    refreshChrome();
    Promise.resolve(opening.whenReady).then(() => {
      openingReady = true;
      cue.hidden = false;
      openingEl?.classList.add('ready');
      openingEl?.setAttribute('aria-busy', 'false');
      if (openingEl && document.activeElement === document.body) begin.focus({ preventScroll: true });
    });
  }
  function onOpeningKey(e) {
    if (!openingReady) return;
    if (e.code === 'Enter' && !e.target.closest?.('button, a')) { e.preventDefault(); closeOpening(); board(); goTo(0); return; }
    if (/^(Key[WASD]|Arrow)/.test(e.code)) { closeOpening(); exploring = true; refreshChrome(); opening?.onExplore?.(); }
  }
  function closeOpening() {
    if (!openingEl) return;
    removeEventListener('keydown', onOpeningKey);
    const o = openingEl; openingEl = null;
    if (opening?.onClose) opening.onClose();
    else { o.classList.add('gone'); setTimeout(() => o.remove(), reducedMotion ? 0 : 800); }
    refreshChrome();
  }

  function refreshChrome() {
    uiRoot.classList.toggle('is-sailing', sailing);
    uiRoot.classList.toggle('has-opening', !!openingEl);
    startChip.hidden = sailing || !!openingEl;
    rail.hidden = !sailing;
    leaveBtn.hidden = !sailing;
    if (!sailing) { sailHint.hidden = true; panel.hidden = true; shownStop = -1; }
  }
  refreshChrome();

  function renderPanel(k) {
    const st = stops[k];
    const d = describeStop(st);
    panel.replaceChildren();
    panel.className = `boat-stop glass ${d.className || ''}`;
    const kick = el('p', 'boat-stop-kicker', `${d.kicker}  ·  ${k + 1} / ${n}`);
    const h = el('h2', '', d.title);
    if (d.image) {
      const img = el('img', 'boat-stop-img');
      img.src = d.image; img.alt = ''; img.loading = 'lazy';
      panel.append(img);
    }
    panel.append(kick, h);
    if (d.text) panel.append(el('p', 'boat-stop-text', d.text));
    if (d.desc) panel.append(el('p', 'boat-stop-desc', d.desc));
    if (d.note) panel.append(el('p', 'boat-stop-note', d.note));
    if (d.chips?.length) {
      const ul = el('ul', 'chips');
      for (const c of d.chips) ul.append(el('li', '', c));
      panel.append(ul);
    }
    const hide = el('button', 'boat-stop-close');
    hide.append(icon('close'));
    hide.type = 'button';
    hide.setAttribute('aria-label', 'Hide this panel');
    hide.addEventListener('click', () => { panel.classList.remove('show'); panel.hidden = true; });
    panel.prepend(hide);
    const row = el('div', 'boat-stop-actions');
    if (d.onDetails) {
      const b = el('button', 'btn', d.detailsLabel || 'Details');
      b.type = 'button';
      b.addEventListener('click', d.onDetails);
      row.append(b);
    }
    for (const l of d.links || []) {
      const a = el('a', 'btn', l.label);
      a.href = l.href;
      if (/^https?:/.test(l.href)) { a.target = '_blank'; a.rel = 'noopener'; }
      row.append(a);
    }
    if (k === n - 1) {
      const again = el('button', 'btn', 'Sail again');
      again.type = 'button';
      again.addEventListener('click', () => goTo(0));
      const free = el('button', 'btn', 'Explore freely');
      free.type = 'button';
      free.addEventListener('click', leaveBoat);
      row.append(again, free);
    }
    if (row.children.length) panel.append(row);
  }

  // --- picking the boat (click / tap to board) ---
  const pickRc = new Raycaster();
  const boatSphere = { center: new Vector3(), radius: 2.6 };
  function hitsBoat(ray) {
    if (!boat.visible || !boat.children.length) return false;
    boatSphere.center.set(boat.position.x, 0.6, boat.position.z);
    if (ray.distanceSqToPoint(boatSphere.center) > boatSphere.radius * boatSphere.radius) return false;
    pickRc.ray.copy(ray);
    return pickRc.intersectObject(boat, true).length > 0 || ray.distanceSqToPoint(boatSphere.center) < 1.8;
  }
  // Board and sail on from where the boat is (the first stop ahead).
  function boardHere() {
    board();
    goTo(P >= P_END - 0.5 ? 0 : stopIndexAt(P - 0.6, 1));
  }

  // Floating "Board the boat" button over the boat while exploring nearby: a real
  // button (keyboard reachable), hidden while sailing, far away or off-screen.
  const boardBtn = el('button', 'boat-board off');
  boardBtn.append(icon('boat'), ` ${boardLabel}`);
  boardBtn.type = 'button';
  boardBtn.tabIndex = -1;
  boardBtn.addEventListener('click', () => boardHere());
  uiRoot.append(boardBtn);
  const proj = new Vector3();
  let boardShown = false, boardedOnce = false;
  function updateBoardButton() {
    let show = false;
    if (!sailing && !openingEl && boat.visible && boat.children.length && star.controlEnabled && !isCardOpen()) {
      const d = Math.hypot(star.position.x - boat.position.x, star.position.z - boat.position.z);
      if (d < (boardedOnce ? 9 : 16)) {
        proj.set(boat.position.x, 2.2, boat.position.z).project(camera);
        if (proj.z < 1 && Math.abs(proj.x) < 0.9 && proj.y < 0.85 && proj.y > -0.75) {
          show = true;
          const r = canvas.getBoundingClientRect();
          boardBtn.style.left = `${r.left + (proj.x * 0.5 + 0.5) * r.width}px`;
          boardBtn.style.top = `${r.top + (-proj.y * 0.5 + 0.5) * r.height}px`;
        }
      }
    }
    if (show !== boardShown) {
      boardShown = show;
      boardBtn.classList.toggle('off', !show);
      boardBtn.tabIndex = show ? 0 : -1;
    }
  }
  // Mouse: a pointer cursor over the boat while exploring.
  function onHover(e) {
    if (e.pointerType !== 'mouse' || sailing || openingEl || e.buttons) return;
    const r = canvas.getBoundingClientRect();
    hoverNdc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    pickRc.setFromCamera(hoverNdc, camera);
    const over = hitsBoat(pickRc.ray);
    if (over !== hovering) { hovering = over; canvas.style.cursor = over ? 'pointer' : ''; }
  }
  const hoverNdc = new Vector2();
  let hovering = false;
  canvas.addEventListener('pointermove', onHover);

  // --- boarding / leaving ---
  function board() {
    glideT = -1; // boarding ends the opening glide at once
    if (sailing) return;
    closeOpening();
    sailing = true;
    boardedOnce = true;
    if (hovering) { hovering = false; canvas.style.cursor = ''; }
    hopFrom.copy(star.position);
    boarding = reducedMotion || hopFrom.distanceTo(bow) > 18 ? 1 : 0;
    star.controlEnabled = false;
    target = P;
    follow.setDirector(direct);
    sailHint.hidden = false;
    refreshChrome();
    onBoard?.();
  }
  function leaveBoat() {
    if (!sailing) return;
    sailing = false;
    onLeave?.();
    fling = 0;
    target = P;
    follow.setDirector(null);
    tmp.set(bow.x, 0, bow.z);
    clampToWater(tmp, NAV_MARGIN + 0.1);
    star.position.set(tmp.x, HOVER_HEIGHT, tmp.z);
    star.controlEnabled = true;
    refreshChrome();
    canvas.focus({ preventScroll: true });
  }
  function goTo(k) {
    if (!sailing) board();
    target = plateauMid(Math.max(0, Math.min(n - 1, k)));
    fling = 0;
    hold = 0;
    seeking = true;
    if (reducedMotion) P = target;
  }
  function stopIndexAt(p, dir) {
    // next (dir > 0) / previous (dir < 0) stop from scroll position p
    if (dir > 0) { for (let k = 0; k < n; k++) if (plateauMid(k) > p + 0.5) return k; return n - 1; }
    for (let k = n - 1; k >= 0; k--) if (plateauMid(k) < p - 0.5) return k;
    return 0;
  }

  // --- input ---
  let rmLock = 0; // reduced motion: one gesture = one stop
  function scrollBy(m) {
    if (isCardOpen()) return;
    if (!sailing) { if (m <= 0) return; board(); }
    if (boarding < 1 || hold > 0) return; // a stop is being presented: let it settle
    seeking = false;                       // scrolling takes over from a goTo() trip
    sailHint.hidden = true;
    if (reducedMotion) {
      const now = performance.now();
      if (now < rmLock) return;
      rmLock = now + 450;
      goTo(stopIndexAt(target, Math.sign(m)));
      return;
    }
    target = Math.min(P_END, Math.max(0, target + m));
  }

  function onWheel(e) {
    if (isCardOpen()) return;
    const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
    if (!sailing) {
      if (!openingEl) return;                 // free exploration: the wheel is left alone
      e.preventDefault();
      if (!openingReady || px <= 0) return;   // still loading, or scrolling up
    } else e.preventDefault();
    scrollBy(px * WHEEL_M_PER_PX);
  }
  canvas.addEventListener('wheel', onWheel, { passive: false });

  // Touch / pen / mouse drag on the water while sailing. A short tap picks a lantern.
  let dragId = null, lastY = 0, lastT = 0, vel = 0, moved = 0, downX = 0, downY = 0;
  let openSwipe = null;
  function onDown(e) {
    if (openingEl && !sailing) { if (openingReady) openSwipe = { id: e.pointerId, y: e.clientY }; return; }
    if (!sailing || isCardOpen()) return;
    dragId = e.pointerId; lastY = downY = e.clientY; downX = e.clientX; lastT = performance.now(); vel = 0; moved = 0; fling = 0;
  }
  function onMove(e) {
    if (openSwipe && e.pointerId === openSwipe.id && openSwipe.y - e.clientY > 40) {
      openSwipe = null; board(); goTo(0); return;
    }
    if (e.pointerId !== dragId) return;
    const now = performance.now();
    const dy = lastY - e.clientY; // up = forward
    moved += Math.abs(dy);
    const m = dy * TOUCH_M_PER_PX;
    scrollBy(m);
    const dt = Math.max(1, now - lastT) / 1000;
    vel = vel * 0.6 + (m / dt) * 0.4;
    lastY = e.clientY; lastT = now;
  }
  function onUp(e) {
    if (openSwipe && e.pointerId === openSwipe.id) openSwipe = null;
    if (e.pointerId !== dragId) return;
    dragId = null;
    if (moved < 8 && Math.hypot(e.clientX - downX, e.clientY - downY) < 8) {
      // a tap on the boat itself while sailing changes nothing (never restarts it)
      const r = canvas.getBoundingClientRect();
      hoverNdc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      pickRc.setFromCamera(hoverNdc, camera);
      if (hitsBoat(pickRc.ray)) return;
      const i = pickLantern?.(e.clientX, e.clientY) ?? -1;
      const k = stops.findIndex((st) => st.lantern === i);
      if (k >= 0) goTo(k);
      else if (onRoam) { leaveBoat(); onRoam(e.clientX, e.clientY); } // open water: roam freely from here
      return;
    }
    if (!reducedMotion && hold <= 0 && performance.now() - lastT < 120) fling = Math.max(-25, Math.min(25, vel));
  }
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  function onKey(e) {
    if (!sailing || isCardOpen() || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable], [role="menu"], [role="listbox"]')) return;
    // A focused button or link keeps Space / Enter (they press it). Arrows and
    // Page keys do nothing on a button, so they still sail: after clicking a rail
    // dot or a panel button the focus stays there, and the keys must keep working.
    const onControl = !!e.target.closest?.('button, a');
    if (e.code === 'PageDown' || e.code === 'ArrowUp' || (e.code === 'Space' && !e.shiftKey && !onControl)) {
      e.preventDefault(); goTo(stopIndexAt(target, 1));
    } else if (e.code === 'PageUp' || e.code === 'ArrowDown' || (e.code === 'Space' && e.shiftKey && !onControl)) {
      e.preventDefault(); goTo(stopIndexAt(target, -1));
    } else if (e.code === 'Home') { e.preventDefault(); goTo(0); }
    else if (e.code === 'End') { e.preventDefault(); goTo(n - 1); }
    else if (e.code === 'Escape') leaveBoat();
    else if (/^(Key[WASD]|ArrowLeft|ArrowRight)$/.test(e.code)) leaveBoat(); // steering = roaming freely
  }
  addEventListener('keydown', onKey);

  startBtn.addEventListener('click', () => boardHere()); // carry on from where the boat is
  leaveBtn.addEventListener('click', leaveBoat);

  // --- camera director: behind the boat, turning to frame each stop ---
  let focusK = 0;
  function direct(want, wantLook, f) {
    // nearest plateau ahead or under the boat
    let k = 0, best = Infinity;
    for (let i = 0; i < n; i++) {
      const d = P < pa[i] ? pa[i] - P : P > pb[i] ? P - pb[i] : 0;
      if (d < best) { best = d; k = i; }
    }
    focusK = k;
    const st = stops[k];
    const w = P >= pa[k] && P <= pb[k] ? 1 : smooth(FOCUS_RANGE, 0.3, best);
    focus.set(st.look.x, st.lantern !== undefined ? 2.4 : st.zone === 'about' ? 2.6 : 1.2, st.look.z);
    tmp.set(focus.x - pos.x, 0, focus.z - pos.z).normalize();
    const dx = fwd.x + (tmp.x - fwd.x) * w * 0.75, dz = fwd.z + (tmp.z - fwd.z) * w * 0.75;
    const dl = Math.hypot(dx, dz) || 1;
    want.set(pos.x - (dx / dl) * (CAM_BEHIND + f.back), CAM_ABOVE + f.up, pos.z - (dz / dl) * (CAM_BEHIND + f.back));
    wantLook.set(pos.x + fwd.x * CAM_AHEAD, 1.0, pos.z + fwd.z * CAM_AHEAD).lerp(focus, w);
    return reducedMotion ? { pos: 30, look: 30 } : { pos: 3.0, look: 3.6 };
  }

  return {
    get sailing() { return sailing; },
    // A ray (free exploration) that hits the boat boards it: true if it did.
    tapBoat(ray) { if (sailing || openingEl || !hitsBoat(ray)) return false; boardHere(); return true; },
    get opening() { return !!openingEl; },
    closeOpening,
    glideIn() { if (!sailing) glideT = 0; boat.visible = true; },
    // The Awakening: the boat is not there yet in the lotus close-up (it glides in later).
    hideBoat() { if (!sailing) boat.visible = false; },
    endGlide() { glideT = -1; boat.visible = true; },
    leave: leaveBoat,
    goToLantern(i) { const k = stops.findIndex((st) => st.lantern === i); if (k >= 0) goTo(k); },
    goToZone(z) { const k = stops.findIndex((st) => st.zone === z); if (k >= 0) goTo(k); },
    update(dt) {
      time += dt;
      if (!sailing) { place(dt, false); updateBoardButton(); return; }
      if (boardShown) updateBoardButton();
      star.controlEnabled = false; // a closed card hands control back; the boat keeps it

      // Touch momentum, then follow the scroll target (speed-limited).
      if (fling) {
        scrollBy(fling * dt);
        fling *= Math.exp(-FLING_DECAY * dt);
        if (Math.abs(fling) < 0.2) fling = 0;
      }
      const step = (target - P) * (1 - Math.exp(-FOLLOW_RATE * dt));
      const prevP = P;
      P += Math.max(-MAX_SPEED * dt, Math.min(MAX_SPEED * dt, step));
      if (Math.abs(target - P) < 0.005) P = target;
      // Soft detent: gliding into a stop (either direction) settles there briefly.
      if (hold > 0) { hold -= dt; fling = 0; } // swipes made while a stop settles don't carry past it
      if (seeking && Math.abs(target - P) < 0.01) seeking = false;
      for (let k = 0; k < n && !seeking; k++) {
        const mid = plateauMid(k);
        if ((prevP < pa[k] && P >= pa[k] && target > mid) || (prevP > pb[k] && P <= pb[k] && target < mid)) {
          target = mid; fling = 0; hold = DWELL;
        }
      }
      place(dt, false);

      if (boarding < 1) {
        boarding = Math.min(1, boarding + dt / 0.8);
        const k = smooth(0, 1, boarding);
        star.position.lerpVectors(hopFrom, bow, k);
        star.position.y += Math.sin(k * Math.PI) * 1.2;
      } else {
        star.position.copy(bow);
      }

      // Arrivals (once each): the lantern lights as the boat glides in.
      for (let k = 0; k < n; k++) {
        if (!arrived[k] && P >= pa[k] - 0.4 && P <= pb[k] + 0.4 && (!seeking || Math.abs(plateauMid(k) - target) < 0.01)) {
          arrived[k] = true; onArrive(stops[k]); // a goTo() trip only lights where it is going
        }
      }
      // The stop panel: shown around each plateau, hidden in between.
      let show = -1;
      for (let k = 0; k < n; k++) if (P >= pa[k] - PANEL_RANGE && P <= pb[k] + PANEL_RANGE) show = k;
      if (show !== shownStop) {
        shownStop = show;
        if (show >= 0) { renderPanel(show); panel.hidden = false; requestAnimationFrame(() => panel.classList.add('show')); }
        else { panel.classList.remove('show'); panel.hidden = true; }
      }
      // Progress rail.
      railFill.style.height = `${(P / P_END) * 100}%`;
      for (let k = 0; k < n; k++) dots[k].classList.toggle('is-here', k === focusK && Math.abs(P - plateauMid(k)) < PLATEAU);
      for (let k = 0; k < n; k++) dots[k].classList.toggle('is-done', arrived[k]);
    },
    // Dev / test only.
    debug() { return { P, target, s, P_END, sailing, boarding, shownStop, arrived: arrived.slice() }; },
    dispose() {
      scene.remove(boat);
      for (const d of disposables) d.dispose();
      openingEl?.remove(); removeEventListener('keydown', onOpeningKey);
      startChip.remove(); rail.remove(); leaveBtn.remove(); sailHint.remove(); panel.remove(); boardBtn.remove();
      canvas.removeEventListener('pointermove', onHover);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      removeEventListener('keydown', onKey);
    },
  };
}
