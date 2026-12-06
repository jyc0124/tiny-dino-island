import * as THREE from 'three/webgpu';
import { findClip, type LoadedModel } from '../lib/models';

export type AvatarAnim = 'Idle' | 'Walk' | 'Run' | 'Interact' | 'Wave' | 'Roll';

/** 모델 + 애니메이션 전환(크로스페이드). 한 번만 재생하는 동작(Interact·Wave)은 끝나면 이동 동작으로 돌아감 */
export class Animated {
  readonly root: THREE.Group;
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current?: THREE.AnimationAction;
  role = '';
  private oneShotUntil = 0;
  private time = 0;

  constructor(model: LoadedModel, roles: string[], oneShots: string[] = []) {
    this.root = model.root;
    this.mixer = new THREE.AnimationMixer(model.root);
    for (const role of roles) {
      const clip = findClip(model.clips, role);
      if (!clip) continue;
      const a = this.mixer.clipAction(clip);
      if (oneShots.includes(role)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      this.actions.set(role, a);
    }
  }

  has(role: string) { return this.actions.has(role); }

  /** 반복 동작(이동 상태). 한 번 동작 재생 중이면 끝날 때까지 기다림 */
  loop(role: string, timeScale = 1) {
    if (this.time < this.oneShotUntil) return;
    this.fadeTo(role, timeScale);
  }

  /** 한 번 동작. 길이(초)를 돌려줌 */
  once(role: string) {
    const a = this.actions.get(role);
    if (!a) return 0;
    a.reset();
    this.fadeTo(role, 1, true);
    const d = a.getClip().duration;
    this.oneShotUntil = this.time + d * 0.9;
    return d;
  }

  get busy() { return this.time < this.oneShotUntil; }

  /** 한 번 동작을 중간에 끊기(이동을 시작하면) */
  cancelOnce() { this.oneShotUntil = 0; }

  private fadeTo(role: string, timeScale: number, force = false) {
    const next = this.actions.get(role);
    if (!next) return;
    next.timeScale = timeScale;
    if (next === this.current && !force) return;
    next.reset().setEffectiveWeight(1).fadeIn(0.18).play();
    if (this.current && this.current !== next) this.current.fadeOut(0.18);
    this.current = next;
    this.role = [...this.actions].find(([, a]) => a === next)?.[0] ?? '';
  }

  update(dt: number) {
    this.time += dt;
    this.mixer.update(dt);
  }
}

/** 각도 a 에서 b 로 가장 짧은 방향으로 보간 */
export function lerpAngle(a: number, b: number, t: number) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
