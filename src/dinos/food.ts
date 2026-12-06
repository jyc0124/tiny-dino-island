import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { rng } from '../world/noise';
import type { Terrain } from '../world/terrain';
import { ZONES } from '../world/zones';
import { FOODS, type FoodId } from './species';

const RESPAWN_SEC = 30;

function foodMesh(id: FoodId) {
  const g = new THREE.Group();
  if (id === 'fish') {
    // 통통한 몸통 + 갈라진 꼬리지느러미 + 등지느러미 + 양쪽 눈
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#6fa8e6', emissive: '#6fa8e6', emissiveIntensity: 0.12, roughness: 0.35, metalness: 0.2 });
    const finMat = new THREE.MeshStandardMaterial({ color: '#4f86c9', roughness: 0.5, side: THREE.DoubleSide });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 10), bodyMat);
    body.scale.set(1.7, 0.85, 0.55);
    const tailShape = new THREE.Shape();
    tailShape.moveTo(0, 0); tailShape.lineTo(-0.22, 0.17); tailShape.quadraticCurveTo(-0.15, 0, -0.22, -0.17); tailShape.lineTo(0, 0);
    const tail = new THREE.Mesh(new THREE.ShapeGeometry(tailShape), finMat); tail.position.x = -0.3;
    const finShape = new THREE.Shape();
    finShape.moveTo(-0.12, 0); finShape.quadraticCurveTo(-0.02, 0.14, 0.1, 0); finShape.lineTo(-0.12, 0);
    const fin = new THREE.Mesh(new THREE.ShapeGeometry(finShape), finMat); fin.position.y = 0.15;
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#1d2433', roughness: 0.2 });
    const eyeWhite = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 });
    for (const sz of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), eyeWhite); w.position.set(0.22, 0.04, sz * 0.085);
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), eyeMat); e.position.set(0.235, 0.045, sz * 0.115);
      g.add(w, e);
    }
    g.add(body, tail, fin);
    g.rotation.z = 0.15;
  } else if (id === 'berry') {
    // 블루베리 다섯 알 송이 + 꼭지(별 모양 홈) + 잎 한 장
    const berryMat = new THREE.MeshStandardMaterial({ color: '#4b5fd1', emissive: '#4b5fd1', emissiveIntensity: 0.12, roughness: 0.45 });
    const crownMat = new THREE.MeshStandardMaterial({ color: '#2a2f6b', roughness: 0.8 });
    const ball = new THREE.SphereGeometry(0.1, 14, 10), crown = new THREE.CylinderGeometry(0.03, 0.02, 0.02, 5);
    const spots: [number, number, number][] = [[0, 0.17, 0], [0.11, 0.06, 0.05], [-0.1, 0.06, 0.07], [0.02, 0.05, -0.11], [0, -0.03, 0.02]];
    for (const [x, y, z] of spots) {
      const b = new THREE.Mesh(ball, berryMat); b.position.set(x, y, z);
      const c = new THREE.Mesh(crown, crownMat); c.position.set(x * 1.35, y + 0.095, z * 1.35);
      g.add(b, c);
    }
    const leafMat = new THREE.MeshStandardMaterial({ color: '#5aa850', roughness: 0.6, side: THREE.DoubleSide });
    const ls = new THREE.Shape();
    ls.moveTo(0, 0); ls.bezierCurveTo(0.08, 0.04, 0.08, 0.16, 0, 0.22); ls.bezierCurveTo(-0.08, 0.16, -0.08, 0.04, 0, 0);
    const leaf = new THREE.Mesh(new THREE.ShapeGeometry(ls, 6), leafMat);
    leaf.position.set(0.04, 0.26, 0); leaf.rotation.set(-0.5, 0.4, -0.6);
    g.add(leaf);
    g.scale.setScalar(1.25);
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
    // 빨간 갓 + 흰 점 + 아래쪽 주름 + 아래가 조금 굵은 대
    const stemMat = new THREE.MeshStandardMaterial({ color: '#f5ecd8', roughness: 0.7 });
    const capMat = new THREE.MeshStandardMaterial({ color: '#e2483f', emissive: '#e2483f', emissiveIntensity: 0.12, roughness: 0.45 });
    const dotMat = new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.6 });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.09, 0.24, 12), stemMat);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), capMat);
    cap.scale.set(1, 0.8, 1); cap.position.y = 0.1;
    const gills = new THREE.Mesh(new THREE.CircleGeometry(0.215, 18), new THREE.MeshStandardMaterial({ color: '#efe0c4', roughness: 0.9 }));
    gills.rotation.x = Math.PI / 2; gills.position.y = 0.1;
    g.add(stem, cap, gills);
    const dot = new THREE.SphereGeometry(0.03, 8, 6);
    for (let i = 0; i < 7; i++) {
      // 갓 겉면 위의 점(위에서 본 각도 a, 기울기 t)
      const a = i * 2.4, t = i === 0 ? 0 : 0.55 + (i % 2) * 0.35;
      const nx = Math.sin(t) * Math.cos(a), ny = Math.cos(t), nz = Math.sin(t) * Math.sin(a);
      const d = new THREE.Mesh(dot, dotMat);
      d.position.set(nx * 0.22, 0.1 + ny * 0.22 * 0.8, nz * 0.22);
      d.scale.set(1, 0.45, 1);
      d.lookAt(d.position.x + nx, d.position.y + ny, d.position.z + nz); d.rotateX(Math.PI / 2);
      g.add(d);
    }
    g.scale.setScalar(1.2);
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
