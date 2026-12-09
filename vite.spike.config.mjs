// Spike 1 build (ANDROID.md §6): the desktop renderer with spike/phone/entry.js swapped in
// for main.js. Rendered at desktop width and scaled to the phone; the layout is not the point.
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/renderer',
  base: './',
  build: { outDir: '../../dist/spike', emptyOutDir: true, target: 'chrome130' },
  plugins: [{
    name: 'spike-entry',
    transformIndexHtml: { order: 'pre', handler: (html) => html
      .replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  <meta name="viewport" content="width=1100">')
      .replace('src="./main.js"', 'src="../../spike/phone/entry.js"') },
  }],
});
