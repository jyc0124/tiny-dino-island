import type { Dino } from '../dinos/dino';
import type { DinoId } from '../dinos/species';
import { api } from '../lib/api';

/**
 * 저장(Neon): 오래 남는 상태만 — 공룡별 친밀도·도감 등록 시각, 방문 수, 누적 플레이 시간.
 * 위치·공·동행 같은 순간 상태는 쓰지 않는다. 서버는 한 번에 +2 까지만 받으므로 큰 변화는 나눠 보낸다.
 */
export class SaveSync {
  /** 서버에 마지막으로 저장된 친밀도 */
  private saved = new Map<DinoId, number>();
  readonly registeredAt = new Map<DinoId, Date>();
  private dirty = new Set<Dino>();
  private timer = 0;
  private flushing: Promise<void> | null = null;
  /** 서버에 쌓인 플레이 시간 + 아직 안 보낸 시간 */
  private baseSeconds = 0;
  private pendingMs = 0;
  private lastTick = performance.now();
  visits = 0;
  festivalSeconds: number | null = null;
  /** 예전에 축제를 연 적이 있으면 그 시각 */
  festivalAt: Date | null = null;
  online = false;
  private warned = false;
  private onError: (msg: string) => void;
  private dinos: Dino[];

  constructor(dinos: Dino[], onError: (msg: string) => void) {
    this.dinos = dinos;
    this.onError = onError;
    // 1분마다 플레이 시간 보내기, 창을 닫거나 숨길 때 남은 시간 보내기
    setInterval(() => this.sendTime(), 60_000);
    addEventListener('pagehide', () => this.beacon());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.beacon(); else this.lastTick = performance.now(); });
  }

  /** 시작할 때: 불러와서 공룡에 적용 + 방문 1 */
  async load() {
    try {
      const data = await api.load();
      for (const b of data.bonds) {
        const d = this.dinos.find((x) => x.species.id === b.dino);
        if (!d) continue;
        d.affection = Math.max(d.affection, b.affection);
        this.saved.set(b.dino, b.affection);
        if (b.registeredAt) this.registeredAt.set(b.dino, new Date(b.registeredAt));
      }
      this.baseSeconds = data.player?.playSeconds ?? 0;
      if (data.player?.festivalAt) this.festivalAt = new Date(data.player.festivalAt);
      const v = await api.visit(0, true);
      this.visits = v.visits;
      this.online = true;
    } catch (e) {
      this.fail(e);
    }
  }

  /** 누적 플레이 시간(초): 서버 값 + 이번 접속에서 화면이 보이던 시간 */
  get playSeconds() {
    this.tick();
    return Math.floor(this.baseSeconds + this.pendingMs / 1000);
  }

  /** 친밀도가 바뀌면 부른다: 잠시 모았다가 보냄 */
  changed(d: Dino) {
    this.dirty.add(d);
    if (d.isFriend && !this.registeredAt.has(d.species.id)) this.registeredAt.set(d.species.id, new Date());
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.flush(), 800);
  }

  /** 지금 바로 저장(축제 직전 등). 이미 저장 중이면 그 저장이 끝난 뒤 남은 것까지 보낸다 */
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    if (this.flushing) { await this.flushing; if (this.dirty.size) return this.flush(); return; }
    this.flushing = this.send();
    try { await this.flushing; } finally { this.flushing = null; }
  }

  private async send() {
    try {
      for (const d of [...this.dirty]) {
        this.dirty.delete(d);
        const id = d.species.id;
        let cur = this.saved.get(id) ?? 0;
        while (d.affection > cur) {
          const next = Math.min(d.affection, cur + 2); // 서버 규칙: 한 번에 +2 이하
          const r = await api.bond(id, next);
          cur = r.affection;
          this.saved.set(id, cur);
          if (r.registeredAt) this.registeredAt.set(id, new Date(r.registeredAt));
        }
      }
      this.online = true;
    } catch (e) {
      this.fail(e);
    }
  }

  /** 축제: 서버가 그 순간의 플레이 시간을 기록하고 돌려준다 */
  async festival() {
    await this.flush();
    await this.sendTime();
    const r = await api.festival();
    this.festivalSeconds = r.seconds;
    return r.seconds;
  }

  /** 매 프레임 부른다: 화면이 보이는 동안만 시간을 센다(멈춰 있던 탭·긴 끊김은 2초까지만) */
  tick() {
    const now = performance.now();
    if (!document.hidden) this.pendingMs += Math.min(now - this.lastTick, 2000);
    this.lastTick = now;
  }

  private async sendTime() {
    this.tick();
    const s = Math.min(3600, Math.floor(this.pendingMs / 1000));
    if (s <= 0) return;
    try {
      const r = await api.visit(s);
      this.pendingMs -= s * 1000;
      this.baseSeconds = r.playSeconds;
      this.online = true;
    } catch (e) { this.fail(e); }
  }

  private beacon() {
    this.tick();
    const s = Math.min(3600, Math.floor(this.pendingMs / 1000));
    if (s > 0 && api.visitBeacon(s)) { this.pendingMs -= s * 1000; this.baseSeconds += s; }
  }

  private fail(e: unknown) {
    this.online = false;
    console.warn('저장 실패', e);
    if (!this.warned) { this.warned = true; this.onError('💾 저장 서버에 연결하지 못했어요. 진행은 이 화면에서만 유지돼요'); }
  }
}
