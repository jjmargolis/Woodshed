// Mobile UI build (ANDROID.md §4). index.html expects the platform to have installed
// window.woodshed; demo.html installs an in-browser stand-in first, for layout work.
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/ui-mobile',
  base: './',
  build: {
    outDir: '../../dist/mobile',
    emptyOutDir: true,
    target: 'chrome130',
    rollupOptions: { input: ['src/ui-mobile/index.html', 'src/ui-mobile/demo.html'] },
  },
});
