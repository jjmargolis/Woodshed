// Track loading, transport semantics (seek/skip/speed), loop activation and
// position autosave, on top of the Web Audio engine.
import { state, api, emit, entry, touch, fileByKey, saveLibrary, saveSettings, fingerprint } from './state.js';
import { engine } from './engine.js';
import { cachedPeaks, storePeaks, peaksOf } from './waveform.js';
import { loadCachedPcm, storePcm, encodePcm } from './pcm.js';
import { clamp } from './format.js';

const POSITION_SAVE_MS = 5000;
let lastPosSave = 0;
let loading = false;

export const player = {
  get time() { return engine.position; },
  get duration() { return engine.duration || this.entry?.durationSec || 0; },
  get playing() { return engine.playing; },
  get loading() { return loading; },
  get rate() { return engine.rate; },
  get entry() { return state.currentKey ? state.library.tracks[state.currentKey] || null : null; },
  get activeLoop() {
    const e = this.entry;
    if (!e?.activeLoopId) return null;
    return e.loops.find((l) => l.id === e.activeLoopId) || null;
  },

  async load(key, { autoplay = true } = {}) {
    const f = fileByKey(key);
    if (!f) return;
    if (state.currentKey) savePosition();
    state.currentKey = key;
    state.currentPeaks = null;
    state.settings.lastTrackKey = key;
    saveSettings({ silent: true });
    const e = entry(key, true);
    loading = true;
    emit('track');
    engine.clear();
    state.loadError = null;
    cachedPeaks(key).then((p) => { if (state.currentKey === key && !state.currentPeaks) state.currentPeaks = p; });
    let src = null;
    let fromCache = false;
    const t0 = performance.now();
    try {
      src = await loadCachedPcm(f);
      fromCache = !!src;
      if (!src) src = await engine.decode(await api.readFile(f.absPath));
    } catch (err) {
      console.error('[player] load failed', key, err);
      if (state.currentKey === key) state.loadError = err.message || String(err);
    }
    if (state.currentKey !== key) return; // superseded by a later load
    if (!src) { loading = false; emit('track'); return; }
    // Everything that needs the samples on this thread happens before setSource transfers them.
    const peaks = peaksOf(src);
    const encoded = fromCache ? null : encodePcm(src);
    await engine.setSource(src);
    if (state.currentKey !== key) return;
    loading = false;
    console.info(`[player] loaded ${key} (${src.duration.toFixed(1)}s) from ${fromCache ? 'pcm cache' : 'decoder'} in ${Math.round(performance.now() - t0)}ms`);
    if (encoded) storePcm(f, src, encoded).catch((err) => console.warn('[player] pcm cache write failed', err.message));
    state.currentPeaks = peaks;
    storePeaks(key, peaks);
    e.durationSec = engine.duration;
    if (e.sizeBytes == null) fingerprint(e, f);
    const startAt = e.lastPositionSec || 0;
    engine.seek(startAt > 0 && startAt < engine.duration - 1 ? startAt : 0);
    this.syncLoop();
    saveLibrary({ silent: true });
    emit('track');
    if (autoplay) this.play();
  },

  play() {
    if (!state.currentKey) {
      if (state.visibleKeys[0]) this.load(state.visibleKeys[0]);
      return;
    }
    engine.play();
  },
  pause() { engine.pause(); savePosition(); },
  toggle() { this.playing ? this.pause() : this.play(); },

  // manual: a deliberate user seek. Leaving the active loop that way turns it off.
  seek(t, { manual = false } = {}) {
    if (!state.currentKey) return;
    const d = this.duration;
    if (d) t = clamp(t, 0, d);
    const loop = this.activeLoop;
    if (manual && loop && (t < loop.startSec || t > loop.endSec)) this.setActiveLoop(null);
    engine.seek(t);
    emit('time');
  },

  // Skip releases the loop ("let me hear more context") unless constrain-to-loop is on.
  skip(deltaSec) {
    const loop = this.activeLoop;
    if (loop && state.settings.constrainSkipToLoop) return this.seek(clamp(this.time + deltaSec, loop.startSec, loop.endSec));
    if (loop) this.setActiveLoop(null);
    this.seek(this.time + deltaSec);
  },

  // Pitch-preserving playback speed. toggleRate returns to 1× when the active rate is pressed again.
  setRate(r) { engine.setRate(r); emit('rate'); },
  toggleRate(r) { this.setRate(this.rate === r ? 1 : r); },

  setActiveLoop(id) {
    const e = this.entry;
    if (!e) return;
    if (id && !e.loops.some((l) => l.id === id)) id = null;
    e.activeLoopId = id;
    const loop = this.activeLoop;
    if (loop && (this.time < loop.startSec || this.time > loop.endSec)) engine.seek(loop.startSec);
    this.syncLoop();
    touch(state.currentKey);
    emit('loop');
  },

  // Push the active loop's current bounds into the engine (after activation or a resize).
  syncLoop() {
    const l = this.activeLoop;
    engine.setLoop(l ? { start: l.startSec, end: l.endSec } : null);
    if (l && this.time > l.endSec) engine.seek(l.startSec);
  },

  // Off if on; otherwise the loop under the playhead, else the nearest one.
  toggleLoop() {
    const e = this.entry;
    if (!e || !e.loops.length) return;
    if (e.activeLoopId) return this.setActiveLoop(null);
    const t = this.time;
    const containing = e.loops.find((l) => t >= l.startSec && t <= l.endSec);
    const nearest = [...e.loops].sort((a, b) => Math.abs(a.startSec - t) - Math.abs(b.startSec - t))[0];
    this.setActiveLoop((containing || nearest).id);
  },

  cycleLoop(dir) {
    const e = this.entry;
    if (!e || !e.loops.length) return;
    const sorted = [...e.loops].sort((a, b) => a.startSec - b.startSec);
    const i = sorted.findIndex((l) => l.id === e.activeLoopId);
    const next = i < 0
      ? (dir > 0 ? sorted[0] : sorted[sorted.length - 1])
      : sorted[(i + dir + sorted.length) % sorted.length];
    this.setActiveLoop(next.id);
  },

  // Next/previous track, following the library list's current order.
  step(dir) {
    const keys = state.visibleKeys.length ? state.visibleKeys : state.files.map((f) => f.key);
    if (!keys.length) return;
    const i = keys.indexOf(state.currentKey);
    const next = i < 0 ? keys[0] : keys[(i + dir + keys.length) % keys.length];
    this.load(next, { autoplay: this.playing || i < 0 });
  },
};

function savePosition() {
  const e = player.entry;
  if (!e || loading) return;
  e.lastPositionSec = Math.round(engine.position * 10) / 10;
  lastPosSave = performance.now();
  saveLibrary({ silent: true });
}

function tick() {
  if (engine.playing && performance.now() - lastPosSave > POSITION_SAVE_MS) savePosition();
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

engine.on('state', () => emit('playstate'));
engine.on('ended', () => {
  const e = player.entry;
  if (e) { e.lastPositionSec = 0; saveLibrary({ silent: true }); }
  player.step(1);
});
