import * as THREE from 'three/webgpu';
import {
  Fn, clamp, cos, float, length, mix, mx_noise_float, normalize, positionWorld, sin, smoothstep, texture, time,
  transformNormalToView, uniform, uv, vec2, vec3,
} from 'three/tsl';
import { HILL, POND, POND_LEVEL, WORLD, type Terrain } from './terrain';

type FloatNode = THREE.Node<'float'>;
type Vec2Node = THREE.Node<'vec2'>;

/** 바다 높이(월드 y) */
export const SEA_LEVEL = 0.05;

const SHALLOW = new THREE.Color('#3fc2c9');
const DEEP = new THREE.Color('#0d5a86');
const FOAM = new THREE.Color('#f4fbff');
const c3 = (c: THREE.Color) => vec3(c.r, c.g, c.b);

/** 물결 세기(품질 단계): 0 = 잔잔(낮음), 1 = 기본 */
const detail = uniform(1);

/**
 * 잔물결: 방향이 다른 사인파 5개의 합. 높이 대신 기울기만 해석적으로 구해 법선을 만든다(값 싸고 두 백엔드 동일).
 * [방향x, 방향z, 파장 m, 기울기, 속도]
 */
const WAVES: [number, number, number, number, number][] = [
  [1.0, 0.25, 9.0, 0.06, 1.1],
  [-0.4, 1.0, 6.3, 0.05, 0.9],
  [0.8, -0.7, 3.7, 0.045, 1.4],
  [-0.9, -0.3, 2.1, 0.035, 1.8],
  [0.3, 0.95, 1.3, 0.03, 2.3],
];

function waveNormal(xz: Vec2Node, scale: FloatNode): THREE.Node<'vec3'> {
  let dx: FloatNode = float(0), dz: FloatNode = float(0);
  WAVES.forEach(([ax, az, len, steep, speed], i) => {
    const l = Math.hypot(ax, az), kx = ax / l, kz = az / l, k = (Math.PI * 2) / len;
    const phase = xz.x.mul(kx * k).add(xz.y.mul(kz * k)).sub(time.mul(speed)).add(i * 1.7);
    const amp = i >= 3 ? scale.mul(detail) : scale; // 짧은 물결은 낮음 품질에서 끈다
    const d = cos(phase).mul(amp.mul(steep));
    dx = dx.add(d.mul(kx));
    dz = dz.add(d.mul(kz));
  });
  return normalize(vec3(dx.negate(), 1, dz.negate()));
}

interface WaterOptions {
  /** 그 자리 물 깊이(m) */
  depth: FloatNode;
  /** 물결 세기 */
  waves?: number;
  /** 추가 거품 0~1 (폭포가 떨어지는 곳 등) */
  extraFoam?: FloatNode;
  /** 물가 거품 세기 */
  shoreFoam?: number;
}

/** 바다·연못 공용 물 재질: 깊이에 따라 청록→짙은 파랑, 얕은 곳은 투명, 물가는 밀려오는 거품 */
function waterMaterial({ depth, waves = 1, extraFoam, shoreFoam = 1 }: WaterOptions) {
  const mat = new THREE.MeshStandardNodeMaterial({ transparent: true, roughness: 0.06, metalness: 0 });
  const xz = positionWorld.xz;
  const d = depth.max(0);
  const wet = smoothstep(0.0, 0.03, depth); // 땅이 수면보다 높은 곳은 그리지 않는다

  // 물가 거품: 물가와 나란한 줄무늬가 해안 쪽으로 밀려온다 + 노이즈로 끊어 준다
  const n = mx_noise_float(vec3(xz.mul(0.9), time.mul(0.25)));
  const band = sin(d.mul(9).sub(time.mul(1.6)).add(n.mul(2.5))).mul(0.5).add(0.5);
  let foam: FloatNode = smoothstep(0.55, 0.95, band).mul(float(1).sub(smoothstep(0.05, 0.7, d)))
    .add(float(1).sub(smoothstep(0.0, 0.12, d)).mul(0.8)).mul(shoreFoam);
  if (extraFoam) foam = foam.add(extraFoam);
  foam = clamp(foam.mul(smoothstep(-0.3, 0.4, n.add(0.2))), 0, 1);

  const water = mix(c3(SHALLOW), c3(DEEP), smoothstep(0.2, 4.5, d));
  mat.colorNode = mix(water, c3(FOAM), foam);
  mat.roughnessNode = mix(float(0.06), float(0.6), foam);
  mat.opacityNode = clamp(smoothstep(0.0, 1.6, d).mul(0.75).add(0.2).add(foam), 0, 0.96).mul(wet);
  mat.normalNode = transformNormalToView(mix(waveNormal(xz, float(waves)), vec3(0, 1, 0), foam.mul(0.7)));
  return mat;
}

