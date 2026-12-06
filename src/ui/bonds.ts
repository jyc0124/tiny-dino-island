import * as THREE from 'three/webgpu';
import type { Dino } from '../dinos/dino';
import { BOND, FOODS } from '../dinos/species';

const hearts = (a: number) => {
  const full = Math.floor(a), half = a - full >= 0.5 ? 1 : 0;
  return '♥'.repeat(full) + (half ? '♡' : '') + '·'.repeat(Math.max(0, BOND.max - full - half));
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
      this.dinos.map((d) => `<div class="row ${d.isFriend ? 'friend' : ''}"><span>${d.isFriend ? d.species.name : '???'}</span>` +
        `<span class="hearts">${hearts(d.affection)}</span><span class="fav">${d.isFriend || d.affection >= 1 ? FOODS[d.species.favorite].emoji : '❔'}</span></div>`).join('');
    for (const [d, el] of this.labels) el.innerHTML = `${d.isFriend ? d.species.name : '???'} <b>${hearts(d.affection)}</b>`;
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
