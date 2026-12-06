import './style.css';
import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { createRenderer } from './render/renderer';
import { SkyEnvironment } from './render/sky';
import { PostFX } from './render/post';
import { QUALITY, TARGET_FPS, defaultQuality, type QualityLevel } from './lib/quality';
import { Terrain } from './world/terrain';
import { createEnvironment } from './world/environment';
import { createWater } from './world/water';
import { Grass, GRASS_LAYER } from './world/grass';
import { setSurfaceDetail } from './lib/surfaces';
import { createProps } from './world/props';
import { PlayerController } from './player/controller';
import { Input } from './player/input';
import { OrbitFollowCamera } from './player/camera';
import { Animated, lerpAngle } from './player/avatar';
import { createGltfLoader, createKtx2Loader } from './lib/loaders';
import { TerrainMaterials } from './world/terrainMaterial';
import { loadModel } from './lib/models';
import { Dino } from './dinos/dino';
import { FoodField } from './dinos/food';
import { BOND, FOODS, SPECIES, type DinoId, type FoodId } from './dinos/species';
import { ZONES } from './world/zones';
import { Hud } from './ui/hud';
import { BondUi } from './ui/bonds';
import { ZoneSensors } from './world/zoneSensors';
import { createHut } from './world/hut';
import { HeartBurst } from './play/hearts';
import { MissionCard } from './ui/mission';
import { Ball } from './world/ball';
import { SEA_LEVEL } from './world/water';
import { Companions } from './play/companions';
import { SaveSync } from './play/save';
import { Dex } from './ui/dex';
import { Board } from './ui/board';
import { Festival } from './play/festival';

const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');

await RAPIER.init();
const app = document.querySelector<HTMLDivElement>('#app')!;
const { renderer, backend } = await createRenderer(app);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 400);
camera.layers.enable(GRASS_LAYER);
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
world.timestep = 1 / 60;

// 섬
const terrain = new Terrain();
scene.add(terrain.mesh);
terrain.createCollider(world);
const env = createEnvironment(scene, world, terrain);
const water = createWater(scene, terrain);
const grass = new Grass(scene, terrain);
renderer.toneMapping = THREE.NeutralToneMapping; // AgX 보다 색을 덜 빼서 자연색이 살아남
renderer.toneMappingExposure = 0.6;
scene.environmentIntensity = 0.5;
const skyEnv = new SkyEnvironment(renderer, scene, { elevation: 38, azimuth: 225 });
const post = new PostFX(renderer, scene, camera);
let quality: QualityLevel = defaultQuality();
const terrainLook = new TerrainMaterials(terrain.mesh, terrain.vertexMaterial);
const props = createProps(scene, world, terrain, QUALITY[quality].propDensity, terrainLook.rockPlain);
// 캠프 오두막(문: 회전 관절) + 안에 든 공(강체 + CCD)
const hut = createHut(scene, world, terrain);
const ball = new Ball(scene, world, hut.ballHome);
grass.addHoles([...props.grassHoles, ...env.grassHoles, hut.grassHole]);
terrainLook.addRocks(props.rockMeshes);

// 주인공: 캐릭터 컨트롤러 + 탐험가 모델
const ktx2 = createKtx2Loader(renderer);
const loader = createGltfLoader(renderer, ktx2);
const player = new PlayerController(world, 0, terrain.heightAt(0, 4) + 0.5, 4);
const hero = new Animated(await loadModel(loader, 'adventurer', 1.6), ['Idle', 'Walk', 'Run', 'Interact', 'Wave', 'Roll'], ['Interact', 'Wave', 'Roll']);
scene.add(hero.root);
let heroYaw = Math.PI;
const input = new Input();
const orbit = new OrbitFollowCamera(camera, renderer.domElement, (x, z) => terrain.heightAt(x, z));
orbit.yaw = 0;
// 카메라 가림: 고정 충돌체(지형·나무 줄기·바위·오두막·텐트) 광선 + 나무 잎 덩어리(구)
{
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
  const solidOnly = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS | RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC;
  const crowns = props.crowns;
  orbit.occlude = (o, d, max) => {
    ray.origin = o; ray.dir = d;
    const h = world.castRay(ray, max, true, solidOnly);
    let best = h ? h.timeOfImpact : Infinity;
    for (const c of crowns) {
      // 광선-구 교차: 가까운 나무만(대략 거리로 먼저 거름)
      const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
      if (ox * ox + oz * oz > (max + c.r) * (max + c.r)) continue;
      const b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - c.r * c.r;
      const disc = b * b - cc;
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      if (t > 0 && t < best) best = t; // 머리가 이미 잎 속이면(t<0) 무시: 나무 밑에서는 당기지 않음
    }
    return best;
  };
}

