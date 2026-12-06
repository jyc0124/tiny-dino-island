import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { rng } from './noise';
import { HILL, POND, WORLD, type Terrain } from './terrain';
import { ZONES, gauss } from './zones';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRocks, type RockSpot } from './rocks';
import { createTrees, type TreeKind, type TreeSpot } from './trees';

const tmp = new THREE.Object3D();

/** 나무·바위·꽃(인스턴싱) + 충돌체. density 0~1 은 품질 설정 */
export function createProps(scene: THREE.Scene, world: RAPIER.World, terrain: Terrain, density: number, rockMaterial: THREE.Material) {
  const rand = rng(7);
  const trees: { x: number; z: number; s: number }[] = [];
  const rocks: { x: number; z: number; s: number; ry: number }[] = [];
  const flowers: { x: number; z: number; c: number }[] = [];

  // 연못과 폭포 물줄기 자리는 비워 둔다
  const wet = (x: number, z: number) => terrain.inPond(x, z, 1.5) || (Math.abs(x - HILL.x) < 2.2 && z > POND.z && z < HILL.z);
  const free = (x: number, z: number, r: number) =>
    !wet(x, z) &&
    Math.hypot(x, z) > ZONES.camp.radius + 2 &&
    [...trees, ...rocks].every((o) => Math.hypot(o.x - x, o.z - z) > r + o.s * 1.2) &&
    Object.values(ZONES).every((zn) => zn.id === 'camp' || Math.hypot(zn.x - x, zn.z - z) > 6); // 지역 중심은 비워 둠

  for (let i = 0; i < 900 && trees.length < 140 * density; i++) {
    const x = (rand() - 0.5) * WORLD.radius * 2, z = (rand() - 0.5) * WORLD.radius * 2;
    const y = terrain.heightAt(x, z);
    if (y < 1.3 || terrain.slopeAt(x, z) > 0.6) continue;
    const forest = gauss(x, z, ZONES.forest), meadow = gauss(x, z, ZONES.meadow);
    if (rand() > 0.15 + forest * 1.2 - meadow * 0.1) continue;
    const s = 0.8 + rand() * 0.6;
    if (free(x, z, 2.5)) trees.push({ x, z, s });
  }
  for (let i = 0; i < 600 && rocks.length < 45 * density; i++) {
    const x = (rand() - 0.5) * WORLD.radius * 2, z = (rand() - 0.5) * WORLD.radius * 2;
    if (terrain.heightAt(x, z) < 0.3) continue;
    if (rand() > 0.12 + gauss(x, z, ZONES.rocks) * 1.5) continue;
    const s = 0.5 + rand() * 1.1;
    if (free(x, z, 1.5)) rocks.push({ x, z, s, ry: rand() * Math.PI });
  }
  for (let i = 0; i < 2000 && flowers.length < 260 * density; i++) {
    const x = ZONES.meadow.x + (rand() - 0.5) * 34, z = ZONES.meadow.z + (rand() - 0.5) * 34;
    if (terrain.heightAt(x, z) < 1 || terrain.inPond(x, z, 0.5) || rand() > gauss(x, z, ZONES.meadow) * 1.4) continue;
    flowers.push({ x, z, c: Math.floor(rand() * 4) });
  }

  // 나무: 코드로 만든 줄기·가지·잎 다발(trees.ts). 숲은 키 큰 나무, 가끔 꽃나무
  const spots: TreeSpot[] = trees.map((t, i) => {
    const forest = gauss(t.x, t.z, ZONES.forest);
    const kind: TreeKind = i % 7 === 0 ? 'blossom' : forest > 0.35 || i % 3 === 0 ? 'tall' : 'broad';
    return { x: t.x, y: terrain.heightAt(t.x, t.z), z: t.z, s: t.s * 0.95, kind, ry: rand() * Math.PI * 2 };
  });
  createTrees(scene, spots);
  for (const t of spots) world.createCollider(RAPIER.ColliderDesc.cylinder(1.2 * t.s, 0.3 * t.s).setTranslation(t.x, t.y + 1.2 * t.s, t.z));
  // 바위: 깎인 면 + 울퉁불퉁한 형상(rocks.ts). 재질은 지형 텍스처가 오면 바뀐다
  const rockSpots: RockSpot[] = rocks.map((r) => ({ x: r.x, y: terrain.heightAt(r.x, r.z), z: r.z, s: r.s, ry: r.ry }));
  const rockMeshes = createRocks(scene, rockSpots, rockMaterial);
  for (const r of rockSpots) world.createCollider(RAPIER.ColliderDesc.ball(r.s * 0.8).setTranslation(r.x, r.y + r.s * 0.15, r.z));
  // 꽃 (충돌 없음): 꽃잎 5장 원반(인스턴스 색) + 줄기·꽃술(정점 색). 풀 높이쯤에서 고개를 살짝 기울인다
  const petal = [new THREE.Color('#f3a6bd'), new THREE.Color('#f6e27a'), new THREE.Color('#b7a3f0'), new THREE.Color('#fbfaf3')];
  const shape = new THREE.Shape();
  for (let k = 0; k <= 60; k++) {
    const a = (k / 60) * Math.PI * 2, r = 0.085 * (0.45 + 0.55 * Math.abs(Math.cos(a * 2.5)));
    if (k === 0) shape.moveTo(r * Math.cos(a), r * Math.sin(a)); else shape.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  const head = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, 0.32, 0);
  const stem = new THREE.CylinderGeometry(0.008, 0.012, 0.32, 4).translate(0, 0.16, 0);
  const eye = new THREE.SphereGeometry(0.022, 6, 4).translate(0, 0.33, 0);
  const paint = (g: THREE.BufferGeometry, c: string) => {
    const col = new THREE.Color(c), n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.toArray(arr, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    g.deleteAttribute('uv');
    return g;
  };
  const stalk = mergeGeometries([paint(stem, '#4b6b2a'), paint(eye, '#e8b33a')])!;
  const heads = new THREE.InstancedMesh(head, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7 }), flowers.length);
  const stalks = new THREE.InstancedMesh(stalk, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), flowers.length);
  flowers.forEach((f, i) => {
    tmp.position.set(f.x, terrain.heightAt(f.x, f.z), f.z);
    tmp.rotation.set((rand() - 0.5) * 0.5, rand() * Math.PI * 2, (rand() - 0.5) * 0.5);
    tmp.scale.setScalar(0.8 + rand() * 0.5); tmp.updateMatrix();
    heads.setMatrixAt(i, tmp.matrix); heads.setColorAt(i, petal[f.c]);
    stalks.setMatrixAt(i, tmp.matrix);
  });
  heads.receiveShadow = stalks.receiveShadow = true;
  scene.add(heads, stalks);
    // 풀이 바위를 뚫고 나오지 않게 지울 자리
  const grassHoles = rockSpots.map((r) => ({ x: r.x, z: r.z, r: r.s * 0.85 }));
  // 카메라가 잎 속으로 들어가지 않게 쓰는 나무 윗부분(잎 덩어리) 근사 구. 물리 충돌체는 아님
  const crowns = spots.map((t) => {
    const tall = t.kind === 'tall';
    return { x: t.x, y: t.y + (tall ? 3.4 : 2.6) * t.s, z: t.z, r: (tall ? 1.6 : 2.1) * t.s };
  });
  return { trees: trees.length, rocks: rocks.length, flowers: flowers.length, rockMeshes, grassHoles, crowns };
}
