import * as THREE from 'three/webgpu';

/** 주인공 머리에서 카메라 쪽으로 쏜 광선이 처음 막히는 거리(없으면 Infinity) */
export type Occluder = (o: THREE.Vector3, dir: THREE.Vector3, max: number) => number;

/**
 * 3인칭 궤도 카메라: 마우스 드래그(데스크톱)·오른쪽 화면 드래그(모바일)로 회전, 휠로 거리.
 * 나무·바위·벽이 사이에 있으면 막힌 곳 바로 앞까지 당겨 오고(즉시), 비켜나면 천천히 원래 거리로 돌아간다.
 */
export class OrbitFollowCamera {
  yaw = 0;
  pitch = 0.35;
  distance = 7.5;
  private target = new THREE.Vector3();
  private dragId: number | null = null;
  private lastX = 0;
  private lastY = 0;

  readonly camera: THREE.PerspectiveCamera;
  private groundAt: (x: number, z: number) => number;
  /** 장애물 때문에 실제로 쓰는 거리 */
  private shownDistance = 7.5;
  private dir = new THREE.Vector3();
  occlude?: Occluder;
  /** 오두막·텐트 안: 지붕을 숨기고 위에서 내려다본다(벽에 카메라가 갇히지 않게) */
  indoor = false;
  private shownPitch = 0.35;

  constructor(camera: THREE.PerspectiveCamera, el: HTMLElement, groundAt: (x: number, z: number) => number) {
    this.camera = camera;
    this.groundAt = groundAt;
    el.addEventListener('pointerdown', (e) => {
      // 모바일에서는 오른쪽 절반만 카메라용 (왼쪽은 조이스틱)
      if (e.pointerType === 'touch' && e.clientX < innerWidth / 2) return;
      this.dragId = e.pointerId; this.lastX = e.clientX; this.lastY = e.clientY;
      try { el.setPointerCapture(e.pointerId); } catch { /* 무시 */ }
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.dragId) return;
      this.yaw -= (e.clientX - this.lastX) * 0.005;
      this.pitch = THREE.MathUtils.clamp(this.pitch + (e.clientY - this.lastY) * 0.004, 0.05, 1.2);
      this.lastX = e.clientX; this.lastY = e.clientY;
    });
    const end = (e: PointerEvent) => { if (e.pointerId === this.dragId) this.dragId = null; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => { this.distance = THREE.MathUtils.clamp(this.distance + e.deltaY * 0.01, 4, 14); }, { passive: true });
  }

  /** 카메라 기준 앞/오른쪽 (XZ) */
  get forward() { return { x: -Math.sin(this.yaw), z: -Math.cos(this.yaw) }; }
  get right() { return { x: Math.cos(this.yaw), z: -Math.sin(this.yaw) }; }

  update(dt: number, x: number, y: number, z: number) {
    this.target.lerp(new THREE.Vector3(x, y + 1.4, z), 1 - Math.exp(-dt * 12));
    if (this.target.lengthSq() === 0) this.target.set(x, y + 1.4, z);
    this.shownPitch = THREE.MathUtils.lerp(this.shownPitch, this.indoor ? Math.max(this.pitch, 1.15) : this.pitch, 1 - Math.exp(-dt * 5));
    const pitch = this.shownPitch, cp = Math.cos(pitch);
    this.dir.set(Math.sin(this.yaw) * cp, Math.sin(pitch), Math.cos(this.yaw) * cp);
    // 막힌 곳 0.35m 앞까지(가까워도 1.2m), 당길 때는 바로, 물러날 때는 부드럽게. 실내에서는 벽 위로 넘겨 보므로 가림 검사 안 함
    const far = this.indoor ? Math.min(this.distance, 5.5) : this.distance;
    const hit = this.occlude && !this.indoor ? this.occlude(this.target, this.dir, far + 0.35) : Infinity;
    const want = Math.max(1.2, Math.min(far, hit - 0.35));
    this.shownDistance = want < this.shownDistance ? want : THREE.MathUtils.lerp(this.shownDistance, want, 1 - Math.exp(-dt * 4));
    const d = this.shownDistance;
    let cx = this.target.x + this.dir.x * d;
    let cz = this.target.z + this.dir.z * d;
    let cy = this.target.y + this.dir.y * d;
    cy = Math.max(cy, this.groundAt(cx, cz) + 0.6); // 땅 속으로 들어가지 않게
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(this.target);
  }
}
