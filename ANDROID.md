# Woodshed — Android plan

Branch `android`. The desktop build is frozen at tag `pc-baseline`; see [PLAN.md](PLAN.md) for
its roadmap and [SPEC.md](SPEC.md) for the engine contract, both of which still apply to the
shared core. This document covers only what changes for the phone.

Target device: Samsung Galaxy S24 Ultra (Android 14+, Snapdragon 8 Gen 3, 6.8" at roughly
384×824 dp portrait, S Pen). Nothing else is tested.

## 0. UI rules

- Every title and label is at most two words: screen titles, tabs, buttons, chips, sheet
  headers, settings rows. Descriptions (hints, snackbar text, empty-state copy) may run longer.
  Content such as a track name is not a label.
- Nothing is hold-to-press. Every control is a tap or a toggle.

## 1. Decisions

| Question | Decision | Why |
|---|---|---|
| Wrapper | Capacitor (Android WebView) | Renderer is vanilla JS + Web Audio + AudioWorklet + Canvas; it runs unchanged in a WebView. The whole engine and loop logic carry over. |
| Audio engine | Keep Web Audio + WSOLA worklet | Sample-exact loop wraps and pitch-preserving slow-down are already built and tested. Native Media3 is the fallback only if §6 spike 2 fails. |
| Hotkeys | Dropped on Android | No system-wide hotkeys exist on Android. The in-app keydown path stays in core so a Bluetooth page pedal still works later; it is not a feature of the MVP. |
| MVP | Looping a passage, with the saved-loop model and its on-screen presentation | Everything else (metronome, tempo map, speed ladder) is phase A4 or later. |
| Which songs show | A song picker in Settings; only picked songs appear anywhere in the app. No favorites. | Only a small subset of the phone's tracks matter. Picking is a deliberate settings act, so nothing in the player can accidentally drop a song. |
| Files | Phone-local MP3 and M4A files via a one-time SAF folder pick | Keeps the relative-path track key, so `library.json` from the PC carries loops across. |
| Background playback | Yes: foreground service + MediaSession | Screen-off practice and lock-screen controls. |
| Caches | Waveform peaks: keep. Decoded PCM disk cache: drop. | §5. |
| Persistence | Same JSON files, same schema, app-private storage | `data/` moves to the app's files dir; backups rotate the same way. |
| UI | New mobile UI on the shared core, not a responsive squeeze of the desktop UI | §3 explains why the desktop layout cannot be adapted. |

## 2. Architecture

```
src/core/        shared, platform-free: engine.js, stretch-worklet.js, player.js, loops.js,
                 state.js, format.js, audio-math.js, waveform.js, pcm.js (a no-op on Android),
                 tempo.js, metronome.js
src/platform/    one module per platform implementing the window.woodshed contract (SPEC §3.1)
  electron/      the desktop main process and preload
  android/       JS side of the Capacitor plugin: SAF scan, file reads, JSON stores, media session
src/ui-desktop/  the desktop views
src/ui-mobile/   the phone views (§4)
android/         Capacitor project; one Kotlin plugin, WoodshedPlugin, and PlaybackService
```

The contract stays the one in SPEC §3.1 with these Android readings:

- `scanLibrary(root)` — `root` is a persisted SAF tree URI. The plugin walks it with
  one provider query per folder, returns `.mp3` and `.m4a` entries, `key` = forward-slash path
  relative to the tree.
- `readFile(key)` — not a byte copy over the bridge. The plugin returns a `content://` URI and
  the renderer `fetch()`es it through Capacitor's local server (`convertFileSrc`). Base64 over the
  bridge for a 10 MB file is the wrong tool.
- `pcmMeta/pcmChannel/pcmPut` — no-ops that report a miss (§5).
- `getWaveform/setWaveform` — same as desktop, file in the app's files dir.
- `applyHotkeys/suspendHotkeys/onHotkey` — absent. The core treats a missing method as "no hotkeys".
- New: `mediaSession(state)` — pushes play/pause, title, loop name to the foreground service
  notification; `onMediaAction(cb)` receives `play`, `pause` and `toggleLoop` from the lock
  screen, the notification, a headset, and Android's audio focus.
