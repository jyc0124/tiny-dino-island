// 원본(assets-src) → 게임용 GLB(src/assets/models). 쓰지 않는 애니메이션 제거 + Meshopt 압축.
// 사용: node scripts/build-models.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, resample, meshopt, join, flatten } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { mkdirSync, statSync } from 'node:fs';

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

// 반실사 자연색(PRD §5-1 6단계). 원본은 너무 어둡고(금속성 0.4) 파스텔은 장난감 같아서,
// 실제 파충류에 가까운 차분한 색으로 맞춘다(장면 빛·색보정을 받으면 한 단계 밝고 진해 보이는 것을 감안). 키: 재질 이름
const NATURAL = {
  trex: { Green: '#5d6e45', LightGreen: '#8c8e66', LightYellow: '#bdb08a', Red: '#9a5a50', Black: '#1d1a19' },
  triceratops: { Purple: '#7a6a5a', LightBrown: '#bfae8e', Brown: '#4e4034' },
  apatosaurus: { Brown: '#6c7672', Material: '#b6b2a2' },
  stegosaurus: { DarkBrown: '#6e5d44', Brown: '#a0603d', LightBrown: '#c2ae88' },
};
const toLinear = (hex) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

const MODELS = [
  { src: 'assets-src/characters/adventurer.gltf', out: 'adventurer.glb', keep: /^(Idle|Walk|Run|Interact|Wave|Roll)$/ },
  ...['trex', 'triceratops', 'apatosaurus', 'stegosaurus'].map((n) => ({ src: `assets-src/dinos/${n}.glb`, out: `${n}.glb`, keep: /_(Idle|Walk|Run|Jump|Attack)$/, colors: NATURAL[n], smooth: true })),
];

/** 면적 가중 정점 법선 (같은 자리 정점은 weld 로 이미 합쳐져 있다) */
function smoothNormals(doc, prim) {
  const pos = prim.getAttribute('POSITION'), idx = prim.getIndices().getArray();
  const n = new Float32Array(pos.getCount() * 3), a = [], b = [], c = [];
  for (let i = 0; i < idx.length; i += 3) {
    pos.getElement(idx[i], a); pos.getElement(idx[i + 1], b); pos.getElement(idx[i + 2], c);
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const f = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    for (const v of [idx[i], idx[i + 1], idx[i + 2]]) for (let k = 0; k < 3; k++) n[v * 3 + k] += f[k];
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(n).setBuffer(pos.getBuffer()));
}

mkdirSync('src/assets/models', { recursive: true });
for (const m of MODELS) {
  const doc = await io.read(m.src);
  const root = doc.getRoot();
  for (const a of root.listAnimations()) {
    const name = a.getName().replace(/^Armature\|/, '');
    if (m.keep.test(name)) a.setName(name);
    else a.dispose();
  }
  if (m.colors) {
    for (const mat of root.listMaterials()) {
      const hex = m.colors[mat.getName()];
      if (hex) mat.setBaseColorFactor([...toLinear(hex), 1]);
      mat.setMetallicFactor(0).setRoughnessFactor(0.8);
    }
  }
  // 매끈한 법선: 면마다 나뉜 법선을 지우고 → 같은 자리 정점을 합친 뒤 → 정점 법선을 다시 계산
  if (m.smooth) for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) prim.setAttribute('NORMAL', null);
  // (gltf-transform 의 normals() 는 각진 법선이라 직접 계산한다)
  await doc.transform(dedup(), flatten(), join(), weld());
  if (m.smooth) for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) smoothNormals(doc, prim);
  await doc.transform(resample(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  const out = `src/assets/models/${m.out}`;
  await io.write(out, doc);
  console.log(`${m.out.padEnd(18)} ${String(Math.round(statSync(out).size / 1024)).padStart(4)}KB  anims: ${root.listAnimations().map((a) => a.getName()).join(', ')}`);
}
