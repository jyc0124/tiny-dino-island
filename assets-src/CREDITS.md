# 원본 에셋 출처 (모두 CC0 · 퍼블릭 도메인)

| 파일 | 원작자 | 출처 | 라이선스 |
|---|---|---|---|
| dinos/trex.glb | Quaternius | https://poly.pizza/m/UYtneO5FpF | CC0 |
| dinos/triceratops.glb | Quaternius | https://poly.pizza/m/IGvrUqGrRM | CC0 |
| dinos/apatosaurus.glb | Quaternius | https://poly.pizza/m/fvo0x8Zk3z | CC0 |
| dinos/stegosaurus.glb | Quaternius | https://poly.pizza/m/eFcNbOlpvl | CC0 |
| characters/adventurer.gltf | Quaternius (Ultimate Modular Men, Feb 2022) | https://quaternius.com/packs/ultimatemodularcharacters.html | CC0 |

원본은 여기에 두고, 게임에서 쓰는 파일은 `gltf-transform optimize --compress meshopt` 로 만든다.
검사: `node scripts/inspect-models.mjs <파일>`

## 지형 텍스처 (Poly Haven, CC0)
원본 1K JPG는 `assets-src/textures/`, 게임용 KTX2는 `scripts/build-textures.mjs` 로 `src/assets/textures/` 에 만든다.
- 모래 — coast_sand_01 — https://polyhaven.com/a/coast_sand_01
- 풀 — leafy_grass — https://polyhaven.com/a/leafy_grass
- 숲바닥 — forest_leaves_02 — https://polyhaven.com/a/forest_leaves_02
- 바위 — aerial_rocks_02 — https://polyhaven.com/a/aerial_rocks_02
