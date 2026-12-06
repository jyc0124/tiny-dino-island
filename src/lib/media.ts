/**
 * 모든 에셋 주소는 이 함수 하나로 만든다.
 * VITE_MEDIA_BASE 를 바꾸면 (예: R2/CDN 도메인) 코드 수정 없이 에셋 위치를 옮길 수 있다.
 */
const BASE = (import.meta.env.VITE_MEDIA_BASE ?? '').replace(/\/$/, '');

export function mediaUrl(path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  return `${BASE}/${path.replace(/^\//, '')}`;
}
