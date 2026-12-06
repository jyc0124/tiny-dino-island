import * as THREE from 'three/webgpu';

export type Backend = 'WebGPU' | 'WebGL2';

/**
 * WebGPURenderer 를 만든다. WebGPU 가 없으면 three.js 가 WebGL2 백엔드로 자동 전환한다.
 * 주소에 ?renderer=webgl 이 있으면 WebGL2 를 강제한다.
 */
export async function createRenderer(parent: HTMLElement) {
  const params = new URLSearchParams(location.search);
  const forceWebGL = params.get('renderer') === 'webgl';
  // ?gpu 이면 GPU 시간 측정(타임스탬프 쿼리)을 켠다 — 디버그 벤치마크 전용
  const trackTimestamp = params.has('gpu');
  const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL, powerPreference: 'high-performance', trackTimestamp });
  await renderer.init();
  const backend: Backend = 'isWebGPUBackend' in renderer.backend && renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  parent.appendChild(renderer.domElement);
  return { renderer, backend };
}
