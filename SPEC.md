# Woodshed — Engineering Specification

Describes the software as built. Normative words: MUST / MUST NOT / SHOULD. Where the code
deviates from this document, the document is wrong or the code is a bug; fix one.

Related: [README.md](README.md) (how to run and use), [PLAN.md](PLAN.md) (roadmap, rationale).

## 1. Purpose and scope

Single-user desktop practice player for a local folder of MP3s. Core loop: open a track, slow it
without changing pitch, loop a passage, keep a metronome in step, and drive all of it from
system-wide hotkeys while another app (sheet music) has focus.

Out of scope: any format other than MP3, cross-platform support, packaging/installer, network
features, multi-user, DRM. Windows 11 is the only tested platform.

## 2. Runtime and dependencies

- Electron 44 (Chromium ~144, Node 22 bundled) running from source; Node 20+ on the host for
  tooling. Renderer bundled by Vite 8. No runtime npm dependencies. Two devDependencies.
- Fonts (Bitter, IBM Plex Mono) load from Google Fonts when online, with local serif/mono
  fallbacks. Nothing else touches the network.
- Web platform features relied on: AudioWorklet, `decodeAudioData`, Canvas 2D,
  `ResizeObserver`, Pointer Events, `structuredClone` over IPC with transferable buffers.

## 3. Process architecture

```
main (Node)                          renderer (Chromium, contextIsolation, no nodeIntegration)
──────────────────────────────────   ─────────────────────────────────────────────────────────
main.js    window, IPC handlers      main.js        boot, session restore
schema.js  defaults + migrations     state.js       shared state, topic pub/sub, save helpers
store.js   JsonStore                 engine.js      Web Audio: decode, worklet host, position clock
library.js recursive scan            stretch-worklet.js  WSOLA time-stretch, loop owner (audio thread)
hotkeys.js globalShortcut            player.js      transport semantics on top of engine
pcm-cache.js decoded-audio LRU       loops.js / tempo.js / metronome.js   domain logic
preload.js contextBridge → window.woodshed          *-view.js / transport.js / timeline.js  DOM + canvas
```

Only `preload.js` bridges the two worlds. The renderer never sees Node APIs. Main never
contains UI or music logic; it owns files, the OS hotkey table, and the window.

### 3.1 IPC contract (`window.woodshed`)

All calls are `ipcRenderer.invoke` (promise, request/response) except `onHotkey` (push).

| Method | Direction | Payload | Notes |
|---|---|---|---|
| `getSettings` / `saveSettings(obj)` | R→M | whole settings object | save is debounced in main |
| `getLibrary` / `saveLibrary(obj)` | R→M | whole library object | same |
| `scanLibrary(root)` | R→M | → `File[]` | rejects with readable message if root missing |
| `readFile(absPath)` | R→M | → `Uint8Array` | main refuses non-`.mp3` paths |
| `pcmMeta(key,size,mtime)` / `pcmChannel(key,c)` / `pcmPut(key,meta,c,bytes)` | R→M | 16-bit PCM per channel | one channel per message; see §7.3 |
| `getWaveform(key)` / `setWaveform(key,b64)` | R→M | 1200 peaks, base64 | |
| `applyHotkeys(bindings)` / `suspendHotkeys()` | R→M | `{action: accelerator}` → per-action status | replaces the whole table |
| `chooseFolder(current)` | R→M | → path or null | native dialog |
| `onHotkey(cb)` | M→R | action id | fired by `globalShortcut` |

`File` = `{ key, name, folder, absPath, fileUrl, sizeBytes, mtimeMs }`. `key` is the
forward-slash path relative to `libraryRoot` and is the identity of a track everywhere.

The renderer is trusted code; IPC validation is limited to the `.mp3` check on `readFile`. This is
acceptable because the renderer loads only bundled local files and never remote content.

## 4. Data model and persistence

All state lives under `data/` in the repo (gitignored), never in Electron's `userData`, so it can be
inspected and hand-edited.

### 4.1 Files

| File | Contents | Schema | Backups |
|---|---|---|---|
| `settings.json` | global preferences (§4.3) | v3 | none |
| `library.json` | per-track practice state (§4.4) | v2 | last 5, ≥10 min apart |
| `waveforms.json` | `{ peaks: { key: base64(1200 × uint8) } }` | v1 | none; disposable |
| `pcm/index.json`, `pcm/<sha1(key)>.<ch>.pcm` | decoded audio LRU (§7.3) | — | none; disposable |
| `backups/library-<stamp>.json` | rotated copies | — | — |

### 4.2 `JsonStore` guarantees (`store.js`)

- **Atomic writes.** Serialise to `<file>.tmp`, then `rename` over the target. A crash mid-write
  leaves either the old or the new file, never a torn one.
