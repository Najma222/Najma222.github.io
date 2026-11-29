// Dev-only readout (imported only when import.meta.env.DEV). Toggle with the ` key.
// Shows fps and renderer.info for one whole frame: with bloom, a frame is several
// renderer.render() calls, so auto-reset is turned off and we reset once per frame.
// Shift+K simulates a WebGL context loss, restored after 2 s.
import { quality } from './quality.js';

export function attachDevStats(root, loop, renderer, ctx) {
  const box = document.createElement('div');
  box.className = 'dev-stats';
  box.setAttribute('aria-hidden', 'true');
  root.append(box);

  renderer.info.autoReset = false;
  let acc = 0;
  let total = 0;
  let frames = 0;
  let calls = 0, tris = 0;
  loop.add((dt) => {
    // Updates run before render(), so info now holds the previous full frame.
    const r = renderer.info.render;
    calls = r.calls;
    tris = r.triangles;
    renderer.info.reset();

    acc += dt;
    frames++;
    total++;
    // Text twice a second (not per frame); plus an early one on frame 3, the
    // first whose counts cover a whole frame since auto-reset was switched off.
    if (acc < 0.5 && total !== 3) return;
    const m = renderer.info.memory;
    box.textContent =
      `${quality.tier}${quality.forced ? ' (forced)' : ''}${ctx?.bloom ? ' +bloom' : ''} · ${Math.round(frames / acc)} fps` +
      ` · probe ${quality.probeFps ?? '…'} · ${calls} draws · ${tris} tris` +
      ` · ${m.geometries} geo · ${m.textures} tex · dpr ${renderer.getPixelRatio()}`;
    acc = 0;
    frames = 0;
  });

  addEventListener('keydown', (e) => {
    if (e.key === '`') box.hidden = !box.hidden;
    if (e.key === 'K' && e.shiftKey) {
      const ext = renderer.getContext().getExtension('WEBGL_lose_context');
      if (!ext) return;
      ext.loseContext();
      setTimeout(() => ext.restoreContext(), 2000);
    }
  });
}
