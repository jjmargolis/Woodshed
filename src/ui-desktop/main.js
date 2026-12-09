import { state, api, fileByKey } from '../core/state.js';
import { initLibrary, rescan } from './library-view.js';
import { initTransport } from './transport.js';
import { initTimeline } from './timeline.js';
import { initLoopManager } from './loop-manager.js';
import { initTempoManager } from './tempo-manager.js';
import { initMetronome } from './metronome-view.js';
import { initSettings } from './settings-view.js';
import { initHotkeys } from './hotkeys.js';
import { player } from '../core/player.js';

async function boot() {
  const [settings, library] = await Promise.all([api.getSettings(), api.getLibrary()]);
  state.settings = settings;
  state.library = library;

  initLibrary(document.getElementById('library'));
  initTransport(document.getElementById('transport'), document.getElementById('now-playing'));
  initTimeline(document.getElementById('timeline-wrap'));
  initLoopManager(document.getElementById('loops'));
  initTempoManager(document.getElementById('tempo'));
  initMetronome(document.getElementById('metronome'));
  initSettings(document.getElementById('settings'), document.getElementById('settings-btn'));
  initHotkeys(document.getElementById('hotkeys-btn'));

  await rescan();

  // Session restore: reopen the last track at its saved position, paused.
  const last = state.settings.lastTrackKey;
  if (last && fileByKey(last)) player.load(last, { autoplay: false });
}

boot();