- **Debounced autosave.** Any `set`/`update` schedules a write 500 ms later; repeated mutations
  coalesce. `flushSync` runs on `will-quit`. There is no explicit "save" in the UI.
- **Forward-only migrations.** Every file carries `schemaVersion`. On load, `migrations[v]` is
  applied for each `v` from the file's version up to the current one, in order, then the file
  is rewritten. A file newer than the build is refused with an error dialog and the app exits.
  Migrations MUST be additive and idempotent; they MUST NOT read other files.
- **Corruption handling.** Unparseable JSON is moved to `<file>.corrupt-<stamp>` and defaults
  are used. Nothing is silently deleted.
- **Backups** (library only). Before a write, if the newest backup is older than 10 minutes, the
  current file is copied to `backups/`; the oldest beyond 5 are removed. The interval stops a
  burst of edits from cycling all five slots.
- `fillDefaults` (settings only) shallow-adds missing top-level keys; nested additions go
  through migrations.

### 4.3 `settings.json` (v3)

`libraryRoot`, `hotkeysEnabled`, `hotkeys: {actionId: accelerator}`, `skipIncrementsSec[]`,
`slowRates[]` (each in [0.25, 1)), `constrainSkipToLoop`, `lastTrackKey`, `pcmCacheMB`,
`metronome: { audibleByDefault, defaultBpm, beatsPerBar, syncToMap }`, `windowBounds`.

Accelerators use Electron's syntax (`Ctrl+Shift+Right`, `Space`, `[`); the renderer produces
them from `KeyboardEvent.code` (`accelerator.js`), never from `key`, so layouts don't matter.

### 4.4 `library.json` (v2)

```
tracks[key] = {
  sizeBytes, mtimeMs,          // fingerprint of the file when the entry was last touched
  durationSec,                 // null until probed
  favorite, lastPositionSec, activeLoopId,
  loops:    [{ id, name, startSec, endSec, color }],
  tempoMap: [{ id, timeSec, bpm, label }],
  updatedAt                    // ISO, null until the user edits something
}
```

Entries are created lazily (first probe or first edit) and never deleted automatically. A
renamed file appears as a new track; the old entry stays. That tradeoff is deliberate for a
single-user tool: readable keys beat content hashes.

**Fingerprint semantics.** `touch(key)` (any user edit) refreshes `sizeBytes/mtimeMs`. The UI
shows "changed" when the file's current size/mtime differ from the entry's *and* the entry has
loops. Editing a changed track therefore clears the badge: the user has looked at it.

### 4.5 Invariants

- Loop: `0 ≤ startSec < endSec ≤ duration` and `endSec − startSec ≥ 0.2`. Enforced on create
  and on every resize step (`loops.js`), not just on commit.
- At most one loop is active per track (`activeLoopId`); it MUST reference an existing loop or
  be null (`setActiveLoop` normalises).
- Tempo markers: `30 ≤ bpm ≤ 300`; `timeSec` clamped to the track. Ids are unique per track.
- Every write to `library.json` goes through `touch`/`saveLibrary`; views never call IPC.

## 5. Audio engine

### 5.1 Pipeline

```
readFile ─► decodeAudioData ─► Float32 channels ─┬─► peaks (1200) ─► waveforms.json + timeline
                                                 ├─► int16 encode ─► pcm cache
pcm cache ─► Float32 channels ───────────────────┴─► transfer ─► AudioWorklet ─► destination
```

`decodeAudioData` runs at roughly 40× realtime in this Chromium; a 7-minute MP3 takes 10–20 s.
That is the dominant latency in the product and the reason for the PCM cache. Decoded audio is
resampled to the `AudioContext` rate (48 kHz on this machine); the cache stores that rate and
is treated as a miss if the device rate changes.

**Memory rule.** Samples exist exactly once, in the worklet. `engine.setSource` *transfers* the
channel buffers; anything that needs them on the main thread (peaks, cache encoding) MUST run
before that call. A 7-minute stereo track is ~166 MB of float32; holding a second copy is not
acceptable.

### 5.2 Worklet (`stretch-worklet.js`)

Runs on the audio thread. It is the single owner of the read position and loop range, so a wrap
happens on the exact sample regardless of speed.

Messages in: `load {channels, length}`, `play`, `pause`, `seek {pos}`, `rate {rate}`,
`loop {start,end}|null` (positions in samples). Messages out: `pos {pos (s), playing}` every 8
render quanta (~21 ms at 48 kHz) and after every command; `ended` once when the read head
passes the end with no loop.

