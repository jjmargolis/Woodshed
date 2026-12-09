# Woodshed — Plan

Personal practice-along music player. Not a product, not for anyone else — optimized for
"I want to fiddle with this without fighting it."

To "woodshed" is to practice a piece obsessively, section by section, until it's solid. That's
the whole feature set: play a track, loop the hard parts, keep time, don't lose your place.

Alternate names considered, if this one doesn't stick: **Vamp**, **Reprise**.

## Decisions locked in this planning pass

| Question | Decision |
|---|---|
| Platform | Electron desktop app (Node/JS) |
| Hotkeys | System-wide / global, not just in-app-focus |
| Loop model | Multiple named, saved loop regions per track (not just one scratch loop) |
| Metronome sound | Silent visual pendulum by default, audible click is a toggle |
| Persistence | First-class concern from v1 — versioned schema, autosave, backups (see below) |

**Why Electron:** the hard requirements — hotkeys that fire while a PDF of sheet music has
focus, and a hand-drawn UI (pendulum arm, layered timeline, draggable loop handles) — rule out
a plain browser tab (no OS-level hotkey access) and make Qt/PySide more manual work than it's
worth. Electron's `globalShortcut` covers the hotkeys; the renderer is just HTML/CSS/Canvas +
the Web Audio API, which is a good fit for drawing a timeline with multiple stacked layers and
for the metronome's scheduling.

