'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { scan } = require('../src/platform/electron/library');

test('scan finds mp3s recursively with relative forward-slash keys', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'woodshed-lib-'));
  fs.mkdirSync(path.join(root, 'Etudes', 'Slow'), { recursive: true });
  fs.writeFileSync(path.join(root, 'top.mp3'), 'x');
  fs.writeFileSync(path.join(root, 'Etudes', 'b.MP3'), 'xx');
  fs.writeFileSync(path.join(root, 'Etudes', 'Slow', 'a.mp3'), 'xxx');
  fs.writeFileSync(path.join(root, 'Etudes', 'notes.txt'), 'ignored');

  const files = await scan(root);
  assert.deepEqual(files.map((f) => f.key), ['Etudes/b.MP3', 'Etudes/Slow/a.mp3', 'top.mp3']);
  const b = files[0];
  assert.equal(b.name, 'b');
  assert.equal(b.folder, 'Etudes');
  assert.equal(b.sizeBytes, 2);
  assert.ok(b.fileUrl.startsWith('file:///'));
  assert.equal(files[2].folder, '');
});

test('scan rejects a missing root with a readable message', async () => {
  await assert.rejects(scan(path.join(os.tmpdir(), 'definitely-missing-woodshed')), /Library folder not found/);
});
