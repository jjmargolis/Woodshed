// Player-screen state that is not practice data and is never saved: the pending A marker,
// the loop edge the nudge row acts on, and the main lane's zoom window. Changes are
// announced on the 'ui' topic.
export const session = {
  pendingA: null,          // seconds; set by Set A while no loop is active
  edge: null,              // 'start' | 'end' | null
  view: { t0: 0, t1: 0 },  // seconds shown by the main lane
};
