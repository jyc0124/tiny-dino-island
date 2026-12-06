import * as THREE from 'three/webgpu';
import type { Dino } from '../dinos/dino';
import { BOND, FOODS, stageName } from '../dinos/species';

/** 친밀도 하트 5칸: 꽉 찬 ♥ · 반 칸(왼쪽 반만 칠한 ♥) · 빈 칸(옅은 ♥). 같은 글자를 써서 폭이 똑같다 */
export const hearts = (a: number) => {
  const full = Math.floor(a), half = a - full >= 0.5 ? 1 : 0;
  return `<span class="hearts" aria-label="친밀도 ${a} / ${BOND.max}">` +
    '<i>♥</i>'.repeat(full) + (half ? '<i class="h-half">♥</i>' : '') + '<i class="h-empty">♥</i>'.repeat(Math.max(0, BOND.max - full - half)) + '</span>';
};

/** 친밀도·도감 패널(오른쪽 위) + 공룡 머리 위 이름표 */
export class BondUi {
  private panel = document.createElement('div');
  private labels = new Map<Dino, HTMLDivElement>();
  private v = new THREE.Vector3();
  private dinos: Dino[];

  constructor(dinos: Dino[]) {
    this.dinos = dinos;
    this.panel.className = 'bonds';
    document.body.appendChild(this.panel);
    for (const d of dinos) {
      const el = document.createElement('div');
      el.className = 'dino-label';
      document.body.appendChild(el);
      this.labels.set(d, el);
    }
  }

  /** 친밀도가 바뀌었을 때 */
  refresh() {
    const friends = this.dinos.filter((d) => d.isFriend).length;
    this.panel.innerHTML = `<div class="title">📖 도감 ${friends}/${this.dinos.length}</div>` +
      `<div class="grid"><span class="head">공룡</span><span class="head">친밀도</span><span class="head">좋아하는 먹이</span>` +
      this.dinos.map((d) => {
        const known = d.isFriend || d.affection >= 1, f = FOODS[d.species.favorite];
        return `<span class="name ${d.isFriend ? 'friend' : ''}" title="${stageName(d.affection)}">${d.species.name}</span>` +
          `${hearts(d.affection)}<span class="fav" title="${known ? `좋아하는 먹이: ${f.name}` : '좋아하는 먹이: 아직 몰라요'}">${known ? f.emoji : '❔'}</span>`;
      }).join('') + '</div>';
    // 이름은 처음부터 보이고, 친구(♡3)가 되기 전에는 흐리게 + 지금 단계
    for (const [d, el] of this.labels) {
      el.classList.toggle('stranger', !d.isFriend);
      el.innerHTML = `${d.species.name} <small>${stageName(d.affection)}</small> ${hearts(d.affection)}`;
    }
  }

  /** 매 프레임: 가까운 공룡 머리 위에 이름표 */
  update(camera: THREE.Camera, px: number, pz: number) {
    for (const [d, el] of this.labels) {
      const p = d.position;
      const dist = Math.hypot(p.x - px, p.z - pz);
      this.v.set(p.x, p.y + d.species.height + 0.4, p.z).project(camera);
      const visible = dist < 14 && this.v.z < 1 && Math.abs(this.v.x) < 1.1 && Math.abs(this.v.y) < 1.1;
      el.style.display = visible ? 'block' : 'none';
      if (visible) el.style.transform = `translate(-50%, -100%) translate(${((this.v.x + 1) / 2) * innerWidth}px, ${((1 - this.v.y) / 2) * innerHeight}px)`;
    }
  }
}
