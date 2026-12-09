import test from 'node:test';
import assert from 'node:assert/strict';
import { bpmAt, computePeaks, tapTempoBpm, encodePeaks, decodePeaks, resamplePeaks } from '../src/renderer/audio-math.js';

test('peaks survive an encode/decode round trip within 8-bit precision', () => {
  const p = new Float32Array([0, 0.25, 0.5, 1, 1.7]);
  const back = decodePeaks(encodePeaks(p));
  assert.equal(back.length, 5);
  [0, 0.25, 0.5, 1, 1].forEach((v, i) => assert.ok(Math.abs(back[i] - v) < 1 / 255));
});

test('resamplePeaks max-pools down and holds up', () => {
  assert.deepEqual([...resamplePeaks(new Float32Array([0.1, 0.9, 0.2, 0.3]), 2)].map((v) => Math.round(v * 10) / 10), [0.9, 0.3]);
  assert.deepEqual([...resamplePeaks(new Float32Array([0.5, 0.7]), 4)].map((v) => Math.round(v * 10) / 10), [0.5, 0.5, 0.7, 0.7]);
});

test('bpmAt picks the latest marker at or before t', () => {
  const map = [{ timeSec: 58, bpm: 132 }, { timeSec: 0, bpm: 96 }, { timeSec: 120, bpm: 80 }];
  assert.equal(bpmAt(map, 0), 96);
  assert.equal(bpmAt(map, 57.9), 96);
  assert.equal(bpmAt(map, 58), 132);
  assert.equal(bpmAt(map, 500), 80);
  assert.equal(bpmAt([{ timeSec: 10, bpm: 100 }], 5), null);
  assert.equal(bpmAt([], 5), null);
});

test('computePeaks takes the max |sample| per column across channels', () => {
  const l = new Float32Array([0.1, -0.9, 0.2, 0.2, 0.0, 0.0, 0.3, -0.3]);
  const r = new Float32Array([0.0, 0.0, 0.5, 0.0, 0.0, 0.0, 0.0, 0.0]);
  const p = computePeaks([l, r], 8, 4);
  assert.deepEqual([...p].map((v) => Math.round(v * 10) / 10), [0.9, 0.5, 0, 0.3]);
  assert.equal(computePeaks([new Float32Array(3)], 3, 10).length, 10);
});

test('tapTempoBpm averages recent taps and forgets after a long gap', () => {
  assert.equal(tapTempoBpm([0]), null);
  assert.equal(tapTempoBpm([0, 500]), 120);
  assert.equal(tapTempoBpm([0, 500, 1000, 1500, 2000]), 120);
  // Six taps: only the last five count → intervals 1000,500,500,500 → 625ms.
  assert.equal(tapTempoBpm([0, 1000, 2000, 2500, 3000, 3500]), 96);
  // A 3s pause resets the rolling window.
  assert.equal(tapTempoBpm([0, 500, 1000, 4000, 4750]), 80);
  assert.equal(tapTempoBpm([0, 500, 1000, 4000]), null);
});
