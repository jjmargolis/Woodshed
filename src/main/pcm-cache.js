'use strict';
// LRU cache of decoded audio (16-bit PCM per channel) under data/pcm/, so
// reopening a recently played track skips Chromium's slow MP3 decode.
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

class PcmCache {
  constructor(dir, maxBytes) {
    this.dir = dir;
    this.maxBytes = maxBytes;
    this.indexFile = path.join(dir, 'index.json');
    this.index = { entries: {} };
    try { this.index = JSON.parse(fs.readFileSync(this.indexFile, 'utf8')); } catch { /* fresh cache */ }
  }

  fileFor(key, c) {
    return path.join(this.dir, `${crypto.createHash('sha1').update(key).digest('hex')}.${c}.pcm`);
  }

  // Meta for a cached track whose on-disk fingerprint still matches, else null.
  meta(key, sizeBytes, mtimeMs) {
    const e = this.index.entries[key];
    if (!e || e.sizeBytes !== sizeBytes || e.mtimeMs !== mtimeMs) return null;
    e.lastUsed = Date.now();
    this.saveIndex();
    return { sampleRate: e.sampleRate, channels: e.channels, length: e.length };
  }

  async channel(key, c) {
    try { return await fsp.readFile(this.fileFor(key, c)); } catch { return null; }
  }

  // Called once per channel; the index entry is written when the last channel lands.
  async putChannel(key, meta, c, bytes) {
    await fsp.mkdir(this.dir, { recursive: true });
    await fsp.writeFile(this.fileFor(key, c), bytes);
    if (c === meta.channels - 1) {
      this.index.entries[key] = { ...meta, bytes: bytes.length * meta.channels, lastUsed: Date.now() };
      this.evict();
      this.saveIndex();
    }
  }

  totalBytes() {
    return Object.values(this.index.entries).reduce((n, e) => n + (e.bytes || 0), 0);
  }

  evict() {
    const byAge = Object.entries(this.index.entries).sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    while (this.totalBytes() > this.maxBytes && byAge.length > 1) {
      const [key, e] = byAge.shift();
      for (let c = 0; c < e.channels; c++) { try { fs.unlinkSync(this.fileFor(key, c)); } catch { /* gone */ } }
      delete this.index.entries[key];
    }
  }

  saveIndex() {
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this.indexFile, JSON.stringify(this.index, null, 2));
  }
}

module.exports = { PcmCache };