/** 지형 높이를 텍스처로 구워 바다 셰이더가 물 깊이를 안다(반정밀도, 97×97) */
function heightTexture(terrain: Terrain) {
  const n = terrain.n + 1;
  const data = new Uint16Array(n * n);
  for (let i = 0; i < n * n; i++) data[i] = THREE.DataUtils.toHalfFloat(terrain.heights[i]);
  const tex = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.HalfFloatType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** 폭포 물줄기: 언덕 북쪽 면을 따라 땅 위 0.15m 에 깔리는 띠 */
function waterfallGeometry(terrain: Terrain) {
  const from = HILL.z - 2.2, to = POND.z + POND.radius * 0.55, steps = 28, width = 1.7;
  const pos: number[] = [], uvs: number[] = [], idx: number[] = [];
  let along = 0, prev: THREE.Vector3 | null = null;
  for (let i = 0; i <= steps; i++) {
    const z = from + (to - from) * (i / steps);
    const wobble = Math.sin(i * 0.7) * 0.25; // 물줄기가 살짝 굽이친다
    const x = HILL.x + wobble;
    const p = new THREE.Vector3(x, Math.max(terrain.heightAt(x, z), POND_LEVEL) + 0.16, z);
    if (prev) along += p.distanceTo(prev);
    prev = p;
    const w = width * (0.75 + 0.25 * (i / steps)); // 아래로 갈수록 넓게
    for (const side of [-1, 1]) {
      const sx = x + (side * w) / 2;
      pos.push(sx, Math.max(terrain.heightAt(sx, z), POND_LEVEL) + 0.16, z);
      uvs.push((side + 1) / 2, along);
    }
    if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geometry: g, length: along };
}

function waterfallMaterial(length: number) {
  const mat = new THREE.MeshStandardNodeMaterial({ transparent: true, roughness: 0.2, metalness: 0, depthWrite: false, side: THREE.DoubleSide });
  const u = uv().x, v = uv().y; // u: 가로 0~1, v: 위에서부터 m
  // 아래로 흘러내리는 결: 세로로 길쭉한 노이즈를 빠르게 내린다
  const streak = mx_noise_float(vec3(u.mul(7), v.mul(0.7).sub(time.mul(2.6)), 0.0)).mul(0.5).add(0.5);
  const fine = mx_noise_float(vec3(u.mul(18), v.mul(2.2).sub(time.mul(4.0)), 3.0)).mul(0.5).add(0.5);
  const edge = smoothstep(0.0, 0.18, u).mul(smoothstep(1.0, 0.82, u));
  const ends = smoothstep(0.0, 0.8, v).mul(smoothstep(length, length - 0.6, v));
  const white = clamp(smoothstep(0.45, 0.8, streak.mul(0.7).add(fine.mul(0.5))).add(float(1).sub(edge).mul(0.5)), 0, 1);
  mat.colorNode = mix(c3(SHALLOW).mul(1.1), c3(FOAM), white);
  mat.emissiveNode = c3(FOAM).mul(white.mul(0.12)); // 그늘에서도 물보라가 밝게
  mat.opacityNode = edge.mul(ends).mul(mix(float(0.55), float(0.95), white));
  return mat;
}

/** 바다 · 폭포 · 연못. setQuality 로 잔물결 세기를 바꾼다 */
export function createWater(scene: THREE.Scene, terrain: Terrain) {
  // 지형 높이 텍스처로 그 자리 물 깊이(수면 - 땅)를 구한다
  const hTex = heightTexture(terrain);
  const cells = terrain.n;
  const ground = Fn(() => {
    const p = positionWorld.xz.add(WORLD.size / 2).div(WORLD.size); // 0~1
    return texture(hTex, p.mul(cells).add(0.5).div(cells + 1)).r; // 텍셀 중심 맞추기
  });
  // 섬 바깥(텍스처 밖)은 깊은 바다
  const outside = smoothstep(0.98, 1.1, length(positionWorld.xz).div(WORLD.size / 2));
  const seaDepth = mix(float(SEA_LEVEL).sub(ground()), float(6), outside);
  const sea = new THREE.Mesh(new THREE.CircleGeometry(400, 64).rotateX(-Math.PI / 2), waterMaterial({ depth: seaDepth }));
  sea.position.y = SEA_LEVEL;
  sea.renderOrder = 1;

  // 연못: 가운데가 깊은 그릇. 폭포가 떨어지는 쪽에 물보라
  const pondDepth = float(POND_LEVEL).sub(ground());
  const fallIn = vec2(HILL.x, POND.z + POND.radius * 0.55);
  const splashD = length(positionWorld.xz.sub(fallIn));
  const splash = float(1).sub(smoothstep(0.3, 1.6, splashD)).mul(sin(splashD.mul(7).sub(time.mul(5))).mul(0.35).add(0.75));
  const pond = new THREE.Mesh(
    new THREE.CircleGeometry(POND.radius * 1.25, 48).rotateX(-Math.PI / 2),
    waterMaterial({ depth: pondDepth, waves: 0.5, extraFoam: splash, shoreFoam: 0.35 }),
  );
  pond.position.set(POND.x, POND_LEVEL, POND.z);
  pond.renderOrder = 1;

  const { geometry, length: fallLength } = waterfallGeometry(terrain);
  const fall = new THREE.Mesh(geometry, waterfallMaterial(fallLength));
  fall.renderOrder = 2;

  scene.add(sea, pond, fall);
  return {
    setQuality(level: 'low' | 'medium' | 'high') { detail.value = level === 'low' ? 0 : 1; },
  };
}
