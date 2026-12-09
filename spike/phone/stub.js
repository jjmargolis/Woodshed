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

// Android's picker often hands back names without ".mp3" and sometimes no MIME type, so accept
// anything audio-ish and let decodeAudioData be the judge. Never fail silently: say what came back.
function pickFiles() {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;padding:24px;'
      + 'align-items:center;justify-content:center;gap:20px;background:rgba(20,16,12,.94);color:#f3ead8;font:22px sans-serif;text-align:center';
    const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: 'audio/*,.mp3' });
    input.style.cssText = 'font-size:22px;max-width:100%';
    const msg = document.createElement('div');
    msg.style.cssText = 'font-size:16px;opacity:.85;white-space:pre-wrap';
    overlay.append('Spike 1: pick the MP3s to test', input, msg);
    document.body.append(overlay);
    input.onchange = () => {
      const all = [...input.files];
      const picked = all.filter((f) => /\.mp3$/i.test(f.name) || f.type.startsWith('audio/') || !f.type);
      if (!picked.length) {
        msg.textContent = all.length
          ? `None of these look like audio:\n${all.map((f) => `${f.name} (${f.type || 'no type'}, ${f.size} B)`).join('\n')}`
          : 'The picker returned no files. Try again.';
        return;
      }
      overlay.remove();
      resolve(picked);
    };
  });
}

function showError(text) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:8px;right:8px;top:8px;z-index:1001;padding:12px;background:#8b2e1a;'
    + 'color:#fff;font:15px/1.4 monospace;white-space:pre-wrap;border-radius:6px';
  box.textContent = text;
  box.onclick = () => box.remove();
  document.body.append(box);
}
window.addEventListener('error', (e) => showError(`Error: ${e.message}\n(tap to dismiss)`));
window.addEventListener('unhandledrejection', (e) => showError(`Error: ${e.reason?.message || e.reason}\n(tap to dismiss)`));
const origConsoleError = console.error;
console.error = (...a) => { origConsoleError(...a); showError(a.map((x) => x?.message || String(x)).join(' ')); };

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
