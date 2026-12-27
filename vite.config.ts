import { defineConfig } from 'vite';

// GitHub Pages: https://shadowchess44.github.io/stickman-duello/
export default defineConfig({
  base: '/stickman-duello/',
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
  },
  server: { host: true, port: 3000 },
  preview: { host: true, port: 4173 },
});
