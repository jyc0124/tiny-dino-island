// 원본(assets-src) → 게임용 GLB(src/assets/models). 쓰지 않는 애니메이션 제거 + Meshopt 압축.
// 사용: node scripts/build-models.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, resample, meshopt, quantize, join, flatten } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { mkdirSync, statSync } from 'node:fs';

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

// 원본 공룡 색이 너무 어두워(금속성 0.4) 아이들이 좋아할 파스텔 톤으로 바꾼다. 키: 재질 이름
const PASTEL = {
  trex: { Green: '#8fd694', LightGreen: '#c8efb0', LightYellow: '#fff0b3', Red: '#ff9aa2', Black: '#2e2838' },
  triceratops: { Purple: '#b8a4f0', LightBrown: '#ffe1b8', Brown: '#7a5c9e' },
  apatosaurus: { Brown: '#8ccfe8', Material: '#e6f6ff' },
  stegosaurus: { DarkBrown: '#ffb38a', Brown: '#ff8fa3', LightBrown: '#ffe8c9' },
};
const toLinear = (hex) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

const MODELS = [
  { src: 'assets-src/characters/adventurer.gltf', out: 'adventurer.glb', keep: /^(Idle|Walk|Run|Interact|Wave|Roll)$/ },
  ...['trex', 'triceratops', 'apatosaurus', 'stegosaurus'].map((n) => ({ src: `assets-src/dinos/${n}.glb`, out: `${n}.glb`, keep: /_(Idle|Walk|Run|Jump|Attack)$/, colors: PASTEL[n] })),
];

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
      mat.setMetallicFactor(0).setRoughnessFactor(0.85);
    }
  }
  await doc.transform(dedup(), flatten(), join(), weld(), resample(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  const out = `src/assets/models/${m.out}`;
  await io.write(out, doc);
  console.log(`${m.out.padEnd(18)} ${String(Math.round(statSync(out).size / 1024)).padStart(4)}KB  anims: ${root.listAnimations().map((a) => a.getName()).join(', ')}`);
}