**Stack specifics:** vanilla JS + Vite for the renderer (no React/Vue — the UI is custom-drawn
widgets, not form-heavy CRUD, so a framework buys little and costs dependency weight). Native
`<audio>` element for playback (simplest scrubbing/seeking story); Web Audio API used
separately for metronome click scheduling (needs sample-accurate timing that `setTimeout`
can't give you). `electron-builder` deferred until/unless you actually want an installer —
`npm start` from source is fine for a personal tool.

## UI & art direction

Reference: the workshop photo you sent — a weathered wooden shed, rows of hand-thrown pots on
rough shelving, an old man in a wool coat, everything sepia and unpolished. That's the mood,
and it happens to line up with the name: a workshop, not an app. The direction is "simple"
in the sense that photo is simple — a few worn materials, good natural light, nothing glossy.

**Palette** — warm and desaturated, like aged paper and wood, not a typical dark-mode SaaS app:
- Background (parchment): `#EAE2D0`
- Panel / shelf surfaces: `#CBB994`
- Ink (text, icon strokes): `#2A241C` — warm near-black, never pure `#000`
- Primary accent (terracotta, like the pots): `#B15C36`
- Secondary accent (slate, for the tempo layer so it reads distinct from loops): `#51636B`
- Borders / hairlines: `#A6926C`, thin (1px), used instead of drop shadows

**Typography** — two families, not three: a slab or old-style serif (e.g. Bitter, Roboto Slab)
for labels and headings, and a monospace (e.g. IBM Plex Mono) for anything numeric — time
readout, BPM, durations — so those read like stamped measurements rather than UI chrome.

**Component feel**
- Flat surfaces, thin ink-colored hairline borders instead of shadows or gradients; nothing
  glassy, nothing neumorphic, no glow
- Buttons read as simple carved/stamped shapes — rectangles or circles with a hairline border
  and a subtle pressed state (a 1px inset shift on click), not rounded-pill SaaS buttons
- Loop bands use the terracotta accent family (varied by saved loop, per the `color` field in
  `library.json`); the tempo-map layer uses the slate accent family — the two layers should
  never be confused for each other at a glance
- One deliberate exception to "flat": the metronome pendulum itself is the single skeuomorphic
  centerpiece — a real drawn wooden triangle body with a thin dark arm that physically swings,
  echoing an actual mechanical metronome (and the photo's handmade-object feel) against an
  otherwise flat interface
- Icons are simple single-weight line strokes, hand-drawn in character rather than a generic
  icon-font set
- Light theme only for v1 (parchment, not charcoal) — it's the natural reading of the reference
  photo; a dark "workshop at night" variant is a plausible Phase 5 stretch item, not a v1 need

## Persistence architecture (the part you specifically flagged)

Two JSON files, both under a local `data/` folder in the repo (gitignored) — not Electron's
`userData` directory — so you can open them in a text editor and poke at them directly when
something looks wrong. Both writes are **atomic** (write to `*.tmp`, then rename over the
real file) and **autosaved** on every mutation with a short debounce (~500ms), so there's no
explicit "save" step to forget. The last 5 autosaves of `library.json` are rotated into
`data/backups/` (timestamped) in case a write lands mid-corruption — cheap insurance for
something that'll hold months of loop/tempo work.

Both files carry a `schemaVersion` integer from day one. When a later phase adds a field
(beat-grid data, media-overlay cues), it bumps the version and a small migration function
upgrades old files in place — so the format can grow without a rewrite-everything moment.

`data/settings.json` — global, one per install:
```jsonc
{
  "schemaVersion": 1,
  "libraryRoot": "C:\\music",
  "hotkeys": {
    "playPause": "Space",
    "skipForward:1": "Right",
    "skipBack:1": "Left",
    "skipForward:5": "Shift+Right",
    "toggleLoop": "L",
    "toggleFavorite": "F",
    "metronomeStartStop": "M"
    // ... one entry per bindable action, see Hotkeys section
  },
  "skipIncrementsSec": [1, 3, 5, 10, 15, 30],
  "metronome": { "audibleByDefault": false, "defaultBpm": 100, "beatsPerBar": 4 },
  "windowBounds": { "width": 1100, "height": 750 }
}
```

`data/library.json` — one entry per track, keyed by path relative to `libraryRoot` (readable,
debuggable; a track that gets renamed just shows up as "new" rather than corrupting anything —
acceptable tradeoff for a single-user local tool):
```jsonc
{
  "schemaVersion": 1,
  "tracks": {
    "Etudes/Chopin_Op10No4.mp3": {
      "sizeBytes": 4213888,
      "mtimeMs": 1737320000000,
      "favorite": true,
      "lastPositionSec": 42.1,
      "activeLoopId": "loop_2",
      "loops": [
        { "id": "loop_1", "name": "opening run", "startSec": 0, "endSec": 8.2, "color": "#e07a5f" },
        { "id": "loop_2", "name": "quick loop 1:04", "startSec": 64.0, "endSec": 69.0, "color": "#3d5a80" }
      ],
      "tempoMap": [
        { "timeSec": 0, "bpm": 96, "label": "intro" },
        { "timeSec": 58, "bpm": 132, "label": "presto section" }
      ],
      "updatedAt": "2026-09-08T20:40:00Z"
    }
  }
}
```
`sizeBytes`/`mtimeMs` are a cheap fingerprint: if a file on disk no longer matches, the UI just
flags the entry as "modified since last tagged" rather than silently trusting stale loop points.

## Phase 1 — MVP (this build)

**Library browser**
- Recursive scan of `libraryRoot` (default `C:\music`) for `.mp3`
- List view: filename, folder, duration (probed on load), favorite star
- Sort/filter by favorite, folder, filename

**Transport**
- Big play / pause, big next-track / prev-track
- Skip ladder on both sides of play/pause, one button per increment in
  `skipIncrementsSec` (default 1/3/5/10/15/30s), mirrored −/+
- **Quick-loop buttons**, one under each skip-ladder button: clicking the one under "+5s"
  creates a new saved loop from *current playhead* to *playhead+5s* and activates it;
  the one under "−5s" creates *playhead−5s* to *playhead*. This is the fast path for "wait,
  play that bit again" without touching the timeline — it just creates a normal named loop
  (auto-named "quick loop h:mm:ss", renameable like any other)
- Seek slider (Windows Media Player style): draggable playhead, click-to-seek, current
  time / duration readout

**Loop layer (on top of the slider)**
- All saved loops for the current track drawn as colored bands under the main seek track
- Click a band to activate that loop (jumps playhead to its start if playhead is outside it)
- Drag either edge of the *active* loop's band to resize; drag-select empty space to define
  a brand new loop
- Loop manager panel: list of saved loops for the track, rename / recolor / delete, click to
  activate

**Loop edge cases — decided defaults (all overridable later, flagged where a toggle is planned)**
- Only one loop can be *active* (looping) at a time; activating a new one deactivates the old
- Activating a loop while the playhead is outside its bounds jumps the playhead to the loop start
- Reaching the loop's end jumps back to its start immediately. Note: the `<audio>` element
  can have a small (~tens of ms) gap on this jump; if that turns out to matter for practicing,
  Phase 2's move to Web Audio buffer playback fixes it properly — flagged, not solved in v1
- Manually skipping/rewinding while a loop is active **deactivates the loop** and moves freely
  (default assumption: a manual skip means "let me hear more context," not "keep me penned in").
  A "constrain skip to loop bounds" setting is a likely Phase 2 toggle if the default feels wrong
  in practice
- Editing the active loop's bounds live-updates it without dropping "active" state
- Deleting the active loop turns looping off; playhead stays put
- Loops are clamped to `[0, track duration]` and to a minimum length (0.2s) so you can't create
  an unusable stutter loop by mis-dragging
- `activeLoopId` persists per track, so relaunching the app re-selects (but does not
  auto-*play*) whatever loop you were last working on

**Favorites**
- Star toggle per track in the browser and in the now-playing header
- Filter the browser list to favorites-only

**Global rebindable hotkeys**
- Settings panel: one row per bindable action (play/pause, each skip/rewind increment, toggle
  active loop, next/prev saved loop, toggle favorite, next/prev track), each with a "click
  here, then press a key" capture field. Metronome actions (start/stop, tap-tempo) get added
  to this same panel in Phase 2 once the metronome exists
- Registered via Electron's `globalShortcut` so they fire regardless of window focus
- If a binding can't be registered (already claimed by the OS or another app), show that
  inline next to the row rather than failing silently

## Phase 2 — deepen the core, add the metronome

**Metronome widget** (moved out of the MVP — the transport/loop/hotkey core should be solid
and lived-in before adding a second timing system on top of it)
- Small standalone panel: pendulum arm, animated via CSS transform, swing period driven by BPM
  — the one deliberately skeuomorphic element per the art direction above
- **BPM slider** (drag to set tempo, coarse-to-fine feel like an old metronome's weight-on-arm
  slide) alongside a numeric BPM field for exact entry, plus a tap-tempo button (rolling
  average of last 4 taps) — three ways to set the same value, pick whichever's fastest by feel
- Beats-per-bar selector for the accent beat
- Start/stop, mute/unmute (starts muted — visual only, per your call)

**Tempo map layer**
- Thin lane above the main slider, separate from the loop bands, styled in the slate accent
  so it's never confused with terracotta loop bands
- Click it to drop a marker at that time; set a BPM + optional label
- Segments between markers shown as colored bands
- "Sync metronome to map" toggle: while on, the pendulum's speed jumps to the map's BPM the
  instant the playhead crosses a marker (instant change in v1, no ramp/smoothing — smoothed
  transitions are a nice-to-have within this same phase, not a blocker)

**Everything else in this phase**
- Waveform rendering on the slider instead of a bare progress bar. (Built: peaks are computed
  from the already-decoded Web Audio buffer and drawn on the existing canvas; wavesurfer.js
  was dropped because it wants to own the element and would have fought the custom lanes.)
- Practice speeds: pitch-preserving slow-down toggles (0.5×–0.9× by default, one per rung
  under the rewind ladder, only one active at a time) with matching hotkeys. Implemented as
  a WSOLA time-stretch inside an AudioWorklet that also owns the loop points, so slowed
  playback still wraps exactly. The metronome scales with the speed and shows the effective
  BPM. (Replaced hold-to-scan, which needed a free hand.)
- Waveform cache (`data/waveforms.json`) so a track's shape appears before it finishes
  decoding; a background pass fills it for the whole library.
- Tempo lane sits *below* the loop lane (not above the slider as first planned) and has its
  own list panel next to the loops.
- Topbar "Hotkeys on/off" button plus an always-registered Ctrl+Alt+H, so you can type in
  other apps without quitting.
- Move playback from `<audio>` to Web Audio buffer source for sample-accurate loop boundaries
- Session restore: relaunch reopens the last track at its last position
- "Constrain skip to loop bounds" toggle (see edge case above) if the default bugs you
- Richer library search (built: multi-term search, "with loops" filter)
- Playlists / queue — not started; the only Phase 2 item still open

## Phase 3 — media overlay layer

- Attach an image/GIF/short video to a track, cued to specific timestamps, displayed alongside
  playback — same "layer on the timeline" pattern as loops and tempo, one more lane
- Candidate use: sheet-music page turns synced to playback position

## Phase 4 — real audio analysis

Deliberately pushed late: it's the highest-uncertainty, most infrastructure-heavy phase (an
analysis pipeline, likely a bundled WASM lib or a shelled-out Python helper), and everything
it improves (auto tempo maps, beat-snapped loops) already has a manual path from Phase 1–2.
Build it once the parts it's assisting already exist and are known to be worth automating.
- Automatic tempo/beat detection (offline pass) to auto-populate a tempo map instead of
  hand-placing every marker
- Snap loop and tempo-marker edges to detected beats/bars

## Phase 5 — stretch

- Zoomable waveform / basic spectrogram view
- Export/import a track's practice setup (loops + tempo map) as a shareable JSON file
- `electron-builder` packaging into an actual installable app, if running from source ever
  gets old

## Explicit non-goals for v1

- Not cross-platform tested (Windows-only assumptions are fine — it's your machine)
- No formats beyond `.mp3` until something you own needs otherwise
- No cloud sync, no multi-user, no accounts
- No DRM handling
