'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PcmCache } = require('../src/platform/electron/pcm-cache');

const meta = (channels) => ({ sampleRate: 48000, channels, length: 4, sizeBytes: 10, mtimeMs: 5 });

test('round-trips channels and validates the file fingerprint', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'woodshed-pcm-'));
  const cache = new PcmCache(dir, 1024 * 1024);
  const m = meta(2);
  await cache.putChannel('a.mp3', m, 0, Buffer.from([1, 0, 2, 0, 3, 0, 4, 0]));
  assert.equal(cache.meta('a.mp3', 10, 5), null, 'not indexed until the last channel is written');
  await cache.putChannel('a.mp3', m, 1, Buffer.from([9, 0, 9, 0, 9, 0, 9, 0]));
  assert.deepEqual(cache.meta('a.mp3', 10, 5), { sampleRate: 48000, channels: 2, length: 4 });
  assert.equal(cache.meta('a.mp3', 11, 5), null, 'changed size invalidates');
  assert.equal((await cache.channel('a.mp3', 1))[0], 9);
  // A fresh instance reads the index back from disk.
  assert.ok(new PcmCache(dir, 1024 * 1024).meta('a.mp3', 10, 5));
});

test('evicts least recently used entries past the byte cap, keeping the newest', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'woodshed-pcm-'));
  const cache = new PcmCache(dir, 20);
  const m = meta(1);
  const eight = Buffer.alloc(8);
  await cache.putChannel('one', m, 0, eight);
  await new Promise((r) => setTimeout(r, 5));
  await cache.putChannel('two', m, 0, eight);
  await new Promise((r) => setTimeout(r, 5));
  await cache.putChannel('three', m, 0, eight); // 24 bytes > 20: evict "one"
  assert.equal(cache.meta('one', 10, 5), null);
  assert.ok(cache.meta('two', 10, 5));
  assert.ok(cache.meta('three', 10, 5));
  assert.equal(fs.readdirSync(dir).filter((f) => f.endsWith('.pcm')).length, 2);
});
