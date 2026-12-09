// Web Audio playback engine. A track is a set of Float32 channels (decoded here
// or read from the PCM cache) handed to the stretch worklet, which owns the read
// position (so loop wraps are exact) and slows playback without changing pitch.
// This side keeps a position estimate between the worklet's reports and exposes
// a small transport API.
import workletSource from './stretch-worklet.js?raw';
import { clamp } from './format.js';

const ctx = new AudioContext();
export const audioContext = ctx;

let node = null;
let source = null;              // { sampleRate, length, duration }; the samples live in the worklet
let playing = false;
let rate = 1;
let loop = null;                 // { start, end } seconds
let report = { pos: 0, at: 0 };  // last known source position and when we learned it
const handlers = { ended: [], state: [] };
const emitState = () => { for (const fn of handlers.state) fn(); };

const ready = (async () => {
  const url = URL.createObjectURL(new Blob([workletSource], { type: 'application/javascript' }));
  await ctx.audioWorklet.addModule(url);
  node = new AudioWorkletNode(ctx, 'woodshed-stretch', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
  node.connect(ctx.destination);
  node.port.onmessage = ({ data }) => {
    if (data.type === 'pos') {
      report = { pos: data.pos, at: ctx.currentTime };
    } else if (data.type === 'ended') {
      playing = false;
      report = { pos: source ? source.duration : 0, at: ctx.currentTime };
      emitState();
      for (const fn of handlers.ended) fn();
    }
  };
})().catch((err) => console.error('[engine] worklet failed to load', err));

const post = (msg, transfer) => { if (node) node.port.postMessage(msg, transfer || []); };
const sr = () => (source ? source.sampleRate : ctx.sampleRate);
const mark = (pos) => { report = { pos, at: ctx.currentTime }; };

export const engine = {
  get source() { return source; },
  get duration() { return source ? source.duration : 0; },
  get playing() { return playing; },
  get rate() { return rate; },

  get position() {
    if (!source) return 0;
    let p = report.pos;
    if (playing) {
      p += (ctx.currentTime - report.at) * rate;
      if (loop && p >= loop.end) p = loop.start + ((p - loop.start) % (loop.end - loop.start));
    }
    return clamp(p, 0, source.duration);
  },

  // Decode an encoded file (Uint8Array) into channels at the context's sample rate. Slow for
  // long MP3s (~40× realtime in Chromium), which is why decoded audio is cached on disk.
  async decode(bytes) {
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const buf = await ctx.decodeAudioData(ab);
    const channels = [];
    for (let i = 0; i < buf.numberOfChannels; i++) channels.push(buf.getChannelData(i));
    return { channels, sampleRate: buf.sampleRate, length: buf.length, duration: buf.duration };
  },

  // Make `next` the current track, stopped at 0. The channel buffers are *transferred* to the
  // worklet (detached here) so the PCM exists once; compute peaks / cache bytes before calling.
  async setSource(next) {
    await ready;
    playing = false;
    loop = null;
    source = { sampleRate: next.sampleRate, length: next.length, duration: next.duration };
    mark(0);
    post({ type: 'load', channels: next.channels, length: next.length }, next.channels.map((c) => c.buffer));
    emitState();
  },

  clear() {
    playing = false;
    source = null;
    loop = null;
    mark(0);
    emitState();
  },

  play() {
    if (!source || playing) return;
    if (ctx.state === 'suspended') ctx.resume();
    let p = this.position;
    if (p >= source.duration - 0.01) { p = loop ? loop.start : 0; post({ type: 'seek', pos: p * sr() }); }
    mark(p);
    playing = true;
    post({ type: 'play' });
    emitState();
  },

  pause() {
    if (!playing) return;
    mark(this.position);
    playing = false;
    post({ type: 'pause' });
    emitState();
  },

  seek(t) {
    if (!source) return;
    t = clamp(t, 0, source.duration);
    mark(t);
    post({ type: 'seek', pos: t * sr() });
  },

  // next: { start, end } seconds | null
  setLoop(next) {
    mark(this.position);
    loop = next && next.end > next.start ? { start: next.start, end: next.end } : null;
    post({ type: 'loop', loop: loop ? { start: Math.round(loop.start * sr()), end: Math.round(loop.end * sr()) } : null });
  },

  // Playback speed with pitch preserved. 1 = normal.
  setRate(r) {
    r = clamp(r, 0.25, 2);
    if (r === rate) return;
    mark(this.position);
    rate = r;
    post({ type: 'rate', rate: r });
    emitState();
  },

  on(evt, fn) { handlers[evt].push(fn); },
};
