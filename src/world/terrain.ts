import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { fbm, smoothstep } from './noise';
import { ZONES, gauss } from './zones';

/** 섬 크기: 한 변 160m 정사각형, 96x96 칸. 땅은 반지름 약 56m */
export const WORLD = { size: 160, cells: 96, radius: 56 } as const;

/** 폭포 언덕 */
export const HILL = { x: 6, z: 38, radius: 9 } as const;
/** 폭포 아래 연못: 언덕 북쪽 기슭. 땅을 오목하게 파고 물을 채운다 */
export const POND = { x: 6, z: 27.5, radius: 3.6, depth: 0.7 } as const;

/** 연못을 파기 전 높이 */
function baseHeight(x: number, z: number): number {
  const r = Math.hypot(x, z) / WORLD.radius;
  const land = 1 - smoothstep(0.6, 1.0, r); // 1=땅, 0=바다
  let h = 3.0 * land + (fbm(x * 0.035 + 10, z * 0.035 + 10) - 0.5) * 3.2 * land;
  h -= smoothstep(0.95, 1.25, r) * 3.5; // 바다 밑
  h += gauss(x, z, HILL) * 6.5; // 폭포 언덕(남)
  h += gauss(x, z, ZONES.forest) * 1.2; // 숲은 살짝 높게
  h -= gauss(x, z, ZONES.beach) * 1.8 * land; // 해변은 낮게
  const camp = gauss(x, z, { x: 0, z: 0, radius: 10 });
  h = h * (1 - camp) + 3.0 * camp; // 캠프는 평평하게
  return h;
}

/** 연못 수면 높이: 둘레에서 가장 낮은 땅보다 조금 아래 → 물이 넘치지 않는다 */
export const POND_LEVEL = Math.min(
  ...Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    return baseHeight(POND.x + Math.cos(a) * POND.radius * 1.15, POND.z + Math.sin(a) * POND.radius * 1.15);
  }),
) - 0.12;

/** 위치 → 지형 높이. 화면·물리 모두 이 값을 격자에서 샘플링해 쓴다. */
function islandHeight(x: number, z: number): number {
  const h = baseHeight(x, z);
  const d = Math.hypot(x - POND.x, z - POND.z) / POND.radius;
  if (d >= 2) return h;
  // 안쪽은 그릇 모양(가운데가 depth 만큼 깊음) → 둘레는 수면보다 높은 둑 → 바깥에서 원래 땅으로
  const bowl = POND_LEVEL - 0.1 - POND.depth * Math.max(0, 1 - d * d);
  const bank = Math.max(h, POND_LEVEL + 0.18);
  const g = bowl + (bank - bowl) * smoothstep(0.85, 1.1, d);
  return g + (h - g) * smoothstep(1.3, 2, d);
}

const COLORS = {
  sand: new THREE.Color('#d9c497'),
  grass: new THREE.Color('#6e9a48'),
  meadow: new THREE.Color('#8aa94e'),
  forest: new THREE.Color('#4e7a36'),
  rock: new THREE.Color('#8f8a80'),
  seabed: new THREE.Color('#b9a57a'),
};

/** 층별 바탕색(선형 RGB) — 순서는 splat 과 같다: 모래, 풀, 숲바닥, 바위. 텍스처 재질이 색조 계산에 쓴다. */
export const TERRAIN_BASE = [COLORS.sand, COLORS.grass, COLORS.forest, COLORS.rock].map((c) => [c.r, c.g, c.b] as [number, number, number]);

export class Terrain {
  readonly n = WORLD.cells;
  readonly step = WORLD.size / WORLD.cells;
  /** heights[r*(n+1)+c] — r: z 방향, c: x 방향 */
  readonly heights = new Float32Array((WORLD.cells + 1) ** 2);
  readonly mesh: THREE.Mesh;
  /** 정점별 섞기 비율 [모래, 풀, 숲바닥, 바위] × (n+1)² */
  splat!: Float32Array;
  private data?: THREE.DataTexture;
  /** 텍스처 없는 기본 재질(낮음 품질·텍스처 로딩 전) */
  vertexMaterial!: THREE.MeshStandardMaterial;

  constructor() {
    const n = this.n;
    for (let r = 0; r <= n; r++)
      for (let c = 0; c <= n; c++) this.heights[r * (n + 1) + c] = islandHeight(this.xOf(c), this.zOf(r));
    this.mesh = this.buildMesh();
  }

  private xOf(c: number) { return -WORLD.size / 2 + c * this.step; }
  private zOf(r: number) { return -WORLD.size / 2 + r * this.step; }
  private h(r: number, c: number) {
    const n = this.n;
    r = Math.min(n, Math.max(0, r)); c = Math.min(n, Math.max(0, c));
    return this.heights[r * (n + 1) + c];
  }

  /** 격자 보간 높이 (공룡·소품 배치용) */
  heightAt(x: number, z: number): number {
    const fc = (x + WORLD.size / 2) / this.step, fr = (z + WORLD.size / 2) / this.step;
    const c = Math.floor(fc), r = Math.floor(fr), tx = fc - c, tz = fr - r;
    const a = this.h(r, c), b = this.h(r, c + 1), d = this.h(r + 1, c), e = this.h(r + 1, c + 1);
    return (a * (1 - tx) + b * tx) * (1 - tz) + (d * (1 - tx) + e * tx) * tz;
  }

