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
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', 'A starry night sky above a dark, still lake');
  container.append(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color(0x05040d);

  const camera = new PerspectiveCamera(55, 1, 0.1, 600);

  let current = settings;
  const resizeListeners = [];

  function resize() {
    const w = container.clientWidth || innerWidth;
    const h = container.clientHeight || innerHeight;
    renderer.setPixelRatio(pixelRatioFor(current));
    renderer.setSize(w, h, false); // CSS sizes the canvas to 100%
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    for (let i = 0; i < resizeListeners.length; i++) resizeListeners[i](w, h);
  }

  addEventListener('resize', resize);
  resize();

  return {
    renderer,
    scene,
    camera,
    canvas: renderer.domElement,
    render: () => renderer.render(scene, camera),
    applyQuality(next) { current = next; resize(); },
    onResize(fn) { resizeListeners.push(fn); },
    dispose() {
      removeEventListener('resize', resize);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
