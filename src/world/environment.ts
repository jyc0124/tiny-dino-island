import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { WORLD, type Terrain } from './terrain';

/** 수평선 근처 하늘색 — 안개 색을 여기에 맞춰 먼 땅이 하늘로 자연스럽게 녹아들게 */
export const HORIZON = new THREE.Color('#c4d8e6');

/** 조명·안개·섬 경계·캠프 */
export function createEnvironment(scene: THREE.Scene, world: RAPIER.World, terrain: Terrain) {
  scene.fog = new THREE.Fog(HORIZON, 80, 220);

  // 하늘 환경광(scene.environment)이 주변광을 맡고, 반구광은 땅에서 튀는 초록빛만 약하게
  const hemi = new THREE.HemisphereLight('#cfe3f5', '#8fae6e', 0.35);
  scene.add(hemi);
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
  // 텐트: 사람이 들어갈 수 있게 1.2배. 앞(문)은 캠프 가운데를 향한다.
  // 충돌체는 지붕 천 두 장(비스듬한 판) + 뒷벽만 — 앞은 열려 있어 걸어 들어갈 수 있다
  const TS = 1.2;
  const tentObj = makeTent();
  const tent = tentObj.group;
  tent.position.set(-4, campY, -3); tent.rotation.y = Math.PI / 4; tent.scale.setScalar(TS);
  {
    const { L, W, H } = TENT, hw = (W / 2) * TS, h = H * TS, l = (L / 2) * TS;
    const qTent = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 4, 0));
    const slope = Math.atan2(h, hw), half = Math.hypot(hw, h) / 2, T = 0.06;
    const add = (hx: number, hy: number, hz: number, local: THREE.Vector3, rotZ: number) => {
      const wp = local.applyQuaternion(qTent).add(tent.position);
      const q = qTent.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rotZ)));
      world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(wp.x, wp.y, wp.z).setRotation(q));
    };
    for (const sd of [-1, 1]) {
      // 판의 안쪽 면이 천과 겹치도록 두께만큼 바깥으로
      const nx = sd * Math.sin(slope) * T, ny = Math.cos(slope) * T;
      add(half, T, l, new THREE.Vector3(sd * hw / 2 + nx, h / 2 + ny, 0), -sd * slope);
    }
    add(hw * 0.7, h / 2, T, new THREE.Vector3(0, h / 2, -l + 0.05), 0);
  }
  const fire = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.2, 5), new THREE.MeshStandardMaterial({ color: '#5a3d2a', roughness: 0.95 }));
    log.rotation.set(Math.PI / 2.6, (i / 6) * Math.PI * 2, 0);
    fire.add(log);
  }
  // 불꽃: 반투명 바깥(주황) + 안쪽 심지(노랑), 더해 그리기. HDR 값이라 빛 번짐 대상
  const flame = new THREE.Group();
  const flameMat = (c: string, k: number, o: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
  const outer = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.75, 10, 1, true), flameMat('#ff7a2a', 3, 0.7));
  const inner = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.5, 8, 1, true), flameMat('#ffd27a', 4, 0.9));
  outer.position.y = 0.37; inner.position.y = 0.25;
  flame.add(outer, inner);
  flame.position.y = 0.05; fire.add(flame);
  // 돌 테두리 + 그을린 바닥
  const stoneGeo = new THREE.IcosahedronGeometry(0.17, 1);
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#7d7a73', roughness: 0.95 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const st = new THREE.Mesh(stoneGeo, stoneMat);
    st.position.set(Math.cos(a) * 0.78, -0.12, Math.sin(a) * 0.78);
    st.scale.set(1 + (i % 3) * 0.2, 0.7, 1);
    st.rotation.y = a;
    st.castShadow = st.receiveShadow = true;
    fire.add(st);
  }
  const ash = new THREE.Mesh(new THREE.CircleGeometry(0.75, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2b2620', roughness: 1 }));
  ash.position.y = -0.18; ash.receiveShadow = true;
  fire.add(ash);
  fire.position.set(3, terrain.heightAt(3, 2) + 0.2, 2);
  world.createCollider(RAPIER.ColliderDesc.cylinder(0.3, 0.7).setTranslation(3, campY + 0.3, 2));
  const sign = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.6, 0.15), new THREE.MeshStandardMaterial({ color: '#a77b5a' }));
  post.position.y = 0.8;
  const plain = new THREE.MeshStandardMaterial({ color: '#f6e7c8' });
  const face = new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.9 });
  // 상자 면 순서: +x, -x, +y, -y, +z, -z → 앞뒤 두 면에 글자
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 0.1), [plain, plain, plain, plain, face, face]);
  board.position.y = 1.5;
  sign.add(post, board); sign.position.set(4, campY, -4); sign.rotation.y = -0.6; sign.castShadow = true;
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.8, 1, 0.15).setTranslation(4, campY + 1, -4).setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.6, 0))));
  scene.add(tent, fire, sign);

  /** 풀이 뚫고 나오면 안 되는 자리(텐트·모닥불·게시판) */
  const grassHoles = [{ x: -4, z: -3, r: 2.5 }, { x: 3, z: 2, r: 1.0 }, { x: 4, z: -4, r: 0.4 }];
  const tentInv = new THREE.Matrix4();
  const tmpV = new THREE.Vector3();
  const tentApi = {
    /** 이 자리가 텐트 안인가 */
    contains(x: number, z: number) {
      tent.updateMatrixWorld();
      tmpV.set(x, campY, z).applyMatrix4(tentInv.copy(tent.matrixWorld).invert());
      return Math.abs(tmpV.x) < TENT.W * 0.32 && Math.abs(tmpV.z) < TENT.L / 2;
    },
    /** 안에 있으면 천을 반투명하게(위에서 내려다볼 수 있게) */
    setInside(v: boolean) { tentObj.setSeeThrough(v); },
  };
  return { sun, hemi, flame, grassHoles, sign: { x: 4, z: -4 }, fire: { x: 3, z: 2 }, tent: tentApi };
}

