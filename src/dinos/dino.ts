import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { Animated, lerpAngle } from '../player/avatar';
import type { LoadedModel } from '../lib/models';
import type { Terrain } from '../world/terrain';
import { ZONES } from '../world/zones';
import { BOND, type Species } from './species';

export type DinoState = 'wander' | 'idle' | 'alert' | 'flee' | 'approach' | 'happy' | 'follow' | 'fetch' | 'bring' | 'party';

/** 공 물어오기에 필요한 것: 공 위치를 읽고, 입에 물고, 놓는다 (ball.ts 가 구현) */
export interface FetchBall {
  readonly position: { x: number; y: number; z: number };
  carry(x: number, y: number, z: number): void;
  drop(x: number, y: number, z: number): void;
  /** 뿔로 튕기기: 공을 liftY 높이로 올린 뒤 속도를 준다 */
  bounce(vx: number, vy: number, vz: number, liftY: number): void;
}

const GRAVITY = 22;

/**
 * 공룡 한 마리: 키네마틱 바디 + 캐릭터 컨트롤러(나무·바위·주인공을 피해 감) + 상태 머신 AI.
 * 위치·상태는 메모리에만 있다 (DB에 쓰지 않음).
 */
export class Dino {
  readonly anim: Animated;
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  private kcc: RAPIER.KinematicCharacterController;
  private half: number;
  state: DinoState = 'idle';
  affection = 0;
  petGained = 0;
  /** 휘파람으로 동행 중인가 (순간 상태 — DB에 쓰지 않음) */
  following = false;
  /** 동행 줄에서 몇 번째인가 (0·1) — 나란히 서지 않게 거리를 다르게 */
  followSlot = 0;
  /** 물어오는 중인 공 */
  private ball: FetchBall | null = null;
  /** 공을 가져다줬을 때 (친밀도 오름) */
  onFetched?: (d: Dino) => void;
  /** 기뻐할 때(하트 띄우기용): big = 친구가 된 순간 */
  onJoy?: (d: Dino, big: boolean) => void;
  /** 기쁨 표현(콩콩 뛰기·꼬리 흔들듯 몸 흔들기) 남은 시간 */
  private joyTime = 0;
  private joyDur = 1;
  private joyHops = 2;
  private yaw = Math.random() * Math.PI * 2;
  private target = new THREE.Vector2();
  private stateTime = 0;
  private thinkTime = 0;
  private vy = 0;
  private stuckTime = 0;
  /** 막혔을 때 옆으로 돌아가기: 남은 시간·방향 */
  private detourTime = 0;
  private detourSign = 1;
  private speed = 0;
  private terrain: Terrain;

