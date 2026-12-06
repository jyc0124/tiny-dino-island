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

const MODELS = [
  { src: 'assets-src/characters/adventurer.gltf', out: 'adventurer.glb', keep: /^(Idle|Walk|Run|Interact|Wave|Roll)$/ },
  ...['trex', 'triceratops', 'apatosaurus', 'stegosaurus'].map((n) => ({ src: `assets-src/dinos/${n}.glb`, out: `${n}.glb`, keep: /_(Idle|Walk|Run|Jump|Attack)$/ })),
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
  await doc.transform(dedup(), flatten(), join(), weld(), resample(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  const out = `src/assets/models/${m.out}`;
  await io.write(out, doc);
  console.log(`${m.out.padEnd(18)} ${String(Math.round(statSync(out).size / 1024)).padStart(4)}KB  anims: ${root.listAnimations().map((a) => a.getName()).join(', ')}`);
}