/**
 * A자 텐트: 천 두 장이 용마루에서 내려와 가운데가 살짝 처지고, 앞쪽은 열린 문(어두운 안쪽),
 * 용마루·기둥은 나무, 모서리 말뚝과 줄. 천은 촘촘한 결 무늬로 거칠게.
 */
const TENT = { L: 3.0, W: 2.6, H: 1.9 } as const;

/** 캠프 게시판 글자(캔버스 → 텍스처) */
function signTexture() {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 288;
  const g = cv.getContext('2d')!;
  const font = (px: number, w = 700) => `${w} ${px}px 'Pretendard Variable', Pretendard, system-ui, sans-serif`;
  const draw = () => {
    g.fillStyle = '#f6e7c8'; g.fillRect(0, 0, cv.width, cv.height);
    g.strokeStyle = '#a77b5a'; g.lineWidth = 14; g.strokeRect(7, 7, cv.width - 14, cv.height - 14);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#4a3627'; g.font = font(64); g.fillText('캠프 게시판', 256, 96);
    g.font = font(40, 600); g.fillText('✍️ 방명록 · 🏆 랭킹', 256, 172);
    g.fillStyle = '#7a5d45'; g.font = font(32, 500); g.fillText('가까이 와서 E', 256, 232);
  };
  draw();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  // Pretendard 는 쓰는 글자 묶음만 받아 오므로, 이 글자들을 먼저 불러온 뒤 다시 그린다
  const text = '캠프 게시판 방명록 랭킹 가까이 와서 E';
  Promise.all([font(64), font(40, 600), font(32, 500)].map((f) => document.fonts.load(f, text)))
    .then(() => { draw(); tex.needsUpdate = true; }).catch(() => { /* 기본 글꼴로 둔다 */ });
  return tex;
}

