import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    target: 'es2022', // top-level await (Rapier init)
    assetsDir: 'assets', // 해시 이름 → public/_headers 에서 1년 immutable
    chunkSizeWarningLimit: 2500,
  },
});
