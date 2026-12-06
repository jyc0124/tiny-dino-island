import * as THREE from 'three/webgpu';

/** 3인칭 궤도 카메라: 마우스 드래그(데스크톱)·오른쪽 화면 드래그(모바일)로 회전, 휠로 거리 */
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
    const cp = Math.cos(this.pitch);
    let cx = this.target.x + Math.sin(this.yaw) * cp * this.distance;
    let cz = this.target.z + Math.cos(this.yaw) * cp * this.distance;
    let cy = this.target.y + Math.sin(this.pitch) * this.distance;
    cy = Math.max(cy, this.groundAt(cx, cz) + 0.6); // 땅 속으로 들어가지 않게
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(this.target);
  }
}
