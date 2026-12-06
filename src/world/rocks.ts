import * as THREE from 'three/webgpu';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, rng } from './noise';

/**
 * 바위: 구를 몇 개의 평면으로 깎아(쪼개진 면) + 노이즈로 울퉁불퉁하게 만든 형상 3종.
 * 재질은 지형 텍스처가 로드되면 바위 텍스처 3면 투영 재질로 바뀐다(terrainMaterial.ts).
 */

export interface RockSpot { x: number; y: number; z: number; s: number; ry: number }

function rockGeometry(seed: number) {
  const rand = rng(seed);
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 3);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const planes = Array.from({ length: 5 }, () => ({
    n: new THREE.Vector3(rand() - 0.5, (rand() - 0.2) * 0.8, rand() - 0.5).normalize(),
    d: 0.62 + rand() * 0.25,
  }));
  const p = g.attributes.position, v = new THREE.Vector3();
  const ox = rand() * 50, oz = rand() * 50;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const bump = (fbm(v.x * 1.6 + ox, v.z * 1.6 + v.y * 1.3 + oz, 4) - 0.5) * 0.35;
    v.multiplyScalar(1 + bump);
    for (const { n, d } of planes) {
      const k = v.dot(n);
      if (k > d) v.addScaledVector(n, -(k - d)); // 평면 밖으로 나온 부분을 잘라 낸다
    }
    if (v.y < -0.25) v.y = -0.25 + (v.y + 0.25) * 0.3; // 바닥은 납작하게(땅에 박힘)
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export function createRocks(scene: THREE.Scene, spots: RockSpot[], material: THREE.Material) {
  const tmp = new THREE.Object3D();
  const meshes = [0, 1, 2].map((k) => {
    const list = spots.filter((_, i) => i % 3 === k);
    const m = new THREE.InstancedMesh(rockGeometry(31 + k * 13), material, list.length);
    list.forEach((r, i) => {
      tmp.position.set(r.x, r.y + r.s * 0.15, r.z);
      tmp.rotation.set(0, r.ry, 0);
      tmp.scale.set(r.s, r.s * 0.8, r.s);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
    });
    m.castShadow = m.receiveShadow = true;
    return m;
  });
  scene.add(...meshes);
  return meshes;
}
