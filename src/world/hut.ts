import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { color, float, fract, mix, positionLocal, smoothstep, mx_noise_float, vec3 } from 'three/tsl';
import type { Terrain } from './terrain';

/** 캠프 오두막: 공이 들어 있는 작은 창고. 동쪽(+x) 벽의 문은 회전 관절로 안팎 양쪽으로 110°까지 열린다(밀면 열리고 저절로 닫힘) */
export const HUT = { x: -7.5, z: 4.5, w: 2.8, d: 2.6, h: 2.3, doorW: 1.0, doorH: 2.0 } as const;

/** 나무판 무늬(가로줄 또는 세로줄) — 텍스처 없이 TSL */
function plankMaterial(base: string, vertical = false, scale = 4.5) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  const coord = vertical ? positionLocal.x.add(positionLocal.z) : positionLocal.y;
  const seam = smoothstep(0.0, 0.05, fract(coord.mul(scale))).mul(smoothstep(1.0, 0.95, fract(coord.mul(scale))));
  const grain = mx_noise_float(positionLocal.mul(vertical ? vec3(1.5, 12, 1.5) : vec3(12, 1.5, 12))).mul(0.5).add(0.5);
  m.colorNode = color(base).mul(mix(float(0.55), float(1), seam)).mul(mix(float(0.85), float(1.08), grain));
  return m;
}

export interface Hut {
  door: THREE.Mesh;
  doorBody: RAPIER.RigidBody;
  /** 공을 처음 두는 자리(오두막 안) */
  ballHome: THREE.Vector3;
  /** 풀을 지울 자리 */
  grassHole: { x: number; z: number; r: number };
  update(): void;
  /** 문 열림 각도(도) — 확인용 */
  readonly doorAngle: number;
  /** 이 자리가 오두막 안인가 */
  contains(x: number, z: number): boolean;
  /** 안에 들어가면 지붕을 숨겨 위에서 내려다보게 */
  setRoofVisible(v: boolean): void;
}