- New: `keepAwake({ on })` and `haptic()`.
- New: `folderLabel(root)` — a readable path for a tree URI.

Every method this section adds is optional; `src/ui-mobile/system.js` calls each only if the
platform has it.

The core must not import from `platform/`; it reads the adapter from `window.woodshed`, which
the platform installs before the UI loads. Each UI has its own Vite config (`vite.config.mjs`
for the desktop, `vite.android.config.mjs` for the app); Capacitor's `webDir` is the Android
build's output.

## 3. Design review

Measured against Material 3 touch guidance (48 dp minimum target, 8 dp spacing), the 384 dp
portrait width, and the fact that the user is holding a fiddle.

| # | Finding | Severity | Resolution |
|---|---|---|---|
| 1 | Two-column layout: 340 px library sidebar + player, then a 330 px metronome column. Minimum sensible width is about 1000 px. | Blocker | Library becomes its own screen; player is full-screen. Side-by-side only at ≥ 840 dp (tablet landscape). |
| 2 | Skip ladders: 6 increments × 2 sides × 3 stacked buttons = 36 controls. Skip buttons are 44 px, quick-loop 20 px, speed buttons 11 px type. | Blocker | Replace with: one skip pair whose increment is a segmented chooser, one quick-loop row, one speed chip row. See §4. |
| 3 | Timeline is 108 px tall; loop lane 28 px; tempo lane 18 px; loop edge hit zone ±7 px. All below 48 dp. | Blocker | Lanes redrawn at touch scale; edge handles are explicit knobs with 48 dp hit boxes; tempo lane removed from MVP. |
| 4 | Resolution: a 7-minute track across 360 px is 1.2 s per pixel. Edge placement by drag is hopeless at this scale. | Blocker | Pinch-zoom on the main lane, an overview strip, and per-edge nudge buttons (±1 s, ±0.1 s). Set-A / Set-B at the playhead as the primary way to make a loop. |
| 5 | Gesture overloading in one canvas: drag on empty lane creates, drag on a band with >4 px movement also creates, click activates, edge drag resizes. On touch this collides with scroll and with finger jitter. | High | Drag-to-create removed. Creation is Set A / Set B or quick loop. The only drags are: scrub on the waveform, the two handles of the active loop, the overview viewport box. |
| 6 | Affordances rely on hover: cursor shapes and `title` tooltips carry the meaning of every ladder button. | High | Every control gets a visible label or an icon with text. No tooltips. |
| 7 | Inline `<input>` rename and `<input type=color>` inside list rows; tapping the row and tapping the input compete. The soft keyboard covers the player. | Medium | Loop list becomes a bottom sheet; edit via a sheet with a name field and 8 swatches. |
| 8 | Fonts load from Google Fonts. | Medium (offline requirement) | Bundle Bitter and IBM Plex Mono as woff2 in the app. |
| 9 | Two `requestAnimationFrame` loops run forever (timeline draw, readout tick), even when paused or hidden. | Medium (battery) | Draw on state change when paused; run rAF only while playing and visible. |
| 10 | Terracotta `#B15C36` on parchment `#EAE2D0` is about 3.4:1. Below AA for text. | Medium | Terracotta stays as a fill; text on bands is ink or parchment, never terracotta on parchment. |
| 11 | Hotkeys toggle, hotkey capture settings, "Ctrl+Alt+H". | n/a | Removed from the mobile UI. |
| 12 | Metronome pendulum (104×182 px) and tempo lane. | n/a for MVP | Phase A4. |
| 13 | No handling of system insets, gesture navigation, predictive back, or rotation. | Medium | Edge-to-edge with safe-area padding; back from Player returns to Library; layout defined for both orientations. |

What survives untouched: the loop model and all its rules in `player.js` and `loops.js`. One
active loop; activating jumps the playhead inside; a manual seek or skip outside the loop turns it
off unless `constrainSkipToLoop`; quick loop is playhead ± N; minimum 0.2 s; per-loop color;
`activeLoopId` persisted; session restore. The redesign changes presentation and
input, not semantics.

