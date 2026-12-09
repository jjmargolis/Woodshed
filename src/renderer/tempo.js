// Tempo-map markers for the current track: { id, timeSec, bpm, label }.
import { state, entry, touch, emit } from './state.js';
import { player } from './player.js';
import { clamp, uid } from './format.js';

export const MIN_BPM = 30;
export const MAX_BPM = 300;

const round = (v) => Math.round(v * 1000) / 1000;
const clampBpm = (b) => clamp(Math.round(b) || 100, MIN_BPM, MAX_BPM);

export function sortedMarkers(e = player.entry) {
  return [...(e?.tempoMap || [])].sort((a, b) => a.timeSec - b.timeSec);
}

export function addMarker(timeSec, bpm, label = '') {
  const key = state.currentKey;
  if (!key) return null;
  const e = entry(key, true);
  const m = { id: uid('tm'), timeSec: round(clamp(timeSec, 0, player.duration || timeSec)), bpm: clampBpm(bpm), label };
  e.tempoMap.push(m);
  touch(key);
  emit('tempo');
  return m;
}

export function updateMarker(id, patch) {
  const m = player.entry?.tempoMap.find((x) => x.id === id);
  if (!m) return;
  if (patch.bpm != null) patch.bpm = clampBpm(patch.bpm);
  Object.assign(m, patch);
  touch(state.currentKey);
  emit('tempo');
}

// Live move during a drag; commitMarkers() on release.
export function moveMarker(id, timeSec) {
  const m = player.entry?.tempoMap.find((x) => x.id === id);
  if (!m) return;
  m.timeSec = round(clamp(timeSec, 0, player.duration || timeSec));
  emit('tempo');
}

export function commitMarkers() {
  if (state.currentKey) touch(state.currentKey);
}

export function deleteMarker(id) {
  const e = player.entry;
  if (!e) return;
  e.tempoMap = e.tempoMap.filter((x) => x.id !== id);
  touch(state.currentKey);
  emit('tempo');
}
