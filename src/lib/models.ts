import * as THREE from 'three/webgpu';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mediaUrl } from './media';
import { applySurfaces } from './surfaces';
import adventurerUrl from '../assets/models/adventurer.glb?url';
import trexUrl from '../assets/models/trex.glb?url';
import triceratopsUrl from '../assets/models/triceratops.glb?url';
import apatosaurusUrl from '../assets/models/apatosaurus.glb?url';
import stegosaurusUrl from '../assets/models/stegosaurus.glb?url';

/** 게임용 모델 (빌드 시 해시 이름으로 dist/assets 에 들어감) */
export const MODEL_URLS = {
  adventurer: adventurerUrl,
  trex: trexUrl,
  triceratops: triceratopsUrl,
  apatosaurus: apatosaurusUrl,
  stegosaurus: stegosaurusUrl,
} as const;
export type ModelId = keyof typeof MODEL_URLS;

export interface LoadedModel {
  root: THREE.Group;
  clips: THREE.AnimationClip[];
}

/** 모델을 불러와 키(height m)에 맞게 크기를 맞추고, 발이 y=0 에 오게 한다 */
export async function loadModel(loader: GLTFLoader, id: ModelId, height: number): Promise<LoadedModel> {
  const gltf = await loader.loadAsync(mediaUrl(MODEL_URLS[id]));
  const model = gltf.scene;
  model.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
  });
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const s = height / size.y;
  model.scale.setScalar(s);
  model.position.y = -box.min.y * s;
  applySurfaces(model, id === 'adventurer' ? 'adventurer' : 'scales', height);
  const root = new THREE.Group();
  root.add(model);
  return { root, clips: gltf.animations };
}

/** 이름 끝으로 역할 찾기: 'TRex_Walk', 'Walk' 모두 'Walk' 로 */
export function findClip(clips: THREE.AnimationClip[], role: string) {
  return clips.find((c) => c.name === role || c.name.endsWith(`_${role}`));
}
