// On-disk waveform cache (data/waveforms.json via main) so a track's shape shows
// the instant it is opened, plus a slow background pass that fills the cache
// for every track in the library.
import { state, api, entry, fingerprint, saveLibrary } from './state.js';
import { engine } from './engine.js';
import { computePeaks, encodePeaks, decodePeaks } from './audio-math.js';

export const CACHE_COLS = 1200;
const memo = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// source: { channels, length }
export function peaksOf(source, cols = CACHE_COLS) {
  return computePeaks(source.channels, source.length, cols);
}

export async function cachedPeaks(key) {
  if (memo.has(key)) return memo.get(key);
  const b64 = await api.getWaveform(key);
  const peaks = b64 ? decodePeaks(b64) : null;
  memo.set(key, peaks);
  return peaks;
}

export function storePeaks(key, peaks) {
  memo.set(key, peaks);
  api.setWaveform(key, encodePeaks(peaks));
}

let running = false;
// Decode each uncached track once, one at a time, pausing while a real load is in flight.
export async function precomputeWaveforms(files, isBusy) {
  if (running) return;
  running = true;
  for (const f of files) {
    if (await cachedPeaks(f.key)) continue;
    while (isBusy()) await sleep(500);
    try {
      const src = await engine.decode(await api.readFile(f.absPath));
      storePeaks(f.key, peaksOf(src));
      const e = entry(f.key, true);
      if (e.durationSec == null) { e.durationSec = src.duration; fingerprint(e, f); saveLibrary({ silent: true }); }
      if (state.currentKey === f.key && !state.currentPeaks) state.currentPeaks = memo.get(f.key);
    } catch (err) { console.warn('[waveform] skip', f.key, err.message); }
    await sleep(150);
  }
  running = false;
}
