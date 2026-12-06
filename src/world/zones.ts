/** 섬의 지역. x 동(+)/서(-), z 남(+)/북(-) */
export type ZoneId = 'camp' | 'beach' | 'meadow' | 'forest' | 'rocks';

export interface Zone {
  id: ZoneId;
  name: string;
  x: number;
  z: number;
  radius: number;
}

export const ZONES: Record<ZoneId, Zone> = {
  camp: { id: 'camp', name: '아기공룡섬 캠프', x: 0, z: 0, radius: 9 },
  beach: { id: 'beach', name: '해변', x: -38, z: 4, radius: 14 },
  meadow: { id: 'meadow', name: '꽃 초원', x: 36, z: -2, radius: 15 },
  forest: { id: 'forest', name: '숲 가장자리', x: 2, z: -36, radius: 15 },
  rocks: { id: 'rocks', name: '폭포 옆 바위', x: 6, z: 34, radius: 13 },
};

export const gauss = (x: number, z: number, zone: { x: number; z: number; radius: number }) => {
  const d2 = (x - zone.x) ** 2 + (z - zone.z) ** 2;
  return Math.exp(-d2 / (zone.radius * zone.radius));
};
