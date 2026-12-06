import * as THREE from 'three/webgpu';
import {
  cos, float, floor, texture, fract, hash, instanceIndex, length, mix, mod, normalize, positionGeometry, sin, smoothstep, time,
  transformNormalToView, uniform, vec2, vec3,
} from 'three/tsl';
import { POND, WORLD, type Terrain } from './terrain';
import { sampleTerrain } from './terrainNodes';

/**
 * GPU 풀밭: 풀잎 하나짜리 형상을 수만 번 인스턴싱하고, 위치는 셰이더가 정한다.
 * 플레이어 둘레 정사각형 격자를 월드 격자에 맞춰 따라가므로 풀잎이 미끄러지지 않고,
 * 지형 데이터 텍스처(높이·풀 비율)를 읽어 땅 높이와 풀밭 여부를 정한다. CPU 비용은 매 프레임 uniform 하나.
 */

/** 풀은 이 레이어에만 둔다: 주 카메라는 보고, AO 사전 패스 카메라는 건너뛴다(풀을 두 번 그리지 않게) */
export const GRASS_LAYER = 1;

/** 품질별 [한 변 풀잎 수, 반경 m] — 낮음은 끔 */
const LEVELS = { low: null, medium: [170, 14], high: [290, 20] } as const;

function bladeGeometry(maxSide: number) {
  // 세로 3마디 + 끝점: 아래 넓고 위로 갈수록 가늘어진다. x: -0.5~0.5(폭 비율), y: 0~1(높이 비율)
  const rows = [[0, 1], [0.35, 0.85], [0.7, 0.55]];
  const pos: number[] = [];
  for (const [y, w] of rows) pos.push(-0.5 * w, y, 0, 0.5 * w, y, 0);
  pos.push(0, 1, 0);
  const idx = [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6];
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.instanceCount = maxSide * maxSide;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  return g;
}

/** 풀 가림 지도: 섬 전체 512² (한 칸 약 0.31m). 0 = 풀 없음(바위·텐트 밑) */
const MASK = 512;

export interface GrassHole { x: number; z: number; r: number }

export class Grass {
  private readonly maskData = new Uint8Array(MASK * MASK).fill(255);
  private readonly maskTex = new THREE.DataTexture(this.maskData, MASK, MASK, THREE.RedFormat, THREE.UnsignedByteType);

  readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly center = uniform(new THREE.Vector2());
  private readonly side = uniform(1);
  private readonly radius = uniform(10);

