// 사용: node scripts/inspect-models.mjs <glb...>  — 애니메이션·삼각형·재질·크기 요약
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { statSync } from 'node:fs';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const f of process.argv.slice(2)) {
  const doc = await io.read(f); const root = doc.getRoot();
  let tris = 0; for (const m of root.listMeshes()) for (const p of m.listPrimitives()) tris += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
  const anims = root.listAnimations().map(a => { let d = 0; for (const s of a.listSamplers()) d = Math.max(d, s.getInput()?.getMax([])[0] ?? 0); return `${a.getName()}(${d.toFixed(2)}s)`; });
  console.log(JSON.stringify({ file: f.split('/').pop(), kb: Math.round(statSync(f).size / 1024), tris, skins: root.listSkins().length, joints: root.listSkins()[0]?.listJoints().length ?? 0, textures: root.listTextures().length, materials: root.listMaterials().map(m => m.getName()), anims }, null, 0));
}
