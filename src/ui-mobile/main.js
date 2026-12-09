// Mobile entry: load the stores, build the three screens, scan the music folder.
import '@fontsource/bitter/latin-400.css';
import '@fontsource/bitter/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import './style.css';
import { state, api } from './core.js';
import { register, start } from './nav.js';
import { rescan } from './scan.js';
import { initLibrary } from './library-view.js';
import { initSongs } from './songs-view.js';
import { initPlayer } from './player-view.js';
import './system.js';

async function boot() {
  const [settings, library] = await Promise.all([api.getSettings(), api.getLibrary()]);
  state.settings = settings;
  state.library = library;
  if (!Array.isArray(settings.shownKeys)) settings.shownKeys = []; // settings v4 field, ANDROID.md §4.2

  for (const [name, init] of [['library', initLibrary], ['songs', initSongs], ['player', initPlayer]]) {
    const { node, ...hooks } = init();
    document.body.append(node);
    register(name, node, hooks);
  }
  if (location.hash === '#player') history.replaceState(null, '', '#library'); // no track is loaded at launch
  start();
  await rescan();
}

boot();
