'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { JsonStore } = require('../src/platform/electron/store');

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'woodshed-store-')); }

test('creates the file from defaults when missing', () => {
  const dir = tmpDir();
  const store = new JsonStore({ file: path.join(dir, 'x.json'), defaults: { schemaVersion: 1, a: 1 } });
  assert.deepEqual(store.load(), { schemaVersion: 1, a: 1 });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'x.json'), 'utf8')), { schemaVersion: 1, a: 1 });
});

test('set() writes atomically after flush and leaves no tmp file', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'x.json');
  const store = new JsonStore({ file, defaults: { schemaVersion: 1 } });
  store.load();
  store.set({ schemaVersion: 1, hello: 'world' });
  store.flushSync();
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).hello, 'world');
  assert.ok(!fs.existsSync(`${file}.tmp`));
});

test('migrates older schema versions in order and persists the result', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'x.json');
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, items: [1, 2] }));
  const migrations = [];
  migrations[1] = (d) => { d.count = d.items.length; };
  migrations[2] = (d) => { d.items = d.items.map(String); };
  const store = new JsonStore({ file, defaults: { schemaVersion: 3 }, migrations });
  const data = store.load();
  assert.deepEqual(data, { schemaVersion: 3, items: ['1', '2'], count: 2 });
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).schemaVersion, 3);
});

test('refuses a file from a newer schema', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'x.json');
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: 9 }));
  const store = new JsonStore({ file, defaults: { schemaVersion: 1 } });
  assert.throws(() => store.load(), /schemaVersion 9/);
});

test('quarantines an unparseable file and starts from defaults', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'x.json');
  fs.writeFileSync(file, '{ not json');
  const store = new JsonStore({ file, defaults: { schemaVersion: 1, a: 1 } });
  assert.deepEqual(store.load(), { schemaVersion: 1, a: 1 });
  assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('x.json.corrupt-')));
});

test('fillDefaults adds missing top-level keys only', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'x.json');
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, a: 5 }));
  const store = new JsonStore({ file, defaults: { schemaVersion: 1, a: 1, b: 2 }, fillDefaults: true });
  assert.deepEqual(store.load(), { schemaVersion: 1, a: 5, b: 2 });
});

test('rotates backups and prunes to keepBackups', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'library.json');
  const backupDir = path.join(dir, 'backups');
  fs.mkdirSync(backupDir);
  // Three stale backups, old enough not to suppress a new one.
  const old = new Date(Date.now() - 24 * 3600 * 1000);
  for (const n of ['a', 'b', 'c']) {
    const p = path.join(backupDir, `library-2020-01-0${n.charCodeAt(0) - 96}T00-00-00.json`);
    fs.writeFileSync(p, '{}');
    fs.utimesSync(p, old, old);
  }
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, tracks: {} }));
  const store = new JsonStore({ file, defaults: { schemaVersion: 1, tracks: {} }, backupDir, keepBackups: 3 });
  store.load();
  store.set({ schemaVersion: 1, tracks: { x: 1 } });
  store.flushSync();
  const backups = fs.readdirSync(backupDir).sort();
  assert.equal(backups.length, 3);
  assert.ok(!backups.includes('library-2020-01-01T00-00-00.json'), 'oldest pruned');
  // A second flush within the interval does not add another backup.
  store.set({ schemaVersion: 1, tracks: { x: 2 } });
  store.flushSync();
  assert.equal(fs.readdirSync(backupDir).length, 3);
});
