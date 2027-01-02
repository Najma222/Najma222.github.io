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
  // Two status lines: the waiting screen's (before the garden is drawn) and the
  // panel's (models still arriving behind the opening). Both show the same stage.
  const status = root.querySelector('.ld-act .ld-status');
  const bars = root.querySelectorAll('.ld-bar');
  const fills = root.querySelectorAll('.ld-bar i');
  const stageEls = root.querySelectorAll('.ld-stage');
  const recoverEl = root.querySelector('.ld-recover');
  root.querySelector('.ld-list')?.addEventListener('click', () => onList?.());

  let gone = false, visible = false, modelsDone = false, compiled = false;
  let models = { loaded: 0, total: 0 };

  function stage(text, fraction) {
    if (stageEls[0] && stageEls[0].textContent !== text) window.__sgProgress?.(); // the watchdog in index.html
    for (const s of stageEls) if (s.textContent !== text) s.textContent = text;
    const f = Math.max(0, Math.min(1, fraction));
    for (const i of fills) i.style.transform = `scaleX(${f.toFixed(3)})`;
    for (const b of bars) {
      b.classList.remove('idle'); // real numbers from here on (no fake progress)
      if (!b.hasAttribute('role')) continue;
      b.setAttribute('aria-valuenow', String(Math.round(f * 100)));
      b.setAttribute('aria-label', text);
    }
  }
  function showModels() {
    // before the garden is drawn: the waiting screen shows the models once shaders are done
    if (!visible) {
      if (!compiled) return;
      if (models.total && !modelsDone) stage(`Lighting the lanterns · ${models.loaded} of ${models.total}`, models.loaded / models.total);
      else stage('Setting the scene…', 1);
      return;
    }
    if (!status) return;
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
      if (!visible && !compiled) stage('Preparing the garden…', n ? i / n : 0);
    },
    // Stage 1 is over (the garden draws behind the veil): show the models' real count.
    compiled() { compiled = true; showModels(); },
    // The garden is drawn: the night-sky stand-in fades, stage 2 (if any) shows.
    sceneVisible() {
      if (visible) return;
      visible = true;
      root.classList.add('scene');
      root.classList.remove('failed', 'slow'); // it got there after all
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
