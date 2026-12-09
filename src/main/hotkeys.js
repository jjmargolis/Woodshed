'use strict';
const { globalShortcut } = require('electron');

// Registers {action: accelerator} system-wide. Returns per-action status so the
// settings UI can show failures inline instead of failing silently.
function apply(bindings, onFire) {
  globalShortcut.unregisterAll();
  const results = {};
  const taken = new Map();
  for (const [action, accelerator] of Object.entries(bindings || {})) {
    if (!accelerator) { results[action] = { accelerator: '', ok: true, error: null }; continue; }
    if (taken.has(accelerator)) {
      results[action] = { accelerator, ok: false, error: 'Same key as another action' };
      continue;
    }
    taken.set(accelerator, action);
    let ok = false;
    let error = null;
    try {
      ok = globalShortcut.register(accelerator, () => onFire(action));
      if (!ok) error = 'Could not register: key is held by Windows or another app';
    } catch (err) {
      error = err.message;
    }
    results[action] = { accelerator, ok, error };
  }
  return results;
}

function suspend() { globalShortcut.unregisterAll(); }

module.exports = { apply, suspend };
