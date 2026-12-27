// Looking around in free exploration (followCam.addLook):
//   mouse: right-button drag (the context menu is already off on the canvas)
//   keys:  Q / E turn left / right, R or double-click re-centres the view
//   touch: two-finger drag (one finger still taps / steers the star)
// Never active while the boat sails (its camera is directed) or a card is open.
// Pointer Events only; nothing allocated per event beyond the event itself.
const RAD_PER_PX = 0.0042, KEY_RATE = 1.5; // rad / s while Q / E is held

export function createLookControls({ canvas, follow, enabled }) {
  const pts = new Map(); // touch pointers: id -> x, y
  let drag = null;       // mouse right-drag: { x, y }
  let keyDir = 0;
  let lastMid = null;

  function onDown(e) {
    if (!enabled()) return;
    if (e.pointerType === 'mouse' && e.button === 2) { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture?.(e.pointerId); e.preventDefault(); return; }
    if (e.pointerType === 'touch') { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) lastMid = mid(); }
  }
  function mid() { let x = 0, y = 0; for (const p of pts.values()) { x += p.x; y += p.y; } return { x: x / pts.size, y: y / pts.size }; }
  function onMove(e) {
    if (drag && e.pointerType === 'mouse') {
      follow.addLook((e.clientX - drag.x) * RAD_PER_PX, -(e.clientY - drag.y) * RAD_PER_PX * 0.6);
      drag.x = e.clientX; drag.y = e.clientY;
      return;
    }
    if (e.pointerType === 'touch' && pts.has(e.pointerId)) {
      pts.get(e.pointerId).x = e.clientX; pts.get(e.pointerId).y = e.clientY;
      if (pts.size === 2 && enabled()) {
        const m = mid();
        if (lastMid) follow.addLook(-(m.x - lastMid.x) * RAD_PER_PX * 1.2, (m.y - lastMid.y) * RAD_PER_PX * 0.7);
        lastMid = m;
      }
    }
  }
  function onUp(e) {
    if (drag && e.pointerType === 'mouse' && e.button === 2) { drag = null; canvas.releasePointerCapture?.(e.pointerId); }
    if (e.pointerType === 'touch') { pts.delete(e.pointerId); if (pts.size < 2) lastMid = null; }
  }
  const typing = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  function onKey(e) {
    if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey || !enabled()) return;
    if (e.code === 'KeyQ') keyDir = -1;
    else if (e.code === 'KeyE') keyDir = 1;
    else if (e.code === 'KeyR') follow.resetLook();
  }
  function onKeyUp(e) { if ((e.code === 'KeyQ' && keyDir < 0) || (e.code === 'KeyE' && keyDir > 0)) keyDir = 0; }
  function onDbl(e) { if (enabled()) { e.preventDefault(); follow.resetLook(); } }
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('dblclick', onDbl);
  addEventListener('keydown', onKey);
  addEventListener('keyup', onKeyUp);
  addEventListener('blur', () => { keyDir = 0; drag = null; pts.clear(); });

  return {
    update(dt) { if (keyDir && enabled()) follow.addLook(keyDir * KEY_RATE * dt, 0); },
    dispose() {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('dblclick', onDbl);
      removeEventListener('keydown', onKey);
      removeEventListener('keyup', onKeyUp);
    },
  };
}
