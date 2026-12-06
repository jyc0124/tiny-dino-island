import type { WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/**
 * GLB(Meshopt/Draco) + KTX2 로더.
 * Draco·Basis 디코더는 three.js 가 빌드에 해시 이름으로 함께 넣어 준다(dist/assets).
 * 모델·텍스처 주소는 반드시 mediaUrl() 로 만든다: loader.loadAsync(mediaUrl('models/world.glb'))
 */
export function createGltfLoader(renderer: WebGLRenderer): GLTFLoader {
  const ktx2 = new KTX2Loader().detectSupport(renderer);
  return new GLTFLoader().setDRACOLoader(new DRACOLoader()).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
}
