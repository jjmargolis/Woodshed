// Metronome: Web Audio lookahead scheduler for the click, beat events for the
// pendulum/dots, tap tempo, sync to the track's tempo map, and scaling by the
// player's speed so a slowed-down track keeps a matching beat.
import { audioContext as ctx } from './engine.js';
import { state, emit, on, saveSettings } from './state.js';
import { player } from './player.js';
import { bpmAt, tapTempoBpm } from './audio-math.js';
import { MIN_BPM, MAX_BPM } from './tempo.js';
import { clamp } from './format.js';

const LOOKAHEAD_S = 0.1;
const TICK_MS = 25;

let running = false;
let timer = null;
let nextBeat = 0;
let beatIndex = 0;
let currentBeat = 0;
let taps = [];
let mapBpm = null; // BPM imposed by the tempo map while syncing, else null

const cfg = () => state.settings.metronome;

function click(t, accent) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.value = accent ? 1760 : 1320;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(accent ? 0.6 : 0.35, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
  osc.connect(g).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.08);
}

function schedule() {
  const spb = 60 / metronome.bpm;
  while (nextBeat < ctx.currentTime + LOOKAHEAD_S) {
    const idx = beatIndex;
    const t = nextBeat;
    const beat = idx % metronome.beatsPerBar;
    if (!metronome.muted) click(t, beat === 0);
    setTimeout(() => {
      if (!running) return;
      currentBeat = beat;
      emit('beat', beat);
    }, Math.max(0, (t - ctx.currentTime) * 1000));
    nextBeat += spb;
    beatIndex += 1;
  }
}

// Restart the beat grid from "now" (after a tempo change) so click and pendulum stay in phase.
function rephase() {
  if (!running) return;
  beatIndex = 0;
  nextBeat = ctx.currentTime + 0.05;
  schedule();
}

export const metronome = {
  // Written tempo: from the tempo map when syncing, else the manual setting.
  get baseBpm() { return mapBpm ?? cfg().defaultBpm; },
  // Effective tempo: written tempo scaled by playback speed.
  get bpm() { return this.baseBpm * player.rate; },
  get fromMap() { return mapBpm != null; },
  get beatsPerBar() { return cfg().beatsPerBar; },
  get muted() { return !cfg().audibleByDefault; },
  get syncToMap() { return !!cfg().syncToMap; },
  get running() { return running; },
  get beat() { return currentBeat; },

  start() {
    if (running) return;
    if (ctx.state === 'suspended') ctx.resume();
    running = true;
    currentBeat = 0;
    timer = setInterval(schedule, TICK_MS);
    rephase();
    emit('metronome');
  },
  stop() {
    if (!running) return;
    running = false;
    clearInterval(timer);
    timer = null;
    emit('metronome');
  },
  toggle() { running ? this.stop() : this.start(); },

  setBpm(v) {
    v = clamp(Math.round(v) || cfg().defaultBpm, MIN_BPM, MAX_BPM);
    cfg().defaultBpm = v;
    saveSettings({ silent: true });
    rephase();
    emit('tempo');
  },
  setBeatsPerBar(n) {
    cfg().beatsPerBar = clamp(Math.round(n) || 4, 1, 12);
    saveSettings({ silent: true });
    rephase();
    emit('metronome');
  },
  setMuted(m) {
    cfg().audibleByDefault = !m;
    saveSettings({ silent: true });
    emit('metronome');
  },
  setSyncToMap(on) {
    cfg().syncToMap = !!on;
    saveSettings({ silent: true });
    syncFromMap();
    emit('metronome');
  },

  tap() {
    const now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
    taps.push(now);
    taps = taps.slice(-5);
    const bpm = tapTempoBpm(taps);
    if (bpm) this.setBpm(bpm);
    else rephase();
    emit('tap');
  },
};

function syncFromMap() {
  const next = metronome.syncToMap && player.entry ? bpmAt(player.entry.tempoMap, player.time) : null;
  if (next === mapBpm) return;
  mapBpm = next;
  rephase();
  emit('tempo');
}
setInterval(syncFromMap, 100);
on('rate', () => { rephase(); emit('tempo'); });
