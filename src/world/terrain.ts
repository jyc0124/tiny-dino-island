import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { fbm, smoothstep } from './noise';
import { ZONES, gauss } from './zones';

/** 섬 크기: 한 변 160m 정사각형, 96x96 칸. 땅은 반지름 약 56m */
export const WORLD = { size: 160, cells: 96, radius: 56 } as const;

/** 위치 → 지형 높이(원래 함수). 화면·물리 모두 이 값을 격자에서 샘플링해 쓴다. */
function islandHeight(x: number, z: number): number {
  const r = Math.hypot(x, z) / WORLD.radius;
  const land = 1 - smoothstep(0.6, 1.0, r); // 1=땅, 0=바다
  let h = 3.0 * land + (fbm(x * 0.035 + 10, z * 0.035 + 10) - 0.5) * 3.2 * land;
  h -= smoothstep(0.95, 1.25, r) * 3.5; // 바다 밑
  h += gauss(x, z, { x: 6, z: 38, radius: 9 }) * 6.5; // 폭포 언덕(남)
  h += gauss(x, z, ZONES.forest) * 1.2; // 숲은 살짝 높게
  h -= gauss(x, z, ZONES.beach) * 1.8 * land; // 해변은 낮게
  const camp = gauss(x, z, { x: 0, z: 0, radius: 10 });
  h = h * (1 - camp) + 3.0 * camp; // 캠프는 평평하게
  return h;
}

const COLORS = {
  sand: new THREE.Color('#f3e2b3'),
  grass: new THREE.Color('#a8d68f'),
  meadow: new THREE.Color('#c3e59a'),
  forest: new THREE.Color('#86c27f'),
  rock: new THREE.Color('#bdb5aa'),
  seabed: new THREE.Color('#d9cfa4'),
};

export class Terrain {
  readonly n = WORLD.cells;
  readonly step = WORLD.size / WORLD.cells;
  /** heights[r*(n+1)+c] — r: z 방향, c: x 방향 */
  readonly heights = new Float32Array((WORLD.cells + 1) ** 2);
  readonly mesh: THREE.Mesh;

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

  private colorAt(x: number, z: number, y: number) {
    if (y < -0.2) return COLORS.seabed;
    if (y < 0.9) return COLORS.sand;
    if (this.slopeAt(x, z) > 0.75 || y > 7) return COLORS.rock;
    const m = gauss(x, z, ZONES.meadow), f = gauss(x, z, ZONES.forest);
    const col = COLORS.grass.clone().lerp(COLORS.meadow, m).lerp(COLORS.forest, f);
    const tint = (fbm(x * 0.2, z * 0.2, 2) - 0.5) * 0.08;
    return col.offsetHSL(0, 0, tint);
  }

  private buildMesh() {
    const n = this.n;
    const geo = new THREE.PlaneGeometry(WORLD.size, WORLD.size, n, n);
    geo.rotateX(-Math.PI / 2); // 정점 순서: r(z, -→+) 행마다 c(x, -→+)
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, this.heights[i]);
    const flat = geo.toNonIndexed(); // 면마다 색 → 로우폴리 느낌
    const p = flat.attributes.position;
    const colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i += 3) {
      const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
      const cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
      const cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
      const col = this.colorAt(cx, cz, cy);
      for (let k = 0; k < 3; k++) col.toArray(colors, (i + k) * 3);
    }
    flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    flat.computeVertexNormals();
    const mesh = new THREE.Mesh(flat, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
    mesh.receiveShadow = true;
    return mesh;
  }
}
