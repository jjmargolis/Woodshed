import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rulerScale } from '../src/ui-mobile/ruler.js';

test('cells are one second whenever a second is wide enough', () => {
  assert.equal(rulerScale(8).cell, 1);
  assert.equal(rulerScale(27).cell, 1);   // a 14 s loop framed on a 380 px lane
  assert.equal(rulerScale(190).cell, 1);  // the tightest zoom, 2 s across
});

test('zoomed out, cells widen to the next size that fits', () => {
  assert.equal(rulerScale(1.8).cell, 5);   // 3.5 minutes across
  assert.equal(rulerScale(0.9).cell, 10);  // 7 minutes across
  assert.equal(rulerScale(0.2).cell, 60);
});

test('zoomed in, one-second cells gain half then tenth ticks', () => {
  assert.equal(rulerScale(27).tick, null);
  assert.equal(rulerScale(60).tick, 0.5);
  assert.equal(rulerScale(190).tick, 0.1);
  assert.equal(rulerScale(1.8).tick, null);
});

test('labels land on cell boundaries and keep their distance', () => {
  for (const pps of [0.2, 0.9, 1.8, 8, 27, 60, 190]) {
    const { cell, label } = rulerScale(pps);
    assert.equal(label % cell, 0, `label ${label} on cell ${cell}`);
    assert.ok(label * pps >= 64, `labels ${label * pps}px apart at ${pps}px/s`);
  }
});
