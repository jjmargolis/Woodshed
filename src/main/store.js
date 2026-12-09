'use strict';
// Versioned JSON store: atomic writes (tmp + rename), debounced autosave,
// forward-only migrations, optional rotated backups.
const fs = require('fs');
const path = require('path');

// At most one backup per interval, so a burst of edits can't churn through all the slots.
const BACKUP_MIN_INTERVAL_MS = 10 * 60 * 1000;

class JsonStore {
  constructor({ file, defaults, migrations = [], debounceMs = 500, backupDir = null, keepBackups = 5, fillDefaults = false }) {
    Object.assign(this, { file, defaults, migrations, debounceMs, backupDir, keepBackups, fillDefaults });
    this.data = null;
    this.dirty = false;
    this.timer = null;
  }

  load() {
    let data = null;
    if (fs.existsSync(this.file)) {
      try {
        data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      } catch (err) {
        const quarantined = `${this.file}.corrupt-${stamp()}`;
        fs.renameSync(this.file, quarantined);
        console.error(`[store] ${path.basename(this.file)} unreadable (${err.message}); moved to ${quarantined}`);
      }
    }
    if (!data) {
      data = clone(this.defaults);
      this.dirty = true;
    } else {
      this.dirty = this.migrate(data);
      if (this.fillDefaults) {
        for (const [k, v] of Object.entries(this.defaults)) {
          if (!(k in data)) { data[k] = clone(v); this.dirty = true; }
        }
      }
    }
    this.data = data;
    if (this.dirty) this.flushSync();
    return this.data;
  }

  // Applies migrations[v] for each version v below the current one. Returns true if anything changed.
  migrate(data) {
    const target = this.defaults.schemaVersion;
    let changed = false;
    if (typeof data.schemaVersion !== 'number') { data.schemaVersion = 1; changed = true; }
    if (data.schemaVersion > target) {
      throw new Error(`${path.basename(this.file)} has schemaVersion ${data.schemaVersion}; this build only knows up to ${target}`);
    }
    while (data.schemaVersion < target) {
      const step = this.migrations[data.schemaVersion];
      if (!step) throw new Error(`no migration from schemaVersion ${data.schemaVersion} in ${path.basename(this.file)}`);
      step(data);
      data.schemaVersion += 1;
      changed = true;
    }
    return changed;
  }

  get() { return this.data; }

  set(data) {
    this.data = data;
    this.dirty = true;
    this.schedule();
  }

  update(fn) {
    fn(this.data);
    this.dirty = true;
    this.schedule();
  }

  schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flushSync(), this.debounceMs);
  }

  flushSync() {
    clearTimeout(this.timer);
    this.timer = null;
    if (!this.dirty) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    this.backup();
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
    this.dirty = false;
  }

  backup() {
    if (!this.backupDir || !fs.existsSync(this.file)) return;
    fs.mkdirSync(this.backupDir, { recursive: true });
    const base = path.basename(this.file, '.json');
    const existing = fs.readdirSync(this.backupDir)
      .filter((f) => f.startsWith(`${base}-`) && f.endsWith('.json'))
      .sort();
    if (existing.length) {
      const newest = fs.statSync(path.join(this.backupDir, existing[existing.length - 1])).mtimeMs;
      if (Date.now() - newest < BACKUP_MIN_INTERVAL_MS) return;
    }
    fs.copyFileSync(this.file, path.join(this.backupDir, `${base}-${stamp()}.json`));
    const excess = existing.length + 1 - this.keepBackups;
    for (const f of existing.slice(0, Math.max(0, excess))) fs.unlinkSync(path.join(this.backupDir, f));
  }
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}
function clone(v) { return JSON.parse(JSON.stringify(v)); }

module.exports = { JsonStore, BACKUP_MIN_INTERVAL_MS };
