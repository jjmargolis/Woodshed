// Spike: choose the AudioContext's latencyHint from the URL, to test whether underruns come
// from Android's small default output buffer. ?latency=playback (or interactive, balanced,
// or seconds such as 0.1). Must run before engine.js constructs its context.
const hint = new URLSearchParams(location.search).get('latency');
if (hint) {
  const value = Number.isFinite(Number(hint)) ? Number(hint) : hint;
  const Native = window.AudioContext;
  window.AudioContext = class extends Native {
    constructor(opts = {}) { super({ latencyHint: value, ...opts }); }
  };
}
export const latencyHint = hint || 'interactive (default)';
