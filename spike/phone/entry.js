// Spike entry: error banner, browser stand-in for window.woodshed, latencyHint override,
// HUD, then the mobile UI. The UI is imported dynamically because the core reads
// window.woodshed as its modules load.
import './errors.js';
import './adapter.js';
import './latency.js';
import './hud.js';

await import('../../src/ui-mobile/main.js');
