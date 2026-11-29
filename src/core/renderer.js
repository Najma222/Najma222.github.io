import {
  WebGLRenderer, Scene, PerspectiveCamera, Color,
  ACESFilmicToneMapping, SRGBColorSpace,
} from 'three';
import { pixelRatioFor } from './quality.js';

// Owns the WebGL renderer, scene and camera, and keeps them sized to the container.
// Phase 2 swaps `render` for an EffectComposer on tiers with bloom.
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
  const resizeListeners = [];

  function size() {
    return [container.clientWidth || innerWidth, container.clientHeight || innerHeight];
  }

  function resize() {
    const [w, h] = size();
    renderer.setPixelRatio(pixelRatioFor(current));
    renderer.setSize(w, h, false); // CSS sizes the canvas to 100%
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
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

  return {
    renderer,
    scene,
    camera,
    canvas: renderer.domElement,
    render: () => renderer.render(scene, camera),
    applyQuality(next) { current = next; resize(); },
    onResize(fn) { resizeListeners.push(fn); fn(...size()); },
    dispose() {
      clearTimeout(pending);
      removeEventListener('resize', scheduleResize);
      removeEventListener('orientationchange', scheduleResize);
      screen.orientation?.removeEventListener?.('change', scheduleResize);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
