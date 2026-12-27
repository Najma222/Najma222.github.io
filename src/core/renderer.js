import {
  WebGLRenderer, WebGLRenderTarget, Scene, PerspectiveCamera, Color, Vector2,
  ACESFilmicToneMapping, AgXToneMapping, SRGBColorSpace, HalfFloatType,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { pixelRatioFor, onScaleChange } from './quality.js';
import { LOOK_BLENDER } from './look.js';
// ?perf=1: per-object shader compile times of the sequential warm-up (Firefox has no
// parallel compile), readable as window.__compileLog.
const COMPILE_LOG = typeof location !== 'undefined' && /[?&]perf=1/.test(location.search) ? (window.__compileLog = []) : null;

// Bloom only catches HDR values well above the scene (the star core and halo,
// its glint, the shore glow line, later ignited lanterns). The twilight sky
// and lake sit below the threshold so they are never washed out.
const BLOOM = { strength: 0.55, radius: 0.4, threshold: 1.05 };
// ?look=blender: AgX like Blender's render; bloom only a soft halo on lit paper,
// the moon and the star (Blender's own glow comes from AgX's highlight roll-off
// and real light on nearby surfaces, not from bloom).
const BLOOM_BLENDER = { strength: 0.42, radius: 0.55, threshold: 1.0 };

// Owns the WebGL renderer, scene and camera, and keeps them sized to the container.
// On tiers with bloom, frames go RenderPass -> UnrealBloomPass -> OutputPass
// (OutputPass applies tone mapping + sRGB); otherwise straight to the screen.
export function createRenderer(container, settings, { antialias = true } = {}) {
  const renderer = new WebGLRenderer({ antialias, powerPreference: 'high-performance' });
  renderer.toneMapping = LOOK_BLENDER ? AgXToneMapping : ACESFilmicToneMapping;
  renderer.toneMappingExposure = LOOK_BLENDER ? 1.0 : 1.4; // main.js sets it from the Brightness step (>= 1.2)
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', 'A moonlit twilight sky above a calm blue lake ringed by reeds and stones');
  container.append(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color(0x7f8fe0); // horizon glow (the sky dome covers it)

  const camera = new PerspectiveCamera(55, 1, 0.1, 600);

  let current = settings;
  let composer = null;
  let bloom = null;
  let fxaa = null;
  const resizeListeners = [];

  function size() {
    return [container.clientWidth || innerWidth, container.clientHeight || innerHeight];
  }

  function disposeComposer() {
    if (!composer) return;
    for (const pass of composer.passes) pass.dispose?.();
    composer.dispose(); // its render targets
    composer = null;
    bloom = null;
    fxaa = null;
  }

  function buildComposer() {
    disposeComposer();
    if (!current.bloom) return;
    const [w, h] = size();
    const pr = renderer.getPixelRatio();
    // The composer's targets bypass the canvas's antialiasing. A multisampled
    // (MSAA) half-float target drew NOTHING on some renderers (a blank garden on
    // the high tier, no error logged), so the high tier gets FXAA at the end of
    // the chain instead: cheap and supported everywhere.
    const target = new WebGLRenderTarget(w * pr, h * pr, { type: HalfFloatType });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    const B = LOOK_BLENDER ? BLOOM_BLENDER : BLOOM;
    bloom = new UnrealBloomPass(new Vector2(w, h), B.strength, B.radius, B.threshold);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    fxaa = current.name === 'high' ? new ShaderPass(FXAAShader) : null; // after tone mapping (LDR input)
    if (fxaa) composer.addPass(fxaa);
    sizeComposer(w, h);
  }

  function sizeComposer(w, h) {
    if (!composer) return;
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    if (fxaa) fxaa.material.uniforms.resolution.value.set(1 / (w * renderer.getPixelRatio()), 1 / (h * renderer.getPixelRatio()));
    // Medium tier: blur at a lower resolution (bloom is soft anyway).
    if (current.bloomScale < 1) {
      const pr = renderer.getPixelRatio() * current.bloomScale;
      bloom.setSize(w * pr, h * pr);
    }
  }

  function resize() {
    const [w, h] = size();
    renderer.setPixelRatio(pixelRatioFor(current));
    renderer.setSize(w, h, false); // CSS sizes the canvas to 100%
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    sizeComposer(w, h);
    for (let i = 0; i < resizeListeners.length; i++) resizeListeners[i](w, h);
  }

  // Debounced: mobile browsers fire resize many times while the URL bar moves
  // and during rotation.
  let pending = 0;
  function scheduleResize() {
    clearTimeout(pending);
    pending = setTimeout(resize, 120);
  }
  addEventListener('resize', scheduleResize);
  // Render scale (quality.js): just resize, nothing rebuilt. Applied at the start of
  // the next render, so the cleared canvas is redrawn in the same frame (resizing
  // between frames showed one blank frame: a flash of the page background).
  let scaleDirty = false;
  onScaleChange(() => { scaleDirty = true; });
  addEventListener('orientationchange', scheduleResize);
  screen.orientation?.addEventListener?.('change', scheduleResize);
  resize();
  buildComposer();

  // Shader warm-up bookkeeping: materials already compiled (see warmup()).
  const warmed = new WeakSet();
  function materialsOf(o) { return Array.isArray(o.material) ? o.material : [o.material]; }
  // visibleOnly: only what the next frame would draw (an object and all its
  // parents visible); hidden things (sparks, constellation...) can wait.
  function unwarmed(firstOnly = false, visibleOnly = false) {
    const out = [];
    const seen = new Set();
    (visibleOnly ? scene.traverseVisible : scene.traverse).call(scene, (o) => {
      if (firstOnly && out.length) return;
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.material) return;
      const mats = materialsOf(o);
      if (mats.every((m) => warmed.has(m))) return;
      const key = mats.map((m) => m.uuid).join();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(o);
    });
    return out;
  }
  function markWarm(objs) { for (const o of objs) for (const m of materialsOf(o)) warmed.add(m); }

  return {
    renderer,
    scene,
    camera,
    canvas: renderer.domElement,
    render(dt) {
      if (scaleDirty) { scaleDirty = false; resize(); }
      if (composer) composer.render(dt);
      else renderer.render(scene, camera);
    },
    get bloom() { return !!composer; },
    applyQuality(next) { current = next; resize(); buildComposer(); },
    // Compile every material's shader now (during the intro) instead of the first
    // time each object comes into view, which froze the page for a moment each
    // time (worst with ?reflect=1). With bloom the scene renders into the
    // composer's target, so compile against it to build the variants it uses.
    //
    // With KHR_parallel_shader_compile (Chrome) compileAsync runs off the main
    // thread. Without it (Firefox: no parallel compile, no on-disk shader cache)
    // compiling everything at once froze the tab for many seconds on a slow PC,
    // so compile a few objects at a time, force each link to finish, and yield a
    // frame between slices: the loading screen stays alive and shows progress.
    // onProgress(done, total) reports programs-in-progress for the loader.
    // { visibleOnly }: stage 1 (first frame) warms only what is visible.
    // { idle }: background pass, one object per idle moment, drawing continues.
    async warmup(onProgress, { visibleOnly = false, idle = false } = {}) {
      const withTarget = (fn) => {
        const prev = renderer.getRenderTarget();
        if (composer) renderer.setRenderTarget(composer.renderTarget1);
        try { return fn(); } finally { renderer.setRenderTarget(prev); }
      };
      // Parallel compile (Chrome): everything at once, off the main thread.
      const parallel = renderer.extensions.has('KHR_parallel_shader_compile');
      const objs = unwarmed(false, visibleOnly && !parallel);
      if (!objs.length) { onProgress?.(1, 1); return; }
      if (parallel) {
        try { await withTarget(() => renderer.compileAsync(scene, camera)); } catch { /* render compiles */ }
        markWarm(objs);
        onProgress?.(1, 1);
        return;
      }
      const gl = renderer.getContext();
      const programs = renderer.info.programs;
      let linked = programs ? programs.length : 0;
      for (let i = 0; i < objs.length;) {
        if (idle) await new Promise((r) => (window.requestIdleCallback || setTimeout)(r, { timeout: 400 }));
        const sliceEnd = performance.now() + (idle ? 0 : 24);
        do {
          const c0 = COMPILE_LOG ? performance.now() : 0, n0 = programs ? programs.length : 0;
          try { withTarget(() => renderer.compile(objs[i], camera, scene)); } catch { /* render compiles */ }
          // Finish the link now (a status query waits for it), not in the first frame.
          if (programs) for (; linked < programs.length; linked++) gl.getProgramParameter(programs[linked].program, gl.LINK_STATUS);
          if (COMPILE_LOG) {
            const o = objs[i], m = Array.isArray(o.material) ? o.material[0] : o.material;
            COMPILE_LOG.push({ name: o.name || o.parent?.name || o.type, mat: m?.type, programs: (programs ? programs.length : 0) - n0, ms: Math.round(performance.now() - c0) });
          }
          markWarm([objs[i]]);
          i++;
        } while (i < objs.length && performance.now() < sliceEnd);
        onProgress?.(i, objs.length);
        await new Promise((r) => setTimeout(r, 0)); // let the page paint
      }
    },
    // Objects added since the last warm-up (models that arrived): render them only
    // after warmup() has compiled their shaders, or the frame that first shows them
    // would compile them all at once.
    hasUnwarmed() { return unwarmed(true, true).length > 0; },
    onResize(fn) { resizeListeners.push(fn); fn(...size()); },
    dispose() {
      clearTimeout(pending);
      removeEventListener('resize', scheduleResize);
      removeEventListener('orientationchange', scheduleResize);
      screen.orientation?.removeEventListener?.('change', scheduleResize);
      disposeComposer();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
