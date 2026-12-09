// Screen switching on the URL hash, so the system back gesture and the app bar's back
// button are the same thing: history.back().
const screens = new Map();
let current = null;
let depth = 0;        // history entries this session has pushed
let pushing = false;

export function register(name, node, hooks = {}) {
  node.hidden = true;
  screens.set(name, { node, ...hooks });
}

export function go(name) {
  if (name === current) return;
  pushing = true;
  location.hash = name;
}

export function back() {
  if (depth > 0) history.back();
  else location.replace('#library');
}

function sync() {
  const name = screens.has(location.hash.slice(1)) ? location.hash.slice(1) : 'library';
  depth = pushing ? depth + 1 : Math.max(0, depth - 1);
  pushing = false;
  if (name === current) return;
  const from = screens.get(current);
  if (from) { from.node.hidden = true; from.hide?.(); }
  current = name;
  const to = screens.get(name);
  to.node.hidden = false;
  to.show?.();
}

export function start() {
  window.addEventListener('hashchange', sync);
  pushing = true; // the first sync is not a back step
  sync();
  depth = 0;
}