  constructor(species: Species, model: LoadedModel, world: RAPIER.World, terrain: Terrain, x: number, z: number) {
    this.species = species;
    this.terrain = terrain;
    this.anim = new Animated(model, ['Idle', 'Walk', 'Run', 'Jump', 'Attack'], ['Attack', 'Jump']);
    const r = species.radius;
    this.half = Math.max(0.1, species.height * 0.35 - r);
    const y = terrain.heightAt(x, z) + this.half + r + 0.05;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z));
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(this.half, r), this.body);
    this.kcc = world.createCharacterController(0.02);
    this.kcc.setMaxSlopeClimbAngle((45 * Math.PI) / 180);
    this.kcc.enableAutostep(0.4, 0.2, true);
    this.kcc.enableSnapToGround(0.6);
    this.target.set(x, z);
    this.anim.loop('Idle');
  }

  readonly species: Species;

  get root() { return this.anim.root; }
  get position() {
    const p = this.body.translation();
    return { x: p.x, y: p.y - this.half - this.species.radius, z: p.z };
  }
  get isFriend() { return this.affection >= BOND.friend; }
  /** 단짝(♡4 이상): 공 물어오기 가능 */
  get isBestie() { return this.affection >= BOND.bestie; }
  get busyFetching() { return this.ball !== null; }

  /** 축제: 모닥불 둘레 자리로 가서 콩콩 뛴다. null 이면 끝 */
  party(spot: { x: number; z: number } | null, face?: { x: number; z: number }) {
    if (!spot) { if (this.state === 'party') this.enter('idle'); this.partyFace = null; return; }
    this.ball = null;
    this.target.set(spot.x, spot.z);
    this.partyFace = face ?? null;
    this.enter('party');
  }
  private partyFace: { x: number; z: number } | null = null;
  private hopTime = 0;

  /** 공을 쫓아가 가져오게 한다 */
  fetch(ball: FetchBall) {
    this.ball = ball;
    this.enter('fetch');
  }

  /** 반가움 표현 (쓰다듬기·먹이 뒤): 제자리에서 콩콩 뛰며 몸을 좌우로 살랑, 머리 위에 하트 */
  cheer(big = false) {
    this.state = 'happy';
    this.stateTime = 0;
    this.joy(big ? 1.8 : 1.3, big ? 3 : 2);
    if (big) this.anim.once('Jump');
    this.onJoy?.(this, big);
  }

  /** 콩콩 뛰기(코드로 움직임): dur 초 동안 hops 번 */
  private joy(dur: number, hops: number) { this.joyTime = this.joyDur = dur; this.joyHops = hops; }

  update(dt: number, player: { x: number; z: number; running: boolean }) {
    this.stateTime += dt;
    this.thinkTime -= dt;
    const p = this.position;
    const dx = player.x - p.x, dz = player.z - p.z;
    const dist = Math.hypot(dx, dz);
    const home = ZONES[this.species.zone];

    if (this.thinkTime <= 0) {
      this.thinkTime = 0.25;
      this.think(p, dist, dx, dz, player.running, home);
    }

    // 이동
    let speed = 0;
    let face: number | null = null;
    const tx = this.target.x - p.x, tz = this.target.y - p.z;
    const tdist = Math.hypot(tx, tz);
    if (this.state === 'fetch' || this.state === 'bring') {
      this.updateFetch(dt, p, player);
      const bx = this.target.x - p.x, bz = this.target.y - p.z;
      const far = Math.hypot(bx, bz);
      const reach = this.state === 'fetch' ? this.species.radius + 0.55 : 1.6 + this.species.radius;
      if (far > reach) { speed = this.species.run * (this.state === 'bring' ? 0.75 : 1); face = Math.atan2(bx, bz); }
    } else if (this.state === 'party') {
      if (tdist > 0.5) { speed = tdist > 6 ? this.species.run : this.species.walk * 1.5; face = Math.atan2(tx, tz); }
      else {
        if (this.partyFace) face = Math.atan2(this.partyFace.x - p.x, this.partyFace.z - p.z);
        this.hopTime -= dt;
        if (this.hopTime <= 0 && !this.anim.busy && this.joyTime <= 0) {
          if (Math.random() < 0.4) this.anim.once('Jump'); else this.joy(1.1, 2);
          this.hopTime = 1.2 + Math.random() * 1.4;
        }
      }
    } else if (this.state === 'wander' || this.state === 'flee' || this.state === 'approach' || this.state === 'follow') {
      const stopAt = this.state === 'approach' ? 2.4 + this.species.radius
        : this.state === 'follow' ? 2.2 + this.species.radius + this.followSlot * 1.6 : 0.6;
      if (tdist > stopAt) {
        speed = this.state === 'flee' ? this.species.run
          : this.state === 'follow' ? (tdist > stopAt + 5 ? this.species.run : this.species.walk * 1.4) : this.species.walk;
        face = Math.atan2(tx, tz);
      } else if (this.state === 'follow') {
        face = Math.atan2(dx, dz);
      } else if (this.state === 'approach') {
        face = Math.atan2(dx, dz);
      } else {
        this.state = 'idle';
        this.stateTime = 0;
      }
    } else if (this.state === 'alert' || this.state === 'happy') {
      face = Math.atan2(dx, dz);
    }
    if (face !== null && speed > 0 && this.detourTime > 0) { face += this.detourSign * 1.05; this.detourTime -= dt; }
    if (face !== null) this.yaw = lerpAngle(this.yaw, face, 1 - Math.exp(-dt * 6));

    const vx = speed ? Math.sin(this.yaw) * speed : 0;
    const vz = speed ? Math.cos(this.yaw) * speed : 0;
    this.vy = this.kcc.computedGrounded() ? 0 : this.vy - GRAVITY * dt;
    this.kcc.computeColliderMovement(this.collider, { x: vx * dt, y: this.vy * dt - 0.01, z: vz * dt }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS); // 감지 구역은 통과
    const m = this.kcc.computedMovement();
    const t = this.body.translation();
    this.body.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });
    // 막혀서 못 가면 새 목표
    if (speed > 0 && Math.hypot(m.x, m.z) < speed * dt * 0.3) {
      this.stuckTime += dt;
      if (this.stuckTime > 0.6) {
        if (this.state === 'fetch' || this.state === 'bring' || this.state === 'follow' || this.state === 'party') {
          // 목표가 정해진 이동은 목표를 바꾸지 않고 옆으로 비켜 돌아간다(번갈아 좌우)
          this.detourSign = -this.detourSign;
          this.detourTime = 1.1;
        } else this.pickWanderTarget(home);
        this.stuckTime = 0;
      }
    } else this.stuckTime = 0;
    this.speed = speed;

    // 화면
    // 기쁨: |sin| 모양으로 가볍게 콩콩(키의 8%, 최대 0.3m) + 좌우로 살랑 흔들기, 끝으로 갈수록 잦아든다
    let hop = 0, sway = 0;
    if (this.joyTime > 0) {
      this.joyTime = Math.max(0, this.joyTime - dt);
      const t = 1 - this.joyTime / this.joyDur, ease = 1 - t * t;
      hop = Math.abs(Math.sin(Math.PI * this.joyHops * t)) * Math.min(0.3, this.species.height * 0.08) * ease;
      sway = Math.sin(t * Math.PI * 2 * this.joyHops) * 0.14 * ease;
    }
    this.root.position.set(p.x, p.y + hop, p.z);
    this.root.rotation.set(0, this.yaw + sway * 0.6, sway * 0.5);
    if (this.state !== 'happy' || !this.anim.busy) {
      if (this.state === 'happy' && this.stateTime > 1.2 && this.joyTime <= 0) { this.state = this.following ? 'follow' : 'alert'; }
      if (this.speed === 0) this.anim.loop('Idle');
      else this.anim.loop(this.speed > this.species.walk ? 'Run' : 'Walk');
    }
    this.anim.update(dt);
  }

  private think(p: { x: number; z: number }, dist: number, dx: number, dz: number, running: boolean, home: { x: number; z: number; radius: number }) {
    if (this.state === 'happy' && this.stateTime < 1.2) return;
    if (this.ball || this.state === 'party') return; // 공 물어오기·축제 중에는 목표가 정해져 있다
    if (this.following) {
      // 동행: 주인공을 목표로 (서식지 제한 없이)
      this.target.set(p.x + dx, p.z + dz);
      this.enter('follow');
      return;
    }
    if (this.state === 'follow') this.enter('idle');
    const shy = this.affection < 1;
    if (shy && running && dist < 7) {
      // 낯가림: 뛰어오면 반대쪽으로 도망
      const l = dist || 1;
      this.setTarget(p.x - (dx / l) * 8, p.z - (dz / l) * 8, home);
      this.enter('flee');
    } else if (this.state === 'flee' && this.stateTime < 2) {
      // 계속 도망
    } else if (!shy && dist < 10) {
      this.target.set(p.x + dx, p.z + dz);
      this.enter('approach');
    } else if (dist < 6) {
      this.enter('alert');
    } else if (this.state === 'alert' || this.state === 'approach' || this.state === 'flee') {
      this.enter('idle');
    } else if (this.state === 'idle' && this.stateTime > 1.5 + Math.random() * 2) {
      this.pickWanderTarget(home);
      this.enter('wander');
    } else if (this.state === 'wander' && this.stateTime > 12) {
      this.enter('idle');
    }
  }

  /** 공 쫓기 → 물기(또는 뿔로 튕기기) → 주인공에게 가져다주기 */
  private updateFetch(_dt: number, p: { x: number; y: number; z: number }, player: { x: number; z: number }) {
    const ball = this.ball!;
    const b = ball.position;
    const mouthY = p.y + this.species.height * 0.55;
    const fwdX = Math.sin(this.yaw), fwdZ = Math.cos(this.yaw);
    if (this.state === 'fetch') {
      this.target.set(b.x, b.z);
      const d = Math.hypot(b.x - p.x, b.z - p.z);
      if (b.y < p.y - 3 || this.stateTime > 25) { this.ball = null; this.enter('idle'); return; } // 못 가는 곳(물 아래 등)
      if (d < this.species.radius + 0.7 && Math.abs(b.y - p.y) < this.species.height) {
        if (this.species.id === 'triceratops') {
          // 트리케라톱스는 뿔로 주인공 쪽으로 툭 튕겨 준다
          // 머리 위로 올린 뒤 포물선으로 주인공 앞(2m)에 떨어지게: 비행 시간 = 2·vy/g
          const tx = player.x - b.x, tz = player.z - b.z, l = Math.hypot(tx, tz) || 1;
          const vy = 6.5, flight = (2 * vy) / 9.81;
          const sp = Math.min(14, Math.max(2, (l - 2) / flight));
          ball.bounce((tx / l) * sp, vy, (tz / l) * sp, p.y + this.species.height + 0.35);
          this.ball = null;
          this.anim.once('Attack');
          this.state = 'happy'; this.stateTime = 0;
          this.onFetched?.(this);
          return;
        }
        this.enter('bring');
      }
    } else {
      // 입에 물고 주인공에게
      ball.carry(p.x + fwdX * (this.species.radius + 0.25), mouthY, p.z + fwdZ * (this.species.radius + 0.25));
      this.target.set(player.x, player.z);
      if (Math.hypot(player.x - p.x, player.z - p.z) < 2.0 + this.species.radius) {
        ball.drop(p.x + fwdX * (this.species.radius + 0.5), mouthY, p.z + fwdZ * (this.species.radius + 0.5));
        this.ball = null;
        this.cheer();
        this.onFetched?.(this);
      }
    }
  }

  private enter(s: DinoState) {
    if (this.state !== s) { this.state = s; this.stateTime = 0; }
  }

  private setTarget(x: number, z: number, home: { x: number; z: number; radius: number }) {
    // 집(서식지)에서 너무 멀어지지 않게, 물에 들어가지 않게
    const max = home.radius * 1.6;
    const hx = x - home.x, hz = z - home.z, hl = Math.hypot(hx, hz);
    if (hl > max) { x = home.x + (hx / hl) * max; z = home.z + (hz / hl) * max; }
    if (this.terrain.heightAt(x, z) < 0.6) { x = (x + home.x) / 2; z = (z + home.z) / 2; }
    this.target.set(x, z);
  }

  private pickWanderTarget(home: { x: number; z: number; radius: number }) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * home.radius;
    this.setTarget(home.x + Math.cos(a) * r, home.z + Math.sin(a) * r, home);
  }
}
