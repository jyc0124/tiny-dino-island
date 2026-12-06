import { api, ApiError, formatTime, type GuestRow, type RankRow } from '../lib/api';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const NICK_KEY = 'tdi.nickname';
const when = (iso: string) => new Date(iso).toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

type Tab = 'guest' | 'rank';

/**
 * 캠프 게시판(E): 방명록 · 랭킹 탭. 축제가 끝나면 같은 창에서 기록을 올린다.
 * 서버가 모든 입력을 다시 검사하므로, 여기서는 길이만 미리 알려 준다.
 */
export class Board {
  private el = document.createElement('div');
  private tab: Tab = 'guest';
  /** 축제 기록 화면(닉네임 입력) */
  private festivalSeconds: number | null = null;
  private myRank: number | null = null;
  open = false;
  /** 창을 닫을 때 */
  onClose?: () => void;

  constructor() {
    this.el.className = 'board overlay';
    this.el.hidden = true;
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === this.el || t.dataset.close !== undefined) this.close();
      if (t.dataset.tab) { this.tab = t.dataset.tab as Tab; this.render(); }
    });
    this.el.addEventListener('submit', (e) => { e.preventDefault(); this.submit(e.target as HTMLFormElement); });
    // 창이 열려 있을 때 키 입력이 게임으로 가지 않게
    this.el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') this.close(); });
    document.body.appendChild(this.el);
  }

  show(tab: Tab = 'guest') {
    this.tab = tab;
    this.open = true;
    this.el.hidden = false;
    this.render();
  }

  /** 축제: 걸린 시간을 보여 주고 랭킹에 올릴 닉네임을 받는다 */
  showFestival(seconds: number) {
    this.festivalSeconds = seconds;
    this.myRank = null;
    this.show('rank');
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.el.hidden = true;
    this.festivalSeconds = null;
    this.onClose?.();
  }

  private async render() {
    const nick = esc(localStorage.getItem(NICK_KEY) ?? '');
    const head = `<div class="sheet-head"><b>${this.festivalSeconds !== null ? '🎆 섬 축제!' : '🪧 캠프 게시판'}</b><button data-close aria-label="닫기">✕</button></div>
      <div class="tabs"><button data-tab="guest" class="${this.tab === 'guest' ? 'on' : ''}">✍️ 방명록</button><button data-tab="rank" class="${this.tab === 'rank' ? 'on' : ''}">🏆 랭킹</button></div>`;
    let top = '';
    if (this.tab === 'guest') {
      top = `<form class="board-form" data-kind="guest">
        <input name="nickname" maxlength="12" placeholder="닉네임 (12자)" value="${nick}" required autocomplete="nickname">
        <input name="message" maxlength="100" placeholder="섬에 남길 한마디 (100자)" required>
        <button>남기기</button></form><div class="board-note">하루 3번까지 · 고운 말만</div>`;
    } else if (this.festivalSeconds !== null && this.myRank === null) {
      top = `<div class="festival-time">모두와 친구가 되기까지 <b>${formatTime(this.festivalSeconds)}</b></div>
        <form class="board-form" data-kind="rank">
        <input name="nickname" maxlength="12" placeholder="닉네임 (12자)" value="${nick}" required autocomplete="nickname">
        <button>랭킹에 올리기</button></form><div class="board-note">시간은 서버가 기록한 플레이 시간으로 올라가요 · 한 시간에 5번까지</div>`;
    } else if (this.myRank !== null) {
      top = `<div class="festival-time">🎉 <b>${this.myRank}등</b>으로 올라갔어요!</div>`;
    }
    this.el.innerHTML = `<div class="sheet" role="dialog" aria-label="캠프 게시판">${head}${top}<div class="board-list">불러오는 중…</div></div>`;
    const list = this.el.querySelector('.board-list')!;
    try {
      if (this.tab === 'guest') {
        const { entries } = await api.guestbook();
        list.innerHTML = entries.length ? entries.map((g: GuestRow) =>
          `<div class="guest"><b>${esc(g.nickname)}</b> <span class="when">${when(g.createdAt)}</span><div>${esc(g.message)}</div></div>`).join('')
          : '<div class="empty">아직 방명록이 없어요. 첫 글을 남겨 보세요!</div>';
      } else {
        const { ranking } = await api.ranking();
        list.innerHTML = ranking.length ? `<ol class="rank">${ranking.map((r: RankRow) =>
          `<li><span class="nick">${esc(r.nickname)}</span><span>${formatTime(r.seconds)}</span></li>`).join('')}</ol>`
          : '<div class="empty">아직 기록이 없어요. 네 마리와 모두 친구가 되면 축제가 열려요!</div>';
      }
    } catch (e) {
      list.innerHTML = `<div class="empty">게시판을 불러오지 못했어요 (${esc(e instanceof Error ? e.message : '연결 오류')})</div>`;
    }
    (this.el.querySelector('input[name="message"], input[name="nickname"]') as HTMLInputElement | null)?.focus();
  }

  private async submit(form: HTMLFormElement) {
    const data = new FormData(form);
    const nickname = String(data.get('nickname') ?? '').trim();
    const button = form.querySelector('button')!;
    const note = form.nextElementSibling as HTMLElement | null;
    button.disabled = true;
    try {
      localStorage.setItem(NICK_KEY, nickname);
      if (form.dataset.kind === 'guest') {
        await api.writeGuest(nickname, String(data.get('message') ?? '').trim());
      } else {
        const r = await api.submitRank(nickname);
        this.myRank = r.rank;
      }
      this.render();
    } catch (e) {
      button.disabled = false;
      if (note) { note.textContent = e instanceof ApiError || e instanceof Error ? e.message : '보내지 못했어요'; note.classList.add('error'); }
    }
  }
}
