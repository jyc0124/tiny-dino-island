import * as THREE from 'three/webgpu';

const N = 24;

/**
 * 공룡이 기뻐할 때 머리 위로 떠오르는 하트.
 * 3D 위치를 매 프레임 화면 좌표로 바꿔 글자(♥)를 띄운다(이름표와 같은 방식, 두 렌더러에서 똑같이 보임).
 * 위로 둥실 오르며 좌우로 살짝 흔들리고, 끝에서 작아지며 사라진다.
 */
export class HeartBurst {
  private els: HTMLSpanElement[] = [];
  private pos: THREE.Vector3[] = [];
  private vel: THREE.Vector3[] = [];
  private life = new Float32Array(N);
  private seed = new Float32Array(N);
  private next = 0;
  private alive = 0;
  private v = new THREE.Vector3();

  constructor() {
    const layer = document.createElement('div');
    layer.className = 'heart-fx';
    document.body.appendChild(layer);
    for (let i = 0; i < N; i++) {
      const el = document.createElement('span');
      el.textContent = '♥';
      el.hidden = true;
      layer.appendChild(el);
      this.els.push(el);
      this.pos.push(new THREE.Vector3());
      this.vel.push(new THREE.Vector3());
    }
  }

  /** (x, y, z) 둘레에서 하트 n개 */
  burst(x: number, y: number, z: number, n = 3) {
    for (let k = 0; k < n; k++) {
      const i = this.next; this.next = (this.next + 1) % N;
      const a = Math.random() * Math.PI * 2, r = 0.15 + Math.random() * 0.35;
      this.pos[i].set(x + Math.cos(a) * r, y + Math.random() * 0.2, z + Math.sin(a) * r);
      this.vel[i].set(Math.cos(a) * 0.3, 0.9 + Math.random() * 0.5, Math.sin(a) * 0.3);
      this.life[i] = 1.4 + k * 0.1;
      this.seed[i] = Math.random() * 10;
      this.els[i].hidden = false;
    }
    this.alive = N;
  }

  update(dt: number, camera: THREE.Camera) {
    if (!this.alive) return;
    let alive = 0;
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const el = this.els[i];
      if (this.life[i] <= 0) { el.hidden = true; continue; }
      alive++;
      const p = this.pos[i].addScaledVector(this.vel[i], dt);
      p.x += Math.sin(this.life[i] * 6 + this.seed[i]) * 0.004;
      this.v.copy(p).project(camera);
      if (this.v.z > 1) { el.style.opacity = '0'; continue; } // 카메라 뒤
      const t = this.life[i];
      // 처음엔 톡 커지고, 마지막 0.4초에 줄어들며 흐려진다
      const grow = Math.min(1, (1.6 - t) * 5), fade = Math.min(1, t / 0.4);
      const sx = ((this.v.x + 1) / 2) * innerWidth, sy = ((1 - this.v.y) / 2) * innerHeight;
      el.style.opacity = String(fade);
      el.style.transform = `translate(-50%, -50%) translate(${sx}px, ${sy}px) scale(${(0.6 + 0.6 * grow) * (0.5 + 0.5 * fade)})`;
    }
    this.alive = alive;
  }
}