- **Rate 1:** straight copy, sample-exact wrap at `loop.end → loop.start`.
- **Rate ≠ 1:** WSOLA. Frame `N ≈ 46 ms` (even, `2·round(sr·0.046/2)`), Hann window, output
  hop `N/2` (constant-overlap-add sums to 1, so level is preserved), input hop `N/2·rate`.
  Frame start is chosen within ±`N/8` of nominal by maximising cross-correlation on a mono
  mixdown against the previous frame's natural continuation (coarse step 4, refine ±3). The
  loop wrap moves `nominal`, and the overlap-add crossfades across it (~23 ms), which is
  acceptable and audibly cleaner than a hard cut.
- Supported rate range is [0.25, 2]; the UI exposes only slow-downs.
- Position reported in stretched mode is `nominal − queued·rate`, i.e. corrected for output
  already synthesised but not yet played. Output device latency is ignored.

### 5.3 Position clock (`engine.js`)

Main thread keeps `{pos, at}` from the last worklet report and extrapolates
`pos + (now − at)·rate`, applying the loop modulo. Every transport call re-marks the clock so
the UI never jumps back. Error bound between reports is one report interval (~21 ms) plus
message latency; fine for a 1 px playhead at any realistic canvas width.

### 5.4 Transport semantics (`player.js`)

- `seek(t, {manual})`: a manual seek outside the active loop deactivates it. Programmatic
  seeks do not.
- `skip(±n)`: deactivates the loop unless `constrainSkipToLoop`, in which case it clamps to the
  loop bounds and keeps it. Rationale: a skip usually means "give me context".
- Speed toggles: `toggleRate(r)` sets `r`, or 1 if `r` is already active. Speed is session
  state, not persisted.
- Activating a loop while the playhead is outside it seeks to its start. Deleting the active
  loop stops looping and leaves the playhead. Resizing the active loop live-updates the worklet;
  if the playhead ends up past the new end it jumps to the start.
- `load(key)` is re-entrant: a later `load` supersedes an in-flight one via a `currentKey`
  check after every await. A superseded load MUST NOT touch engine or UI state.
- Position autosave: every 5 s while playing, on pause, on track change. Saves are `silent`
  (no re-render).
- Track end without a loop advances to the next visible track and resets the saved position.

## 6. Metronome and tempo map

- Lookahead scheduler: a 25 ms `setInterval` schedules clicks (oscillator + gain envelope) up
  to 100 ms ahead on the audio clock; a `setTimeout` per beat emits the visual `beat` event.
  Drift-free because beat times come from `ctx.currentTime`, not from the timer.
- **Written vs effective tempo.** `baseBpm` = tempo-map BPM at the playhead when
  `syncToMap` is on, else the manual setting. `bpm` (effective) = `baseBpm × player.rate`.
  Clicks, pendulum period and the "× speed → N bpm" line all use the effective value; the field
  and slider show the written value. Markers are written tempo.
- Any tempo change re-phases the grid (`beatIndex = 0`, next beat in 50 ms) and restarts the
  pendulum's CSS animation so sound and picture stay aligned.
- Tap tempo: mean of the last ≤4 intervals; a gap over 2 s resets. Pure function, tested.
- Tempo map sync polls the playhead every 100 ms. Changes are instantaneous (no ramp).

## 7. Caches

### 7.1 Durations
Probed at scan time with `<audio preload=metadata>` (3 concurrent), stored in the library entry.
Cheap and independent of decoding.

### 7.2 Waveforms
1200 peaks per track, quantised to 8 bits, stored base64 in `waveforms.json` (~1.6 KB/track).
Written on first open and by a background pass that decodes uncached tracks one at a time,
pausing while a user load is in flight. The pass is CPU-heavy on first run (whole library ×
40× realtime) and is the price of instant shapes afterwards.

### 7.3 Decoded audio (`pcm-cache.js`)
16-bit PCM per channel in `data/pcm/`, indexed by key with the file fingerprint and sample rate.
Byte cap from `pcmCacheMB` (default 1 GB), LRU eviction on insert, the newest entry is never
evicted. Channels cross IPC one at a time to stay well under Mojo's message size limits.
Measured: 7-minute track, 79 MB cached, reopen in 1.7 s versus 10–22 s to decode.

## 8. Hotkeys

- Global mode (`hotkeysEnabled`): the whole table is registered with `globalShortcut` and
  fires regardless of focus. In-window keydown handlers only `preventDefault` so a focused
  button is not re-clicked by Space.
- In-window mode: only `hotkeysToggle` stays registered globally; the renderer dispatches
  everything else from keydown when the window is focused and no input has focus.
- Registration returns per-action `{ok, error}`; failures (key held by the OS or another app,
  duplicate within the table, invalid accelerator) are shown inline in Settings. Silent
  failure is a bug.
- Key capture suspends all global shortcuts so the pressed key reaches the window, then
  re-applies. Escape cancels, Backspace/Delete clears, modifier-only presses are ignored.
