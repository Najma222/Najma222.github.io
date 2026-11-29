import {
  WebGLRenderer, WebGLRenderTarget, Scene, PerspectiveCamera, Color, Vector2,
  ACESFilmicToneMapping, SRGBColorSpace, HalfFloatType,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { pixelRatioFor } from './quality.js';

// Bloom only catches HDR values well above the scene (the star core and halo,
// its glint, the shore glow line, later ignited lanterns). The twilight sky
// and lake sit below the threshold so they are never washed out.
const BLOOM = { strength: 0.55, radius: 0.4, threshold: 1.05 };

// Owns the WebGL renderer, scene and camera, and keeps them sized to the container.
// On tiers with bloom, frames go RenderPass -> UnrealBloomPass -> OutputPass
// (OutputPass applies tone mapping + sRGB); otherwise straight to the screen.
export function createRenderer(container, settings, { antialias = true } = {}) {
  const renderer = new WebGLRenderer({ antialias, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.4; // main.js sets it from the Brightness step (>= 1.2)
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
  }

  function buildComposer() {
    disposeComposer();
    if (!current.bloom) return;
    const [w, h] = size();
    const pr = renderer.getPixelRatio();
    // The composer's targets bypass the canvas's antialiasing, so the high tier
    // gets MSAA on its own target instead.
    const target = new WebGLRenderTarget(w * pr, h * pr, {
      type: HalfFloatType,
      samples: current.name === 'high' ? 4 : 0,
    });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new Vector2(w, h), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    sizeComposer(w, h);
  }

  function sizeComposer(w, h) {
    if (!composer) return;
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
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
  addEventListener('orientationchange', scheduleResize);
  screen.orientation?.addEventListener?.('change', scheduleResize);
  resize();
  buildComposer();

  return {
    renderer,
    scene,
    camera,
    canvas: renderer.domElement,
    render(dt) {
      if (composer) composer.render(dt);
      else renderer.render(scene, camera);
    },
    get bloom() { return !!composer; },
    applyQuality(next) { current = next; resize(); buildComposer(); },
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