## 4. MVP design

Portrait first. The phone sits on a music stand; the user's hands are mostly on the instrument
and the stand's ledge covers the bottom edge of the screen. The controls sit directly under the
waveform, transport first, and the bottom edge holds only the loops sheet's handle.

Built in `src/ui-mobile/`. `npm run build:mobile` writes `dist/mobile/`: `index.html` expects
the platform adapter, and `demo.html` runs the same UI in any browser over a synthesized library
(`?seed` for picked songs with loops, `?fresh` for first launch).

### 4.1 Screens

**Library.** Shows only the songs picked in Settings (§4.2), sorted by folder then name.
Rows show name, folder, duration, loop count; a search field and a "with loops" chip filter the
list. Tap a row to open Player; back from Player returns here. First launch shows one button,
"Music folder", that opens the SAF picker, then opens the song picker. An empty list shows a one
line hint and a "Pick songs" button.

**Player.** Top to bottom:

1. **App bar** (56 dp): back, track name (ellipsis), overflow (Settings, Rescan).
2. **Overview strip** (48 dp): full-track waveform at low contrast, all saved loops as bands
   (active one solid, others at 45%, overlapping loops on separate rows), playhead tick, and a
   hairline box showing the main lane's viewport. Tap a band to activate it. Drag the box to
   pan when zoomed; tap outside it to move it there.
3. **Main lane** (takes the spare height, 100 dp minimum). Across its top, a 26 dp **time
   ruler**: a tape of ink-outlined, alternately shaded cells on the same time-to-pixel mapping
   as the waveform, so it scrolls and scales with it. Each cell has its length written inside
   (`1s`, `5s`, `15s`, `30s`, `1m`) when it is wide enough. Cell sizes each divide the next, so
   coarser blocks start and end on finer boundaries. On zoom-out a size's boxes hold until its
   cells are 9 dp wide; then the next size up becomes the boxes and the smaller size stays as
   ticks along the bottom edge, fading out by 6 dp. Zoomed in, each cell gains half-second ticks from
   48 dp per second and tenth-second ticks from 160. Milestones replace a label row: every
   so many cells (at least 64 dp apart) a bold line runs from the ruler down through the
   waveform with its `m:ss` written against it. Below the ruler, the zoomable waveform. Played portion in
   ink, unplayed in line color. Under the waveform, every loop is a bar; loops that overlap in
   time sit on separate rows (first-fit by start time, at most 4 rows). Tap a bar to activate
   its loop. The active loop tints the waveform and carries two knobs, A and B, in a 48 dp
   strip below the bars. Each knob is drawn 40 dp square; its touch area reaches 48 dp outward
   from the edge, 24 dp inward and 36 dp up into the lane, so it can be grabbed from beside
   the line it moves. Gestures: tap or one-finger drag = seek/scrub (manual, so it releases the
   loop if it leaves it, same as desktop); drag a knob = resize that edge; two-finger pinch =
   zoom around the focal point, with every marker keeping its time; tap a knob without
   dragging = select that edge, which opens the nudge row. Selecting a loop never changes
   the zoom: the view stays where it is, and pans at the same zoom only when the loop is
   wholly off screen. A song opens showing its whole length. All time-to-pixel mapping is two functions
   in `lanes.js` (`xOf`, `tOf`) over one view window.
4. **Readout row** (48 dp): `m:ss / m:ss` mono, speed if not 1×, `Show all` while zoomed, loop
   chip (name and range, tap = loop on/off; same semantics as the desktop loop-status button).
   With a loop active, a square delete button with a red X sits to the chip's right. It takes
   two presses: the first arms it (it fills red and the X rocks), the second deletes the loop,
   with the same undo snackbar as the loops sheet. It disarms after 3 s, on a tap elsewhere,
   or when the active loop changes.
5. **Nudge row** (48 dp, takes the readout row's place while an edge is selected, so no control
   below it moves): `−1s  −0.1s  [A 1:04.2]  +0.1s  +1s` acting on the selected edge; tap the
   center label to switch edges. Dismisses on tap outside.
