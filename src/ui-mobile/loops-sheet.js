// Loops sheet (ANDROID.md §4.1 item 9): a bottom sheet that peeks with the loop count and
// opens to the track's loops. Tap a row to activate, swipe it left to delete (with undo),
// tap the pencil to rename, recolor or delete.
import { state, on, emit, player, touch, updateLoop, deleteLoop, LOOP_COLORS, el } from './core.js';
import { icon, iconButton, fmtTenths, snackbar } from './ui.js';

const SWIPE_DELETE_PX = 96;

export function initLoopsSheet() {
  const label = el('span', { class: 'peek-label' });
  const peek = el('button', { class: 'peek', 'aria-expanded': 'false', onclick: () => setOpen(!node.classList.contains('open')) },
    el('span', { class: 'grip' }), label);
  const list = el('div', { class: 'list' });
  const scrim = el('div', { class: 'sheet-scrim', onclick: () => setOpen(false) });
  const sheet = el('div', { class: 'sheet' }, peek, list);
  const node = el('div', { class: 'sheet-host' }, scrim, sheet);

  function setOpen(open) {
    node.classList.toggle('open', open);
    peek.setAttribute('aria-expanded', open);
  }

  function remove(loop) {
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

  function row(l, active) {
    const r = el('div', { class: `loop-row${active ? ' active' : ''}` },
      el('button', { class: 'loop-main', onclick: () => { player.setActiveLoop(l.id); setOpen(false); } },
        el('span', { class: 'dot', style: `background:${l.color}` }),
        el('span', { class: 'meta' },
          el('span', { class: 'name', text: l.name }),
          el('span', { class: 'sub mono', text: `${fmtTenths(l.startSec)}–${fmtTenths(l.endSec)}` })),
        el('span', { class: 'mono dur', text: `${(l.endSec - l.startSec).toFixed(1)}s` })),
      iconButton('pencil', 'Edit loop', () => edit(l)));
    // Horizontal swipe; vertical movement stays with the list's own scrolling (touch-action: pan-y).
    let x0 = null;
    r.addEventListener('pointerdown', (ev) => { x0 = ev.clientX; });
    r.addEventListener('pointermove', (ev) => {
      if (x0 == null) return;
      const dx = Math.min(0, ev.clientX - x0);
      if (dx < -8) r.setPointerCapture(ev.pointerId);
      r.style.transform = dx < -8 ? `translateX(${dx}px)` : '';
    });
    const end = (ev) => {
      if (x0 == null) return;
      const dx = ev.clientX - x0;
      x0 = null;
      r.style.transform = '';
      if (ev.type === 'pointerup' && dx < -SWIPE_DELETE_PX) remove(l);
    };
    r.addEventListener('pointerup', end);
    r.addEventListener('pointercancel', end);
    return r;
  }

  function edit(l) {
    const close = () => host.remove();
    const name = el('input', { class: 'search', value: l.name, 'aria-label': 'Loop name', maxlength: 40,
      onchange: () => updateLoop(l.id, { name: name.value.trim() || l.name }) });
    const swatches = el('div', { class: 'swatches' });
    const paint = () => swatches.replaceChildren(...LOOP_COLORS.map((c) => el('button', {
      class: `swatch${c === l.color ? ' on' : ''}`, style: `background:${c}`, 'aria-label': `Color ${LOOP_COLORS.indexOf(c) + 1}`,
      'aria-pressed': c === l.color, html: c === l.color ? icon('check') : '',
      onclick: () => { updateLoop(l.id, { color: c }); paint(); },
    })));
    paint();
    const host = el('div', { class: 'scrim bottom', onclick: (ev) => { if (ev.target === host) close(); } },
      el('div', { class: 'dialog' },
        el('h2', { text: 'Edit loop' }),
        name, swatches,
        el('div', { class: 'dialog-actions' },
          el('button', { class: 'btn', text: 'Delete', onclick: () => { close(); remove(l); } }),
          el('button', { class: 'btn solid', text: 'Done', onclick: () => { name.blur(); close(); } }))));
    document.body.append(host);
  }

  function render() {
    const e = player.entry;
    const loops = [...(e?.loops || [])].sort((a, b) => a.startSec - b.startSec);
    const active = player.activeLoop;
    label.replaceChildren(
      el('span', { text: active ? active.name : 'Loops' }),
      el('span', { class: 'mono', text: String(loops.length) }));
    list.replaceChildren(...(loops.length
      ? loops.map((l) => row(l, l === active))
      : [el('div', { class: 'empty' }, el('p', { text: 'No loops yet. Play, tap Set A, then Set B.' }))]));
  }

  on('track loop library', render);
  render();
  return { node, close: () => setOpen(false) };
}
