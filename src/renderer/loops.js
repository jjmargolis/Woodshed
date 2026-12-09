// Loop CRUD for the current track. Bounds are clamped to the track and to a
// minimum length so a mis-drag can't produce an unusable stutter loop.
import { state, entry, touch, emit } from './state.js';
import { player } from './player.js';
import { clamp, uid, fmtHMS } from './format.js';

export const MIN_LOOP_SEC = 0.2;
// Terracotta family, varied per saved loop. The tempo map uses slate so the two never read alike.
export const LOOP_COLORS = ['#B15C36', '#C9803F', '#8B3E2F', '#D9A066', '#A0522D', '#7A4B2A', '#C46A4A', '#9C6B3C'];

function round(v) { return Math.round(v * 1000) / 1000; }

export function createLoop(startSec, endSec, name) {
  const key = state.currentKey;
  if (!key) return null;
  const d = player.duration || Infinity;
  const a = clamp(Math.min(startSec, endSec), 0, d);
  const b = clamp(Math.max(startSec, endSec), 0, d);
  if (b - a < MIN_LOOP_SEC) return null;
  const e = entry(key, true);
  const loop = {
    id: uid('loop'),
    name: name || `loop ${e.loops.length + 1}`,
    startSec: round(a),
    endSec: round(b),
    color: LOOP_COLORS[e.loops.length % LOOP_COLORS.length],
  };
  e.loops.push(loop);
  touch(key);
  player.setActiveLoop(loop.id);
  return loop;
}

// +N: playhead → playhead+N.  −N: playhead−N → playhead.
export function quickLoop(deltaSec) {
  const t = player.time;
  const [a, b] = deltaSec > 0 ? [t, t + deltaSec] : [t + deltaSec, t];
  return createLoop(a, b, `quick loop ${fmtHMS(Math.max(0, a))}`);
}

// Live-updates one edge during a drag (no autosave; call commitLoop on release).
export function setLoopBounds(id, { startSec, endSec }) {
  const loop = player.entry?.loops.find((l) => l.id === id);
  if (!loop) return;
  const d = player.duration || Infinity;
  if (startSec != null) loop.startSec = round(clamp(Math.min(startSec, loop.endSec - MIN_LOOP_SEC), 0, d));
  if (endSec != null) loop.endSec = round(clamp(Math.max(endSec, loop.startSec + MIN_LOOP_SEC), 0, d));
  if (loop.id === player.entry.activeLoopId) player.syncLoop();
  emit('loop');
}

export function commitLoop() {
  if (state.currentKey) touch(state.currentKey);
}

export function updateLoop(id, patch) {
  const loop = player.entry?.loops.find((l) => l.id === id);
  if (!loop) return;
  Object.assign(loop, patch);
  touch(state.currentKey);
  emit('loop');
}

export function deleteLoop(id) {
  const e = player.entry;
  if (!e) return;
  e.loops = e.loops.filter((l) => l.id !== id);
  if (e.activeLoopId === id) { e.activeLoopId = null; player.syncLoop(); }
  touch(state.currentKey);
  emit('loop');
}
