import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { WORLD, type Terrain } from './terrain';
import { ZONES } from './zones';

export const SKY = new THREE.Color('#aedcf7');

/** 하늘·조명·바다·섬 경계·캠프·폭포 */
export function createEnvironment(scene: THREE.Scene, world: RAPIER.World, terrain: Terrain) {
  scene.background = SKY;
  scene.fog = new THREE.Fog(SKY, 80, 220);

  scene.add(new THREE.HemisphereLight('#d6efff', '#b9d99c', 1.6));
  const sun = new THREE.DirectionalLight('#fff0d6', 2.4);
  sun.position.set(30, 60, 20);
  sun.castShadow = true;
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -40; sc.right = sc.top = 40; sc.near = 1; sc.far = 160;
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);

  // 바다
  const sea = new THREE.Mesh(
    new THREE.CircleGeometry(400, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#7fd0e6', transparent: true, opacity: 0.85, roughness: 0.25 }),
  );
  sea.position.y = 0.05;
  scene.add(sea);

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
  const tent = new THREE.Mesh(new THREE.ConeGeometry(2.4, 2.8, 4), new THREE.MeshStandardMaterial({ color: '#ffb48a', flatShading: true }));
  tent.position.set(-4, campY + 1.4, -3); tent.rotation.y = Math.PI / 4; tent.castShadow = true;
  world.createCollider(RAPIER.ColliderDesc.cuboid(1.6, 1.4, 1.6).setTranslation(-4, campY + 1.4, -3));
  const fire = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.2, 5), new THREE.MeshStandardMaterial({ color: '#8a6047' }));
    log.rotation.set(Math.PI / 2.6, (i / 6) * Math.PI * 2, 0);
    fire.add(log);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.9, 6), new THREE.MeshBasicMaterial({ color: '#ffb347' }));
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

  // 폭포(장식): 언덕 북쪽 면을 따라 흐르는 물 + 연못
  const hillTop = terrain.heightAt(6, 38);
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(2.2, hillTop), new THREE.MeshStandardMaterial({ color: '#bfeaff', transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
  fall.position.set(6, hillTop / 2 + 0.6, ZONES.rocks.z - 2.5); fall.rotation.x = -0.35;
  const pond = new THREE.Mesh(new THREE.CircleGeometry(3.2, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8fd8ee', roughness: 0.2 }));
  pond.position.set(6, terrain.heightAt(6, ZONES.rocks.z - 6) + 0.08, ZONES.rocks.z - 6);
  scene.add(fall, pond);

  return { sun, flame };
}
