import RAPIER from '@dimforge/rapier3d-compat';

const GRAVITY = 22;
const JUMP_SPEED = 7.5;

/**
 * 주인공 이동: Rapier 캐릭터 컨트롤러 + 키네마틱 바디.
 * 경사 오르기·계단 넘기·땅에 붙기·벽 미끄러짐을 컨트롤러가 처리한다.
 */
export class PlayerController {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  private readonly kcc: RAPIER.KinematicCharacterController;
  private vy = 0;
  grounded = false;
  /** 캡슐 중심에서 발까지 거리 */
  static readonly FOOT = 0.8;

  constructor(world: RAPIER.World, x: number, y: number, z: number) {
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y + PlayerController.FOOT, z));
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(0.45, 0.35), this.body);
    this.kcc = world.createCharacterController(0.02);
    this.kcc.setUp({ x: 0, y: 1, z: 0 });
    this.kcc.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    this.kcc.setMinSlopeSlideAngle((40 * Math.PI) / 180);
    this.kcc.enableAutostep(0.45, 0.25, true);
    this.kcc.enableSnapToGround(0.5);
    this.kcc.setApplyImpulsesToDynamicBodies(true);
    this.kcc.setCharacterMass(70); // 문·공을 밀 때 쓰는 질량(kg)
  }

  /** vx, vz: 원하는 수평 속도(m/s) */
  step(dt: number, vx: number, vz: number, jump: boolean) {
    if (this.grounded && jump) this.vy = JUMP_SPEED;
    this.vy -= GRAVITY * dt;
    // 감지 구역(먹이·지역·축제 광장)은 막지 않는다: 센서를 빼지 않으면 투명한 벽처럼 걸려 제자리 걸음·사선 미끄러짐이 생긴다
    this.kcc.computeColliderMovement(this.collider, { x: vx * dt, y: this.vy * dt, z: vz * dt }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
    const m = this.kcc.computedMovement();
    this.grounded = this.kcc.computedGrounded();
    if (this.grounded && this.vy < 0) this.vy = 0;
    const p = this.body.translation();
    this.body.setNextKinematicTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z });
  }

  /** 발 위치 */
  get position() {
    const p = this.body.translation();
    return { x: p.x, y: p.y - PlayerController.FOOT, z: p.z };
  }

  teleport(x: number, y: number, z: number) {
    this.body.setTranslation({ x, y: y + PlayerController.FOOT, z }, true);
    this.vy = 0;
  }
}
