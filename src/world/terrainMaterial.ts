import * as THREE from 'three/webgpu';
import { attribute, luminance, normalWorld, cross, float, mix, normalLocal, normalize, positionWorld, texture, transformNormalToView, vec2, vec3, vertexColor } from 'three/tsl';
import type { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { mediaUrl } from '../lib/media';
import { TERRAIN_BASE } from './terrain';
import sandColor from '../assets/textures/sand_color.ktx2?url';
import sandNormal from '../assets/textures/sand_normal.ktx2?url';
import grassColor from '../assets/textures/grass_color.ktx2?url';
import grassNormal from '../assets/textures/grass_normal.ktx2?url';
import forestColor from '../assets/textures/forest_color.ktx2?url';
import forestNormal from '../assets/textures/forest_normal.ktx2?url';
import rockColor from '../assets/textures/rock_color.ktx2?url';
import rockNormal from '../assets/textures/rock_normal.ktx2?url';

/** 지형 겉모습 단계: 정점 색만 / 색 텍스처 / 색 + 노멀 텍스처 */
export type TerrainLook = 'vertex' | 'color' | 'pbr';

/** 층 순서는 정점 속성 splat(vec4)과 같다: 모래, 풀, 숲바닥, 바위. tile = 텍스처 한 장이 덮는 m */
const LAYERS = [
  // 원본 모래는 젖은 회갈색 → 마른 밝은 모래색으로
  { color: sandColor, normal: sandNormal, tile: 5, recolor: ['#e3cfa0', 0.6] },
  // 원본 풀 사진은 낙엽이 섞여 갈색이 강하다 → 밝기만 살리고 초록으로 다시 칠한다(recolor)
  { color: grassColor, normal: grassNormal, tile: 3.5, recolor: ['#6f9a3c', 0.6] },
  { color: forestColor, normal: forestNormal, tile: 4 },
  { color: rockColor, normal: rockNormal, tile: 7 },
] as const;

interface LayerTex { color: THREE.Texture; normal?: THREE.Texture; tile: number; recolor?: readonly [string, number] }

function loader(ktx2: KTX2Loader) {
  return async (url: string) => {
    const t = await ktx2.loadAsync(mediaUrl(url));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
}

/** 색 텍스처 4장(약 1MB) — 보통 품질부터 */
async function loadColors(ktx2: KTX2Loader): Promise<LayerTex[]> {
  const load = loader(ktx2);
  return Promise.all(LAYERS.map(async (l) => ({ color: await load(l.color), tile: l.tile, recolor: 'recolor' in l ? l.recolor : undefined })));
}

/** 노멀 텍스처 4장(약 1.3MB) — 높음 품질에서만 */
async function loadNormals(ktx2: KTX2Loader, layers: LayerTex[]) {
  const load = loader(ktx2);
  await Promise.all(LAYERS.map(async (l, i) => { layers[i].normal = await load(l.normal); }));
}

function buildMaterial(layers: LayerTex[], withNormal: boolean) {
  const w = attribute('splat', 'vec4');
  const weights = [w.x, w.y, w.z, w.w];
  const xz = positionWorld.xz;

  // 색: 층마다 원래 크기 + 4.7배 큰 크기를 섞어 반복 무늬를 숨긴다
  let albedo: THREE.Node<'vec3'> = vec3(0);
  let base: THREE.Node<'vec3'> = vec3(0);
  layers.forEach((l, i) => {
    const uv = xz.div(l.tile);
    const near = texture(l.color, uv).rgb;
    const far = texture(l.color, uv.mul(0.213).add(vec2(0.37, 0.11))).rgb;
    let c: THREE.Node<'vec3'> = mix(near, far, 0.35);
    if (l.recolor) {
      const to = new THREE.Color(l.recolor[0]);
      // 가장 작은 밉맵 = 텍스처 평균색. 평균 밝기가 목표색이 되도록 무늬(명암)만 살려 다시 칠한다
      const avg = luminance(texture(l.color, vec2(0.5)).level(float(12)).rgb).max(0.01);
      c = mix(c, vec3(to.r, to.g, to.b).mul(luminance(c).div(avg)), l.recolor[1]);
    }
    albedo = albedo.add(c.mul(weights[i]));
    base = base.add(vec3(...TERRAIN_BASE[i]).mul(weights[i]));
  });
  // 정점 색(초원 밝기·명암 얼룩)을 은은한 색조로 얹는다
  const tint = mix(vec3(1), vertexColor().rgb.div(base.max(0.02)), 0.45);

  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  mat.colorNode = albedo.mul(tint);

  if (withNormal) {
    // 평면 투영(x,z)이라 접선은 월드 x, 종접선은 월드 z 기준으로 직접 만든다
    let n: THREE.Node<'vec3'> = vec3(0);
    layers.forEach((l, i) => { n = n.add(texture(l.normal!, xz.div(l.tile)).rgb.mul(weights[i])); });
    const tn = n.mul(2).sub(1).normalize();
    const N = normalize(normalLocal);
    const T = normalize(vec3(1, 0, 0).sub(N.mul(N.x)));
    const B = cross(T, N); // x × y = +z
    const strength = float(0.9);
    const worldN = normalize(T.mul(tn.x.mul(strength)).add(B.mul(tn.y.mul(strength).negate())).add(N.mul(tn.z)));
    mat.normalNode = transformNormalToView(worldN);
  }
  return mat;
}

/**
 * 지형 재질 묶음. 텍스처(약 2.3MB)는 첫 화면 뒤에 지연 로드하고,
 * 그때까지(또는 낮음 품질에서)는 정점 색 재질을 쓴다.
 */
/** 바위 소품: 바위 텍스처를 3면(x·y·z) 투영해 UV 없이 입힌다 */
function buildRockMaterial(rock: LayerTex) {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0 });
  const w0 = normalWorld.abs().pow(vec3(4));
  const w = w0.div(w0.x.add(w0.y).add(w0.z));
  const p = positionWorld.div(2.6);
  const c = texture(rock.color, p.zy).rgb.mul(w.x)
    .add(texture(rock.color, p.xz).rgb.mul(w.y))
    .add(texture(rock.color, p.xy).rgb.mul(w.z));
  mat.colorNode = c.mul(vec3(1.08, 1.05, 1.0));
  return mat;
}

