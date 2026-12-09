// Web build for the Capacitor shell (ANDROID.md §6, spike 2): the mobile UI with
// spike/app/entry.js swapped in for main.js. Capacitor's webDir points at dist/android, and
// `cap sync android` copies it into the Android project.
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/ui-mobile',
  base: './',
  define: { __BUILD__: JSON.stringify(process.env.BUILD_LABEL || 'local') },
  build: { outDir: '../../dist/android', emptyOutDir: true, target: 'chrome130' },
  plugins: [{
    name: 'android-entry',
    transformIndexHtml: { order: 'pre', handler: (html) => html.replace('src="./main.js"', 'src="../../spike/app/entry.js"') },
  }],
});
