import type { DinoId } from '../dinos/species';

/** 익명 플레이어 ID(로그인 없음): 처음 접속할 때 만들어 localStorage 에 둔다 */
export const PLAYER_ID = (() => {
  const key = 'tdi.player';
  let id = localStorage.getItem(key);
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) {
    id = crypto.randomUUID();
    localStorage.setItem(key, id);
  }
  return id;
})();

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/${path}`, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data as { error?: string }).error ?? `오류 ${res.status}`, res.status);
  return data as T;
}

const post = <T>(path: string, body: object) => call<T>(path, { method: 'POST', body: JSON.stringify({ player: PLAYER_ID, ...body }) });

export interface SaveData {
  player: { visits: number; playSeconds: number; festivalAt: string | null } | null;
  bonds: { dino: DinoId; affection: number; registeredAt: string | null }[];
}
export interface RankRow { nickname: string; seconds: number; createdAt: string }
export interface GuestRow { nickname: string; message: string; createdAt: string }

export const api = {
  load: () => call<SaveData>(`save?player=${PLAYER_ID}`),
  bond: (dino: DinoId, affection: number) => post<{ affection: number; registeredAt: string | null }>('bond', { dino, affection }),
  visit: (seconds: number, newVisit = false) => post<{ visits: number; playSeconds: number }>('visit', { seconds, newVisit }),
  /** 창을 닫을 때: 응답을 기다리지 않는 전송 */
  visitBeacon: (seconds: number) => navigator.sendBeacon('/api/visit', new Blob([JSON.stringify({ player: PLAYER_ID, seconds })], { type: 'application/json' })),
  festival: () => post<{ seconds: number }>('festival', {}),
  ranking: () => call<{ ranking: RankRow[] }>('ranking'),
  submitRank: (nickname: string) => post<{ rank: number; seconds: number }>('ranking', { nickname }),
  guestbook: () => call<{ entries: GuestRow[] }>('guestbook'),
  writeGuest: (nickname: string, message: string) => post<{ ok: true }>('guestbook', { nickname, message }),
};

/** 초 → "12분 34초" */
export function formatTime(s: number) {
  const m = Math.floor(s / 60), r = s % 60;
  return m ? `${m}분 ${r}초` : `${r}초`;
}
