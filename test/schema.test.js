'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { JsonStore } = require('../src/platform/electron/store');
const schema = require('../src/platform/electron/schema');

function loadWith(defaults, migrations, contents, fillDefaults = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'woodshed-schema-'));
  const file = path.join(dir, 'x.json');
  fs.writeFileSync(file, JSON.stringify(contents));
  return new JsonStore({ file, defaults, migrations, fillDefaults }).load();
}

test('library v1 → current: tempo markers get ids, durationSec present', () => {
  const v1 = { schemaVersion: 1, tracks: { 'a.mp3': { favorite: true, loops: [], tempoMap: [{ timeSec: 0, bpm: 96 }] } } };
  const lib = loadWith(schema.LIBRARY_DEFAULTS, schema.LIBRARY_MIGRATIONS, v1);
  assert.equal(lib.schemaVersion, schema.LIBRARY_DEFAULTS.schemaVersion);
  const t = lib.tracks['a.mp3'];
  assert.equal(t.favorite, true);
  assert.equal(t.durationSec, null);
  assert.ok(t.tempoMap[0].id);
  assert.equal(t.tempoMap[0].bpm, 96);
});

test('settings v1 → current: new keys added, existing bindings kept', () => {
  const v1 = { schemaVersion: 1, libraryRoot: 'X:\\m', hotkeys: { playPause: 'F9' }, metronome: { defaultBpm: 88 } };
  const s = loadWith(schema.SETTINGS_DEFAULTS, schema.SETTINGS_MIGRATIONS, v1, true);
  assert.equal(s.schemaVersion, schema.SETTINGS_DEFAULTS.schemaVersion);
  assert.equal(s.libraryRoot, 'X:\\m');
  assert.equal(s.hotkeys.playPause, 'F9');
  assert.equal(s.hotkeys.metronomeToggle, 'M');
  assert.equal(s.constrainSkipToLoop, false);
  assert.equal(s.lastTrackKey, null);
  assert.equal(s.metronome.defaultBpm, 88);
  assert.equal(s.metronome.syncToMap, false);
  assert.deepEqual(s.skipIncrementsSec, schema.SETTINGS_DEFAULTS.skipIncrementsSec);
  assert.deepEqual(s.slowRates, schema.SETTINGS_DEFAULTS.slowRates);
  assert.equal(s.hotkeys.hotkeysToggle, 'Ctrl+Alt+H');
});

test('settings v2 → v3 drops scan bindings and adds speeds', () => {
  const v2 = { schemaVersion: 2, hotkeys: { 'scanBack:5': 'F5', toggleLoop: 'L' }, metronome: {} };
  const s = loadWith(schema.SETTINGS_DEFAULTS, schema.SETTINGS_MIGRATIONS, v2, true);
  assert.equal(s.schemaVersion, 3);
  assert.equal(s.hotkeys['scanBack:5'], undefined);
  assert.equal(s.hotkeys.toggleLoop, 'L');
  assert.ok(s.slowRates.length > 0);
});
