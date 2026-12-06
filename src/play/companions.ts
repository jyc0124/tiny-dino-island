import * as THREE from 'three/webgpu';
import type { Dino } from '../dinos/dino';
import { BOND } from '../dinos/species';
import type { Ball } from '../world/ball';
import type { Hud } from '../ui/hud';

interface Deps {
  dinos: Dino[];
  ball: Ball;
  hud: Hud;
  /** 주인공 발 위치 */
  player: () => { x: number; y: number; z: number };
  /** 카메라 앞 방향(수평) */
  forward: () => { x: number; z: number };
  /** 주인공 동작 */
  gesture: (role: 'Wave' | 'Interact') => void;
  /** 친밀도가 바뀌었을 때(화면 갱신·저장) */
  onAffection: (d: Dino) => void;
  /** 던지기 입력을 받을 화면 요소 */
  canvas: HTMLElement;
}

/**
 * 관계 놀이: 휘파람(F)으로 친구 동행 켜기/끄기, 공 줍기·던지기(클릭 길게 눌렀다 떼기), 단짝이 공 물어오기.
 */
export class Companions {
  private d: Deps;
  /** 던지기 힘 모으는 중: 시작 시각(ms) */
  private chargeStart: number | null = null;
  private chargeFrom = { x: 0, y: 0 };
  private throwQueued: number | null = null;
  private hintShown = false;

  constructor(deps: Deps) {
    this.d = deps;
    for (const dino of deps.dinos) dino.onFetched = (x) => this.fetched(x);
    // 데스크톱: 왼쪽 클릭을 길게 눌렀다 떼면 던지기. 끌면(카메라 돌리기) 취소
    const el = deps.canvas;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      this.beginCharge(e.clientX, e.clientY);
    });
    el.addEventListener('pointermove', (e) => {
      if (this.chargeStart !== null && e.pointerType === 'mouse' && Math.hypot(e.clientX - this.chargeFrom.x, e.clientY - this.chargeFrom.y) > 8) this.chargeStart = null;
    });
    el.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') this.endCharge(); });
  }

  /** 모바일 ⚾ 버튼용 */
  beginCharge(x = 0, y = 0) {
    if (this.d.ball.state !== 'held') return;
    this.chargeStart = performance.now();
    this.chargeFrom = { x, y };
  }

  endCharge() {
    if (this.chargeStart === null) return;
    const held = (performance.now() - this.chargeStart) / 1000;
    this.chargeStart = null;
    if (held < 0.12) return; // 짧은 클릭은 무시(카메라 클릭과 구분)
    this.throwQueued = Math.min(1, held / 0.9);
  }

  /** 던질 힘 0~1 (모으는 중일 때) */
  get charge() { return this.chargeStart === null ? null : Math.min(1, (performance.now() - this.chargeStart) / 900); }

  get followers() { return this.d.dinos.filter((x) => x.following); }

  /** F: 휘파람 — 동행 중이면 모두 '기다려', 아니면 가까운 친구 최대 2마리 부르기 */
  whistle() {
    const { dinos, hud, player, gesture } = this.d;
    gesture('Wave');
    const now = this.followers;
    if (now.length) {
      for (const x of now) x.following = false;
      hud.toast(`🎵 ${now.map((x) => x.species.name).join('·')}: 여기서 기다릴게요`);
      return;
    }
    const p = player();
    const near = dinos
      .filter((x) => x.isFriend)
      .map((x) => ({ x, dist: Math.hypot(x.position.x - p.x, x.position.z - p.z) }))
      .filter((o) => o.dist < 30)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, BOND.maxFollowers);
    if (!near.length) {
      hud.toast(dinos.some((x) => x.isFriend) ? '🎵 휘파람이 닿는 곳(30m)에 친구가 없어요' : `🎵 ♡${BOND.friend} 친구가 되면 휘파람으로 부를 수 있어요`);
      return;
    }
    near.forEach((o, i) => { o.x.following = true; o.x.followSlot = i; });
    hud.toast(`🎵 ${near.map((o) => o.x.species.name).join('·')}이(가) 따라와요 (F로 멈추기)`);
  }

  update() {
    const { ball, hud, player } = this.d;
    const p = player();
    // 공 줍기: 굴러다니는 공 가까이 가면 자동으로
    if (ball.state === 'free' && ball.landed) {
      const b = ball.position;
      if (Math.hypot(b.x - p.x, b.z - p.z) < 1.6 && Math.abs(b.y - (p.y + 0.4)) < 1.2 && !this.d.dinos.some((x) => x.busyFetching)) {
        ball.pickUp();
        hud.setBall(true);
        if (!this.hintShown) { hud.toast('⚽ 공을 주웠어요! 클릭을 길게 눌렀다 떼면 던져요'); this.hintShown = true; }
      }
    }
    if (this.throwQueued !== null && ball.state === 'held') this.throw(this.throwQueued);
    this.throwQueued = null;
  }

  private throw(power: number) {
    const { ball, hud, player, forward, gesture, dinos } = this.d;
    const p = player(), f = forward();
    gesture('Interact');
    const speed = 6 + power * 10;
    const from = new THREE.Vector3(p.x + f.x * 0.6, p.y + 1.45, p.z + f.z * 0.6);
    const v = new THREE.Vector3(f.x * speed, speed * 0.45 + 1.5, f.z * speed);
    ball.throw(from, v);
    hud.setBall(false);
    // 근처 단짝 중 가장 가까운 공룡이 쫓아간다 (동행 중이면 우선)
    const besties = dinos
      .filter((x) => x.isBestie && !x.busyFetching)
      .map((x) => ({ x, dist: Math.hypot(x.position.x - p.x, x.position.z - p.z) - (x.following ? 10 : 0) }))
      .filter((o) => o.dist < 25)
      .sort((a, b) => a.dist - b.dist);
    if (besties.length) besties[0].x.fetch(ball);
    else hud.toast(`⚽ ♡${BOND.bestie} 단짝이 된 공룡은 공을 물어와요`);
  }

  private fetched(dino: Dino) {
    const before = dino.affection;
    dino.affection = Math.min(BOND.max, dino.affection + BOND.fetch);
    const gain = dino.affection - before;
    this.d.hud.toast(dino.species.id === 'triceratops'
      ? `⚽ ${dino.species.name}가 뿔로 공을 튕겨 줬어요!${gain ? ` ♡+${gain}` : ''}`
      : `⚽ ${dino.species.name}가 공을 물어왔어요!${gain ? ` ♡+${gain}` : ''}`);
    if (gain) this.d.onAffection(dino);
  }
}
