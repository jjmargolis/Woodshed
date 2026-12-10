# Woodshed

This is my personal application for practicing music. I am learning by ear, and this app allows
me to zoom in on each part and practice as I need to.

<img src="docs/mobile-mvp/10-library-412.png" width="260" alt="Library: the songs picked for practice"> <img src="docs/mobile-mvp/60-player.png" width="260" alt="Player: waveform, time ruler, skip, loop and speed controls">

## What it does

- Plays the recordings in a music folder on the phone, and shows only the songs picked for
  practice.
- Slows a tune to 0.9×, 0.8×, 0.7× or 0.6× at the same pitch.
- Loops a passage: set A and B, or take the last 5, 10 or 20 seconds. Loops are named and
  saved per song, and the wrap is sample-exact at any speed.
- Zooms the timeline in on a passage so either edge of a loop can be placed finely.
- Remembers each song's position, loops and active loop, and restores them on return.
- Keeps playing with the screen locked, with play, pause and loop on the lock screen.

## Two builds

**Android** is the build in use: a Capacitor app around the shared Web Audio engine, written
for and tested on one phone, a Galaxy S24 Ultra. [ANDROID.md](ANDROID.md) has the design, the
decisions and the list of what is still unverified.

**Windows desktop** (Electron) came first and is frozen at tag `pc-baseline`. It adds a
metronome, a tempo map and system-wide hotkeys. [PLAN.md](PLAN.md) is its roadmap and
[SPEC.md](SPEC.md) is the engineering specification that both builds share: architecture, data
model, engine contract, invariants.

## Build the Android app

Each push to the `android` branch runs the "Build Android debug APK" workflow, which attaches a
sideloadable `.apk` to its run. To build locally you need Node 24, JDK 21 and the Android SDK:

```bash
npm install
npm run build:android
cd android && ./gradlew assembleDebug
```

`npm run build:mobile` builds the phone UI alone for a desktop browser, over a small
synthesized library, which is how the layout is worked on without a phone.

The rest of this README describes the desktop build.

## Desktop status

Phases 1 and 2 are implemented: library browser, transport with skip / speed / quick-loop
ladders, waveform timeline with named saved loops and a tempo-map lane, metronome with
pendulum, favorites, global rebindable hotkeys, session restore, waveform cache, and versioned
autosaving persistence. Playlists/queue (the last Phase 2 item) and everything from Phase 3 on
are not started.

## Run the desktop app

Requires Node 20+ and npm. From the repo root:

```bash
npm install
npm start
```

`npm start` builds the renderer with Vite and launches Electron. During development run
`npm run watch` in one terminal and `npm run electron` in another, then reload the window
(Ctrl+R) after edits to UI or core code. Changes to `src/platform/electron/` need an app restart.

```bash
npm run shortcut
```

creates a Desktop shortcut that launches the built app directly. It does not rebuild, so run
`npm run build` (or `npm start` once) after changing code.

```bash
npm test
```

Tests cover the persistence store, schema migrations, the library scanner, the time-stretch
worklet (duration, pitch, exact loop wraps), tempo/waveform math, and key-to-accelerator
conversion.

## Layout

```
src/core/              shared by desktop and Android; knows no platform
  engine.js            Web Audio playback: decode, position tracking, transport messages
  stretch-worklet.js   AudioWorklet: WSOLA time-stretch, exact loop wraps, direct copy at 1×
  player.js            transport semantics: load/seek/skip/speed, loop activation, position autosave
  loops.js             loop create/resize/rename/delete
  state.js             app state, events, the window.woodshed handle
  tempo.js             tempo-map markers
  metronome.js         click scheduler, tap tempo, sync to tempo map, speed scaling
  waveform.js          waveform cache + background precompute
  pcm.js               decoded-audio cache client
  audio-math.js        pure helpers: bpmAt, peaks, tap tempo
src/platform/electron/ Electron main process and preload: window.woodshed on the desktop
  main.js              window, IPC handlers, store wiring
  preload.js           contextBridge API exposed to the UI as window.woodshed
  schema.js            defaults + migrations for settings.json and library.json
  store.js             versioned JSON store: atomic write, debounced autosave, migrations, backups
  library.js           recursive .mp3 scan
  hotkeys.js           globalShortcut registration with per-binding status
src/platform/android/  window.woodshed on Android, over the Capacitor plugin (ANDROID.md)
src/ui-desktop/        desktop UI (built by Vite into dist/desktop)
  timeline.js          canvas: waveform seek bar, loop lane, tempo lane, marker editor
  *-view.js, transport.js, loop-manager.js, tempo-manager.js   DOM views
  accelerator.js       KeyboardEvent → Electron accelerator string
src/ui-mobile/         phone UI (ANDROID.md §4)
android/               Capacitor Android project
scripts/               make-shortcut.ps1
data/                  runtime data, gitignored (see below)
test/                  node:test suites
```

