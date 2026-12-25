// Planar water reflection (EXPERIMENT, behind a switch: ?reflect=1).
// Each frame the scene's REFLECT_LAYER (sky dome + moon, distant ridge, bank,
// garden structures, lanterns) is rendered from a camera mirrored in the water
// plane (y = 0) into a reduced-resolution target; the water shader samples it
// with its own ripple normals for distortion (water.js). Maths follows three's
// Reflector (mirrored camera + oblique near plane, so nothing below the water
// leaks in). Cost: one extra render of that layer at `scale` x the canvas size.
import {
  HalfFloatType, LinearFilter, Matrix4, PerspectiveCamera, Plane, Vector3, Vector4,
  WebGLRenderTarget,
} from 'three';
import { REFLECT_LAYER } from './layers.js';

export function createReflection(renderer, scene, camera, scale) {
  const target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: true,
  });
  target.texture.generateMipmaps = false;
  const mirror = new PerspectiveCamera();
  mirror.layers.set(REFLECT_LAYER);
  // Shared with the water shader (uniform objects).
  const uniforms = {
    tReflect: { value: target.texture },
    uReflectMatrix: { value: new Matrix4() },
  };

  // Reused every frame (no allocations in update).
  const normal = new Vector3(0, 1, 0);
  const planePoint = new Vector3(0, 0, 0);
  const camPos = new Vector3(), view = new Vector3(), lookAt = new Vector3(), tgt = new Vector3();
  const rot = new Matrix4();
  const plane = new Plane();
  const clip = new Vector4(), q = new Vector4();
  const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  function setSize(w, h) {
    const pr = renderer.getPixelRatio();
    target.setSize(Math.max(1, Math.round(w * pr * scale)), Math.max(1, Math.round(h * pr * scale)));
  }

  function update() {
    camPos.setFromMatrixPosition(camera.matrixWorld);
    if (camPos.y <= 0.01) return; // never happens in play (camera above water)
    view.copy(planePoint).sub(camPos).reflect(normal).negate().add(planePoint);
    rot.extractRotation(camera.matrixWorld);
    lookAt.set(0, 0, -1).applyMatrix4(rot).add(camPos);
    tgt.copy(planePoint).sub(lookAt).reflect(normal).negate().add(planePoint);
    mirror.position.copy(view);
    mirror.up.set(0, 1, 0).applyMatrix4(rot).reflect(normal);
    mirror.lookAt(tgt);
    mirror.far = camera.far;
    mirror.updateMatrixWorld();
    mirror.projectionMatrix.copy(camera.projectionMatrix);

    const tm = uniforms.uReflectMatrix.value;
    tm.copy(bias).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);

    // Oblique near plane = the water surface (Lengyel).
    plane.setFromNormalAndCoplanarPoint(normal, planePoint).applyMatrix4(mirror.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = mirror.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    p[2] = clip.x; p[6] = clip.y; p[10] = clip.z + 1 - 0.003; p[14] = clip.w;

    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    renderer.render(scene, mirror);
    renderer.setRenderTarget(prev);
  }

  return {
    uniforms,
    setSize,
    update,
    dispose() { target.dispose(); },
  };
}
