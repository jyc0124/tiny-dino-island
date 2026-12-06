import * as THREE from 'three/webgpu';
import { positionGeometry, positionLocal, sin, texture, time, vec3, uv } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from './noise';

/**
 * 코드로 만드는 나무 (다운로드 0).
 * 줄기·가지: 굽은 원통을 이어 붙임. 잎: 가지 끝마다 잎 다발 카드(알파 잘라내기) 여러 장.
 * 잎 카드 법선은 수관(樹冠) 중심에서 바깥으로 향하게 바꿔, 카드 모서리 대신 둥근 덩어리처럼 빛을 받는다.
 * 잎 무늬 텍스처는 실행 중 캔버스에 그린다(파일 없음).
 */

export type TreeKind = 'broad' | 'tall' | 'blossom';

interface Variant { trunk: THREE.BufferGeometry; leaves: THREE.BufferGeometry; height: number }

/** 굽은 원통: 점들을 따라 고리를 놓고 반지름을 r0→r1 로 줄인다 */
function tube(points: THREE.Vector3[], r0: number, r1: number, radial = 6) {
  const pos: number[] = [], idx: number[] = [];
  const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(1, 0, 0);
  points.forEach((p, i) => {
    const t = (points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(i - 1, 0)])).normalize();
    const a = new THREE.Vector3().crossVectors(t, Math.abs(t.y) > 0.9 ? side : up).normalize();
    const b = new THREE.Vector3().crossVectors(t, a).normalize();
    const r = r0 + (r1 - r0) * (i / (points.length - 1));
    for (let k = 0; k < radial; k++) {
      const ang = (k / radial) * Math.PI * 2;
      const v = p.clone().addScaledVector(a, Math.cos(ang) * r).addScaledVector(b, Math.sin(ang) * r);
      pos.push(v.x, v.y, v.z);
    }
    if (i > 0) for (let k = 0; k < radial; k++) {
      const c = i * radial, pv = (i - 1) * radial, k2 = (k + 1) % radial;
      idx.push(pv + k, c + k, pv + k2, pv + k2, c + k, c + k2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 시작점에서 방향으로 휘어지며 뻗는 점 목록 */
function bentPath(from: THREE.Vector3, dir: THREE.Vector3, length: number, droop: number, steps = 4) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push(from.clone().addScaledVector(dir, length * t).add(new THREE.Vector3(0, -droop * t * t, 0)));
  }
  return pts;
}

/** 잎 다발 카드: 정사각형 한 장, 법선은 나중에 수관 중심 기준으로 덮어쓴다 */
function leafCards(clusters: { c: THREE.Vector3; r: number }[], cardsPer: number, size: number, rand: () => number) {
  const quads: THREE.BufferGeometry[] = [];
  for (const { c, r } of clusters) {
    for (let i = 0; i < cardsPer; i++) {
      const q = new THREE.PlaneGeometry(size, size);
      q.rotateX(-Math.PI / 2 + (rand() - 0.5) * 1.6);
      q.rotateY(rand() * Math.PI * 2);
      q.rotateZ((rand() - 0.5) * 0.8);
      const off = new THREE.Vector3(rand() - 0.5, (rand() - 0.5) * 0.7, rand() - 0.5).multiplyScalar(r * 1.6);
      q.translate(c.x + off.x, c.y + off.y, c.z + off.z);
      quads.push(q);
    }
  }
  const g = mergeGeometries(quads)!;
  // 둥근 수관처럼 보이게: 법선 = (정점 - 수관 중심) 방향
  const center = clusters.reduce((a, k) => a.add(k.c), new THREE.Vector3()).divideScalar(clusters.length);
  center.y -= 0.4;
  const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(center).normalize();
    v.y = v.y * 0.8 + 0.25; // 아래쪽 잎도 너무 어둡지 않게 살짝 위로
    v.normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

function makeVariant(kind: TreeKind, seed: number): Variant {
  const rand = rng(seed);
  const tall = kind === 'tall';
  const trunkH = tall ? 3.4 : 2.3;
  const lean = new THREE.Vector3((rand() - 0.5) * 0.25, 1, (rand() - 0.5) * 0.25).normalize();
  const trunkPts = bentPath(new THREE.Vector3(0, -0.3, 0), lean, trunkH + 0.3, -0.0, 5);
  const parts = [tube(trunkPts, tall ? 0.24 : 0.3, 0.12, 7)];
  const top = trunkPts[trunkPts.length - 1];
  const clusters: { c: THREE.Vector3; r: number }[] = [{ c: top.clone().add(new THREE.Vector3(0, 0.6, 0)), r: tall ? 0.9 : 1.1 }];

  const branches = tall ? 6 : 5;
  for (let i = 0; i < branches; i++) {
    const t = (tall ? 0.45 : 0.55) + (i / branches) * (tall ? 0.5 : 0.4);
    const from = trunkPts[Math.round(t * (trunkPts.length - 1))].clone();
    const ang = (i / branches) * Math.PI * 2 + rand() * 0.8;
    const out = tall ? 0.9 + rand() * 0.5 : 1.3 + rand() * 0.7;
    const dir = new THREE.Vector3(Math.cos(ang), tall ? 0.55 : 0.75, Math.sin(ang)).normalize();
    const pts = bentPath(from, dir, out, -0.15, 3);
    parts.push(tube(pts, 0.09, 0.04, 5));
    clusters.push({ c: pts[pts.length - 1].clone().add(new THREE.Vector3(0, 0.25, 0)), r: tall ? 0.7 : 0.9 });
  }
  const leaves = leafCards(clusters, tall ? 11 : 13, tall ? 1.6 : 1.9, rand);
  return { trunk: mergeGeometries(parts)!, leaves, height: trunkH + 1.5 };
}

/** 잎 다발 무늬: 회색조 잎사귀 여러 장(색은 인스턴스 색으로 입힌다) */
function leafTexture() {
  const S = 256, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  const rand = rng(99);
  for (let i = 0; i < 120; i++) {
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * S * 0.4;
    const x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d;
    const L = 18 + rand() * 16, W = L * 0.42, rot = rand() * Math.PI * 2;
    const v = Math.round(150 + rand() * 105);
    g.save(); g.translate(x, y); g.rotate(rot);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.beginPath(); g.ellipse(0, 0, L / 2, W / 2, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = `rgba(0,0,0,0.25)`; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(-L / 2, 0); g.lineTo(L / 2, 0); g.stroke(); // 잎맥
    g.restore();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** 바람: 원래 형상에서 높을수록 크게, 나무마다(월드 위치) 다른 박자로 흔든다 */
function sway(amount: number, flutter: number) {
  const h = positionGeometry.y.max(0);
  const w = positionLocal.x.mul(0.13).add(positionLocal.z.mul(0.09));
  const big = sin(time.mul(1.1).add(w)).mul(h.mul(h).mul(amount));
  const small = sin(time.mul(3.7).add(positionGeometry.x.mul(3)).add(positionGeometry.z.mul(2.3))).mul(flutter);
  return positionLocal.add(vec3(big.add(small), small.mul(0.5), big.mul(0.6)));
}

export interface TreeSpot { x: number; y: number; z: number; s: number; kind: TreeKind; ry: number }

const LEAF_COLORS: Record<TreeKind, string[]> = {
  broad: ['#4d7a2c', '#5b8a33', '#6a963a', '#567f2b'],
  tall: ['#3f6b2a', '#4a7631', '#3a6328'],
  blossom: ['#e9a7bd', '#f2bccd', '#dc95ae'],
};

/** 종류별 InstancedMesh(줄기·잎) 를 만든다 */
export function createTrees(scene: THREE.Scene, spots: TreeSpot[]) {
  const leafTex = leafTexture();
  const barkMat = new THREE.MeshStandardNodeMaterial({ color: '#5e4636', roughness: 0.95 });
  barkMat.positionNode = sway(0.012, 0);
  const leafMat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.5, roughness: 0.8 });
  const tex = texture(leafTex, uv());
  leafMat.colorNode = tex.rgb;
  leafMat.opacityNode = tex.a;
  leafMat.positionNode = sway(0.012, 0.035);

  const tmp = new THREE.Object3D(), col = new THREE.Color();
  const meshes: THREE.InstancedMesh[] = [];
  (['broad', 'tall', 'blossom'] as TreeKind[]).forEach((kind, k) => {
    const list = spots.filter((t) => t.kind === kind);
    if (!list.length) return;
    const v = makeVariant(kind, 11 + k * 7);
    const trunk = new THREE.InstancedMesh(v.trunk, barkMat, list.length);
    const leaves = new THREE.InstancedMesh(v.leaves, leafMat, list.length);
    const palette = LEAF_COLORS[kind];
    list.forEach((t, i) => {
      tmp.position.set(t.x, t.y, t.z); tmp.rotation.set(0, t.ry, 0); tmp.scale.setScalar(t.s); tmp.updateMatrix();
      trunk.setMatrixAt(i, tmp.matrix);
      leaves.setMatrixAt(i, tmp.matrix);
      leaves.setColorAt(i, col.set(palette[i % palette.length]));
    });
    for (const m of [trunk, leaves]) { m.castShadow = true; m.receiveShadow = true; meshes.push(m); }
  });
  scene.add(...meshes);
  return meshes;
}
