// Player screen (ANDROID.md §4.1): app bar, overview, main lane, readout, nudge row, loop
// row, skip chooser, transport, speed row, loops sheet. Loop semantics are the core's; this
// file only maps taps onto them.
import { state, on, emit, player, saveLibrary, saveSettings, createLoop, quickLoop, setLoopBounds, commitLoop, fileByKey, el, fmtTime } from './core.js';
import { back, go } from './nav.js';
import { rescan } from './scan.js';
import { session } from './session.js';
import { initLanes } from './lanes.js';
import { initLoopsSheet } from './loops-sheet.js';
import { icon, iconButton, fmtTenths, snackbar, fleuron } from './ui.js';
import { removeLoop } from './remove-loop.js';

const QUICK_LOOP_SEC = [5, 10, 20];
const SKIP_CHOICES = 4;
// The speed row is one row of five equal cells. The song's own speed still shows in the readout
// if it was set to some other rate elsewhere.
const SPEEDS = [1, 0.9, 0.8, 0.7, 0.6];

export function initPlayer() {
  let skipSec = 5;
  const sec = (n) => `${n}s`;
  const rateLabel = (r) => (r === 1 ? '1×' : String(r));

  // ---- app bar ----
  const title = el('h1');
  // A menu row that flips a boolean setting and shows a tick while it is on.
  const toggle = (label, key, fallback) => {
    const isOn = () => state.settings[key] ?? fallback;
    const btn = el('button', {
      class: 'btn',
      onclick: () => { state.settings[key] = !isOn(); saveSettings(); },
    });
    const paint = () => { btn.textContent = `${label}${isOn() ? '  ✓' : ''}`; btn.setAttribute('aria-pressed', String(isOn())); };
    on('settings', paint);
    paint();
    return btn;
  };
  const menu = el('div', { class: 'menu', hidden: true },
    el('button', { class: 'btn', text: 'Settings', onclick: () => { menu.hidden = true; go('songs'); } }),
    el('button', { class: 'btn', text: 'Rescan', onclick: () => { menu.hidden = true; rescan(); } }),
    toggle('Keep awake', 'keepAwake', true),
    toggle('Haptics', 'haptics', true),
    toggle('Diagnostics', 'diagnostics', false));
  const appbar = el('header', { class: 'appbar trailing' },
    iconButton('back', 'Back', back), title, fleuron('end-small'),
    iconButton('more', 'More', () => { menu.hidden = !menu.hidden; }), menu);

  // ---- timeline ----
  const overview = el('canvas', { class: 'overview' });
  const lane = el('canvas', { class: 'lane' });
  const timeline = el('div', { class: 'timeline' }, overview, lane);

  // ---- readout ----
  const time = el('span', { class: 'mono time' });
  const speed = el('span', { class: 'mono speed' });
  const allBtn = el('button', { class: 'chip', text: 'Show all', hidden: true, onclick: () => lanes.showAll() });
  const loopChip = el('button', { class: 'chip loopchip', onclick: () => player.toggleLoop() });
  // Deleting the active loop takes two presses: the first arms the button, the second
  // deletes. It disarms by itself after a few seconds, on a tap elsewhere, or when the active
  // loop changes.
  const DISARM_MS = 3000;
  let armedFor = null; // id of the loop the next press deletes
  let disarmTimer = 0;
  const disarm = () => {
    clearTimeout(disarmTimer);
    if (armedFor == null) return;
    armedFor = null;
    render();
  };
  const deleteBtn = el('button', {
    class: 'btn icon delete', html: icon('close'),
    onclick: () => {
      const l = player.activeLoop;
      if (!l) return;
      if (armedFor === l.id) { disarm(); removeLoop(l); return; }
      armedFor = l.id;
      clearTimeout(disarmTimer);
      disarmTimer = setTimeout(disarm, DISARM_MS);
      render();
    },
  });
  const readout = el('div', { class: 'readout' }, time, speed, fleuron('end'), allBtn, loopChip, deleteBtn);

  // ---- nudge row ----
  const edgeLabel = el('button', {
    class: 'btn mono edge',
    onclick: () => { session.edge = session.edge === 'start' ? 'end' : 'start'; emit('ui'); },
  });
  const nudgeBtn = (d) => el('button', { class: 'btn mono', text: `${d > 0 ? '+' : '−'}${Math.abs(d)}s`, onclick: () => nudge(d) });
  const nudgeRow = el('div', { class: 'nudge', hidden: true }, nudgeBtn(-1), nudgeBtn(-0.1), edgeLabel, nudgeBtn(0.1), nudgeBtn(1));

  function nudge(delta) {
    const l = player.activeLoop;
    if (!l || !session.edge) return;
    setLoopBounds(l.id, session.edge === 'start' ? { startSec: l.startSec + delta } : { endSec: l.endSec + delta });
    commitLoop();
  }

  // ---- loop row ----
  const setA = el('button', { class: 'btn', text: 'Set A', onclick: () => {
    const l = player.activeLoop;
    if (l) { setLoopBounds(l.id, { startSec: player.time }); commitLoop(); return; }
    session.pendingA = player.time;
    emit('ui');
  } });
  const setB = el('button', { class: 'btn', text: 'Set B', onclick: () => {
    const l = player.activeLoop;
    if (l) { setLoopBounds(l.id, { endSec: player.time }); commitLoop(); return; }
    if (createLoop(session.pendingA, player.time)) session.pendingA = null;
    else snackbar('Play a little further, then tap Set B.');
    emit('ui');
  } });
  const loopRow = el('div', { class: 'row5' }, setA, setB,
    ...QUICK_LOOP_SEC.map((n) => el('button', { class: 'chip mono', text: `last\n${n}s`, 'aria-label': `Loop the last ${n} seconds`, onclick: () => quickLoop(-n) })));

  // ---- skip chooser + transport ----
  // Five equal cells like every control row: a label, then the four sizes the −/+ buttons can take.
  const skipSeg = el('div', { class: 'row5', role: 'group', 'aria-label': 'Skip size' });
  const skipBack = el('button', { class: 'btn mono skip', onclick: () => player.skip(-skipSec) });
  const skipFwd = el('button', { class: 'btn mono skip', onclick: () => player.skip(skipSec) });
  const playBtn = el('button', { class: 'btn play', onclick: () => player.toggle() });
  const transport = el('div', { class: 'transport' },
    skipBack,
    el('button', { class: 'btn nav', 'aria-label': 'Previous song', html: icon('prev'), onclick: () => player.step(-1) }),
    playBtn,
    el('button', { class: 'btn nav', 'aria-label': 'Next song', html: icon('next'), onclick: () => player.step(1) }),
    skipFwd);

  function renderSkip() {
    const choices = state.settings.skipIncrementsSec.slice(0, SKIP_CHOICES);
    if (!choices.includes(skipSec)) skipSec = choices[Math.min(2, choices.length - 1)];
    skipSeg.replaceChildren(el('span', { class: 'rowlabel', text: 'Skip' }), ...choices.map((n) => el('button', {
      class: `btn mono${n === skipSec ? ' active' : ''}`, text: sec(n), 'aria-pressed': n === skipSec,
      onclick: () => { skipSec = n; renderSkip(); },
    })));
    skipBack.textContent = `−${sec(skipSec)}`;
    skipFwd.textContent = `+${sec(skipSec)}`;
  }

  // ---- speed row ----
  const speedRow = el('div', { class: 'row5', role: 'group', 'aria-label': 'Speed' });
  function renderSpeed() {
    speedRow.replaceChildren(...SPEEDS.map((r) => el('button', {
      class: `chip mono${player.rate === r ? ' active' : ''}`, text: rateLabel(r), 'aria-pressed': player.rate === r,
      onclick: () => (r === 1 ? player.setRate(1) : player.toggleRate(r)),
    })));
  }

  const sheet = initLoopsSheet();
  const node = el('section', { class: 'screen player' },
    appbar, timeline, readout, nudgeRow,
    el('div', { class: 'controls' }, transport, skipSeg, loopRow, speedRow),
    sheet.node);

  const lanes = initLanes(overview, lane, { visible: () => !node.hidden, onFrame: renderReadout });

  function renderReadout() {
    time.textContent = player.loading ? 'Decoding…' : `${fmtTime(player.time)} / ${fmtTime(player.duration)}`;
    allBtn.hidden = !lanes.zoomed();
    readout.classList.toggle('zoomed', lanes.zoomed());
  }

  function render() {
    const f = fileByKey(state.currentKey);
    title.textContent = f ? f.name : 'No song';
    const e = player.entry;
    const l = player.activeLoop;
    if (!l) session.edge = null;
    if (l) session.pendingA = null;

    playBtn.innerHTML = icon(player.playing ? 'pause' : 'play');
    playBtn.setAttribute('aria-label', player.playing ? 'Pause' : 'Play');
    speed.textContent = player.rate === 1 ? '' : `${player.rate}×`;

    loopChip.hidden = !e?.loops.length;
    loopChip.classList.toggle('active', !!l);
    loopChip.setAttribute('aria-pressed', !!l);
    loopChip.replaceChildren(...(l
      ? [el('span', { class: 'name', text: l.name }), el('span', { class: 'mono', text: `${fmtTime(l.startSec)}–${fmtTime(l.endSec)}` })]
      : [el('span', { text: 'Loop off' })]));

    if (armedFor !== (l?.id ?? null)) { armedFor = null; clearTimeout(disarmTimer); }
    deleteBtn.hidden = !l;
    deleteBtn.classList.toggle('armed', armedFor != null);
    deleteBtn.setAttribute('aria-label', armedFor != null ? 'Confirm delete' : 'Delete loop');

    setA.classList.toggle('active', session.pendingA != null);
    setB.disabled = !l && session.pendingA == null;

    nudgeRow.hidden = !session.edge;
    readout.hidden = !!session.edge;
    if (l && session.edge) {
      edgeLabel.textContent = session.edge === 'start' ? `A ${fmtTenths(l.startSec)}` : `B ${fmtTenths(l.endSec)}`;
    }
    renderSpeed();
    renderReadout();
  }

  // Each song keeps its own speed: saved with the song's entry, restored when it opens.
  on('rate', () => {
    const e = player.entry;
    if (e && e.rate !== player.rate) { e.rate = player.rate; saveLibrary({ silent: true }); }
  });
  on('track', () => {
    session.pendingA = null;
    session.edge = null;
    player.setRate(player.entry?.rate || 1);
  });

  on('track loop playstate rate ui library', render);
  on('settings', () => { renderSkip(); render(); });
  on('files', () => { if (state.scanError) snackbar(state.scanError); });

  // A tap anywhere but the nudge row or the lane puts the selected edge away; same for the menu.
  document.addEventListener('pointerdown', (ev) => {
    if (!menu.hidden && !appbar.contains(ev.target)) menu.hidden = true;
    if (armedFor != null && !deleteBtn.contains(ev.target)) disarm();
    if (session.edge && !nudgeRow.contains(ev.target) && ev.target !== lane) { session.edge = null; emit('ui'); }
  });

  renderSkip();
  render();
  return { node, show() { render(); lanes.schedule(); }, hide() { menu.hidden = true; sheet.close(); } };
}
