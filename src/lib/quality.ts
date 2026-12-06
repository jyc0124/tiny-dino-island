export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualityPreset {
  pixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  drawDistance: number;
}

export const QUALITY: Record<QualityLevel, QualityPreset> = {
  low: { pixelRatio: 1, shadows: false, shadowMapSize: 512, drawDistance: 150 },
  medium: { pixelRatio: 1.5, shadows: true, shadowMapSize: 1024, drawDistance: 300 },
  high: { pixelRatio: 2, shadows: true, shadowMapSize: 2048, drawDistance: 600 },
};

export const isMobile = matchMedia('(pointer: coarse)').matches;

/** 목표 프레임: 모바일 30fps, 데스크톱 60fps */
export const TARGET_FPS = isMobile ? 30 : 60;

export function defaultQuality(): QualityLevel {
  const saved = localStorage.getItem('quality') as QualityLevel | null;
  if (saved && saved in QUALITY) return saved;
  return isMobile ? 'low' : 'medium';
}
