import './style.css';
import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { createRenderer } from './render/renderer';
import { QUALITY, TARGET_FPS, defaultQuality, type QualityLevel } from './lib/quality';
import { Terrain } from './world/terrain';
import { createEnvironment } from './world/environment';
import { createProps } from './world/props';
import { PlayerController } from './player/controller';
import { Input } from './player/input';

const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');

await RAPIER.init();
const app = document.querySelector<HTMLDivElement>('#app')!;
const { renderer, backend } = await createRenderer(app);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 400);
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
world.timestep = 1 / 60;

// 섬
const terrain = new Terrain();
scene.add(terrain.mesh);
terrain.createCollider(world);
const env = createEnvironment(scene, world, terrain);
let quality: QualityLevel = defaultQuality();
const props = createProps(scene, world, terrain, QUALITY[quality].propDensity);

// 주인공 (기능②에서 모델·카메라로 교체)
const player = new PlayerController(world, 0, terrain.heightAt(0, 4) + 0.5, 4);
const avatar = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.9, 6, 12), new THREE.MeshStandardMaterial({ color: '#f2c14e' }));
avatar.castShadow = true;
scene.add(avatar);
const input = new Input();

function applyQuality(level: QualityLevel) {
  const q = QUALITY[level];
  renderer.setPixelRatio(Math.min(devicePixelRatio, q.pixelRatio));
  renderer.shadowMap.enabled = q.shadows;
  env.sun.castShadow = q.shadows;
  env.sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
  camera.far = q.drawDistance;
  (scene.fog as THREE.Fog).far = q.drawDistance;
  (scene.fog as THREE.Fog).near = q.drawDistance * 0.4;
  camera.updateProjectionMatrix();
  localStorage.setItem('quality', level);
}
applyQuality(quality);

// HUD
const hud = document.createElement('div');
hud.className = 'hud';
hud.innerHTML = `<b>Tiny Dino Island</b> · <span id="backend">${backend}</span> · 목표 ${TARGET_FPS}fps<span id="fps"></span>
  <label>품질<select id="q">${Object.entries(QUALITY).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select></label>
  <div class="hint">WASD 이동 · Shift 달리기 · Space 점프</div>`;
document.body.appendChild(hud);
const select = hud.querySelector<HTMLSelectElement>('#q')!;
select.value = quality;
select.onchange = () => { quality = select.value as QualityLevel; applyQuality(quality); }; // 소품 밀도는 새로고침 때 반영
const fpsEl = hud.querySelector<HTMLSpanElement>('#fps')!;

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// 루프: 물리는 고정 1/60초, 화면은 목표 fps로 제한
const frameInterval = 1000 / TARGET_FPS;
let lastFrame = 0, lastTime = 0, acc = 0;
let jumpQueued = false; // 물리 스텝이 돌 때까지 점프 입력 보관
let fpsCount = 0, fpsTime = 0, fps = 0;

renderer.setAnimationLoop((now: number) => {
  if (now - lastFrame < frameInterval - 1) return;
  const dt = Math.min(0.1, (now - (lastTime || now)) / 1000);
  lastFrame = lastTime = now;

  input.update();
  const speed = input.run ? 7 : 3.5;
  const len = Math.hypot(input.moveX, input.moveZ) || 1;
  jumpQueued ||= input.consume('Space');
  acc += dt;
  let steps = 0;
  while (acc >= world.timestep && steps++ < 5) {
    player.step(world.timestep, (input.moveX / len) * speed, (input.moveZ / len) * speed, jumpQueued);
    jumpQueued = false;
    world.step();
    acc -= world.timestep;
  }
  input.endFrame();

  const p = player.position;
  avatar.position.set(p.x, p.y + 0.8, p.z);
  camera.position.set(p.x, p.y + 6, p.z + 10);
  camera.lookAt(p.x, p.y + 1, p.z);
  env.sun.position.set(p.x + 30, p.y + 60, p.z + 20);
  env.sun.target.position.set(p.x, p.y, p.z);
  env.flame.scale.y = 1 + Math.sin(now * 0.012) * 0.15;

  renderer.render(scene, camera);

  fpsCount++;
  if (now - fpsTime > 1000) { fps = Math.round((fpsCount * 1000) / (now - fpsTime)); fpsCount = 0; fpsTime = now; if (DEBUG) fpsEl.textContent = ` · ${fps}fps`; }
});

if (DEBUG) {
  (window as unknown as { __game: unknown }).__game = {
    backend,
    props,
    get fps() { return fps; },
    get player() { const p = player.position; return { ...p, grounded: player.grounded }; },
    groundAt: (x: number, z: number) => terrain.heightAt(x, z),
    teleport: (x: number, z: number) => player.teleport(x, terrain.heightAt(x, z) + 1, z),
  };
}
