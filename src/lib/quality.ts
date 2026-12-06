export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualityPreset {
  label: string;
  pixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  drawDistance: number;
  propDensity: number;
  /** 후처리: 끔 / AO 절반 해상도 / AO 전체 해상도 */
  post: 'off' | 'medium' | 'high';
  /** 지형: 정점 색 / 색 텍스처 / 색 + 노멀 텍스처 */
  terrain: 'vertex' | 'color' | 'pbr';
}

export const QUALITY: Record<QualityLevel, QualityPreset> = {
  low: { label: '낮음', pixelRatio: 1, shadows: false, shadowMapSize: 512, drawDistance: 140, propDensity: 0.55, post: 'off', terrain: 'vertex' },
  medium: { label: '보통', pixelRatio: 1.5, shadows: true, shadowMapSize: 1024, drawDistance: 220, propDensity: 0.8, post: 'medium', terrain: 'color' },
  high: { label: '높음', pixelRatio: 2, shadows: true, shadowMapSize: 2048, drawDistance: 320, propDensity: 1, post: 'high', terrain: 'pbr' },
};

export const isMobile = matchMedia('(pointer: coarse)').matches;

/** 목표 프레임: 모바일 30fps, 데스크톱 60fps */
export const TARGET_FPS = isMobile ? 30 : 60;

export function defaultQuality(): QualityLevel {
  const saved = localStorage.getItem('quality') as QualityLevel | null;
  if (saved && saved in QUALITY) return saved;
  return isMobile ? 'low' : 'medium';
}
