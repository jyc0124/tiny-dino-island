import './style.css';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { QUALITY, TARGET_FPS, defaultQuality, type QualityLevel } from './lib/quality';
import { createGltfLoader } from './lib/loaders';

await RAPIER.init();

const app = document.querySelector<HTMLDivElement>('#app')!;
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5e0);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1000);

scene.add(new THREE.HemisphereLight(0xffffff, 0x445533, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 2.5);
sun.position.set(30, 50, 20);
scene.add(sun);

// 바닥 + 물리
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x5c8a4a }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
world.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.1, 200).setTranslation(0, -0.1, 0));

// 플레이어(캡슐) — 위치 같은 순간 상태는 메모리에만 두고 DB에 쓰지 않는다
const player = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 1, 8, 16), new THREE.MeshStandardMaterial({ color: 0xf2c14e }));
player.castShadow = true;
scene.add(player);
const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 3, 0).lockRotations());
world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), body);

// 품질 3단계
function applyQuality(level: QualityLevel) {
  const q = QUALITY[level];
  renderer.setPixelRatio(Math.min(devicePixelRatio, q.pixelRatio));
  renderer.shadowMap.enabled = q.shadows;
  sun.castShadow = q.shadows;
  sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
  camera.far = q.drawDistance;
  camera.updateProjectionMatrix();
  localStorage.setItem('quality', level);
}
let quality = defaultQuality();
applyQuality(quality);

const hud = document.createElement('div');
hud.className = 'hud';
hud.innerHTML = `WASD로 이동 · 목표 ${TARGET_FPS}fps
  <label>품질<select id="q"><option value="low">낮음</option><option value="medium">보통</option><option value="high">높음</option></select></label>`;
document.body.appendChild(hud);
const select = hud.querySelector<HTMLSelectElement>('#q')!;
select.value = quality;
select.onchange = () => applyQuality((quality = select.value as QualityLevel));

// GLB 로더 준비 (예: loader.loadAsync(mediaUrl('models/world.glb')))
export const gltfLoader = createGltfLoader(renderer);

const keys = new Set<string>();
addEventListener('keydown', (e) => keys.add(e.code));
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const frameInterval = 1000 / TARGET_FPS;
let last = 0;
renderer.setAnimationLoop((now) => {
  if (now - last < frameInterval - 1) return;
  last = now;

  const speed = 6;
  const v = body.linvel();
  const x = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  const z = (keys.has('KeyS') ? 1 : 0) - (keys.has('KeyW') ? 1 : 0);
  body.setLinvel({ x: x * speed, y: v.y, z: z * speed }, true);

  world.step();
  const p = body.translation();
  player.position.set(p.x, p.y, p.z);
  camera.position.set(p.x, p.y + 4, p.z + 8);
  camera.lookAt(p.x, p.y + 1, p.z);
  renderer.render(scene, camera);
});
