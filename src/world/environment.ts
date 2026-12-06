import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { WORLD, type Terrain } from './terrain';

/** 수평선 근처 하늘색 — 안개 색을 여기에 맞춰 먼 땅이 하늘로 자연스럽게 녹아들게 */
export const HORIZON = new THREE.Color('#c4d8e6');

/** 조명·안개·섬 경계·캠프 */
export function createEnvironment(scene: THREE.Scene, world: RAPIER.World, terrain: Terrain) {
  scene.fog = new THREE.Fog(HORIZON, 80, 220);

  // 하늘 환경광(scene.environment)이 주변광을 맡고, 반구광은 땅에서 튀는 초록빛만 약하게
  scene.add(new THREE.HemisphereLight('#cfe3f5', '#8fae6e', 0.35));
  const sun = new THREE.DirectionalLight('#ffeacc', 4.5);
  sun.castShadow = true;
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -32; sc.right = sc.top = 32; sc.near = 1; sc.far = 200;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);

  // 바다·연못·폭포는 water.ts

  // 섬 경계: 보이지 않는 상자 링
  const R = WORLD.radius + 2, N = 48;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    world.createCollider(
      RAPIER.ColliderDesc.cuboid((Math.PI * R) / N + 0.5, 10, 0.5)
        .setTranslation(Math.cos(a) * R, 5, Math.sin(a) * R)
        .setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a + Math.PI / 2)),
    );
  }

  // 캠프: 텐트 · 모닥불 · 게시판
  const campY = terrain.heightAt(0, 0);
  const tent = new THREE.Mesh(new THREE.ConeGeometry(2.4, 2.8, 4), new THREE.MeshStandardMaterial({ color: '#c8794f', flatShading: true, roughness: 0.9 }));
  tent.position.set(-4, campY + 1.4, -3); tent.rotation.y = Math.PI / 4; tent.castShadow = true;
  world.createCollider(RAPIER.ColliderDesc.cuboid(1.6, 1.4, 1.6).setTranslation(-4, campY + 1.4, -3));
  const fire = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.2, 5), new THREE.MeshStandardMaterial({ color: '#8a6047' }));
    log.rotation.set(Math.PI / 2.6, (i / 6) * Math.PI * 2, 0);
    fire.add(log);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.9, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb347').multiplyScalar(4) })); // HDR: 빛 번짐 대상
  flame.position.y = 0.4; fire.add(flame);
  fire.position.set(3, campY + 0.2, 2);
  world.createCollider(RAPIER.ColliderDesc.cylinder(0.3, 0.7).setTranslation(3, campY + 0.3, 2));
  const sign = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.6, 0.15), new THREE.MeshStandardMaterial({ color: '#a77b5a' }));
  post.position.y = 0.8;
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 0.1), new THREE.MeshStandardMaterial({ color: '#f6e7c8' }));
  board.position.y = 1.5;
  sign.add(post, board); sign.position.set(4, campY, -4); sign.rotation.y = -0.6; sign.castShadow = true;
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.8, 1, 0.15).setTranslation(4, campY + 1, -4).setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.6, 0))));
  scene.add(tent, fire, sign);

  return { sun, flame };
}
