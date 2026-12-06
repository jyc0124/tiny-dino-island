import type { Dino } from '../dinos/dino';
import { BOND, FOODS, type DinoId } from '../dinos/species';
import { ZONES } from '../world/zones';

/** 도감에만 쓰는 소개 (PRD §3) */
const INFO: Record<DinoId, { trait: string; skill: string }> = {
  trex: { trait: '장난꾸러기', skill: '공 물어오기가 제일 빨라요' },
  triceratops: { trait: '느긋한 먹보', skill: '공을 뿔로 튕겨 돌려줘요' },
  apatosaurus: { trait: '순둥이 거인', skill: '섬 어디서나 보이는 랜드마크' },
  stegosaurus: { trait: '수줍음', skill: '낯가림이 제일 심해요 — 천천히 다가가요' },
};

const STAGE = (a: number) => (a >= BOND.bestie ? '단짝' : a >= BOND.friend ? '친구' : a >= 1 ? '호기심' : '낯가림');

/** 도감(Tab / 📖): 친구가 된 공룡의 소개·좋아하는 먹이·등록 시각 */
export class Dex {
  private el = document.createElement('div');
  private dinos: Dino[];
  private registeredAt: Map<DinoId, Date>;
  open = false;

  constructor(dinos: Dino[], registeredAt: Map<DinoId, Date>) {
    this.dinos = dinos;
    this.registeredAt = registeredAt;
    this.el.className = 'dex overlay';
    this.el.hidden = true;
    this.el.addEventListener('click', (e) => { if ((e.target as HTMLElement).dataset.close !== undefined || e.target === this.el) this.toggle(false); });
    document.body.appendChild(this.el);
  }

  toggle(force?: boolean) {
    this.open = force ?? !this.open;
    this.el.hidden = !this.open;
    if (this.open) this.render();
  }

  render() {
    const friends = this.dinos.filter((d) => d.isFriend).length;
    this.el.innerHTML = `<div class="sheet" role="dialog" aria-label="공룡 도감">
      <div class="sheet-head"><b>📖 공룡 도감 ${friends}/${this.dinos.length}</b><button data-close aria-label="닫기">✕</button></div>
      <div class="dex-grid">${this.dinos.map((d) => {
        const sp = d.species, known = d.isFriend, info = INFO[sp.id], reg = this.registeredAt.get(sp.id);
        return `<div class="dex-card ${known ? 'known' : ''}">
          <div class="dex-name">${known ? sp.name : '???'}</div>
          <div class="dex-stage">${STAGE(d.affection)} · ♡${d.affection}</div>
          <div>📍 ${ZONES[sp.zone].name}</div>
          <div>${d.affection >= 1 ? `${FOODS[sp.favorite].emoji} ${FOODS[sp.favorite].name}을(를) 좋아해요` : '❔ 좋아하는 먹이: 아직 몰라요'}</div>
          ${known ? `<div>성격: ${info.trait}</div><div>${info.skill}</div><div class="dex-date">등록 ${reg ? reg.toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '방금'}</div>`
            : `<div class="dex-hint">♡${BOND.friend}이 되면 도감에 등록돼요</div>`}
        </div>`;
      }).join('')}</div>
      <div class="sheet-foot">Tab 또는 📖 로 닫기</div>
    </div>`;
  }
}
