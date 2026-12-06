import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { rng } from '../world/noise';
import type { Terrain } from '../world/terrain';
import { ZONES } from '../world/zones';
import { FOODS, type FoodId } from './species';

const RESPAWN_SEC = 30;

function foodMesh(id: FoodId) {
  const mat = new THREE.MeshStandardMaterial({ color: FOODS[id].color, flatShading: true, emissive: FOODS[id].color, emissiveIntensity: 0.15 });
  const g = new THREE.Group();
  if (id === 'fish') {
    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 0), mat); body.scale.set(1.6, 0.7, 0.6);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.3, 4), mat); tail.rotation.z = Math.PI / 2; tail.position.x = -0.45;
    g.add(body, tail);
  } else if (id === 'berry') {
    for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), mat); b.position.set(Math.cos(i * 1.6) * 0.14, (i % 2) * 0.12, Math.sin(i * 1.6) * 0.14); g.add(b); }
  } else if (id === 'leaf') {
    // 잎자루 하나에 잎 세 장(가운데 잎맥이 보이게 살짝 접힌 모양)
    const leafMat = new THREE.MeshStandardMaterial({ color: FOODS[id].color, emissive: FOODS[id].color, emissiveIntensity: 0.12, roughness: 0.6, side: THREE.DoubleSide });
    const veinMat = new THREE.MeshStandardMaterial({ color: '#3f7d34', roughness: 0.8 });
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(0.16, 0.08, 0.16, 0.3, 0, 0.42);
    shape.bezierCurveTo(-0.16, 0.3, -0.16, 0.08, 0, 0);
    const blade = new THREE.ShapeGeometry(shape, 8);
    // 가운데를 따라 접기(잎맥 쪽이 낮게) → 납작한 판보다 잎처럼 보인다
    const pos = blade.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.abs(pos.getX(i)) * 0.45);
    blade.computeVertexNormals();
    const vein = new THREE.CylinderGeometry(0.008, 0.012, 0.42, 4).translate(0, 0.21, 0.004);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.22, 5), veinMat);
    stem.position.y = -0.11;
    g.add(stem);
    [[0, 0.15], [0.75, 0.0], [-0.75, 0.0]].forEach(([tilt, lift], i) => {
      const leaf = new THREE.Group();
      leaf.add(new THREE.Mesh(blade, leafMat), new THREE.Mesh(vein, veinMat));
      const sc = i === 0 ? 1 : 0.8;
      leaf.scale.setScalar(sc);
      leaf.rotation.set(-0.35, 0, -tilt);
      leaf.position.y = lift;
      g.add(leaf);
    });
    g.scale.setScalar(1.4); // 멀리서도 잎으로 보이게
  } else {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.22, 6), new THREE.MeshStandardMaterial({ color: '#f5ecd8' }));
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), mat); cap.position.y = 0.1;
    g.add(stem, cap);
  }
  g.traverse((o) => { o.castShadow = true; });
  return g;
}

export interface FoodItem {
  food: FoodId;
  mesh: THREE.Group;
  sensor: RAPIER.Collider;
  x: number; y: number; z: number;
  respawnAt: number;
}

/**
 * 먹이: 지역마다 4개. 센서 콜라이더로 '주인공이 닿았다'만 감지해서 줍는다 (막지 않음).
 * 주우면 30초 뒤 같은 자리에 다시 생긴다.
 */
export class FoodField {
  readonly items: FoodItem[] = [];
  private time = 0;
  private world: RAPIER.World;

  constructor(scene: THREE.Scene, world: RAPIER.World, terrain: Terrain, foods: FoodId[]) {
    this.world = world;
    const rand = rng(42);
    for (const id of foods) {
      const zone = ZONES[FOODS[id].zone];
      let made = 0;
      for (let tries = 0; tries < 200 && made < 4; tries++) {
        const a = rand() * Math.PI * 2, r = 3 + rand() * zone.radius * 0.8;
        const x = zone.x + Math.cos(a) * r, z = zone.z + Math.sin(a) * r;
        const y = terrain.heightAt(x, z);
        if (y < 0.4 || terrain.slopeAt(x, z) > 0.5 || terrain.inPond(x, z, 0.8)) continue;
        if (this.items.some((it) => Math.hypot(it.x - x, it.z - z) < 3)) continue;
        const mesh = foodMesh(id);
        mesh.position.set(x, y + 0.4, z);
        scene.add(mesh);
        const sensor = world.createCollider(
          RAPIER.ColliderDesc.ball(0.75).setTranslation(x, y + 0.6, z).setSensor(true)
            .setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.DEFAULT | RAPIER.ActiveCollisionTypes.KINEMATIC_FIXED),
        );
        this.items.push({ food: id, mesh, sensor, x, y, z, respawnAt: 0 });
        made++;
      }
    }
  }

  /** 주인공 콜라이더와 겹친 먹이를 돌려준다(줍기). canPick=false 면 줍지 않음 */
  update(dt: number, player: RAPIER.Collider, canPick: boolean): FoodItem | null {
    this.time += dt;
    let picked: FoodItem | null = null;
    for (const it of this.items) {
      if (it.respawnAt) {
        if (this.time >= it.respawnAt) { it.respawnAt = 0; it.mesh.visible = true; it.sensor.setEnabled(true); }
        continue;
      }
      it.mesh.rotation.y += dt * 1.5;
      it.mesh.position.y = it.y + 0.4 + Math.sin(this.time * 2 + it.x) * 0.08;
      if (canPick && !picked && this.world.intersectionPair(it.sensor, player)) {
        picked = it;
        it.mesh.visible = false;
        it.sensor.setEnabled(false);
        it.respawnAt = this.time + RESPAWN_SEC;
      }
    }
    return picked;
  }
}
