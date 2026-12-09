// The Android platform adapter: window.woodshed (SPEC §3.1, with the Android readings in
// ANDROID.md §2) on top of the native Woodshed plugin.
//
// The music folder is a Storage Access Framework tree picked once; its URI is the library
// root and the permission to read it persists across restarts. Files are read by fetching
// their content:// URI through Capacitor's local server, never as bytes over the bridge.
// Settings, library and waveform peaks are JSON files in the app's private storage.
import { Capacitor, registerPlugin } from '@capacitor/core';

const Woodshed = registerPlugin('Woodshed');

const SETTINGS_DEFAULTS = {
  schemaVersion: 4,
  libraryRoot: null,
  shownKeys: [],
  skipIncrementsSec: [1, 3, 5, 10, 15, 30],
  slowRates: [0.5, 0.6, 0.7, 0.75, 0.8, 0.9],
  constrainSkipToLoop: false,
  lastTrackKey: null,
};
const LIBRARY_DEFAULTS = { schemaVersion: 2, tracks: {} };
const WAVEFORM_DEFAULTS = { schemaVersion: 1, peaks: {} };

const SAVE_DEBOUNCE_MS = 500;
const stores = [];

// One JSON file. Loaded once, then held in memory; a change is written half a second after
// the last one, and at once when the app is hidden, since Android may kill it there.
function jsonStore(name, defaults, { backup = false } = {}) {
  let data = null;
  let loading = null;
  let timer = null;
  let dirty = false;

  const flush = () => {
    clearTimeout(timer);
    if (!dirty) return;
    dirty = false;
    Woodshed.writeStore({ name, data: JSON.stringify(data), backup })
      .catch((err) => console.error(`[store] ${name} not saved: ${err.message}`));
  };
  const store = {
    load() {
      loading ??= (async () => {
        const { data: text } = await Woodshed.readStore({ name });
        if (text) {
          try {
            data = { ...defaults, ...JSON.parse(text) };
          } catch (err) {
            await Woodshed.quarantineStore({ name });
            console.error(`[store] ${name} was unreadable (${err.message}); it was set aside and defaults loaded`);
          }
        }
        data ??= structuredClone(defaults);
        return data;
      })();
      return loading;
    },
    set(next) {
      data = next;
      dirty = true;
      clearTimeout(timer);
      timer = setTimeout(flush, SAVE_DEBOUNCE_MS);
    },
    flush,
  };
  stores.push(store);
  return store;
}

const settings = jsonStore('settings.json', SETTINGS_DEFAULTS, { backup: true });
const library = jsonStore('library.json', LIBRARY_DEFAULTS, { backup: true });
const waveforms = jsonStore('waveforms.json', WAVEFORM_DEFAULTS);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) for (const s of stores) s.flush();
});

window.woodshed = {
  getSettings: () => settings.load(),
  saveSettings: async (data) => settings.set(data),
  getLibrary: () => library.load(),
  saveLibrary: async (data) => library.set(data),

  // Resolves to the picked tree's URI, or null if the picker was dismissed.
  chooseFolder: async () => (await Woodshed.chooseFolder()).uri ?? null,

  // "content://…/tree/primary%3AMusic%2FKlezmer" reads as "Music/Klezmer".
  folderLabel(root) {
    const id = decodeURIComponent(root.split('/tree/')[1] ?? root);
    return id.slice(id.indexOf(':') + 1) || id;
  },

  // Each file's absPath is its document URI, the handle readFile takes.
  async scanLibrary(root) {
    const { files, ms } = await Woodshed.scanLibrary({ root });
    console.info(`[scan] ${files.length} files in ${ms} ms`);
    window.dispatchEvent(new CustomEvent('woodshed:scan', { detail: { count: files.length, ms } }));
    return files.map(({ uri, ...f }) => ({ ...f, absPath: uri, fileUrl: Capacitor.convertFileSrc(uri) }));
  },

  async readFile(uri) {
    const res = await fetch(Capacitor.convertFileSrc(uri));
    if (!res.ok) throw new Error(`Could not read the file (HTTP ${res.status})`);
    return new Uint8Array(await res.arrayBuffer());
  },

  // No decoded-PCM disk cache on Android (ANDROID.md §5): every lookup is a miss.
  pcmMeta: async () => null,
  pcmChannel: async () => null,
  pcmPut: async () => {},

  getWaveform: async (key) => (await waveforms.load()).peaks[key] ?? null,
  async setWaveform(key, b64) {
    const w = await waveforms.load();
    w.peaks[key] = b64;
    waveforms.set(w);
  },

  mediaSession: (state) => Woodshed.mediaSession(state),
  onMediaAction: (cb) => { Woodshed.addListener('mediaAction', ({ action }) => cb(action)); },
};
