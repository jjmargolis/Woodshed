// Spike stand-in for the Android platform adapter: implements window.woodshed in phone
// Chrome so the mobile UI runs on the S24 against real MP3s. "Music folder" opens a
// multi-select file picker (a browser cannot walk a folder; that is spike 3's SAF work), and
// the picked files are the library for this page load. Settings and per-song practice state
// persist in localStorage; the PCM cache is off and waveforms live in memory (ANDROID.md §5).

const SETTINGS_KEY = 'woodshed-spike:settings';
const LIBRARY_KEY = 'woodshed-spike:library';

const SETTINGS_DEFAULTS = {
  schemaVersion: 4,
  libraryRoot: null,
  shownKeys: [],
  skipIncrementsSec: [1, 3, 5, 10, 15, 30],
  slowRates: [0.5, 0.6, 0.7, 0.75, 0.8, 0.9],
  constrainSkipToLoop: false,
  lastTrackKey: null,
};

const load = (k, fallback) => {
  try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; }
};
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

const blobs = new Map();     // key -> File
const waveforms = new Map(); // key -> base64 peaks
let files = [];

// Android's picker can return names without ".mp3" and files without a MIME type, so take
// anything audio-ish and let decodeAudioData be the judge.
const isAudio = (f) => /\.mp3$/i.test(f.name) || f.type.startsWith('audio/') || !f.type;

function pick() {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: 'audio/*,.mp3' });
    input.onchange = () => resolve([...input.files].filter(isAudio));
    input.oncancel = () => resolve([]);
    input.click(); // synchronous inside the tap, so Chrome allows it
  });
}

window.woodshed = {
  // Picked files do not survive a reload, so the library root does not either: each visit
  // starts at "Music folder", while shownKeys and loops (keyed by file name) carry over.
  getSettings: async () => ({ ...SETTINGS_DEFAULTS, ...load(SETTINGS_KEY, {}), libraryRoot: null }),
  saveSettings: async (s) => save(SETTINGS_KEY, s),
  getLibrary: async () => load(LIBRARY_KEY, { schemaVersion: 2, tracks: {} }),
  saveLibrary: async (lib) => save(LIBRARY_KEY, lib),

  async chooseFolder() {
    const picked = await pick();
    if (!picked.length) return null;
    blobs.clear();
    files = picked.map((f) => {
      blobs.set(f.name, f);
      return {
        key: f.name, name: f.name.replace(/\.mp3$/i, ''), folder: '', absPath: f.name,
        fileUrl: URL.createObjectURL(f), sizeBytes: f.size, mtimeMs: f.lastModified,
      };
    });
    return `${files.length} picked file${files.length === 1 ? '' : 's'}`;
  },
  scanLibrary: async () => files,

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
};