// 공룡 4종 + 먹이
const dinos: Dino[] = await Promise.all(
  (Object.keys(SPECIES) as DinoId[]).map(async (id) => {
    const sp = SPECIES[id], zone = ZONES[sp.zone];
    const d = new Dino(sp, await loadModel(loader, sp.model, sp.height), world, terrain, zone.x + 2, zone.z + 2);
    scene.add(d.root);
    return d;
  }),
);
// 기뻐하면 머리 위로 하트
const hearts = new HeartBurst();
for (const d of dinos) d.onJoy = (k, big) => { const q = k.position; hearts.burst(q.x, q.y + k.species.height * 0.8, q.z, big ? 6 : 3); };
const foods = new FoodField(scene, world, terrain, Object.keys(FOODS) as FoodId[]);
let heldFood: FoodId | null = null;
const hud = new Hud();
const bondUi = new BondUi(dinos);
bondUi.refresh();
const mission = new MissionCard(dinos);
const zoneSensors = new ZoneSensors(world, terrain);
/** 이번 접속에서 축제를 열 수 있는가: 네 마리 모두 친구가 된 순간 또는 처음 불러왔을 때(축제 기록 없음) */
let festivalReady = false;
// 저장: 불러오는 동안에도 섬은 바로 움직인다(불러오면 친밀도를 덮어씀)
const save = new SaveSync(dinos, (msg) => hud.toast(msg));
const dex = new Dex(dinos, save.registeredAt);
save.load().then(() => {
  bondUi.refresh();
  if (dex.open) dex.render();
  // 모두 친구인데 아직 축제를 연 적이 없으면, 캠프에 오면 열린다(이미 본 사람은 다시 열리지 않음)
  if (allFriends() && !save.festivalAt) festivalReady = true;
  updateMission();
  // 처음 들어왔을 때 목표를 한 번 알려 준다(축제를 이미 본 사람은 생략)
  if (!save.festivalAt && !allFriends()) setTimeout(() => hud.toast('🎯 공룡 4마리와 친구(♥3)가 되면 섬 축제가 열려요!'), 2500);
});
// 축제(모두 ♡3 → 캠프 광장 센서에 들어가면) · 캠프 게시판(방명록·랭킹)
const campfire = new THREE.Vector3(env.fire.x, terrain.heightAt(env.fire.x, env.fire.z), env.fire.z);
const festival = new Festival({ scene, renderer, sky: skyEnv, sun: env.sun, hemi: env.hemi, fog: scene.fog as THREE.Fog, dinos, fire: campfire });
const board = new Board();
board.onClose = () => { if (festival.running) { festival.end(); hud.toast('☀️ 아침이 밝았어요. 공룡들과 계속 놀아요!'); } };
const allFriends = () => dinos.every((d) => d.isFriend);
/** 미션 카드: 축제를 이번에 열었거나 예전에 연 적이 있으면 다음 단계(단짝) */
function updateMission() { mission.refresh(festival.done || !!save.festivalAt); }
let festivalHinted = false;

async function startFestival() {
  hud.toast('🎆 섬 축제가 시작됐어요! 해가 집니다…');
  festival.start();
  updateMission();
  let seconds = save.playSeconds;
  try { seconds = await save.festival(); } catch (e) { console.warn('축제 기록 실패', e); }
  setTimeout(() => board.showFestival(seconds), 7000);
}

