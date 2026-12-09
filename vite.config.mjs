import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/ui-desktop',
  base: './',
  build: { outDir: '../../dist/desktop', emptyOutDir: true, target: 'chrome130' },
});
