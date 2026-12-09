// App entry while the spikes run (ANDROID.md §6): the mobile UI inside the Capacitor shell on
// the Android adapter, with the measurement overlays: the HUD, the report of what the audio
// did while the screen was off, and the folder-walk time.
import '../phone/errors.js';
import '../../src/platform/android/adapter.js';
import '../phone/latency.js';
import '../phone/hud.js';
import './lock-report.js';
import './scan-report.js';

// The UI and the media bridge load after the adapter: the core reads window.woodshed as its
// modules load.
await import('../../src/ui-mobile/main.js');
await import('./media.js');
