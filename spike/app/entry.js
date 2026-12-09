// App entry while the spikes run (ANDROID.md §6): the mobile UI inside the Capacitor shell on
// the Android adapter, with the measurement overlays: the HUD, the report of what the audio
// did while the screen was off, and the folder-walk time.
import '../phone/errors.js';
import '../../src/platform/android/adapter.js';
import '../phone/latency.js';
import '../phone/hud.js';
import './lock-report.js';
import './scan-report.js';

// The overlays show only while the Player menu's Diagnostics setting is on.
document.head.append(Object.assign(document.createElement('style'), {
  textContent: 'body:not(.diagnostics) .diagnostic { display: none !important; }',
}));

// The UI loads after the adapter: the core reads window.woodshed as its modules load.
const { on } = await import('../../src/ui-mobile/core.js');
await import('../../src/ui-mobile/main.js');
const settings = await window.woodshed.getSettings(); // the object the UI edits in place
const showOverlays = () => document.body.classList.toggle('diagnostics', settings.diagnostics === true);
on('settings', showOverlays);
showOverlays();
