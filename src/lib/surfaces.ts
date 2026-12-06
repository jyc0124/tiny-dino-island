import * as THREE from 'three/webgpu';
import { bumpMap, color, float, vec3, mix, mx_noise_float, mx_worley_noise_float, positionGeometry, smoothstep, uniform } from 'three/tsl';

/**
 * 캐릭터 표면(텍스처 파일 없이 TSL로): 모델의 원래 색은 그대로 두고 질감만 더한다.
 * - 공룡: 비늘(보로노이 칸) 범프 + 칸 사이 홈은 살짝 어둡게 + 큰 얼룩 + 부드러운 광택(sheen)
 * - 탐험가: 천은 잔결 범프, 피부는 은은한 광택, 금속 장식은 금속성
 * 무늬는 뼈대가 움직여도 미끄러지지 않게 원래 형상 좌표(positionGeometry)에 붙인다.
 * 품질 '낮음' 에서는 범프 세기를 0으로 둔다(setSurfaceDetail).
 */

const detail = uniform(1);
export function setSurfaceDetail(on: boolean) { detail.value = on ? 1 : 0; }

type Kind = 'scales' | 'adventurer';

function scaleMaterial(base: THREE.MeshStandardMaterial, metersPerUnit: number) {
  const mat = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.72, metalness: 0, sheen: 1, sheenRoughness: 0.6 });
  const p = positionGeometry.mul(metersPerUnit); // m 단위
  const cells = mx_worley_noise_float(p.mul(36)); // 칸 중심 0 → 가장자리 1, 비늘 지름 약 3cm
  const blotch = mx_noise_float(p.mul(2.2)).mul(0.5).add(0.5); // 큰 얼룩
  const groove = smoothstep(0.55, 1.0, cells);
  const c = color(base.color);
  mat.colorNode = c.mul(mix(float(0.86), float(1.1), blotch)).mul(mix(float(1), float(0.78), groove.mul(detail)));
  mat.sheenNode = c.mul(0.25); // 가장자리 부드러운 광택(몸 색, 약하게)
  mat.roughnessNode = mix(float(0.62), float(0.85), groove);
  mat.normalNode = bumpMap(float(1).sub(cells.mul(cells)), detail.mul(0.9));
  return mat;
}

function adventurerMaterial(base: THREE.MeshStandardMaterial, metersPerUnit: number) {
  const name = base.name;
  const p = positionGeometry.mul(metersPerUnit);
  if (name === 'Gold') return new THREE.MeshStandardNodeMaterial({ color: base.color, metalness: 1, roughness: 0.35 });
  if (name === 'Eye') return new THREE.MeshStandardNodeMaterial({ color: base.color, roughness: 0.15 });
  if (name === 'Skin') {
    // 원래 색은 그늘에서 회색빛으로 보여, 살짝 따뜻하고 진하게 옮기고 광택은 아주 약하게
    const warm = base.color.clone().lerp(new THREE.Color('#b9835f'), 0.45);
    const m = new THREE.MeshPhysicalNodeMaterial({ color: warm, roughness: 0.65, sheen: 1, sheenRoughness: 0.5 });
    m.sheenNode = vec3(warm.r * 0.12, warm.g * 0.06, warm.b * 0.04);
    return m;
  }
  if (name === 'Hair' || name === 'Eyebrows') return new THREE.MeshStandardNodeMaterial({ color: base.color, roughness: 0.6 });
  // 옷·가방·신발: 촘촘한 천 결 + 약간의 얼룩
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  const weave = mx_noise_float(p.mul(160)).mul(0.5).add(0.5);
  const wear = mx_noise_float(p.mul(5)).mul(0.5).add(0.5);
  m.colorNode = color(base.color).mul(mix(float(0.9), float(1.06), wear));
  m.roughnessNode = float(name === 'Black' || name === 'Brown2' ? 0.7 : 0.9);
  m.normalNode = bumpMap(weave, detail.mul(0.25));
  return m;
}

/**
 * 불러온 모델의 재질을 표면 재질로 바꾼다. height = 모델 키(m).
 * 스킨 메시는 형상 좌표 단위가 제각각이라, 가장 큰 형상의 높이와 키의 비로 '1단위 = 몇 m' 를 정한다.
 */
export function applySurfaces(model: THREE.Object3D, kind: Kind, height: number) {
  const cache = new Map<THREE.Material, THREE.Material>();
  let geoH = 0;
  model.traverse((o) => {
    const g = (o as THREE.Mesh).geometry;
    if (!(o as THREE.Mesh).isMesh || !g) return;
    g.computeBoundingBox();
    geoH = Math.max(geoH, g.boundingBox!.max.y - g.boundingBox!.min.y);
  });
  const unit = height / (geoH || 1); // 형상 1단위 = 몇 m
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const swap = (m: THREE.Material) => {
      if (!cache.has(m)) {
        const base = m as THREE.MeshStandardMaterial;
        cache.set(m, kind === 'scales' ? scaleMaterial(base, unit) : adventurerMaterial(base, unit));
      }
      return cache.get(m)!;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
  });
}
