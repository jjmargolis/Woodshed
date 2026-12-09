// Saved-loops panel for the current track: rename, recolor, delete, activate.
import { state, on } from '../core/state.js';
import { player } from '../core/player.js';
import { updateLoop, deleteLoop } from '../core/loops.js';
import { el, fmtTime, icon } from '../core/format.js';

export function initLoopManager(root) {
  function row(l) {
    const active = l.id === player.entry.activeLoopId;
    const name = el('input', {
      class: 'name', value: l.name, title: 'Rename',
      onclick: (ev) => ev.stopPropagation(),
      onchange: () => updateLoop(l.id, { name: name.value.trim() || l.name }),
    });
    const color = el('input', {
      type: 'color', value: l.color, title: 'Color',
      onclick: (ev) => ev.stopPropagation(),
      onchange: () => updateLoop(l.id, { color: color.value }),
    });
    return el('div', {
      class: `loop-row${active ? ' active' : ''}`,
      title: active ? 'Click to turn off' : 'Click to activate',
      onclick: () => player.setActiveLoop(active ? null : l.id),
    },
    color,
    name,
    el('span', { class: 'mono range', text: `${fmtTime(l.startSec)} – ${fmtTime(l.endSec)}` }),
    el('span', { class: 'mono len', text: `${(l.endSec - l.startSec).toFixed(1)}s` }),
    el('button', {
      class: 'btn icon small', html: icon('close'), title: 'Delete loop',
      onclick: (ev) => { ev.stopPropagation(); deleteLoop(l.id); },
    }));
  }

  function render() {
    const e = player.entry;
    const loops = e ? [...e.loops].sort((a, b) => a.startSec - b.startSec) : [];
    root.replaceChildren(
      el('h3', { text: 'Loops' }),
      loops.length
        ? el('div', { class: 'loop-list' }, ...loops.map(row))
        : el('p', { class: 'hint', text: state.currentKey
          ? 'No loops yet. Drag across the lane under the seek bar, or use a ⟲ button to loop the next or last few seconds.'
          : 'Pick a track to see its loops.' }));
  }

  on('loop track library', render);
  render();
}