/** 친밀도가 바뀐 뒤: 화면 갱신 + 저장 */
function affectionChanged(d: Dino) {
  bondUi.refresh();
  updateMission();
  save.changed(d);
  if (dex.open) dex.render();
  if (allFriends() && !festival.done && !festivalHinted) {
    festivalHinted = true;
    festivalReady = true;
    setTimeout(() => hud.toast('🎆 모두 친구가 됐어요! 캠프 모닥불 광장으로 가면 축제가 열려요'), 2500);
  }
}
const companions = new Companions({
  dinos, ball, hud,
  player: () => player.position,
  forward: () => orbit.forward,
  gesture: (role) => hero.once(role),
  onAffection: (d) => affectionChanged(d),
  canvas: renderer.domElement,
});
input.onHold('ball', () => companions.beginCharge(), () => companions.endCharge());

/** 가장 가까운(상호작용 가능한) 공룡 */
function nearestDino() {
  const p = player.position;
  let best: Dino | null = null, bestD = Infinity;
  for (const d of dinos) {
    const q = d.position, dist = Math.hypot(q.x - p.x, q.z - p.z) - d.species.radius;
    if (dist < 2.2 && dist < bestD) { best = d; bestD = dist; }
  }
  return best;
}

// 실내(오두막·텐트): 지붕을 숨기고 카메라를 위로. 텐트에서는 E로 쉬기
let inHut = false, inTent = false;
const REST_COOLDOWN = 120_000;
let lastRest = -Infinity;
const sleepFade = document.createElement('div');
sleepFade.className = 'sleep-fade';
document.body.appendChild(sleepFade);
/** 텐트에서 쉬기: 공룡별 '하루 쓰다듬기 한도'를 다시 채운다(2분에 한 번) */
function rest() {
  const now = performance.now();
  const wait = Math.ceil((REST_COOLDOWN - (now - lastRest)) / 1000);
  if (wait > 0) { hud.toast(`😌 아직 졸리지 않아요. ${wait}초 뒤에 다시 쉴 수 있어요`); return; }
  lastRest = now;
  sleepFade.classList.add('on');
  setTimeout(() => {
    for (const d of dinos) d.petGained = 0;
    sleepFade.classList.remove('on');
    hud.toast('😴 텐트에서 푹 쉬었어요! 공룡들을 다시 쓰다듬을 수 있어요');
  }, 1400);
}
function updateIndoor(x: number, z: number) {
  const h = hut.contains(x, z), t = env.tent.contains(x, z);
  if (h !== inHut) { inHut = h; hut.setRoofVisible(!h); }
  if (t !== inTent) { inTent = t; env.tent.setInside(t); }
  orbit.indoor = inHut || inTent;
}

/** 캠프 게시판 앞인가 */
function nearSign() {
  const p = player.position;
  return Math.hypot(p.x - env.sign.x, p.z - env.sign.z) < 2.2;
}

/** E: 먹이가 있으면 먹이 주기, 없으면 쓰다듬기 (PRD §2) */
function interact(d: Dino) {
  const sp = d.species, before = d.affection, heldFoodWasFav = heldFood === sp.favorite;
  hero.once('Interact');
  if (heldFood) {
    const fav = heldFood === sp.favorite;
    d.affection = Math.min(BOND.max, d.affection + (fav ? BOND.favoriteFood : BOND.otherFood));
    hud.toast(fav ? `${sp.name}: ${FOODS[heldFood].emoji} 제일 좋아해요! ♡+${BOND.favoriteFood}` : `${sp.name}: 냠냠… ♡+${BOND.otherFood}`);
    heldFood = null;
    hud.setHeld(null);
  } else if (d.petGained < BOND.petCap) {
    const gain = Math.min(sp.petGain, BOND.petCap - d.petGained);
    d.petGained += gain;
    d.affection = Math.min(BOND.max, d.affection + gain);
    hud.toast(`${sp.name}을(를) 쓰다듬었어요 ♡+${gain}`);
  } else {
    hud.toast(`${sp.name}: 오늘은 쓰다듬기 충분해요. 좋아하는 먹이를 찾아보세요!`);
    return;
  }
  affectionChanged(d);
  const friendNow = before < BOND.friend && d.affection >= BOND.friend;
  d.cheer(friendNow);
  if (friendNow) setTimeout(() => hud.toast(`🎉 ${sp.name}와(과) 친구가 됐어요! 도감에 등록`), 1200);
  // ♡1이 되면 좋아하는 먹이를 알게 된다(오른쪽 위 도감 칸에 그 먹이 그림이 뜬다)
  else if (before < 1 && d.affection >= 1 && !(heldFoodWasFav)) setTimeout(() => hud.toast(`💡 ${sp.name}은(는) ${FOODS[sp.favorite].emoji} ${FOODS[sp.favorite].name}을(를) 좋아하는 것 같아요`), 1200);
}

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
  post.setLevel(q.post);
  terrainLook.set(q.terrain);
  water.setQuality(level);
  grass.setLevel(level);
  setSurfaceDetail(level !== 'low');
  localStorage.setItem('quality', level);
}
applyQuality(quality);
// 지형 텍스처는 첫 화면이 뜬 뒤, 품질 단계가 쓰는 것만 지연 로드(낮음 0 · 보통 약 1MB · 높음 약 2.3MB)
terrainLook.load(ktx2);

