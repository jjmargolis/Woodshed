// Bindable actions, dispatch, and registration with the main process.
// Global mode: main registers system-wide shortcuts and sends 'hotkey' events.
// In-window mode: this module matches keydown itself. The "hotkeys on/off"
// binding stays registered globally either way so the toggle always works.
import { state, api, emit, on, saveSettings, toggleFavorite } from '../core/state.js';
import { player } from '../core/player.js';
import { metronome } from '../core/metronome.js';
import { keyToAccelerator } from './accelerator.js';
import { el, icon } from '../core/format.js';

const SKIP_RE = /^skip(Forward|Back):([\d.]+)$/;
const SPEED_RE = /^speed:([\d.]+)$/;
const TOGGLE = 'hotkeysToggle';

export function actionList() {
  const incs = state.settings.skipIncrementsSec;
  const rates = [...(state.settings.slowRates || [])].sort((a, b) => a - b);
  return [
    { id: 'playPause', label: 'Play / pause' },
    { id: 'prevTrack', label: 'Previous track' },
    { id: 'nextTrack', label: 'Next track' },
    ...incs.flatMap((n) => [
      { id: `skipBack:${n}`, label: `Back ${n}s` },
      { id: `skipForward:${n}`, label: `Forward ${n}s` },
    ]),
    ...rates.map((r) => ({ id: `speed:${r}`, label: `Speed ${r}× (toggle)` })),
    { id: 'speedNormal', label: 'Speed 1× (normal)' },
    { id: 'toggleLoop', label: 'Toggle active loop' },
    { id: 'prevLoop', label: 'Previous saved loop' },
    { id: 'nextLoop', label: 'Next saved loop' },
    { id: 'toggleFavorite', label: 'Toggle favorite' },
    { id: 'metronomeToggle', label: 'Metronome start / stop' },
    { id: 'tapTempo', label: 'Tap tempo' },
    { id: TOGGLE, label: 'Hotkeys on / off (always global)' },
  ];
}

export function dispatch(action) {
  let m = SKIP_RE.exec(action);
  if (m) return player.skip((m[1] === 'Back' ? -1 : 1) * parseFloat(m[2]));
  m = SPEED_RE.exec(action);
  if (m) return player.toggleRate(parseFloat(m[1]));
  switch (action) {
    case 'playPause': return player.toggle();
    case 'prevTrack': return player.step(-1);
    case 'nextTrack': return player.step(1);
    case 'speedNormal': return player.setRate(1);
    case 'toggleLoop': return player.toggleLoop();
    case 'prevLoop': return player.cycleLoop(-1);
    case 'nextLoop': return player.cycleLoop(1);
    case 'toggleFavorite': return toggleFavorite(state.currentKey);
    case 'metronomeToggle': return metronome.toggle();
    case 'tapTempo': return metronome.tap();
    case TOGGLE: return setHotkeysEnabled(!state.settings.hotkeysEnabled);
    default: return undefined;
  }
}

export function setHotkeysEnabled(enabled) {
  state.settings.hotkeysEnabled = !!enabled;
  saveSettings();
  applyHotkeys();
}

export async function applyHotkeys() {
  const bindings = {};
  const hk = state.settings.hotkeys;
  if (state.settings.hotkeysEnabled) {
    for (const a of actionList()) bindings[a.id] = hk[a.id] || '';
  } else if (hk[TOGGLE]) {
    bindings[TOGGLE] = hk[TOGGLE];
  }
  state.hotkeyStatus = await api.applyHotkeys(bindings);
  emit('hotkeyStatus');
}

function isTyping(t) {
  return t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

export function initHotkeys(toggleBtn) {
  api.onHotkey(dispatch);
  document.addEventListener('keydown', (ev) => {
    if (state.captureActive || isTyping(ev.target)) return;
    const acc = keyToAccelerator(ev);
    if (!acc) return;
    const hit = actionList().find((a) => state.settings.hotkeys[a.id] === acc);
    if (!hit) return;
    // Stop the browser default (Space scrolling / re-clicking a focused button).
    // In global mode the main process already fired the action; otherwise fire it here.
    ev.preventDefault();
    const handledGlobally = state.settings.hotkeysEnabled || hit.id === TOGGLE;
    if (!handledGlobally) dispatch(hit.id);
  });

  // Topbar toggle so you can type elsewhere without closing Woodshed.
  function renderToggle() {
    const onNow = state.settings.hotkeysEnabled;
    toggleBtn.replaceChildren(el('span', { html: icon('keyboard') }), el('span', { text: onNow ? 'Hotkeys on' : 'Hotkeys off' }));
    toggleBtn.classList.toggle('active', onNow);
    const key = state.settings.hotkeys[TOGGLE];
    toggleBtn.title = onNow
      ? `Global hotkeys are live${key ? ` (${key} toggles)` : ''}. Click to release them so other apps get the keys.`
      : `Hotkeys work only while Woodshed is focused${key ? ` (${key} toggles)` : ''}. Click to make them global again.`;
  }
  toggleBtn.addEventListener('click', () => setHotkeysEnabled(!state.settings.hotkeysEnabled));
  on('settings', renderToggle);
  renderToggle();
  applyHotkeys();
}