  /**
   * GPU용 지형 데이터 텍스처 (반정밀도 RG, (n+1)²): r = 높이, g = 풀 비율.
   * 물 깊이·풀밭 배치를 셰이더가 직접 읽는다. 좌표 변환은 terrainNodes.ts 의 terrainUV().
   */
  get dataTexture() {
    if (this.data) return this.data;
    const n = this.n + 1, d = new Uint16Array(n * n * 2);
    for (let i = 0; i < n * n; i++) {
      d[i * 2] = THREE.DataUtils.toHalfFloat(this.heights[i]);
      d[i * 2 + 1] = THREE.DataUtils.toHalfFloat(this.splat[i * 4 + 1]);
    }
    const tex = new THREE.DataTexture(d, n, n, THREE.RGFormat, THREE.HalfFloatType);
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return (this.data = tex);
  }

  /** 연못 물 안인가 (먹이·소품 배치 제외용) */
  inPond(x: number, z: number, margin = 0) {
    return Math.hypot(x - POND.x, z - POND.z) < POND.radius + margin;
  }

  slopeAt(x: number, z: number) {
    const s = this.step;
    return Math.hypot(this.heightAt(x + s, z) - this.heightAt(x - s, z), this.heightAt(x, z + s) - this.heightAt(x, z - s)) / (2 * s);
  }

  /** Rapier 높이맵: 열(c)=x, 행(r)=z, 배열은 열 우선 (c*(n+1)+r) */
  createCollider(world: RAPIER.World) {
    const n = this.n;
    const hf = new Float32Array((n + 1) ** 2);
    for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) hf[c * (n + 1) + r] = this.heights[r * (n + 1) + c];
    world.createCollider(RAPIER.ColliderDesc.heightfield(n, n, hf, { x: WORLD.size, y: 1, z: WORLD.size }).setFriction(0.8));
  }

  /**
   * 지면 섞기 비율 [모래, 풀, 숲바닥, 바위] (합 1).
   * 높이·경사·구역으로 부드럽게 정한다. 텍스처 재질과 정점 색이 같이 쓴다.
   */
  splatAt(x: number, z: number, y: number): [number, number, number, number] {
    const slope = this.slopeAt(x, z);
    const noise = fbm(x * 0.12 + 3, z * 0.12 - 7, 3);
    // 바위: 가파른 곳 + 높은 곳 + 바위 구역(얼룩지게)
    const rockZone = smoothstep(0.35, 0.75, gauss(x, z, ZONES.rocks) + (noise - 0.5) * 0.5);
    const rock = Math.min(1, Math.max(smoothstep(0.35, 0.7, slope), smoothstep(5.5, 7.5, y), rockZone));
    // 모래: 물가 + 해변 구역
    const beach = smoothstep(0.3, 0.7, gauss(x, z, ZONES.beach) + (noise - 0.5) * 0.4);
    const sand = Math.max(1 - smoothstep(0.6, 1.4, y), beach) * (1 - rock);
    const f = gauss(x, z, ZONES.forest);
    const forest = Math.min(1, f * 1.4 + smoothstep(0.62, 0.8, noise) * 0.5) * (1 - sand) * (1 - rock);
    const grass = Math.max(0, 1 - sand - rock - forest);
    return [sand, grass, forest, rock];
  }

  /** 정점 색: 텍스처 없을 때(낮음) 바탕색, 텍스처가 있을 때는 은은한 색조로 쓴다 */
  private colorAt(x: number, z: number, y: number, w: [number, number, number, number]) {
    const grass = COLORS.grass.clone().lerp(COLORS.meadow, gauss(x, z, ZONES.meadow));
    const col = new THREE.Color(0, 0, 0)
      .add(COLORS.sand.clone().lerp(COLORS.seabed, 1 - smoothstep(-0.6, 0, y)).multiplyScalar(w[0]))
      .add(grass.multiplyScalar(w[1]))
      .add(COLORS.forest.clone().multiplyScalar(w[2]))
      .add(COLORS.rock.clone().multiplyScalar(w[3]));
    return col.offsetHSL(0, 0, (fbm(x * 0.2, z * 0.2, 2) - 0.5) * 0.08);
  }

  /** 물리 높이맵과 같은 격자, 매끈한 법선. 정점마다 색(color)과 섞기 비율(splat). */
  private buildMesh() {
    const n = this.n;
    const geo = new THREE.PlaneGeometry(WORLD.size, WORLD.size, n, n);
    geo.rotateX(-Math.PI / 2); // 정점 순서: r(z, -→+) 행마다 c(x, -→+)
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const splat = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) {
      const y = this.heights[i];
      pos.setY(i, y);
      const x = pos.getX(i), z = pos.getZ(i);
      const w = this.splatAt(x, z, y);
      splat.set(w, i * 4);
      this.colorAt(x, z, y, w).toArray(colors, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('splat', new THREE.BufferAttribute(splat, 4));
    this.splat = splat;
    geo.computeVertexNormals();
    this.vertexMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    const mesh = new THREE.Mesh(geo, this.vertexMaterial);
    mesh.receiveShadow = true;
    return mesh;
  }
}
