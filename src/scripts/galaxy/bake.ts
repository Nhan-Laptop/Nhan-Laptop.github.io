/* The disk light, dust lanes and nebula sheets are heavy procedural noise that never changes in
 * galaxy space. Evaluating them per pixel per frame was ~3/4 of the GPU cost, so each field is
 * rendered once into a half-float texture and only sampled while the camera moves. */
import * as THREE from 'three';
import { BAKE_VERT } from './shaders';

export interface BakedField {
  texture: THREE.Texture;
  dispose(): void;
}

/** Half-float targets are needed for the HDR range; without them callers keep the live shader. */
export function canBake(renderer: THREE.WebGLRenderer): boolean {
  return renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
}

/** Render `fragmentShader` over the square [-half, half]² (vPos) / [0, 1]² (vUv) once. */
export function bakeField(
  renderer: THREE.WebGLRenderer,
  fragmentShader: string,
  uniforms: Record<string, THREE.IUniform>,
  half: number,
  size: number,
): BakedField {
  const target = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: true,
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
    depthBuffer: false,
  });
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    vertexShader: BAKE_VERT,
    fragmentShader,
    defines: { BAKE: '' },
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
    uniforms: { ...uniforms, uHalf: { value: half } },
  });
  const quad = new THREE.Mesh(geometry, material);
  quad.frustumCulled = false;
  const scene = new THREE.Scene().add(quad);
  const camera = new THREE.Camera();

  const draw = () => {
    const previous = renderer.getRenderTarget();
    const color = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(previous);
    renderer.setClearColor(color, alpha);
  };
  draw();
  // A restored context comes back with empty textures.
  renderer.domElement.addEventListener('webglcontextrestored', draw);

  return {
    texture: target.texture,
    dispose() {
      renderer.domElement.removeEventListener('webglcontextrestored', draw);
      target.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
