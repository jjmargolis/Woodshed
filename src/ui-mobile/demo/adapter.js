// In-browser stand-in for the platform adapter, for working on the mobile layout without a
// phone build. It implements the window.woodshed contract (SPEC §3.1 with the Android
// readings in ANDROID.md §2) over a small synthesized library: no music folder, no files.
// Settings and library persist in localStorage, so a reload restores each song's work.
//
// URL parameters: ?fresh starts from first launch; ?seed starts with songs picked and loops
// saved. Without either, whatever the last visit left is loaded.

const SETTINGS_KEY = 'woodshed-demo:settings';
const LIBRARY_KEY = 'woodshed-demo:library';
const ROOT = 'Music/Klezmer violin';
const RATE = 22050;

const SONGS = [
  ['Freylekhs', 'Der Heyser Bulgar', 214], ['Freylekhs', 'Freylekh fun der Khupe', 187],
  ['Freylekhs', 'Lebedik un Freylekh', 163], ['Freylekhs', 'Odessa Bulgarish', 201],
  ['Horas', 'Firn di Mekhutonim Aheym', 252], ['Horas', 'Gasn Nign', 228], ['Horas', 'Hora Mit Tsibeles', 195],
  ['Doinas and slow tunes/Lessons 2026', 'Doina in D, teacher slow take', 418],
  ['Doinas and slow tunes/Lessons 2026', 'Dobriden', 176],
  ['Doinas and slow tunes/Lessons 2026', 'Kale Bazetsn', 243],
  ['', 'Sher warm-up', 96], ['', 'Tuning drone A', 60],
];
const FILES = SONGS.map(([folder, name, sec]) => {
  const key = `${folder ? `${folder}/` : ''}${name}.mp3`;
  return { key, name, folder, absPath: key, fileUrl: null, sizeBytes: 44 + sec * RATE * 2, mtimeMs: 1796000000000, sec };
});

const SETTINGS_DEFAULTS = {
  schemaVersion: 4,
  libraryRoot: null,
  shownKeys: [],
  skipIncrementsSec: [1, 3, 5, 10, 15, 30],
  slowRates: [0.5, 0.6, 0.7, 0.75, 0.8, 0.9],
  constrainSkipToLoop: false,
  lastTrackKey: null,
};

function seed() {
  const shownKeys = [0, 1, 3, 4, 5, 7, 9, 10].map((i) => FILES[i].key);
  const colors = ['#B15C36', '#C9803F', '#8B3E2F', '#D9A066'];
  const loops = (...spans) => spans.map(([name, startSec, endSec], i) => ({ id: `loop_seed${i}`, name, startSec, endSec, color: colors[i % 4] }));
  const tracks = {};
  for (const f of FILES) {
    tracks[f.key] = { sizeBytes: f.sizeBytes, mtimeMs: f.mtimeMs, durationSec: f.sec, favorite: false, lastPositionSec: 0, activeLoopId: null, loops: [], tempoMap: [], updatedAt: null };
  }
  Object.assign(tracks[FILES[0].key], {
    lastPositionSec: 68.4, activeLoopId: 'loop_seed1', rate: 0.7,
    loops: loops(['A part pickup', 12.4, 21.9], ['B part run', 64.2, 73.6], ['Whole B part', 60, 82], ['Ending turn', 188, 199.5]),
  });
  Object.assign(tracks[FILES[4].key], { loops: loops(['Krekhts bar 9', 40, 47.5]) });
  Object.assign(tracks[FILES[7].key], { loops: loops(['Opening phrase', 5, 31], ['Trill passage', 140.5, 152]) });
  return { settings: { ...SETTINGS_DEFAULTS, libraryRoot: ROOT, shownKeys }, library: { schemaVersion: 2, tracks } };
}

const params = new URLSearchParams(location.search);
if (params.has('fresh') || params.has('seed')) {
  localStorage.removeItem(SETTINGS_KEY);
  localStorage.removeItem(LIBRARY_KEY);
}
const seeded = params.has('seed') ? seed() : null;
const load = (k, fallback) => {
  try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; }
};
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

// A tune-shaped mono WAV: a melody of decaying plucked notes in phrases, so the waveform has
// the swells and gaps a real recording has. The seed is the song, so each one looks its own.
function synth(file) {
  let s = [...file.key].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const n = file.sec * RATE;
  const bytes = new Uint8Array(44 + n * 2);
  const dv = new DataView(bytes.buffer);
  const tag = (o, str) => { for (let i = 0; i < 4; i++) bytes[o + i] = str.charCodeAt(i); };
  tag(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); tag(8, 'WAVE'); tag(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, RATE, true); dv.setUint32(28, RATE * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  tag(36, 'data'); dv.setUint32(40, n * 2, true);
  const scale = [293.7, 311.1, 370, 392, 440, 466.2, 523.3, 587.3];
  const beat = 0.2 + rnd() * 0.12;
  let i = 0;
  while (i < n) {
    const phrase = 0.35 + rnd() * 0.65;               // loudness of this phrase
    const notes = 8 + Math.floor(rnd() * 16);
    for (let k = 0; k < notes && i < n; k++) {
      const freq = scale[Math.floor(rnd() * scale.length)];
      const len = Math.round(beat * (rnd() < 0.2 ? 2 : 1) * RATE);
      for (let j = 0; j < len && i < n; j++, i++) {
        const env = Math.exp(-3 * j / len) * Math.min(1, j / 200);
        const v = Math.sin(2 * Math.PI * freq * j / RATE) + 0.4 * Math.sin(4 * Math.PI * freq * j / RATE);
        dv.setInt16(44 + i * 2, Math.round(v * env * phrase * 20000), true);
      }
    }
    i += Math.round(beat * (rnd() < 0.3 ? 4 : 1) * RATE); // a breath between phrases
  }
  return bytes;
}

const waveforms = new Map();

window.woodshed = {
  getSettings: async () => seeded?.settings ?? { ...SETTINGS_DEFAULTS, ...load(SETTINGS_KEY, {}) },
  saveSettings: async (s) => save(SETTINGS_KEY, s),
  getLibrary: async () => seeded?.library ?? load(LIBRARY_KEY, { schemaVersion: 2, tracks: {} }),
  saveLibrary: async (lib) => save(LIBRARY_KEY, lib),
  scanLibrary: async () => FILES.map(({ sec, ...f }) => f),
  async readFile(key) {
    const f = FILES.find((x) => x.key === key);
    if (!f) throw new Error(`Not in the demo library: ${key}`);
    return synth(f);
  },
  chooseFolder: async () => ROOT,
  pcmMeta: async () => null,
  pcmChannel: async () => null,
  pcmPut: async () => {},
  getWaveform: async (key) => waveforms.get(key) ?? null,
  setWaveform: async (key, b64) => { waveforms.set(key, b64); },
};