- Bare keys (Space, arrows) as global shortcuts steal them from every app. That is the user's
  informed default; the topbar toggle and `Ctrl+Alt+H` exist to release them.

## 9. UI contracts

- One shared `state` object and a string-topic pub/sub. Views re-render whole sections on
  their topics; no diffing. Topics: `files library settings track playstate time loop tempo
  rate metronome beat tap hotkeyStatus`. Drag operations emit `loop`/`tempo` per frame and
  persist once on release (`commitLoop`/`commitMarkers`).
- Timeline canvas, top to bottom: waveform (seek), loop lane (terracotta), tempo lane (slate).
  Hit-testing prefers the smallest band under the pointer so nested loops stay reachable; the
  active loop's edges have a 7 px grab zone. Redraws every animation frame; drawing is cheap
  (≤ canvas width rectangles).
- Controls are click or toggle only. Nothing requires holding a button: the user is holding
  an instrument.
- Palette and type follow PLAN.md's art direction; the pendulum is the only skeuomorphic element.

## 10. Error handling

- Missing library folder: list shows the message; Settings offers a folder picker.
- Unreadable/undecodable track: `state.loadError` is shown in the now-playing header; the
  player stays on that track, stopped.
- Data file unreadable: quarantined, defaults used (§4.2). Newer schema: refuse and quit.
- Hotkey registration failure: inline in Settings (§8).
- Cache write failures are logged and ignored; caches are disposable.

## 11. Performance budgets

| Operation | Target | Measured |
|---|---|---|
| Reopen cached 7-min track | < 2 s | 1.2–1.7 s |
| First open (decode) 7-min track | Chromium-bound | 10–22 s |
| Loop wrap accuracy at 1× | exact | exact (tested) |
| Loop wrap at slowed rate | ≤ 1 hop (23 ms) crossfade | by construction |
| Playhead position error | ≤ 30 ms | ~21 ms report interval |
| WSOLA CPU (stereo, 48 kHz) | audio thread never starves | ~150k MACs/frame, 43 frames/s |
| Resident PCM | 1 copy | 1 copy (worklet) |

## 12. Testing

`node --test`, 26 tests, no browser. Covered: store (atomicity, migrations, quarantine,
backups), schema migrations v1→v3, scanner, PCM cache (round trip, fingerprint, LRU), pure
audio math (peaks, resample, encode/decode, bpmAt, tap tempo), accelerator mapping, and the
worklet processor executed under Node with stubbed `AudioWorkletProcessor` (exact copy and
wrap at 1×, ended detection, duration/pitch/level at 0.5×, looping at 0.75×).

Not covered, by decision: DOM views, canvas interaction, the main-process window/IPC glue.
Those are exercised by launching the app; the log lines `[engine] stretch worklet ready` and
`[player] loaded … from … in …ms` are the smoke-test signal.

## 13. Security posture

Local single-user tool. `contextIsolation` on, `nodeIntegration` off, no remote content, no
CSP (Electron warns; accepted while unpackaged). The renderer can read any `.mp3` path it asks
for and write cache files under `data/`. No secrets exist.

## 14. Known debts (accepted, tracked here)

- Chromium's MP3 decode speed. A WASM decoder (e.g. mpg123) would cut first-open time
  several-fold; not adopted yet because the PCM cache removes the pain for tracks actually
  being practised.
- `library.json` is rewritten whole every 5 s during playback (position autosave). It is tens
  of KB; fine until the library is 10× larger.
- Position report ignores output latency, so the playhead leads the speaker by the device
  buffer (~10–40 ms). Not perceptible at the timeline's scale.
- The background waveform pass has no off switch beyond deleting nothing; it runs once.
- Playlists/queue not implemented.

## 15. Review log

Review of the code against this document before it was finalised. Changed:

1. **PCM was held twice** (main thread copy for waveform recomputation + worklet). Removed the
   main-thread copy: channels are now transferred, and the timeline draws from the 1200-peak
   cache, which exceeds the canvas width anyway. Halves memory per track (§5.1).
2. **Load failures were invisible** (event emitted, nobody listened). Added `state.loadError`,
   surfaced in the now-playing header (§10).
3. `state.filter.withLoops` was created implicitly by the view; declared in `state`.
4. Layout: tempo list moved under the loop list instead of a third column.

Considered and deliberately left:

- Whole-object IPC saves and whole-list re-renders: simple, measured cheap at 222 tracks.
- Three concurrent `requestAnimationFrame` loops (timeline, readout, autosave tick): each is
  trivial; merging them would couple unrelated modules for no measurable gain.
- `touch()` refreshing the fingerprint on edit: documented semantics (§4.4), not a bug.