  constructor(scene: THREE.Scene, terrain: Terrain) {
    this.geometry = bladeGeometry(LEVELS.high[0]);
    this.maskTex.magFilter = this.maskTex.minFilter = THREE.LinearFilter;
    this.maskTex.needsUpdate = true;
    const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.85, metalness: 0 });

    const i = float(instanceIndex);
    const side = this.side, radius = this.radius;
    const cell = radius.mul(2).div(side);
    const gx = mod(i, side), gz = floor(i.div(side));
    const origin = floor(this.center.div(cell)).sub(side.mul(0.5).floor());
    const cellId = origin.add(vec2(gx, gz)); // 월드 격자 번호 → 풀잎마다 고정된 난수
    // hash() 는 씨앗을 부호 없는 정수로 바꾸므로 음수 칸은 모두 같은 값이 된다(풀이 격자로 줄 섬) → 양수로 옮긴다
    const seed = cellId.add(4096);
    const h1 = hash(seed.x.mul(127.1).add(seed.y.mul(311.7)));
    const h2 = hash(seed.x.mul(269.5).add(seed.y.mul(183.3)));
    const h3 = hash(seed.x.mul(419.2).add(seed.y.mul(371.9)));
    const xz = cellId.add(vec2(h1, h2)).mul(cell);

    const data = sampleTerrain(terrain.dataTexture, xz);
    const ground = data.r, grassAmt = data.g;
    const dist = length(xz.sub(this.center)).div(radius);
    const maskUV = xz.add(WORLD.size / 2).div(WORLD.size);
    const free = texture(this.maskTex, maskUV).r;
    const pondD = length(xz.sub(vec2(POND.x, POND.z))).div(POND.radius);
    const show = smoothstep(1, 0.5, dist) // 바깥쪽은 서서히 줄인다
      .mul(smoothstep(0.35, 0.65, grassAmt.add(h3.sub(0.5).mul(0.35)))) // 풀 비율이 높은 곳만
      .mul(smoothstep(1.15, 1.35, pondD)) // 연못 안 제외
      .mul(smoothstep(0.3, 0.9, free)); // 바위·텐트 밑 제외

    const height = mix(float(0.18), float(0.55), h2.mul(h2)).mul(show);
    const width = float(0.05).mul(smoothstep(0, 0.2, show));
    const yaw = h1.mul(Math.PI * 2);
    const across = vec3(cos(yaw), 0, sin(yaw));
    // 바람: 큰 물결이 들판을 쓸고 지나가는 느낌 + 풀잎마다 다른 기울기
    const gust = sin(time.mul(1.3).add(xz.x.mul(0.18)).add(xz.y.mul(0.11))).mul(0.5).add(0.5);
    const flutter = sin(time.mul(4.1).add(h3.mul(20))).mul(0.08);
    const windDir = vec3(0.8, 0, 0.6);
    const leanDir = normalize(windDir.mul(gust.mul(0.6).add(0.15)).add(vec3(h3.sub(0.5), 0, h1.sub(0.5)).mul(0.6)));
    const y = positionGeometry.y;
    const bend = y.mul(y).mul(gust.mul(0.35).add(0.18).add(flutter));
    mat.positionNode = vec3(xz.x, ground, xz.y)
      .add(across.mul(positionGeometry.x.mul(width)))
      .add(vec3(0, y.mul(height), 0))
      .add(leanDir.mul(bend.mul(height)));

    // 빛은 지형처럼 위를 향한 법선으로 받아 땅과 자연스럽게 이어진다
    mat.normalNode = transformNormalToView(normalize(vec3(leanDir.x.mul(0.25), 1, leanDir.z.mul(0.25))));
    const root = new THREE.Color('#33511d'), tip = new THREE.Color('#9cbf52'), dry = new THREE.Color('#b9b465');
    const tipC = mix(vec3(tip.r, tip.g, tip.b), vec3(dry.r, dry.g, dry.b), smoothstep(0.75, 1, fract(h3.mul(7.3))));
    mat.colorNode = mix(vec3(root.r, root.g, root.b), tipC, smoothstep(0, 1, y)).mul(mix(float(0.8), float(1.1), h1));

    this.mesh = new THREE.Mesh(this.geometry, mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.layers.set(GRASS_LAYER);
    scene.add(this.mesh);
  }

  /** 바위·텐트처럼 풀이 뚫고 나오면 안 되는 자리(원)를 지도에서 지운다. 가장자리는 부드럽게 */
  addHoles(holes: GrassHole[]) {
    const px = WORLD.size / MASK;
    for (const { x, z, r } of holes) {
      const cx = (x + WORLD.size / 2) / px - 0.5, cz = (z + WORLD.size / 2) / px - 0.5, rp = r / px + 1;
      for (let j = Math.max(0, Math.floor(cz - rp)); j <= Math.min(MASK - 1, Math.ceil(cz + rp)); j++)
        for (let i = Math.max(0, Math.floor(cx - rp)); i <= Math.min(MASK - 1, Math.ceil(cx + rp)); i++) {
          const d = Math.hypot(i - cx, j - cz) * px; // m
          const v = Math.round(255 * Math.min(1, Math.max(0, (d - r * 0.85) / (r * 0.3))));
          const k = j * MASK + i;
          this.maskData[k] = Math.min(this.maskData[k], v);
        }
    }
    this.maskTex.needsUpdate = true;
  }

  setLevel(level: keyof typeof LEVELS) {
    const l = LEVELS[level];
    this.mesh.visible = !!l;
    if (!l) return;
    this.side.value = l[0];
    this.radius.value = l[1];
    this.geometry.instanceCount = l[0] * l[0];
  }

  update(x: number, z: number) { this.center.value.set(x, z); }
}
