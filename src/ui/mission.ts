import type { Dino } from '../dinos/dino';
import { BOND, FOODS } from '../dinos/species';

/** 받침이 있으면 '을', 없으면 '를' */
const eul = (w: string) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c < 11172 && c % 28 ? '을' : '를'); };

/**
 * 미션 카드(왼쪽 위, 안내 패널 아래): 지금 할 일과 진행도.
 * 1) 네 마리와 친구(♥3) → 2) 캠프 모닥불 광장에서 축제 → 3) 단짝(♥4) 만들기
 * 다음에 무엇을 하면 좋은지 한 줄 도움말도 함께 보여 준다.
 */
export class MissionCard {
  readonly el = document.createElement('div');
  private dinos: Dino[];
  private last = '';

  constructor(dinos: Dino[]) {
    this.dinos = dinos;
    this.el.className = 'mission';
    this.el.setAttribute('role', 'status');
    document.body.appendChild(this.el);
  }

  /** 안내 패널 바로 아래에 붙인다 */
  placeBelow(panel: HTMLElement) {
    this.el.style.top = `${Math.round(panel.getBoundingClientRect().bottom + 8)}px`;
  }

  /** 친밀도나 축제 상태가 바뀌면 부른다 */
  refresh(festivalSeen: boolean) {
    const ds = this.dinos, n = ds.length;
    const friends = ds.filter((d) => d.isFriend).length;
    const besties = ds.filter((d) => d.isBestie).length;
    let html: string;
    if (friends < n) {
      html = this.card('🎯 공룡 4마리와 친구 되기', friends, n, (d) => d.isFriend, this.tip(BOND.friend), '모두 친구가 되면 섬 축제가 열려요');
    } else if (!festivalSeen) {
      html = `<div class="m-title">🎆 캠프 모닥불 광장으로 가요!</div>
        <div class="m-bar">${ds.map(() => '<i class="on"></i>').join('')}</div>
        <div class="m-tip">네 마리 모두 친구가 됐어요. 광장에 들어가면 축제가 시작돼요</div>`;
    } else if (besties < n) {
      html = this.card('🏅 축제 완료! 다음: 단짝 만들기', besties, n, (d) => d.isBestie, this.tip(BOND.bestie), '단짝(♥4)은 공을 던지면 물어와요');
    } else {
      html = `<div class="m-title">🌟 모두 단짝이에요!</div><div class="m-tip">공 던지기, 휘파람 산책으로 섬을 즐겨요</div>`;
    }
    if (html === this.last) return;
    const progressed = this.last !== '';
    this.last = html;
    this.el.innerHTML = html;
    if (progressed) { this.el.classList.remove('pop'); void this.el.offsetWidth; this.el.classList.add('pop'); }
  }

  private card(title: string, done: number, n: number, ok: (d: Dino) => boolean, tip: string, goal: string) {
    return `<div class="m-title">${title} <b>${done}/${n}</b></div>
      <div class="m-bar">${this.dinos.map((d) => `<i class="${ok(d) ? 'on' : ''}" title="${d.species.name}"></i>`).join('')}</div>
      <div class="m-tip">${tip}</div><div class="m-goal">${goal}</div>`;
  }

  /** 목표(♥goal)에 가장 가까운 공룡 하나를 골라 다음 할 일을 알려 준다 */
  private tip(goal: number) {
    const left = this.dinos.filter((d) => d.affection < goal).sort((a, b) => b.affection - a.affection);
    const d = left[0];
    if (!d) return '';
    const f = FOODS[d.species.favorite], name = d.species.name;
    const now = `<span class="m-now">♥${d.affection}/${goal}</span>`;
    if (d.affection < 1) return `다음: ${name} ${now} — 다가가서 E로 쓰다듬어 보세요`;
    if (goal === BOND.bestie && d.affection >= BOND.friend) return `다음: ${name} ${now} — ${f.emoji} ${eul(f.name)} 주거나 공을 던져 보세요`;
    return `다음: ${name} ${now} — ${f.emoji} ${eul(f.name)} 주면 ♥+${BOND.favoriteFood}`;
  }
}
