import * as THREE from 'three/webgpu';

const N = 720;
const PALETTE = ['#ff6b8a', '#ffd166', '#6be3ff', '#b28cff', '#7dff9a', '#ffffff'].map((c) => new THREE.Color(c));

/**
 * 불꽃놀이: 작은 공 N개를 인스턴싱하고 CPU 로 움직인다(입자 수가 적어 충분히 가볍다).
 * 색은 HDR(1보다 큰 값)이라 빛 번짐(bloom)이 켜진 품질에서 반짝인다. 사라질 때는 크기를 줄인다.
 */
export class Fireworks {
  readonly mesh: THREE.InstancedMesh;
  private pos = new Float32Array(N * 3);
  private vel = new Float32Array(N * 3);
  private life = new Float32Array(N);
  private maxLife = new Float32Array(N);
  private next = 0;
  private timer = 0;
  private tmp = new THREE.Object3D();
  private center: THREE.Vector3;
  active = false;
  private anyAlive = false;

  constructor(scene: THREE.Scene, center: THREE.Vector3) {
    this.center = center.clone();
    const mat = new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 0), mat, N);
    this.mesh.frustumCulled = false;
    this.mesh.count = N;
    for (let i = 0; i < N; i++) { this.hide(i); this.mesh.setColorAt(i, PALETTE[0]); }
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
  }

  private hide(i: number) {
    this.tmp.position.set(0, -999, 0); this.tmp.scale.setScalar(0); this.tmp.updateMatrix();
    this.mesh.setMatrixAt(i, this.tmp.matrix);
  }

  /** 한 번 터뜨리기: 하늘 한 점에서 공 모양으로 퍼진다 */
  burst() {
    const c = this.center;
    // 광장 둘레 14~24m, 높이 9~15m: 3인칭 카메라 시야 안에서 터지게
    const a0 = Math.random() * Math.PI * 2, r0 = 14 + Math.random() * 10;
    const ox = c.x + Math.cos(a0) * r0, oy = c.y + 9 + Math.random() * 6, oz = c.z + Math.sin(a0) * r0;
    const col = PALETTE[Math.floor(Math.random() * PALETTE.length)].clone().multiplyScalar(6);
    const count = 80, speed = 6 + Math.random() * 4;
    for (let k = 0; k < count; k++) {
      const i = this.next; this.next = (this.next + 1) % N;
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      const s = speed * (0.85 + Math.random() * 0.3);
      this.pos.set([ox, oy, oz], i * 3);
      this.vel.set([r * Math.cos(a) * s, u * s, r * Math.sin(a) * s], i * 3);
      this.maxLife[i] = this.life[i] = 1.6 + Math.random() * 0.6;
      this.mesh.setColorAt(i, col);
    }
    this.mesh.instanceColor!.needsUpdate = true;
  }

  update(dt: number) {
    if (this.active) {
      this.timer -= dt;
      if (this.timer <= 0) { this.burst(); this.timer = 0.35 + Math.random() * 0.5; }
    }
    if (!this.active && !this.anyAlive) return; // 다 꺼졌으면 아무것도 하지 않음
    this.anyAlive = false;
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) continue;
      this.anyAlive = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.hide(i); continue; }
      const j = i * 3;
      this.vel[j + 1] -= 4.5 * dt; // 중력(느리게 떨어지는 불티)
      const drag = Math.exp(-dt * 1.4);
      this.vel[j] *= drag; this.vel[j + 1] *= drag; this.vel[j + 2] *= drag;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.tmp.position.set(this.pos[j], this.pos[j + 1], this.pos[j + 2]);
      this.tmp.scale.setScalar(Math.min(1, t * 2.5));
      this.tmp.updateMatrix();
      this.mesh.setMatrixAt(i, this.tmp.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