6. **Transport row** (72 dp): `−skip`, previous, play/pause (72 dp round, centered), next,
   `+skip`. One row replaces the desktop's skip ladders. Rows 6 to 9 share one grid of five
   equal columns, so every button below the transport has one size (about 65 × 48 dp at
   384 dp) and each sits under a transport button.
7. **Skip row** (48 dp): the label `Skip`, then `1s  3s  5s  10s`, the size of the two skip
   buttons.
8. **Loop row** (48 dp): `Set A`, `Set B`, then quick-loop buttons `last 5s`, `last 10s`,
   `last 20s`. Set A with no active loop drops a pending start marker; Set B then creates and
   activates the loop, named `loop N`. With an active loop, Set A / Set B move that loop's
   start / end to the playhead. This is the fiddler's path: play, tap A, tap B.
9. **Speed row** (48 dp): `1×  0.9  0.8  0.7  0.6`, five so that they fill the row exactly.
   Single active; tapping the active one returns to 1×. Each song keeps its own
   speed (`rate` on its `library.json` entry) and gets it back when reopened.
10. **Loops sheet**: a bottom sheet peeking 48 dp (handle, active loop name, loop count).
    With no loop active the bar reads `Loops` and carries a fleuron on the screen's centre
    line, under the handle.
    Expanded: the track's loops sorted by start, each row with color swatch, name, range,
    length; tap to activate; swipe left to delete with undo snackbar; tap the pencil to open
    the edit sheet (name, 8 swatches, delete).

Landscape: the timeline and readout take the left of the screen; rows 6 to 9 stack in a
360 dp column on the right, in the same order as portrait. The loops sheet stays at the bottom.

**What a song remembers.** Everything lives on the song's `library.json` entry and is restored
when the song is reopened, including after a restart: its loops, the active loop, the playback
position and the speed. Zoom is per session. Named branches of a song (several independent sets
of this state under one track) are post-MVP; the entry's flat shape moves under a `branches`
map by an additive migration, and the UI reads the entry only through `player.entry`.

### 4.2 Song picker

Settings has one screen, **Songs**, that decides what the app shows. It lists every MP3 under the
music folder, grouped by folder, each row with a 48 dp checkbox; a search field and per-folder
"All" / "None" buttons speed up bulk picking. Rules that make unpicking deliberate:

- Nothing in Library or Player can unpick a song. The picker is the only place.
- Changes are staged. The screen's single action button reads `Apply · N songs`; leaving without
  it discards the staging and says so in a snackbar.
- A row being unpicked stays in place, struck through, until Apply, so a stray tap is visible and
  a second tap restores it.
- If Apply would remove any songs, a dialog names the count and asks once. Adding never asks.
- Unpicking never deletes practice data; the track's loops stay in `library.json` and return
  when the song is picked again.

Stored as `shownKeys: string[]` in `settings.json` (schema bump to v4). `favorite` in
`library.json` is left alone for the desktop build and ignored on Android.

### 4.3 Visual language

Parchment, panel, ink, terracotta, slate: unchanged from PLAN.md. Hairlines instead of shadows.
Bitter for labels, IBM Plex Mono for every number. Buttons are rectangles with a 1 px ink border
and a 1 px pressed shift. The play button is the one circle. Light theme only. All text at or
above 4.5:1 (see finding 10).

The launcher icon is a fiddle's head under a half sun: the scroll, four pegs and the neck with
its strings, in violet woodcut ink (`#3A2358`) on tan paper (`#D9BC8A`), after an early
twentieth-century poster. The neck runs down the icon's centre line and the scroll leans to its
left. It is an adaptive icon in three vector layers of plain filled paths: the paper and rays
behind, the head in front, and both as one ink for themed icons.
[docs/icon/woodshed-icon.svg](docs/icon/woodshed-icon.svg) is the whole picture. The artwork is
generated with the `woodcut-ornaments` skill in jjmargolis/Skills.

