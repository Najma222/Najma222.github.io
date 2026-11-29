// Dev-only readout (imported only when import.meta.env.DEV). Toggle with the ` key.
// Shift+K simulates a WebGL context loss, restored after 2 s.
import { quality } from './quality.js';

export function attachDevStats(root, loop, renderer, ctx) {
  const box = document.createElement('div');
  box.className = 'dev-stats';
  box.setAttribute('aria-hidden', 'true');
  root.append(box);

  let acc = 0;
  let frames = 0;
  loop.add((dt) => {
    acc += dt;
    frames++;
    if (acc < 0.5) return; // text update twice a second, not per frame
    const r = renderer.info.render;
    const m = renderer.info.memory;
    box.textContent =
      `${quality.tier}${quality.forced ? ' (forced)' : ''}${ctx?.bloom ? ' +bloom' : ''} · ${Math.round(frames / acc)} fps` +
      ` · probe ${quality.probeFps ?? '…'} · ${r.calls} draws · ${r.triangles} tris` +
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
