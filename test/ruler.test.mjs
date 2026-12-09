import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rulerScale, CELL_SEC } from '../src/ui-mobile/ruler.js';

test('every cell size divides the next, so the levels nest', () => {
  for (let i = 1; i < CELL_SEC.length; i++) assert.equal(CELL_SEC[i] % CELL_SEC[i - 1], 0);
});

test('one-second cells stand alone once a second is 12 px wide', () => {
  assert.deepEqual(rulerScale(12), { fine: 1, coarse: null, mix: 1, tick: null, label: 15 });
  assert.equal(rulerScale(27).fine, 1);   // a 14 s loop framed on a 380 px lane
  assert.equal(rulerScale(27).coarse, null);
});

test('zooming out fades each level into the next', () => {
  const half = rulerScale(9);             // 1 s cells half way out
  assert.deepEqual([half.fine, half.coarse, half.mix], [1, 5, 0.5]);
  const gone = rulerScale(6);             // 1 s cells just vanished into 5 s
  assert.deepEqual([gone.fine, gone.coarse, gone.mix], [1, 5, 0]);
  assert.equal(rulerScale(1.78).fine, 5); // a 3.5 minute tune end to end
  assert.equal(rulerScale(1.78).coarse, 15);
  assert.equal(rulerScale(0.9).fine, 15); // 7 minutes end to end
  assert.equal(rulerScale(0.15).fine, 60);
});

test('mix is continuous across a level change', () => {
  const before = rulerScale(1.2001), after = rulerScale(1.1999); // 5 s cells cross 6 px
  assert.equal(before.fine, 5);
  assert.ok(before.mix < 0.001);          // 5 s all but gone, 15 s all but full
  assert.equal(after.fine, 15);           // now 15 s is the fine level, already full
  assert.equal(after.mix, 1);
});

test('zoomed in, one-second cells gain half then tenth ticks', () => {
  assert.equal(rulerScale(27).tick, null);
  assert.equal(rulerScale(60).tick, 0.5);
  assert.equal(rulerScale(190).tick, 0.1);
  assert.equal(rulerScale(1.8).tick, null);
});

test('labels land on cell boundaries and keep their distance', () => {
  for (const pps of [0.2, 0.9, 1.8, 8, 27, 60, 190]) {
    const { fine, coarse, label } = rulerScale(pps);
    assert.equal(label % (coarse ?? fine), 0);
    assert.ok(label * pps >= 64, `labels ${label * pps}px apart at ${pps}px/s`);
  }
});
