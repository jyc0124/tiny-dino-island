import { FOODS, type FoodId } from '../dinos/species';

/** 화면 UI: 들고 있는 먹이 · 상호작용 안내 · 알림 */
export class Hud {
  private held = document.createElement('div');
  private promptEl = document.createElement('div');
  private toastEl = document.createElement('div');
  private toastTimer = 0;
  private food: FoodId | null = null;
  private ball = false;

  constructor() {
    this.held.className = 'held';
    this.promptEl.className = 'prompt';
    this.toastEl.className = 'toast';
    document.body.append(this.held, this.promptEl, this.toastEl);
    this.setHeld(null);
    this.prompt(null);
  }

  setHeld(food: FoodId | null) { this.food = food; this.renderHeld(); }

  setBall(has: boolean) { this.ball = has; this.renderHeld(); }

  private renderHeld() {
    const parts = [];
    if (this.food) parts.push(`${FOODS[this.food].emoji} ${FOODS[this.food].name}`);
    if (this.ball) parts.push('⚽ 공');
    this.held.textContent = parts.length ? `${parts.join(' · ')} 들고 있음` : '🤲 빈손';
  }

  prompt(text: string | null) {
    this.promptEl.style.display = text ? 'block' : 'none';
    if (text) this.promptEl.textContent = text;
  }

  toast(text: string) {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 2200);
  }
}