export class TerrainMaterials {
  /** 바위 소품 재질: 텍스처 전에는 단색, 로드 후 3면 투영 */
  readonly rockPlain = new THREE.MeshStandardNodeMaterial({ color: '#8e8a82', roughness: 0.9 });
  private rockMeshes: THREE.Mesh[] = [];
  private rock?: THREE.Material;
  private color?: THREE.Material;
  private pbr?: THREE.Material;
  private look: TerrainLook = 'vertex';
  private readonly mesh: THREE.Mesh;
  private readonly vertex: THREE.Material;

  constructor(mesh: THREE.Mesh, vertex: THREE.Material) {
    this.mesh = mesh;
    this.vertex = vertex;
  }

  private ktx2?: KTX2Loader;
  private layers?: Promise<LayerTex[]>;
  private normals?: Promise<void>;

  /**
   * 텍스처는 필요한 품질이 처음 쓰일 때만 받는다(지연 로드).
   * 낮음(모바일 기본)은 0, 보통은 색 4장, 높음은 노멀 4장을 더 받는다.
   */
  load(ktx2: KTX2Loader) { this.ktx2 = ktx2; this.ensure(); }

  set(look: TerrainLook) { this.look = look; this.apply(); this.ensure(); }

  private ensure() {
    const ktx2 = this.ktx2;
    if (!ktx2 || this.look === 'vertex') return;
    const fail = (e: unknown) => console.warn('지형 텍스처 로드 실패, 이전 재질 유지', e);
    if (!this.layers) {
      this.layers = loadColors(ktx2);
      this.layers.then((layers) => {
        this.color = buildMaterial(layers, false);
        this.rock = buildRockMaterial(layers[3]);
        this.apply();
      }, fail);
    }
    if (this.look === 'pbr' && !this.normals) {
      const layers = this.layers;
      this.normals = layers.then((l) => loadNormals(ktx2, l).then(() => l)).then((l) => {
        this.pbr = buildMaterial(l, true);
        this.apply();
      }, fail);
    }
  }

  addRocks(meshes: THREE.Mesh[]) { this.rockMeshes.push(...meshes); this.apply(); }

  private apply() {
    const m = this.look === 'pbr' ? this.pbr ?? this.color : this.look === 'color' ? this.color : undefined;
    this.mesh.material = m ?? this.vertex;
    const rock = this.look !== 'vertex' && this.rock ? this.rock : this.rockPlain;
    for (const r of this.rockMeshes) r.material = rock;
  }
}
