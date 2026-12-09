'use strict';
// Runs the AudioWorklet processor in Node with stubbed globals and checks that
// slowing down stretches time without changing pitch, and that loops wrap exactly.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const SR = 44100;
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'stretch-worklet.js'), 'utf8');

function makeProcessor() {
  let Proc = null;
  class AudioWorkletProcessor { constructor() { this.port = { postMessage: () => {}, onmessage: null, sent: [] }; this.port.postMessage = (m) => this.port.sent.push(m); } }
  new Function('AudioWorkletProcessor', 'registerProcessor', 'sampleRate', src)(
    AudioWorkletProcessor, (_name, cls) => { Proc = cls; }, SR);
  return new Proc();
}

function sine(freq, seconds) {
  const out = new Float32Array(Math.round(SR * seconds));
  for (let i = 0; i < out.length; i++) out[i] = Math.sin((2 * Math.PI * freq * i) / SR);
  return out;
}

// Pull output until the processor stops or `maxSamples` have been produced.
function pull(p, maxSamples) {
  const chunks = [];
  let total = 0;
  while (p.playing && total < maxSamples) {
    const out = [new Float32Array(128), new Float32Array(128)];
    p.process([], [out]);
    chunks.push(out[0]);
    total += 128;
  }
  const all = new Float32Array(total);
  chunks.forEach((c, i) => all.set(c, i * 128));
  return all;
}

function zeroCrossings(buf) {
  let n = 0;
  for (let i = 1; i < buf.length; i++) if ((buf[i - 1] < 0) !== (buf[i] < 0)) n++;
  return n;
}

test('rate 1 copies samples exactly and wraps at the loop end', () => {
  const p = makeProcessor();
  const data = new Float32Array(1000);
  for (let i = 0; i < data.length; i++) data[i] = i / 1000;
  p.handle({ type: 'load', channels: [data], length: data.length });
  p.handle({ type: 'loop', loop: { start: 300, end: 500 } });
  p.handle({ type: 'seek', pos: 250 });
  p.handle({ type: 'play' });
  const out = pull(p, 512);
  assert.equal(out[0], data[250]);
  assert.equal(out[249], data[499]);
  assert.equal(out[250], data[300], 'wraps to loop start exactly at loop end');
  assert.equal(out[449], data[499]);
  assert.equal(out[450], data[300]);
});

test('rate 1 stops and reports ended at the end of the buffer', () => {
  const p = makeProcessor();
  p.handle({ type: 'load', channels: [new Float32Array(300)], length: 300 });
  p.handle({ type: 'play' });
  pull(p, 10000);
  assert.equal(p.playing, false);
  assert.ok(p.port.sent.some((m) => m.type === 'ended'));
});

test('rate 0.5 doubles the duration and keeps the pitch', () => {
  const p = makeProcessor();
  const tone = sine(440, 2);
  p.handle({ type: 'load', channels: [tone], length: tone.length });
  p.handle({ type: 'rate', rate: 0.5 });
  p.handle({ type: 'play' });
  const out = pull(p, SR * 6);
  const seconds = out.length / SR;
  assert.ok(seconds > 3.6 && seconds < 4.2, `expected ~4s of output, got ${seconds.toFixed(2)}s`);
  // Measure pitch in the steady middle second: 440 Hz → 880 zero crossings.
  const mid = out.subarray(SR, SR * 2);
  const zc = zeroCrossings(mid);
  assert.ok(Math.abs(zc - 880) < 30, `expected ~880 zero crossings, got ${zc}`);
  // Level should be preserved, not doubled or halved by the overlap-add.
  let peak = 0;
  for (const v of mid) peak = Math.max(peak, Math.abs(v));
  assert.ok(peak > 0.8 && peak < 1.2, `peak ${peak.toFixed(2)}`);
});

test('rate 0.75 loops without leaving the loop range', () => {
  const p = makeProcessor();
  const tone = sine(220, 3);
  p.handle({ type: 'load', channels: [tone], length: tone.length });
  p.handle({ type: 'loop', loop: { start: SR, end: SR * 2 } });
  p.handle({ type: 'rate', rate: 0.75 });
  p.handle({ type: 'seek', pos: SR });
  p.handle({ type: 'play' });
  pull(p, SR * 5);
  assert.equal(p.playing, true, 'a looping track never ends');
  const pos = p.sourcePos();
  assert.ok(pos >= SR - p.N && pos <= SR * 2 + p.N, `source position ${pos} stayed near the loop`);
});