function makeTent() {
  const { L, W, H } = TENT, SEG = 12;
  const group = new THREE.Group();
  const canvas = new THREE.MeshStandardMaterial({ color: '#9c7a4e', roughness: 0.95, side: THREE.DoubleSide });
  const inside = new THREE.MeshStandardMaterial({ color: '#2a2219', roughness: 1, side: THREE.DoubleSide });
  const wood = new THREE.MeshStandardMaterial({ color: '#6b4f37', roughness: 0.9 });

  // 지붕 천 두 장: u = 길이 방향, v = 용마루(0) → 땅(1). 가운데가 처지게
  const roof = new THREE.BufferGeometry();
  const pos: number[] = [], idx: number[] = [];
  for (const side of [-1, 1]) {
    const base = pos.length / 3;
    for (let j = 0; j <= SEG; j++) for (let i = 0; i <= SEG; i++) {
      const u = i / SEG, v = j / SEG;
      const sag = 0.09 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
      const flare = 0.12 * v * v; // 아래로 갈수록 살짝 벌어짐
      pos.push(side * (v * W / 2 + flare - sag * 0.6), H * (1 - v) - sag, (u - 0.5) * L);
    }
    for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) {
      const a = base + j * (SEG + 1) + i, b = a + 1, c = a + SEG + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  roof.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  roof.setIndex(idx);
  roof.computeVertexNormals();
  const roofMesh = new THREE.Mesh(roof, canvas);

  // 앞·뒤 삼각 벽. 앞은 문이 열려 안쪽 어둠이 보이게
  const wallW = W / 2 + 0.12;
  const tri = (z: number) => new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-wallW, 0, z), new THREE.Vector3(wallW, 0, z), new THREE.Vector3(0, H, z)]);
  const back = new THREE.Mesh(tri(-L / 2 + 0.05), canvas);
  back.geometry.computeVertexNormals();
  const door = new THREE.Mesh(tri(L / 2 - 0.25).scale(0.62, 0.82, 1), inside);
  door.geometry.computeVertexNormals();
  // 문 옆 걷어 올린 천 두 자락
  const flapGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, H, 0), new THREE.Vector3(-wallW, 0, 0), new THREE.Vector3(-wallW * 0.55, 0, 0.05)]);
  flapGeo.computeVertexNormals();
  const flapL = new THREE.Mesh(flapGeo, canvas); flapL.position.z = L / 2 - 0.02;
  const flapR = flapL.clone(); flapR.scale.x = -1;

  // 나무 기둥(앞·뒤) + 용마루
  const poleGeo = new THREE.CylinderGeometry(0.035, 0.04, H + 0.15, 6);
  const poles = [-L / 2 + 0.08, L / 2 - 0.08].map((z) => { const m = new THREE.Mesh(poleGeo, wood); m.position.set(0, (H + 0.15) / 2, z); return m; });
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, L + 0.2, 6), wood);
  ridge.rotation.x = Math.PI / 2; ridge.position.y = H + 0.01;

  // 모서리 말뚝 + 줄
  const ropeMat = new THREE.MeshStandardMaterial({ color: '#d8ccb0', roughness: 0.9 });
  const extras: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const from = new THREE.Vector3(sx * (W / 2 + 0.12), 0.05, sz * (L / 2));
    const to = new THREE.Vector3(sx * (W / 2 + 0.75), 0.02, sz * (L / 2 + 0.35));
    const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.01, 0.25, 4), wood);
    stake.position.copy(to).setY(0.1);
    const len = from.distanceTo(to);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, len, 3), ropeMat);
    rope.position.copy(from).add(to).multiplyScalar(0.5);
    rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    extras.push(stake, rope);
  }
  // 용마루 끝에서 앞뒤로 당기는 줄
  for (const sz of [-1, 1]) {
    const from = new THREE.Vector3(0, H + 0.1, sz * (L / 2 + 0.05)), to = new THREE.Vector3(0, 0.02, sz * (L / 2 + 1.1));
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, from.distanceTo(to), 3), ropeMat);
    rope.position.copy(from).add(to).multiplyScalar(0.5);
    rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.01, 0.25, 4), wood);
    stake.position.copy(to).setY(0.1);
    extras.push(rope, stake);
  }

  group.add(roofMesh, back, door, flapL, flapR, ...poles, ridge, ...extras);
  group.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return {
    group,
    setSeeThrough(v: boolean) {
      for (const m of [canvas, inside]) { m.transparent = v; m.opacity = v ? 0.22 : 1; m.depthWrite = !v; m.needsUpdate = true; }
      door.visible = !v;
      ridge.visible = !v; // 위에서 볼 때 주인공을 가로지르지 않게
      for (const pl of poles) pl.visible = !v;
    },
  };
}