## Data files

Everything lives in `data/` next to the code so it can be inspected and edited by hand.

- `data/settings.json`: library folder, hotkey bindings, skip increments, practice speeds,
  metronome defaults, constrain-skip toggle, last opened track, window bounds.
- `data/library.json`: one entry per track keyed by path relative to the library folder:
  favorite, last position, saved loops, active loop, tempo markers, duration, and a size/mtime
  fingerprint. If a file changes on disk after loops were saved, the UI marks it "changed".
- `data/waveforms.json`: 1200 quantised peaks per track, filled on first open and by a slow
  background pass over the library. Safe to delete; it is rebuilt.
- `data/pcm/`: decoded audio (16-bit per channel) for recently opened tracks, capped at
  `pcmCacheMB` (default 1024) with least-recently-used eviction. Reopening a cached track takes
  about a second instead of a full decode. Safe to delete.
- `data/backups/`: the last 5 copies of `library.json`, taken at most once every 10 minutes
  before a write.

The files carry a `schemaVersion`; `schema.js` holds the migrations that upgrade older files
in place on load. Writes go to a `.tmp` file and are renamed into place. An unreadable file is
moved aside as `*.corrupt-<timestamp>` and defaults are used.

## Using the desktop app

- Click a track to play it. Next/previous follow the list's current filter and sort. Search
  matches every word you type against name and folder; the star and loop buttons filter to
  favorites or to tracks with saved loops.
- Each rung of the skip ladders has a skip button (click to move by that many seconds) and a
  ⟲ button (save a loop covering that span from the playhead). The rewind ladder also has a
  speed toggle per rung, 0.5× to 0.9×. Only one speed is active at a time; press it again for
  normal speed. Pitch is preserved.
- Timeline, top to bottom: waveform, loop lane, tempo lane. Click or drag the waveform to
  seek. In the loop lane, click a band to activate it, drag the edges of the active band to
  resize, drag across empty lane to create. In the tempo lane, click to drop a marker at the
  metronome's written BPM, click a marker to edit BPM/label or delete it, drag to move it.
  The Tempo map panel lists the markers; click a row to jump there.
- Only one loop is active at a time. Loop wraps are exact at any speed. By default skipping
  turns the loop off; the "keep skips inside the active loop" setting changes that.
- Metronome: the pendulum swings once per beat. Set the written tempo with the slider, the
  number field, or Tap. When the track is slowed the panel shows the effective tempo
  (for example "× 0.7 speed → 70 bpm") and the pendulum follows it. It starts silent; the
  speaker button enables the click. "Sync to tempo map" makes it follow the current track's
  markers as the playhead crosses them.
- "Hotkeys on/off" in the top bar releases the global hotkeys so other apps get their keys
  back; Ctrl+Alt+H does the same from anywhere and stays registered while hotkeys are off.
- Relaunching reopens the last track at its last position, paused, with its last active loop
  selected. Speed resets to 1×.
- Settings (gear icon): library folder, skip increments, practice speeds, looping behaviour,
  and hotkeys. Click a key field and press a combination. Bindings that Windows or another
  app already holds are flagged inline.

Default hotkeys: Space play/pause, Left/Right ±1s, Shift+Left/Right ±5s, Ctrl+Left/Right
previous/next track, L toggle loop, [ and ] previous/next saved loop, F favorite, M metronome,
T tap tempo, Ctrl+Alt+H hotkeys on/off. Speed hotkeys are unbound by default. Global bindings
on bare keys like Space steal those keys from every other application while hotkeys are on.

## Known desktop limitations

- The time-stretch is a plain WSOLA; at 0.5× dense polyphonic passages sound a little
  smeared. Attack transients stay clear enough for practice.
- Chromium's MP3 decoder runs at only about 40× realtime, so the first open of a 7-minute track
  takes 10–20 seconds (the timeline shows "decoding…" over the cached waveform meanwhile).
  Later opens come from `data/pcm/`. Decoded audio costs roughly 10 MB per minute in memory,
  and the background waveform pass decodes each uncached track once.
- MP3 only on the desktop. The Android build also reads M4A.

## License

Woodshed is free software under the [GNU General Public License](LICENSE), version 3 or any
later version. Copyright (C) 2026 Jacob Margolis. It comes with no warranty. The icon and the
fleurons are original work under the same license.

Builds bundle two typefaces, Bitter and IBM Plex Mono, each under the SIL Open Font License 1.1.
The Gradle wrapper in `android/gradle/wrapper/` is Apache-2.0.

`android/app/debug.keystore` is a debug signing key with the stock Android password. It exists so
each sideloaded build installs over the last one, and it protects nothing.
