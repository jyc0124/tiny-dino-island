import { isMobile } from '../lib/quality';

/** 게임에서 쓰는 키만 받는다(한/영·Alt 같은 키는 keyup 이 오지 않을 때가 있어 '눌린 채'로 남는다) */
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space', 'Tab', 'KeyE', 'KeyF']);
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);

/** 키보드 + 터치(가상 조이스틱·버튼) 입력 */
export class Input {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private stick = { x: 0, z: 0 };
  /** 길게 누르는 버튼(⚾): 이름 → [누름, 뗌] */
  private holds = new Map<string, [() => void, () => void]>();
  moveX = 0;
  moveZ = 0;
  run = false;
  readonly touch: boolean;

  constructor() {
    addEventListener('keydown', (e) => {
      // 글자 입력 칸(방명록 등)이나 ⌘/Ctrl 단축키는 게임 조작으로 받지 않는다
      if (typing(e.target) || e.metaKey || e.ctrlKey || !GAME_KEYS.has(e.code)) return;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      // macOS: ⌘를 누른 동안 뗀 키는 keyup 이 오지 않아 '눌린 채'로 남는다 → ⌘를 떼면 모두 비움
      if (e.key === 'Meta') this.clear();
    });
    // 창·탭을 벗어나거나, 오른쪽 클릭 메뉴, 글자 입력 칸으로 가면 눌린 키를 비운다(keyup 을 놓쳐도 계속 걷지 않게)
    addEventListener('blur', () => this.clear());
    addEventListener('contextmenu', () => this.clear());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clear(); });
    document.addEventListener('focusin', (e) => { if (typing(e.target)) this.clear(); });
    this.touch = isMobile || new URLSearchParams(location.search).has('touch');
    if (this.touch) this.buildTouchUi();
  }

  private buildTouchUi() {
    const ui = document.createElement('div');
    ui.className = 'touch';
    ui.innerHTML = `<div class="stick"><div class="knob"></div></div>
      <div class="buttons">
        <button data-code="Tab" aria-label="도감">📖</button>
        <button data-code="KeyF" aria-label="휘파람">🎵</button>
        <button data-hold="ball" aria-label="공 던지기(길게 눌렀다 떼기)">⚾</button>
        <button data-code="KeyE" aria-label="상호작용">🤚</button>
        <button data-code="Space" aria-label="점프">⤒</button>
      </div>`;
    document.body.appendChild(ui);
    const stick = ui.querySelector<HTMLDivElement>('.stick')!;
    const knob = ui.querySelector<HTMLDivElement>('.knob')!;
    let id: number | null = null;
    const R = 50;
    const move = (e: PointerEvent) => {
      const r = stick.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const len = Math.hypot(dx, dy);
      if (len > R) { dx *= R / len; dy *= R / len; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.stick = { x: dx / R, z: dy / R };
    };
    stick.addEventListener('pointerdown', (e) => { id = e.pointerId; try { stick.setPointerCapture(id); } catch { /* 캡처 실패해도 이동은 계속 */ } move(e); });
    stick.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    const end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = null; this.stick = { x: 0, z: 0 }; knob.style.transform = ''; };
    stick.addEventListener('pointerup', end);
    stick.addEventListener('pointercancel', end);
    ui.querySelectorAll<HTMLButtonElement>('button[data-code]').forEach((b) =>
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.pressed.add(b.dataset.code!); }),
    );
    ui.querySelectorAll<HTMLButtonElement>('button[data-hold]').forEach((b) => {
      const name = b.dataset.hold!;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.holds.get(name)?.[0](); });
      const up = (e: PointerEvent) => { e.preventDefault(); this.holds.get(name)?.[1](); };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
    });
  }

  /** 눌린 키 모두 비우기 */
  clear() { this.keys.clear(); }

  /** 지금 눌린 키(디버그 표시용) */
  get held() { return [...this.keys].map((c) => c.replace(/^Key|^Arrow/, '')); }

  /** 터치 버튼 길게 누르기 연결 */
  onHold(name: string, down: () => void, up: () => void) { this.holds.set(name, [down, up]); }

  /** 프레임마다 한 번 호출 */
  update() {
    const k = this.keys;
    const kx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const kz = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    const stickLen = Math.hypot(this.stick.x, this.stick.z);
    if (kx || kz) { this.moveX = kx; this.moveZ = kz; } else { this.moveX = this.stick.x; this.moveZ = this.stick.z; }
    this.run = k.has('ShiftLeft') || k.has('ShiftRight') || stickLen > 0.9;
  }

  /** 이번 프레임에 새로 눌렸는지 (읽으면 지워짐) */
  consume(code: string) {
    const had = this.pressed.has(code);
    this.pressed.delete(code);
    return had;
  }

  endFrame() { this.pressed.clear(); }
}