Fleurons fill the empty space: a fiddle scroll over an empty screen, a vine under the last row
of a list, and the same vine at rule size under a confirm dialog's title and the empty loops
sheet's hint. A single scroll of that vine either side of a lozenge fills the spare width of
the Library and Songs title bars, the folder headers and the Loops bar, and is left out where
the text needs the room. They are ornament only (no input, hidden from screen readers), drawn
in the launcher icon's lines and arcs. The Player carries three, all outside the waveform and
the touch targets: the sprig in the Loops bar, a volute with a trailing vine at the right end
of the time row while no loop chip is in it, and a small volute beside the menu.
Confirm dialogs are centre-aligned.

### 4.4 Feedback

- Haptic tick when a loop becomes the active one, on creating it or choosing it. `Haptics` in
  the Player menu turns it off.
- Snackbar with undo on delete.
- The lock screen and the notification show the track and the active loop's name, with
  play/pause and loop on/off.
- A phone call or another app taking the audio pauses playback, and it resumes when a call
  ends. Unplugging headphones pauses it.
- The screen stays on while music plays. `Keep awake` in the Player menu turns that off.
- `Diagnostics` in the Player menu shows the measurement overlays of §6, off by default.

## 5. Cache

Decoded PCM disk cache (the 1 GB LRU of 16-bit PCM in `data/pcm/`) is **off on Android**.

- A 7-minute stereo track is about 74 MB as 16-bit PCM. The 222-track library would be about
  15 GB; a 1 GB cap holds 13 tracks, so it only ever helps the handful in rotation.
- The cache's payoff on PC was turning a 10 to 22 s decode into 1.7 s. The S24 Ultra's SoC should
  decode an MP3 at well over the 40× realtime seen on PC; spike 1 measures it. If a 7-minute
  track decodes in under about 6 s the cache buys nothing worth its storage.
- Moving 74 MB through the Capacitor bridge is slow and allocates twice. A correct
  implementation would need a native-side cache served over the local scheme, which is real
  work with no evidence yet that it is needed.

Kept: the waveform peaks cache (1200 bytes per track, 270 KB for the library), so a track's shape
draws before decode finishes. Kept in memory: the current track's decoded `AudioBuffer` only.
Revisit only if spike 1 shows decode above 6 s; the fix would then be a native-side cache with a
256 MB cap, not the PC design.

## 6. Spikes

Each is a day or less and gates what follows.

1. **Engine on the phone.** `npm run build` the current renderer with a stub adapter that
   implements `window.woodshed` from an `<input type=file>` and in-memory stores. Serve it over
   the LAN, open in Chrome on the S24. Measure: decode time for the longest track; CPU and
   dropouts at 0.6× stereo through the worklet for a full loop session; whether exact loop
   wraps stay click-free. Pass: no dropouts, decode under 6 s.
   Run: `npm run spike`, open the printed `https://<pc-ip>:8443/` on the phone and accept the
   self-signed cert (AudioWorklet needs a secure context). The HUD shows decode time and
   `playbackStats` underruns; press Reset after loading so the count covers only the session.
   **Result (2026-12-09, S24, Chrome, mobile UI, Harvest Home 3:50, 8–15 s loop at 0.6×):
   passed on a revised criterion.** Decode 0.8–1.0 s. Three 2-minute runs: 0, 1 and 4
   underruns, each a single ~4 ms quantum, 20 ms in total over 411 s, none audible; no click at
   the loop wrap. Zero events was too strict a bar: the pass is now at most 20 ms of underrun per
   2 minutes, no gap longer than one render quantum, nothing audible. `latencyHint: 'playback'` is ignored on Android (base latency
   stays 4 ms), so the buffer cannot be enlarged from the page; the 1× control run was skipped.
   Re-measure in the Capacitor WebView during spike 2.
