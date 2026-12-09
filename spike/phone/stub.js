// Spike 1 stand-in for the Electron preload: implements window.woodshed in the browser so
// the unmodified desktop renderer runs in Chrome on the phone. Tracks come from a
// multi-select file picker; settings and library persist in localStorage; the PCM cache is
// off (as planned for Android) and waveforms live in memory. Throwaway: see ANDROID.md §6.

const SETTINGS_KEY = 'woodshed-spike:settings';
const LIBRARY_KEY = 'woodshed-spike:library';

const SETTINGS_DEFAULTS = {
  schemaVersion: 3,
  libraryRoot: '(picked files)',
  hotkeysEnabled: false,
  hotkeys: {},
  skipIncrementsSec: [1, 3, 5, 10, 15, 30],
  slowRates: [0.5, 0.6, 0.7, 0.75, 0.8, 0.9],
  pcmCacheMB: 0,
  constrainSkipToLoop: false,
  lastTrackKey: null,
  metronome: { audibleByDefault: false, defaultBpm: 100, beatsPerBar: 4, syncToMap: false },
  windowBounds: null,
};

const load = (k, fallback) => {
  try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; }
};
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

const blobs = new Map();     // key -> File
const waveforms = new Map(); // key -> base64 peaks
let files = null;            // scan result, once picked

function pickFiles() {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;'
      + 'align-items:center;justify-content:center;gap:16px;background:rgba(20,16,12,.92);color:#f3ead8;font:20px sans-serif';
    const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: 'audio/mpeg,.mp3' });
    input.style.cssText = 'font-size:20px';
    overlay.append('Spike 1: pick the MP3s to test', input);
    document.body.append(overlay);
    input.onchange = () => {
      const picked = [...input.files].filter((f) => /\.mp3$/i.test(f.name));
      if (!picked.length) return;
      overlay.remove();
      resolve(picked);
    };
  });
}

window.woodshed = {
  getSettings: async () => ({ ...SETTINGS_DEFAULTS, ...load(SETTINGS_KEY, {}), hotkeysEnabled: false, pcmCacheMB: 0 }),
  saveSettings: async (s) => save(SETTINGS_KEY, s),
  getLibrary: async () => load(LIBRARY_KEY, { schemaVersion: 2, tracks: {} }),
  saveLibrary: async (lib) => save(LIBRARY_KEY, lib),

  async scanLibrary() {
    if (!files) {
      const picked = await pickFiles();
      files = picked.map((f) => {
        blobs.set(f.name, f);
        return {
          key: f.name, name: f.name.replace(/\.mp3$/i, ''), folder: '', absPath: f.name,
          fileUrl: URL.createObjectURL(f), sizeBytes: f.size, mtimeMs: f.lastModified,
        };
      });
    }
    return files;
  },

  async readFile(absPath) {
    const f = blobs.get(absPath);
    if (!f) throw new Error(`Not picked: ${absPath}`);
    return new Uint8Array(await f.arrayBuffer());
  },

  pcmMeta: async () => null,
  pcmChannel: async () => null,
  pcmPut: async () => {},
  getWaveform: async (key) => waveforms.get(key) ?? null,
  setWaveform: async (key, b64) => { waveforms.set(key, b64); },
  chooseFolder: async () => null,
  applyHotkeys: async () => ({}),
  suspendHotkeys: async () => {},
  onHotkey: () => () => {},
};
