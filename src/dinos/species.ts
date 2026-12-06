import type { ModelId } from '../lib/models';
import type { ZoneId } from '../world/zones';

export type DinoId = 'trex' | 'triceratops' | 'apatosaurus' | 'stegosaurus';
export type FoodId = 'fish' | 'berry' | 'leaf' | 'mushroom';

export interface Species {
  id: DinoId;
  name: string;
  model: ModelId;
  height: number;
  radius: number;
  favorite: FoodId;
  zone: ZoneId;
  walk: number;
  run: number;
  /** 쓰다듬기 한 번에 오르는 친밀도 (스테고는 낯가림이 심해 0.5) */
  petGain: number;
}

export const SPECIES: Record<DinoId, Species> = {
  trex: { id: 'trex', name: '아기 티라노', model: 'trex', height: 1.5, radius: 0.45, favorite: 'fish', zone: 'beach', walk: 2.2, run: 6.5, petGain: 1 },
  triceratops: { id: 'triceratops', name: '트리케라톱스', model: 'triceratops', height: 1.3, radius: 0.55, favorite: 'berry', zone: 'meadow', walk: 1.6, run: 5, petGain: 1 },
  apatosaurus: { id: 'apatosaurus', name: '아파토사우루스', model: 'apatosaurus', height: 3.4, radius: 0.8, favorite: 'leaf', zone: 'forest', walk: 1.4, run: 4, petGain: 1 },
  stegosaurus: { id: 'stegosaurus', name: '스테고사우루스', model: 'stegosaurus', height: 1.6, radius: 0.6, favorite: 'mushroom', zone: 'rocks', walk: 1.6, run: 5.5, petGain: 0.5 },
};

export interface Food { id: FoodId; name: string; emoji: string; color: string; zone: ZoneId }

export const FOODS: Record<FoodId, Food> = {
  fish: { id: 'fish', name: '생선', emoji: '🐟', color: '#7fb8f0', zone: 'beach' },
  berry: { id: 'berry', name: '열매', emoji: '🫐', color: '#8b7fe0', zone: 'meadow' },
  leaf: { id: 'leaf', name: '나뭇잎', emoji: '🍃', color: '#6cc46a', zone: 'forest' },
  mushroom: { id: 'mushroom', name: '버섯', emoji: '🍄', color: '#f07f7f', zone: 'rocks' },
};

/** 친밀도 규칙 (PRD §2) */
export const BOND = {
  max: 5,
  friend: 3,
  /** 단짝: 공 물어오기 */
  bestie: 4,
  /** 공 한 번 가져올 때 */
  fetch: 0.5,
  /** 동행은 최대 2마리 */
  maxFollowers: 2,
  /** 하루(접속 1회)에 쓰다듬기로 오를 수 있는 최대치 */
  petCap: 2,
  favoriteFood: 2,
  otherFood: 0.5,
} as const;

/** 친밀도 단계 이름 (PRD §2) */
export const stageName = (a: number) => (a >= BOND.bestie ? '단짝' : a >= BOND.friend ? '친구' : a >= 1 ? '호기심' : '낯가림');
