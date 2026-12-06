import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { rng } from './noise';
import { HILL, POND, WORLD, type Terrain } from './terrain';
import { ZONES, gauss } from './zones';

const tmp = new THREE.Object3D();

/** 나무·바위·꽃(인스턴싱) + 충돌체. density 0~1 은 품질 설정 */
export function createProps(scene: THREE.Scene, world: RAPIER.World, terrain: Terrain, density: number) {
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

  // 나무: 줄기 + 둥근 잎
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.32, 2, 6), new THREE.MeshStandardMaterial({ color: '#6b4e3a', flatShading: true, roughness: 0.95 }), trees.length);
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.5, 0), new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 }), trees.length);
  const leaf = [new THREE.Color('#4f7f34'), new THREE.Color('#5d8c3a'), new THREE.Color('#6f9a3f'), new THREE.Color('#c48a9b')];
  trees.forEach((t, i) => {
    const y = terrain.heightAt(t.x, t.z);
    tmp.position.set(t.x, y + t.s, t.z); tmp.scale.setScalar(t.s); tmp.rotation.set(0, 0, 0); tmp.updateMatrix();
    trunk.setMatrixAt(i, tmp.matrix);
    tmp.position.set(t.x, y + 2.6 * t.s, t.z); tmp.rotation.set(0, i, 0); tmp.updateMatrix();
    crown.setMatrixAt(i, tmp.matrix);
    crown.setColorAt(i, leaf[i % 7 === 0 ? 3 : i % 3]);
    world.createCollider(RAPIER.ColliderDesc.cylinder(1.2 * t.s, 0.35 * t.s).setTranslation(t.x, y + 1.2 * t.s, t.z));
  });
  // 바위
  const rock = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: '#9b958b', flatShading: true, roughness: 0.9 }), rocks.length);
  rocks.forEach((r, i) => {
    const y = terrain.heightAt(r.x, r.z);
    tmp.position.set(r.x, y + r.s * 0.35, r.z); tmp.scale.set(r.s, r.s * 0.75, r.s); tmp.rotation.set(0, r.ry, 0); tmp.updateMatrix();
    rock.setMatrixAt(i, tmp.matrix);
    world.createCollider(RAPIER.ColliderDesc.ball(r.s * 0.85).setTranslation(r.x, y + r.s * 0.35, r.z));
  });
  // 꽃 (충돌 없음)
  const petal = [new THREE.Color('#ffb3c7'), new THREE.Color('#fff1a8'), new THREE.Color('#c9b6ff'), new THREE.Color('#ffffff')];
  const flower = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.16, 0), new THREE.MeshStandardMaterial({ flatShading: true }), flowers.length);
  flowers.forEach((f, i) => {
    tmp.position.set(f.x, terrain.heightAt(f.x, f.z) + 0.15, f.z); tmp.scale.setScalar(1); tmp.rotation.set(0, 0, 0); tmp.updateMatrix();
    flower.setMatrixAt(i, tmp.matrix); flower.setColorAt(i, petal[f.c]);
  });

  for (const m of [trunk, crown, rock]) { m.castShadow = true; m.receiveShadow = true; }
  scene.add(trunk, crown, rock, flower);
  return { trees: trees.length, rocks: rocks.length, flowers: flowers.length };
}
