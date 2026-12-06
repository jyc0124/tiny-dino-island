import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { Animated, lerpAngle } from '../player/avatar';
import type { LoadedModel } from '../lib/models';
import type { Terrain } from '../world/terrain';
import { ZONES } from '../world/zones';
import { BOND, type Species } from './species';

export type DinoState = 'wander' | 'idle' | 'alert' | 'flee' | 'approach' | 'happy';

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
  private yaw = Math.random() * Math.PI * 2;
  private target = new THREE.Vector2();
  private stateTime = 0;
  private thinkTime = 0;
  private vy = 0;
  private stuckTime = 0;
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

  /** 반가움 표현 (쓰다듬기·먹이 뒤) */
  cheer(big = false) {
    this.state = 'happy';
    this.stateTime = 0;
    this.anim.once(big ? 'Jump' : 'Attack');
  }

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
    if (this.state === 'wander' || this.state === 'flee' || this.state === 'approach') {
      const stopAt = this.state === 'approach' ? 2.4 + this.species.radius : 0.6;
      if (tdist > stopAt) {
        speed = this.state === 'flee' ? this.species.run : this.species.walk;
        face = Math.atan2(tx, tz);
      } else if (this.state === 'approach') {
        face = Math.atan2(dx, dz);
      } else {
        this.state = 'idle';
        this.stateTime = 0;
      }
    } else if (this.state === 'alert' || this.state === 'happy') {
      face = Math.atan2(dx, dz);
    }
    if (face !== null) this.yaw = lerpAngle(this.yaw, face, 1 - Math.exp(-dt * 6));

    const vx = speed ? Math.sin(this.yaw) * speed : 0;
    const vz = speed ? Math.cos(this.yaw) * speed : 0;
    this.vy = this.kcc.computedGrounded() ? 0 : this.vy - GRAVITY * dt;
    this.kcc.computeColliderMovement(this.collider, { x: vx * dt, y: this.vy * dt - 0.01, z: vz * dt });
    const m = this.kcc.computedMovement();
    const t = this.body.translation();
    this.body.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });
    // 막혀서 못 가면 새 목표
    if (speed > 0 && Math.hypot(m.x, m.z) < speed * dt * 0.3) {
      this.stuckTime += dt;
      if (this.stuckTime > 0.8) { this.pickWanderTarget(home); this.stuckTime = 0; }
    } else this.stuckTime = 0;
    this.speed = speed;

    // 화면
    this.root.position.set(p.x, p.y, p.z);
    this.root.rotation.y = this.yaw;
    if (this.state !== 'happy' || !this.anim.busy) {
      if (this.state === 'happy' && this.stateTime > 1.2) { this.state = 'alert'; }
      if (this.speed === 0) this.anim.loop('Idle');
      else this.anim.loop(this.speed > this.species.walk ? 'Run' : 'Walk');
    }
    this.anim.update(dt);
  }

  private think(p: { x: number; z: number }, dist: number, dx: number, dz: number, running: boolean, home: { x: number; z: number; radius: number }) {
    if (this.state === 'happy' && this.stateTime < 1.2) return;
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
