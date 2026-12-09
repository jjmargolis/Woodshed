// Wires the player to the native playback service through the Woodshed plugin: the two
// additions ANDROID.md §2 makes to the platform contract, mediaSession(state) going out and
// media actions (lock screen, notification shade, headset button) coming back.
import { registerPlugin } from '@capacitor/core';
import { player, state, on, fileByKey } from '../../src/ui-mobile/core.js';

const Woodshed = registerPlugin('Woodshed');

// The service starts on the first Play, which is a tap, so the app is in the foreground as
// Android requires. From then on every change of track, loop or play state is pushed.
let started = false;
function push() {
  if (!state.currentKey || (!started && !player.playing)) return;
  started = true;
  Woodshed.mediaSession({
    title: fileByKey(state.currentKey)?.name ?? state.currentKey,
    loop: player.activeLoop?.name ?? '',
    playing: player.playing,
  });
}
on('playstate track loop', push);

Woodshed.addListener('mediaAction', ({ action }) => {
  if (action === 'play') player.play();
  else if (action === 'pause') player.pause();
});
