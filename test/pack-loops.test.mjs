import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packLoops } from '../src/ui-mobile/pack-loops.js';

const loop = (id, startSec, endSec) => ({ id, startSec, endSec });

test('loops that do not overlap share one row', () => {
  const { row, rows } = packLoops([loop('a', 0, 5), loop('b', 5, 9), loop('c', 20, 30)]);
  assert.equal(rows, 1);
  assert.deepEqual([...row.values()], [0, 0, 0]);
});

test('overlapping loops get separate rows, and a freed row is reused', () => {
  const { row, rows } = packLoops([loop('inner', 64, 74), loop('outer', 60, 82), loop('later', 75, 90), loop('far', 188, 199)]);
  assert.equal(rows, 2);
  assert.equal(row.get('outer'), 0);
  assert.equal(row.get('inner'), 1);
  assert.equal(row.get('later'), 1);
  assert.equal(row.get('far'), 0);
});

test('overlap deeper than maxRows shares the last row', () => {
  const { row, rows } = packLoops([loop('a', 0, 10), loop('b', 1, 10), loop('c', 2, 10)], 2);
  assert.equal(rows, 2);
  assert.equal(row.get('c'), 1);
});

test('no loops, no rows', () => {
  assert.equal(packLoops([]).rows, 0);
});
