import type * as THREE from 'three/webgpu';
import { texture } from 'three/tsl';
import { WORLD } from './terrain';

type Vec2Node = THREE.Node<'vec2'>;

/** 월드 xz → 지형 데이터 텍스처 좌표 (격자 꼭짓점 = 텍셀 중심) */
export function terrainUV(xz: Vec2Node, cells: number = WORLD.cells): Vec2Node {
  return xz.add(WORLD.size / 2).div(WORLD.size).mul(cells).add(0.5).div(cells + 1);
}

/** 지형 데이터 샘플: .x = 높이, .y = 풀 비율 */
export function sampleTerrain(tex: THREE.Texture, xz: Vec2Node) {
  return texture(tex, terrainUV(xz));
}
