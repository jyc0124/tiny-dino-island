import { FOODS, type FoodId } from '../dinos/species';

/** 화면 UI: 들고 있는 먹이 · 상호작용 안내 · 알림 */
export class Hud {
  private held = document.createElement('div');
  private promptEl = document.createElement('div');
  private toastEl = document.createElement('div');
  private toastTimer = 0;

  constructor() {
    this.held.className = 'held';
    this.promptEl.className = 'prompt';
    this.toastEl.className = 'toast';
    document.body.append(this.held, this.promptEl, this.toastEl);
    this.setHeld(null);
    this.prompt(null);
  }

  setHeld(food: FoodId | null) {
    this.held.textContent = food ? `${FOODS[food].emoji} ${FOODS[food].name} 들고 있음` : '🤲 빈손';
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
