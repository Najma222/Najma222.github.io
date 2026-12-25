// The opening (markup + styles inline in index.html, so it paints before any
// script): the portfolio title over the garden, a quiet loading line, then the two
// ways in. The loading line only reports real stages:
//   1. "Preparing the garden"  shaders compiled / total (renderer.warmup), before
//      the first frame is drawn;
//   2. "Lighting the lanterns" models loaded / total (DefaultLoadingManager), while
//      the garden is already visible; the choices do not wait for this stage.
// If the first frame takes too long, a recovery line offers the plain list.
import { DefaultLoadingManager } from 'three';
import { reducedMotion } from '../core/quality.js';

export const REVEAL_MS = 900; // matches the CSS transitions in index.html

export function createLoader(root, { onList } = {}) {
  if (!root) return null;
  const status = root.querySelector('.ld-status');
  const bar = root.querySelector('.ld-bar');
  const fill = root.querySelector('.ld-bar i');
  const stageEl = root.querySelector('.ld-stage');
  const recoverEl = root.querySelector('.ld-recover');
  root.querySelector('.ld-list')?.addEventListener('click', () => onList?.());

  let gone = false, visible = false, modelsDone = false;
  let models = { loaded: 0, total: 0 };

  function stage(text, fraction) {
    if (stageEl && stageEl.textContent !== text) stageEl.textContent = text;
    const f = Math.max(0, Math.min(1, fraction));
    if (fill) fill.style.transform = `scaleX(${f.toFixed(3)})`;
    bar?.setAttribute('aria-valuenow', String(Math.round(f * 100)));
    bar?.setAttribute('aria-label', text);
  }
  function showModels() {
    if (!visible || !status) return;
    if (modelsDone || models.total === 0) { status.hidden = true; return; }
    status.hidden = false;
    stage(`Lighting the lanterns · ${models.loaded} of ${models.total}`, models.loaded / models.total);
  }

  DefaultLoadingManager.onProgress = (url, loaded, total) => {
    models = { loaded, total };
    showModels();
  };
  const prevOnLoad = DefaultLoadingManager.onLoad;
  DefaultLoadingManager.onLoad = () => { modelsDone = true; showModels(); prevOnLoad?.(); };
  DefaultLoadingManager.onError = (url) => {
    // Visitors never see this: every model has a fallback (or is decorative).
    if (import.meta.env.DEV) console.warn(`[loader] failed to load ${url}`);
  };

  return {
    // Stage 1: shader warm-up before the first frame.
    compileProgress(i, n) {
      if (!visible) stage('Preparing the garden…', n ? i / n : 0);
    },
    // The garden is drawn: the night-sky stand-in fades, stage 2 (if any) shows.
    sceneVisible() {
      if (visible) return;
      visible = true;
      root.classList.add('scene');
      if (recoverEl) recoverEl.hidden = true;
      showModels();
    },
    // Taking too long: offer the plain list (the garden keeps trying behind it).
    recover() { if (!visible && !gone && recoverEl) recoverEl.hidden = false; },
    ready() {
      root.classList.remove('loading');
      root.classList.add('ready');
    },
    // Enter: the text slides away, the shade fades, then the element is removed.
    reveal() {
      if (gone) return;
      gone = true;
      root.classList.add('leaving');
      setTimeout(() => root.remove(), reducedMotion ? 0 : REVEAL_MS + 100);
    },
    get gone() { return gone; },
  };
}
