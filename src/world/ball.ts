import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { color, float, mix, normalLocal, smoothstep, abs } from 'three/tsl';
import type { FetchBall } from '../dinos/dino';

const R = 0.14;

/**
 * 공: 동역학 강체 + CCD(빨리 날아가도 얇은 물체·지형을 뚫지 않게 연속 충돌 검사).
 * 상태는 셋 — 'held'(주인공이 들고 있음, 물리에서 빠짐) · 'free'(굴러다님) · 'carried'(공룡이 물고 있음, 키네마틱).
 * 위치·속도는 순간 상태라 DB에 쓰지 않는다.
 */
export class Ball implements FetchBall {
  readonly mesh: THREE.Mesh;
  readonly body: RAPIER.RigidBody;
  state: 'held' | 'free' | 'carried' = 'free';
  /** 던진 뒤 땅에 처음 닿았는지 — 공룡이 쫓기 시작하는 때 */
  landed = true;
  private idleTime = 0;
  private home: THREE.Vector3;
  /** 물려 있을 때 위치: 이때는 물리에서 빼서, 무는 공룡의 캐릭터 컨트롤러가 공을 장애물로 여기지 않게 한다 */
  private carried = new THREE.Vector3();

  constructor(scene: THREE.Scene, world: RAPIER.World, home: THREE.Vector3) {
    this.home = home.clone();
    // 빨강·흰색 줄무늬 공(텍스처 없이 TSL)
    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.45, metalness: 0 });
    const stripe = smoothstep(0.18, 0.22, abs(normalLocal.y));
    mat.colorNode = mix(color('#f4efe6'), color('#d8402f'), stripe);
    mat.roughnessNode = mix(float(0.35), float(0.5), stripe);
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(R, 20, 14), mat);
    this.mesh.castShadow = true;
    scene.add(this.mesh);

    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(home.x, home.y, home.z)
        .setCcdEnabled(true)
        .setLinearDamping(0.25)
        .setAngularDamping(0.6),
    );
    world.createCollider(RAPIER.ColliderDesc.ball(R).setRestitution(0.55).setFriction(0.8).setDensity(0.6), this.body);
  }

  get position() {
    if (this.state === 'carried') return { x: this.carried.x, y: this.carried.y, z: this.carried.z };
    const t = this.body.translation(); return { x: t.x, y: t.y, z: t.z };
  }

  /** 주인공이 줍는다: 물리에서 잠시 뺀다 */
  pickUp() {
    this.state = 'held';
    this.body.setEnabled(false);
    this.mesh.visible = false;
  }

  /** 던지기: 손 위치에서 속도를 주고 다시 물리로 */
  throw(from: THREE.Vector3, velocity: THREE.Vector3) {
    this.state = 'free';
    this.landed = false;
    this.idleTime = 0;
    this.body.setEnabled(true);
    this.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    this.body.setTranslation(from, true);
    this.body.setLinvel(velocity, true);
    this.body.setAngvel({ x: velocity.z * 3, y: 0, z: -velocity.x * 3 }, true);
    this.mesh.visible = true;
  }

  carry(x: number, y: number, z: number) {
    if (this.state !== 'carried') { this.state = 'carried'; this.body.setEnabled(false); }
    this.carried.set(x, y, z);
  }

  drop(x: number, y: number, z: number) {
    this.state = 'free';
    this.landed = true;
    this.body.setEnabled(true);
    this.body.setTranslation({ x, y, z }, true);
    this.body.setLinvel({ x: 0, y: 0.5, z: 0 }, true);
  }

  bounce(vx: number, vy: number, vz: number, liftY: number) {
    this.state = 'free';
    this.landed = false;
    const t = this.body.translation();
    this.body.setTranslation({ x: t.x, y: liftY, z: t.z }, true);
    this.body.setLinvel({ x: vx, y: vy, z: vz }, true);
  }

  /** 매 프레임: 화면 위치 맞추기, 땅에 닿았는지, 바다에 빠지면 오두막으로 돌아가기 */
  update(dt: number, groundAt: (x: number, z: number) => number, seaLevel: number) {
    if (this.state === 'held') return;
    if (this.state === 'carried') { this.mesh.position.copy(this.carried); return; }
    const t = this.body.translation(), r = this.body.rotation();
    this.mesh.position.set(t.x, t.y, t.z);
    this.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    if (this.state !== 'free') return;
    const ground = groundAt(t.x, t.z);
    if (!this.landed && t.y - R < ground + 0.15) this.landed = true;
    // 구름 저항: 땅에 닿아 있으면 감쇠를 키워 비탈에서 끝없이 굴러가지 않게 (Rapier 에는 구름 마찰이 없다)
    const onGround = t.y - R < ground + 0.08;
    this.body.setLinearDamping(onGround ? 1.6 : 0.2);
    this.body.setAngularDamping(onGround ? 4 : 0.6);
    // 바다(섬 밖)·아주 깊은 곳에 떨어지면 오두막으로 되돌림
    const lost = t.y < Math.min(ground, seaLevel) - 1 || (ground < seaLevel - 0.3 && this.body.linvel().y > -0.1 && t.y < seaLevel + 0.2);
    this.idleTime = lost ? this.idleTime + dt : 0;
    if (this.idleTime > 1.5) this.reset();
  }

  reset() {
    this.state = 'free';
    this.landed = true;
    this.idleTime = 0;
    this.body.setEnabled(true);
    this.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    this.body.setTranslation(this.home, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.mesh.visible = true;
  }
}
