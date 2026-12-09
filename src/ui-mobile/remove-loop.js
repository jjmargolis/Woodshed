// Deleting a loop, with a snackbar that can undo it. Shared by the loops sheet and the Player's
// delete button, so both leave the same way back.
import { state, emit, player, touch, deleteLoop } from './core.js';
import { snackbar } from './ui.js';

export function removeLoop(loop) {
  const e = player.entry;
  const key = state.currentKey;
  const wasActive = e.activeLoopId === loop.id;
  deleteLoop(loop.id);
  snackbar(`Deleted ${loop.name}`, { label: 'Undo', run: () => {
    if (state.currentKey !== key) return;
    e.loops.push(loop);
    touch(key);
    if (wasActive) player.setActiveLoop(loop.id); else emit('loop');
  } });
}
