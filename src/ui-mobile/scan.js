// Scanning the music folder and deciding which of its tracks the app shows (ANDROID.md §4.2).
import { state, api, emit, entry, fingerprint, saveLibrary } from './core.js';

const byFolderThenName = (a, b) =>
  a.folder.localeCompare(b.folder, undefined, { numeric: true, sensitivity: 'base' }) ||
  a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

export const allFiles = () => [...state.files].sort(byFolderThenName);

// Only picked songs appear anywhere outside the picker.
export function shownFiles() {
  const shown = new Set(state.settings.shownKeys || []);
  return allFiles().filter((f) => shown.has(f.key));
}

export async function rescan() {
  state.scanning = true;
  state.scanError = null;
  emit('files');
  try {
    state.files = state.settings.libraryRoot ? await api.scanLibrary(state.settings.libraryRoot) : [];
  } catch (err) {
    state.files = [];
    state.scanError = String(err.message || err).replace(/^.*?Error: /, '');
  }
  state.scanning = false;
  emit('files');
  probeDurations();
}

let probing = false;
// Fill in durations for picked songs that have never been opened, from file metadata alone.
export async function probeDurations() {
  if (probing) return;
  probing = true;
  const queue = shownFiles().filter((f) => f.fileUrl && state.library.tracks[f.key]?.durationSec == null);
  let dirty = false;
  const worker = async () => {
    while (queue.length) {
      const f = queue.shift();
      const d = await probe(f.fileUrl);
      if (d == null) continue;
      const e = entry(f.key, true);
      e.durationSec = d;
      fingerprint(e, f);
      dirty = true;
    }
  };
  await Promise.all([worker(), worker()]);
  probing = false;
  if (dirty) saveLibrary();
}

function probe(url) {
  return new Promise((resolve) => {
    const a = new Audio();
    a.preload = 'metadata';
    const done = (v) => { a.removeAttribute('src'); a.load(); resolve(v); };
    a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? a.duration : null);
    a.onerror = () => done(null);
    a.src = url;
  });
}
