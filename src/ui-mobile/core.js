// The shared core as the mobile UI sees it. Every import of engine, loop and state code goes
// through this file, so a move of the shared core (ANDROID.md §2) is an
// edit to these paths and nothing else.
export { state, api, on, emit, entry, fileByKey, fingerprint, touch, saveLibrary, saveSettings } from '../core/state.js';
export { player } from '../core/player.js';
export { createLoop, quickLoop, setLoopBounds, commitLoop, updateLoop, deleteLoop, LOOP_COLORS } from '../core/loops.js';
export { clamp, fmtTime, el, icon } from '../core/format.js';