// HUD
const panel = document.createElement('div');
panel.className = 'hud';
panel.innerHTML = `<b>Tiny Dino Island</b> · <span id="backend">${backend}</span> · 목표 ${TARGET_FPS}fps<span id="fps"></span>
  <label>품질<select id="q">${Object.entries(QUALITY).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select></label>
  <div class="hint">${input.touch ? '왼쪽 조이스틱 이동 · 오른쪽 드래그 카메라' : 'WASD 이동 · Shift 달리기 · Space 점프 · 드래그 카메라 · E 쓰다듬기/먹이 · F 휘파람 · 클릭 길게 공 던지기 · Tab 도감'}</div>`;
document.body.appendChild(panel);
const select = panel.querySelector<HTMLSelectElement>('#q')!;
select.value = quality;
select.onchange = () => { quality = select.value as QualityLevel; applyQuality(quality); }; // 소품 밀도는 새로고침 때 반영
const fpsEl = panel.querySelector<HTMLSpanElement>('#fps')!;
mission.placeBelow(panel);
updateMission();

addEventListener('resize', () => {
  mission.placeBelow(panel);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// 루프: 물리는 고정 1/60초, 화면은 목표 fps로 제한
const frameInterval = 1000 / TARGET_FPS;
let lastFrame = 0, lastTime = 0, acc = 0;
let jumpQueued = false; // 물리 스텝이 돌 때까지 점프 입력 보관
let fpsCount = 0, fpsTime = 0, fps = 0;

let benchPaused = false; // 디버그 벤치마크 중에는 루프를 멈춘다
renderer.setAnimationLoop((now: number) => {
  if (benchPaused) return;
  if (now - lastFrame < frameInterval - 1) return;
  const dt = Math.min(0.1, (now - (lastTime || now)) / 1000);
  lastFrame = lastTime = now;

  input.update();
  // 카메라 기준 이동 방향
  const f = orbit.forward, r = orbit.right;
  let mx = r.x * input.moveX - f.x * input.moveZ;
  let mz = r.z * input.moveX - f.z * input.moveZ;
  const mag = Math.min(1, Math.hypot(mx, mz));
  const dirLen = Math.hypot(mx, mz);
  if (dirLen > 0) { mx /= dirLen; mz /= dirLen; }
  // 쓰다듬기·손 흔들기 같은 한 번 동작 중이라도 이동키를 누르면 바로 끊고 걷는다(효과는 이미 적용됨)
  if (mag > 0.05 && hero.busy) hero.cancelOnce();
  const speed = hero.busy ? 0 : (input.run ? 7 : 3.5) * (input.touch ? Math.max(mag, 0.4) : 1) * (mag > 0.05 ? 1 : 0);
  jumpQueued ||= input.consume('Space');
  if (input.consume('KeyF') && !hero.busy) companions.whistle();
  if (input.consume('Tab')) dex.toggle();
  save.tick();
  companions.update();
  const near = nearestDino();
  if (input.consume('KeyE') && player.grounded && !hero.busy) {
    if (near) interact(near);
    else if (nearSign()) board.show('guest');
    else if (inTent) rest();
    else hero.once('Wave');
  }
  const charge = companions.charge;
  if (charge !== null) hud.prompt(`⚾ 던질 힘 ${'█'.repeat(Math.round(charge * 8))}${'░'.repeat(8 - Math.round(charge * 8))}`);
  else if (!near && nearSign()) hud.prompt(`${input.touch ? '🤚' : 'E'} 캠프 게시판 · 방명록 · 랭킹`);
  else if (!near && inTent) hud.prompt(`${input.touch ? '🤚' : 'E'} 텐트에서 쉬기 · 쓰다듬기 횟수 다시 채우기`);
  else hud.prompt(near ? `${input.touch ? '🤚' : 'E'} ${heldFood ? `${FOODS[heldFood].emoji} 먹이 주기` : '쓰다듬기'} · ${near.species.name} ♡${near.affection}` : null);
  acc += dt;
  let steps = 0;
  while (acc >= world.timestep && steps++ < 5) {
    player.step(world.timestep, mx * speed, mz * speed, jumpQueued);
    jumpQueued = false;
    world.step();
    acc -= world.timestep;
  }
  input.endFrame();

  const p = player.position;
  hero.root.position.set(p.x, p.y, p.z);
  if (speed > 0) heroYaw = lerpAngle(heroYaw, Math.atan2(mx, mz), 1 - Math.exp(-dt * 14));
  hero.root.rotation.y = heroYaw;
  if (!player.grounded) hero.loop('Idle');
  else if (speed === 0) hero.loop('Idle');
  else hero.loop(speed > 5 ? 'Run' : 'Walk', input.touch ? Math.max(mag, 0.6) : 1);
  hero.update(dt);
  orbit.update(dt, p.x, p.y, p.z);

  const running = speed > 5;
  for (const d of dinos) d.update(dt, { x: p.x, z: p.z, running });
  hearts.update(dt, camera);
  hut.update();
  updateIndoor(p.x, p.z);
  ball.update(dt, (x, z) => terrain.heightAt(x, z), SEA_LEVEL);
  const picked = foods.update(dt, player.collider, heldFood === null);
  const entered = zoneSensors.update(player.collider);
  if (festivalReady && !festival.done && zoneSensors.current === 'camp') startFestival();
  festival.update(dt);
  if (entered) hud.toast(`📍 ${ZONES[entered].name}`);
  bondUi.update(camera, p.x, p.z);
  if (picked) { heldFood = picked.food; hud.setHeld(heldFood); hud.toast(`${FOODS[heldFood].emoji} ${FOODS[heldFood].name}을(를) 주웠어요`); }
  // 그림자 카메라가 주인공을 따라가되, 그림자 텍셀 단위로 맞춰 걸을 때 그림자가 떨리지 않게
  const texel = 64 / env.sun.shadow.mapSize.x;
  const sx = Math.round(p.x / texel) * texel, sz = Math.round(p.z / texel) * texel;
  env.sun.target.position.set(sx, p.y, sz);
  // 해가 지평선 아래로 가면(축제 밤) 같은 방위의 높은 곳에서 달빛처럼 비춘다
  const sunUp = Math.max(skyEnv.sunDir.y, 0.45);
  env.sun.position.set(sx + skyEnv.sunDir.x * 100, p.y + sunUp * 100, sz + skyEnv.sunDir.z * 100);
  skyEnv.follow(camera);
  grass.update(p.x, p.z);
  env.flame.scale.y = 1 + Math.sin(now * 0.012) * 0.15;

  post.render();

  fpsCount++;
  if (now - fpsTime > 1000) { fps = Math.round((fpsCount * 1000) / (now - fpsTime)); fpsCount = 0; fpsTime = now; if (DEBUG) fpsEl.textContent = ` · ${fps}fps${input.held.length ? ` · 키 ${input.held.join(' ')}` : ''}`; }
});

if (DEBUG) {
  (window as unknown as { __game: unknown }).__game = {
    backend,
    props,
    /** 물리 디버그: 한 점에 겹치는 충돌체 */
    collidersAt: (x: number, y: number, z: number, r = 0.4) => {
      const hits: { type: number; sensor: boolean; pos: { x: number; y: number; z: number }; body: string }[] = [];
      world.intersectionsWithShape({ x, y, z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Ball(r), (c) => {
        const b = c.parent();
        hits.push({ type: c.shapeType(), sensor: c.isSensor(), pos: c.translation(), body: b ? ['dynamic', 'fixed', 'kinematicPos', 'kinematicVel'][b.bodyType()] : 'none' });
        return true;
      });
      return hits;
    },
    get fps() { return fps; },
    get player() { const p = player.position; return { ...p, grounded: player.grounded, anim: hero.role, yaw: heroYaw }; },
    get camera() { return { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: orbit.yaw }; },
    setCameraYaw: (y: number) => { orbit.yaw = y; },
    /** 공룡을 옆에서 비추기(주인공 숨김): 사진·재질 확인용 */
    inspect: (id: string, dist = 4, side = 1.57) => {
      const d = dinos.find((k) => k.species.id === id);
      if (!d) return;
      const p = d.position;
      hero.root.visible = false;
      player.teleport(p.x + 0.8, terrain.heightAt(p.x + 0.8, p.z) + 1, p.z);
      orbit.yaw = side; orbit.pitch = 0.12; orbit.distance = dist;
    },
    showHero: (v: boolean) => { hero.root.visible = v; },
    scene,
    view: (x: number, z: number, yaw: number, pitch = 0.35, dist = 7.5) => { player.teleport(x, terrain.heightAt(x, z) + 1, z); orbit.yaw = yaw; orbit.pitch = pitch; orbit.distance = dist; },
    setSun: (elevation: number, azimuth: number) => skyEnv.setSun({ elevation, azimuth }),
    setExposure: (e: number) => { renderer.toneMappingExposure = e; },
    get post() { return post.level; },
    setPost: (l: 'off' | 'medium' | 'high') => post.setLevel(l),
    setEnvIntensity: (e: number) => { scene.environmentIntensity = e; },
    setToneMapping: (t: 'agx' | 'aces' | 'neutral') => { renderer.toneMapping = { agx: THREE.AgXToneMapping, aces: THREE.ACESFilmicToneMapping, neutral: THREE.NeutralToneMapping }[t]; scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; }); },
    get held() { return heldFood; },
    get zone() { return zoneSensors.current; },
    get dinos() { return dinos.map((d) => ({ id: d.species.id, ...d.position, state: d.state, affection: d.affection, anim: d.anim.role })); },
    get foods() { return foods.items.map((f) => ({ food: f.food, x: f.x, z: f.z, active: !f.respawnAt })); },
    groundAt: (x: number, z: number) => terrain.heightAt(x, z),
    get ball() { return { state: ball.state, landed: ball.landed, ...ball.position }; },
    get door() { return hut.doorAngle; },
    get followers() { return companions.followers.map((d) => d.species.id); },
    cheer: (id: string, big = false) => dinos.find((k) => k.species.id === id)?.cheer(big),
    setAffection: (id: string, v: number) => { const d = dinos.find((k) => k.species.id === id); if (d) { d.affection = v; affectionChanged(d); } },
    get save() { return { online: save.online, visits: save.visits, playSeconds: save.playSeconds, registered: [...save.registeredAt.keys()] }; },
    flush: () => save.flush(),
    dex: () => dex.toggle(),
    festival: () => startFestival(),
    endFestival: () => board.close(),
    board: (tab: 'guest' | 'rank' = 'guest') => board.show(tab),
    giveBall: () => { ball.pickUp(); hud.setBall(true); },
    throwBall: (power = 0.6) => { companions.beginCharge(); (companions as unknown as { chargeStart: number }).chargeStart = performance.now() - power * 900; companions.endCharge(); },
    whistle: () => companions.whistle(),
    setHeroYaw: (y: number) => { heroYaw = y; },
    /** GPU 부하 측정(?gpu 필요): 프레임 제한 없이 n 장을 그려 장당 GPU 시간(ms) 평균 */
    bench: async (n = 40) => {
      benchPaused = true;
      await renderer.resolveTimestampsAsync('render');
      let total = 0;
      for (let i = 0; i < n; i++) { post.render(); total += (await renderer.resolveTimestampsAsync('render')) ?? 0; }
      benchPaused = false;
      return +(total / n).toFixed(2);
    },
    teleport: (x: number, z: number) => player.teleport(x, terrain.heightAt(x, z) + 1, z),
  };
}
