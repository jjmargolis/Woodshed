'use strict';
// Defaults and forward migrations for the two data files. Bump schemaVersion
// and add migrations[oldVersion] whenever a field is added or changed.

const SETTINGS_DEFAULTS = {
  schemaVersion: 3,
  libraryRoot: 'C:\\Users\\jmarg\\Music\\Klezmer violin',
  hotkeysEnabled: true,
  hotkeys: {
    playPause: 'Space',
    prevTrack: 'Ctrl+Left',
    nextTrack: 'Ctrl+Right',
    'skipBack:1': 'Left',
    'skipForward:1': 'Right',
    'skipBack:5': 'Shift+Left',
    'skipForward:5': 'Shift+Right',
    toggleLoop: 'L',
    prevLoop: '[',
    nextLoop: ']',
    toggleFavorite: 'F',
    metronomeToggle: 'M',
    tapTempo: 'T',
    hotkeysToggle: 'Ctrl+Alt+H',
  },
  skipIncrementsSec: [1, 3, 5, 10, 15, 30],
  slowRates: [0.5, 0.6, 0.7, 0.75, 0.8, 0.9],
  pcmCacheMB: 1024,
  constrainSkipToLoop: false,
  lastTrackKey: null,
  metronome: { audibleByDefault: false, defaultBpm: 100, beatsPerBar: 4, syncToMap: false },
  windowBounds: { width: 1100, height: 750 },
};

const SETTINGS_MIGRATIONS = [];
// v1 → v2: metronome hotkeys, constrain-skip toggle, session restore, sync-to-map flag.
SETTINGS_MIGRATIONS[1] = (s) => {
  s.hotkeys = { metronomeToggle: 'M', tapTempo: 'T', ...(s.hotkeys || {}) };
  if (typeof s.constrainSkipToLoop !== 'boolean') s.constrainSkipToLoop = false;
  if (s.lastTrackKey === undefined) s.lastTrackKey = null;
  s.metronome = { ...SETTINGS_DEFAULTS.metronome, ...(s.metronome || {}) };
};
// v2 → v3: hold-to-scan replaced by pitch-preserving speed toggles; always-on hotkeys toggle.
SETTINGS_MIGRATIONS[2] = (s) => {
  if (!Array.isArray(s.slowRates)) s.slowRates = [...SETTINGS_DEFAULTS.slowRates];
  if (typeof s.pcmCacheMB !== 'number') s.pcmCacheMB = SETTINGS_DEFAULTS.pcmCacheMB;
  s.hotkeys = { hotkeysToggle: 'Ctrl+Alt+H', ...(s.hotkeys || {}) };
  for (const k of Object.keys(s.hotkeys)) if (/^scan(Forward|Back):/.test(k)) delete s.hotkeys[k];
};

const LIBRARY_DEFAULTS = { schemaVersion: 2, tracks: {} };

const LIBRARY_MIGRATIONS = [];
// v1 → v2: tempo markers get stable ids; durationSec is always present.
LIBRARY_MIGRATIONS[1] = (lib) => {
  for (const e of Object.values(lib.tracks || {})) {
    if (e.durationSec === undefined) e.durationSec = null;
    e.tempoMap = (e.tempoMap || []).map((m, i) => (m.id ? m : { id: `tm_v1_${i}`, ...m }));
  }
};

module.exports = { SETTINGS_DEFAULTS, SETTINGS_MIGRATIONS, LIBRARY_DEFAULTS, LIBRARY_MIGRATIONS };
