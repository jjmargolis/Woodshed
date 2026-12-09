// The player's dealings with the device around it (ANDROID.md §2 and §4.4): the media session
// on the lock screen, keeping the screen awake, and haptic ticks. Each is an optional method
// of the platform adapter, so on a platform without one the hook does nothing.
import { player, state, api, on, fileByKey } from './core.js';

// The media session starts on the first Play, which is a tap, so the app is in the foreground
// as Android requires. From then on every change of track, loop or play state is pushed.
let started = false;
function pushMediaSession() {
  if (!state.currentKey || (!started && !player.playing)) return;
  started = true;
  api.mediaSession?.({
    title: fileByKey(state.currentKey)?.name ?? state.currentKey,
    loop: player.activeLoop?.name ?? '',
    playing: player.playing,
  });
}
on('playstate track loop', pushMediaSession);

// Requests from the lock screen, the notification shade, a headset button, or Android itself
// (a phone call, headphones unplugged).
api.onMediaAction?.((action) => {
  if (action === 'play') player.play();
  else if (action === 'pause') player.pause();
  else if (action === 'toggleLoop') player.toggleLoop();
});

// The screen stays on while music plays, unless the setting is off.
on('playstate settings', () => api.keepAwake?.({ on: player.playing && state.settings.keepAwake !== false }));

// One tick when a loop becomes the active one: on creating it or on choosing it.
let lastActiveId = null;
on('loop track', () => {
  const id = player.activeLoop?.id ?? null;
  if (id && id !== lastActiveId && state.settings.haptics !== false) api.haptic?.();
  lastActiveId = id;
});
