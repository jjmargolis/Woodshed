// Spike 2 entry (ANDROID.md §6): the mobile UI inside the Capacitor shell. The file source is
// still spike 1's picker adapter; what is new is the bridge to the native playback service
// and a report of what the audio did while the screen was off.
import '../phone/errors.js';
import '../phone/adapter.js';
import '../phone/latency.js';
import '../phone/hud.js';
import './lock-report.js';

// The UI and the media bridge load after the adapter: the core reads window.woodshed as its
// modules load.
await import('../../src/ui-mobile/main.js');
await import('./media.js');
