'use strict';
const fsp = require('fs/promises');
const path = require('path');
const { pathToFileURL } = require('url');

// Recursively lists .mp3 files under root. Keys are forward-slash paths relative to root.
async function scan(root) {
  await fsp.access(root).catch(() => { throw new Error(`Library folder not found: ${root}`); });
  const out = [];
  async function walk(dir) {
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) { await walk(abs); continue; }
      if (!e.isFile() || !/\.mp3$/i.test(e.name)) continue;
      let st;
      try { st = await fsp.stat(abs); } catch { continue; }
      const key = path.relative(root, abs).split(path.sep).join('/');
      const folder = path.posix.dirname(key);
      out.push({
        key,
        name: e.name.replace(/\.mp3$/i, ''),
        folder: folder === '.' ? '' : folder,
        absPath: abs,
        fileUrl: pathToFileURL(abs).href,
        sizeBytes: st.size,
        mtimeMs: Math.round(st.mtimeMs),
      });
    }
  }
  await walk(root);
  out.sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true, sensitivity: 'base' }));
  return out;
}

module.exports = { scan };