2. **Audio with the screen off.** Capacitor scaffold with the same stub, plus a foreground
   service (`FOREGROUND_SERVICE_MEDIA_PLAYBACK`) and MediaSession. Play, lock the phone, wait
   five minutes, confirm audio never stopped and the notification controls work. Also confirm
   with the app excluded from Samsung's "sleeping apps" list and note whether that exclusion is
   required. Fail: fall back to a native Media3 pipeline for audio, UI stays in the WebView.
   Built as: Capacitor 9 project in `android/` (app id `io.github.jjmargolis.woodshed`),
   `WoodshedPlugin` and `PlaybackService` in Kotlin, web side in `spike/app/`. The page renders
   the audio; the service holds the foreground-service slot, the MediaSession (lock-screen and
   headset play/pause) and a partial wake lock while playing. `npm run build:android` (Node 24)
   builds `dist/android` and syncs it into the project. The "Build Android debug APK" workflow
   does that and `gradlew assembleDebug` on GitHub's runners and attaches
   `woodshed-<run>-<commit>.apk` to the run; every build is signed with the committed debug key,
   so a new APK installs over the last one. On returning to the app a banner reports how long
   the page was hidden, how far the audio clock advanced in that time, and the underruns.
   **Result (2026-12-09, S24, build 3901b9f, a 1:21 `.m4a` at 0.6× in a loop): passed.** A
   multi-minute locked run had no audible stop, stutter or click, and play/pause worked from
   the lock screen without unlocking; its banner was dismissed unread, so that run is by ear.
   A logged 23 s hidden run lost 0.0 s. No sleeping-apps exclusion was set. Screen-on underruns
   in the WebView: 7 events, 28 ms over 142 s (24 ms per 2 minutes), each one 4 ms quantum and
   none audible; that is over spike 1's 20 ms bar and is recorded as measured, not as a pass of
   that bar. Open: the counters covered 142 s of a 6:18 session, so they may not run while the
   page is hidden; the banner now prints the time its count covers and keeps a history.
3. **SAF folder walk.** Pick the music folder, walk it, read one file via `convertFileSrc`.
   Measure walk time for 222 files. Pass: under 2 s cold.
   Built as: `src/platform/android/adapter.js` implements `window.woodshed` on the plugin.
   `MusicFolder` walks the tree with one provider query per folder and lists `.mp3` and `.m4a`
   files; the tree's URI is `libraryRoot` and its read permission is persisted, so the folder
   is picked once. Files are fetched by content URI through the local server. `JsonFiles`
   keeps `settings.json`, `library.json` and `waveforms.json` in the app's `files/data`, with
   atomic writes and the desktop's backup rotation. A banner shows each walk's file count and
   time.

## 7. Phases

- **A0** Spikes 1 to 3.
- **A1** Platform. Split `src/` into `core/`, `platform/`, `ui-desktop/`, `ui-mobile/` (desktop
  must still run; `npm start` is the regression test). `WoodshedPlugin` in Kotlin: SAF pick and
  persist, tree walk, content URIs, JSON file store, backups. Bundle fonts.
- **A2** Mobile MVP UI per §4: Library, song picker, Player, loops sheet, A/B, nudge, quick loop, zoom.
- **A3** Background: foreground service, MediaSession actions, audio focus (pause on call,
  resume on regain), keep-awake, haptics.
- **A4** Later: speed-row refinements, metronome as its own screen, tempo lane, Bluetooth pedal
  key mapping, dark "workshop at night" theme, `library.json` import from the PC.

## 8. Non-goals

No metronome, no tempo map, no hotkeys, no tablet-specific layout beyond the ≥ 840 dp rule,
no Play Store packaging (sideloaded debug build), no iOS, no formats beyond MP3 and M4A.

## 9. Unverified

Built and compiling, not yet proven. Jacob's call (2026-12-09): none of these block; each is
checked when something breaks.

- A full pass of the build 5 phone test. Partly run on the S24 with no failures seen: folder
  pick, saved loops after a restart, a phone call pausing and resuming, loop on/off from the
  lock screen, the screen staying on.
- Spike 3's number: the folder-walk time for the full library (pass is under 2 s). The
  `Diagnostics` banner shows it.
- Whether the WebView counts underruns while the screen is off (spike 2's open question).
- The desktop app on Windows after the `src/` split. It starts on Linux; `npm start` on the
  laptop is the check.