export function createHut(scene: THREE.Scene, world: RAPIER.World, terrain: Terrain): Hut {
  const { x: cx, z: cz, w, d, h, doorW, doorH } = HUT;
  // 바닥: 발자국 안의 가장 높은 땅 위에 마루를 깐다(땅이 비탈져도 마루가 묻히지 않게)
  let gMax = -Infinity, gMin = Infinity;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const g = terrain.heightAt(cx + (i * w) / 2, cz + (j * d) / 2);
    gMax = Math.max(gMax, g); gMin = Math.min(gMin, g);
  }
  const floorY = gMax + 0.12;
  const group = new THREE.Group();
  const wallMat = plankMaterial('#8a6a4a');
  const floorMat = plankMaterial('#6f5338', true, 3);
  const roofMat = plankMaterial('#4f3d30', false, 7);
  const T = 0.12; // 벽 두께
  const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());

  /** 상자 하나 = 화면 + 충돌체 */
  const box = (sx: number, sy: number, sz: number, px: number, py: number, pz: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    m.position.set(px, py, pz);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    world.createCollider(RAPIER.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2).setTranslation(cx + px, py, cz + pz), fixed);
    return m;
  };

  const base = gMin - 0.3; // 벽은 땅 속까지 내려 틈이 안 보이게
  const wallH = floorY + h - base, wallY = (floorY + h + base) / 2;
  // 마루
  box(w, floorY - base, d, 0, (floorY + base) / 2, 0, floorMat);
  // 서·북·남 벽
  box(T, wallH, d, -w / 2, wallY, 0, wallMat);
  box(w, wallH, T, 0, wallY, -d / 2, wallMat);
  box(w, wallH, T, 0, wallY, d / 2, wallMat);
  // 동쪽 벽: 가운데 문 구멍을 남기고 양옆 + 문 위
  const side = (d - doorW) / 2 - 0.02;
  box(T, wallH, side, w / 2, wallY, -d / 2 + side / 2, wallMat);
  box(T, wallH, side, w / 2, wallY, d / 2 - side / 2, wallMat);
  const lintel = floorY + h - (floorY + doorH);
  box(T, lintel, doorW + 0.04, w / 2, floorY + doorH + lintel / 2, 0, wallMat);
  // 박공지붕(충돌 없음): 판 두 장
  const roofW = Math.hypot(w / 2 + 0.35, 0.9);
  const roofParts: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(roofW, 0.08, d + 0.5), roofMat);
    r.position.set((s * (w / 2 + 0.35)) / 2, floorY + h + 0.45, 0);
    r.rotation.z = -s * Math.atan2(0.9, w / 2 + 0.35);
    r.castShadow = r.receiveShadow = true;
    group.add(r);
    roofParts.push(r);
  }
  // 박공 삼각 벽
  const gable = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, 0.85)]);
  for (const s of [-1, 1]) {
    const g = new THREE.Mesh(new THREE.ShapeGeometry(gable), wallMat);
    g.position.set(0, floorY + h, (s * d) / 2);
    g.material.side = THREE.DoubleSide;
    group.add(g);
    roofParts.push(g);
  }
  group.position.set(cx, 0, cz);
  scene.add(group);

  // 문: 동역학 강체 + 회전 관절(경첩: 문 구멍의 북쪽 모서리, 세로축)
  const hingeX = cx + w / 2, hingeZ = cz - doorW / 2, doorY = floorY + 0.03 + doorH / 2 - 0.02;
  const half = { x: 0.035, y: doorH / 2 - 0.03, z: doorW / 2 - 0.03 };
  const doorBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic().setTranslation(hingeX, doorY, hingeZ + doorW / 2).setAngularDamping(2).setLinearDamping(1).setCanSleep(true),
  );
  world.createCollider(RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setDensity(8).setFriction(0.3), doorBody);
  const joint = world.createImpulseJoint(
    RAPIER.JointData.revolute({ x: hingeX, y: doorY, z: hingeZ }, { x: 0, y: 0, z: -doorW / 2 }, { x: 0, y: 1, z: 0 }),
    fixed, doorBody, true,
  ) as RAPIER.RevoluteImpulseJoint;
  // 음의 각도 = 안쪽(서쪽), 양의 각도 = 바깥쪽. 안에서 밀어도 열려야 나올 수 있다
  joint.setLimits(-(110 * Math.PI) / 180, (110 * Math.PI) / 180);
  // 문은 천천히 저절로 닫힌다(약한 위치 모터)
  joint.configureMotorPosition(0, 6, 4);
  joint.setContactsEnabled(false);

  const door = new THREE.Mesh(new THREE.BoxGeometry(half.x * 2, half.y * 2, half.z * 2), plankMaterial('#7a5536', true, 6));
  door.castShadow = door.receiveShadow = true;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshStandardMaterial({ color: '#c9a45a', metalness: 1, roughness: 0.35 }));
  knob.position.set(0.06, -0.05, half.z - 0.12);
  const knobIn = knob.clone(); knobIn.position.x = -0.06;
  door.add(knob, knobIn);
  scene.add(door);

  const q = new THREE.Quaternion(), e = new THREE.Euler();
  return {
    door,
    doorBody,
    ballHome: new THREE.Vector3(cx - 0.6, floorY + 0.4, cz + 0.4),
    grassHole: { x: cx, z: cz, r: Math.hypot(w, d) / 2 + 0.2 },
    update() {
      const t = doorBody.translation(), r = doorBody.rotation();
      door.position.set(t.x, t.y, t.z);
      door.quaternion.set(r.x, r.y, r.z, r.w);
    },
    contains(x, z) { return Math.abs(x - cx) < w / 2 && Math.abs(z - cz) < d / 2; },
    setRoofVisible(v) { for (const r of roofParts) r.visible = v; },
    get doorAngle() {
      const r = doorBody.rotation();
      e.setFromQuaternion(q.set(r.x, r.y, r.z, r.w), 'YXZ');
      return Math.round((-e.y * 180) / Math.PI);
    },
  };
}
