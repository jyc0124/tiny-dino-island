import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { rng } from './noise';
import { HILL, POND, WORLD, type Terrain } from './terrain';
import { ZONES, gauss } from './zones';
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
  // 꽃 (충돌 없음)
  const petal = [new THREE.Color('#ffb3c7'), new THREE.Color('#fff1a8'), new THREE.Color('#c9b6ff'), new THREE.Color('#ffffff')];
  const flower = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.16, 0), new THREE.MeshStandardMaterial({ flatShading: true }), flowers.length);
  flowers.forEach((f, i) => {
    tmp.position.set(f.x, terrain.heightAt(f.x, f.z) + 0.15, f.z); tmp.scale.setScalar(1); tmp.rotation.set(0, 0, 0); tmp.updateMatrix();
    flower.setMatrixAt(i, tmp.matrix); flower.setColorAt(i, petal[f.c]);
  });

  scene.add(flower);
  return { trees: trees.length, rocks: rocks.length, flowers: flowers.length, rockMeshes };
}
