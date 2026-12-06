// 지형 텍스처: assets-src/textures/*.jpg → src/assets/textures/*.ktx2
// 색(diffuse): 1K, ETC1S(작음), sRGB.  노멀: 512, UASTC + RDO + Zstd, 선형, 노멀맵 모드.
// 실행: node scripts/build-textures.mjs
import { encodeToKTX2 } from 'ktx2-encoder';
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';

const SRC = 'assets-src/textures';
const OUT = 'src/assets/textures';

const LAYERS = {
  sand: 'coast_sand_01',
  grass: 'leafy_grass',
  forest: 'forest_leaves_02',
  rock: 'aerial_rocks_02',
};

const imageDecoder = async (buffer) => {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
};

async function encode(file, size, normal) {
  const png = await sharp(file).resize(size, size).png().toBuffer();
  return encodeToKTX2(new Uint8Array(png), {
    imageDecoder,
    generateMipmap: true,
    ...(normal
      ? { isUASTC: true, isNormalMap: true, isPerceptual: false, isSetKTX2SRGBTransferFunc: false, needSupercompression: true, enableRDO: true, rdoQualityLevel: 1.5 }
      : { isUASTC: false, isPerceptual: true, isSetKTX2SRGBTransferFunc: true, qualityLevel: 200, compressionLevel: 2 }),
  });
}

await mkdir(OUT, { recursive: true });
let total = 0;
for (const [layer, name] of Object.entries(LAYERS)) {
  const diff = name === 'forest_leaves_02' ? `${name}_diffuse_1k.jpg` : `${name}_diff_1k.jpg`;
  for (const [suffix, file, size, normal] of [
    ['color', diff, 1024, false],
    ['normal', `${name}_nor_gl_1k.jpg`, 512, true],
  ]) {
    const data = await encode(`${SRC}/${file}`, size, normal);
    await writeFile(`${OUT}/${layer}_${suffix}.ktx2`, data);
    total += data.byteLength;
    console.log(`${layer}_${suffix}.ktx2`, Math.round(data.byteLength / 1024), 'KB');
  }
}
console.log('합계', Math.round(total / 1024), 'KB');
