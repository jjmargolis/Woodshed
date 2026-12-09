// Single shared app state plus a minimal topic pub/sub. Views subscribe to
// topics and re-render themselves; mutations go through the helpers below so
// autosave happens in one place.
export const api = window.woodshed;

export const state = {
  settings: null,
  library: null,
  files: [],          // scan results: { key, name, folder, fileUrl, sizeBytes, mtimeMs }
  visibleKeys: [],    // library list order after filter/sort (next/prev follow this)
  currentKey: null,
  currentPeaks: null, // waveform shape (1200 peaks) for the current track
  loadError: null,    // message when the current track failed to load
  filter: { text: '', folder: '', favoritesOnly: false, withLoops: false },
  sort: 'name',
  hotkeyStatus: {},
  scanError: null,
  scanning: false,
  captureActive: false,
};

const listeners = new Map();
export function on(topics, fn) {
  for (const t of topics.split(' ')) {
    if (!listeners.has(t)) listeners.set(t, new Set());
    listeners.get(t).add(fn);
  }
}
export function emit(topic, payload) {
  const set = listeners.get(topic);
  if (set) for (const fn of set) fn(payload);
}

export function fileByKey(key) {
  return state.files.find((f) => f.key === key) || null;
}

export function entry(key, create = false) {
  let e = state.library.tracks[key];
  if (!e && create) {
    e = state.library.tracks[key] = {
      sizeBytes: null, mtimeMs: null, durationSec: null,
      favorite: false, lastPositionSec: 0, activeLoopId: null,
      loops: [], tempoMap: [], updatedAt: null,
    };
  }
  return e || null;
}

export function fingerprint(e, f) {
  e.sizeBytes = f.sizeBytes;
  e.mtimeMs = f.mtimeMs;
}

// True when the file on disk no longer matches the fingerprint stored with its entry.
export function isModified(key) {
  const e = state.library.tracks[key];
  const f = fileByKey(key);
  return !!(e && f && e.sizeBytes != null && (e.sizeBytes !== f.sizeBytes || e.mtimeMs !== f.mtimeMs));
}

// Mark an entry as edited: refresh fingerprint, stamp, autosave.
export function touch(key) {
  const e = entry(key, true);
  const f = fileByKey(key);
  if (f) fingerprint(e, f);
  e.updatedAt = new Date().toISOString();
  saveLibrary();
}

export function saveLibrary({ silent = false } = {}) {
  api.saveLibrary(state.library);
  if (!silent) emit('library');
}

export function saveSettings({ silent = false } = {}) {
  api.saveSettings(state.settings);
  if (!silent) emit('settings');
}

export function toggleFavorite(key) {
  if (!key) return;
  const e = entry(key, true);
  e.favorite = !e.favorite;
  touch(key);
}
