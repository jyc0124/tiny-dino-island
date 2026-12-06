import * as THREE from 'three/webgpu';

export type Backend = 'WebGPU' | 'WebGL2';

/**
 * WebGPURenderer 를 만든다. WebGPU 가 없으면 three.js 가 WebGL2 백엔드로 자동 전환한다.
 * 주소에 ?renderer=webgl 이 있으면 WebGL2 를 강제한다.
 */
export async function createRenderer(parent: HTMLElement) {
  const forceWebGL = new URLSearchParams(location.search).get('renderer') === 'webgl';
  const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL, powerPreference: 'high-performance' });
  await renderer.init();
  const backend: Backend = 'isWebGPUBackend' in renderer.backend && renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  parent.appendChild(renderer.domElement);
  return { renderer, backend };
}
