// Spike build (ANDROID.md §6): the mobile UI with spike/phone/entry.js swapped in for
// main.js, so it runs in phone Chrome on real MP3s with the measurement HUD.
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/ui-mobile',
  base: './',
  build: { outDir: '../../dist/spike', emptyOutDir: true, target: 'chrome130' },
  plugins: [{
    name: 'spike-entry',
    transformIndexHtml: { order: 'pre', handler: (html) => html.replace('src="./main.js"', 'src="../../spike/phone/entry.js"') },
  }],
});
