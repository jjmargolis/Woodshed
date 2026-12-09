// Tempo-map panel for the current track: one row per marker (time, BPM, label,
// delete). Clicking a row jumps the playhead to that marker.
import { state, on } from '../core/state.js';
import { player } from '../core/player.js';
import { sortedMarkers, updateMarker, deleteMarker, MIN_BPM, MAX_BPM } from '../core/tempo.js';
import { el, fmtTime, icon } from '../core/format.js';

export function initTempoManager(root) {
  function row(m) {
    const bpm = el('input', {
      type: 'number', class: 'mono bpm', min: MIN_BPM, max: MAX_BPM, value: m.bpm, title: 'BPM from this point',
      onclick: (ev) => ev.stopPropagation(),
      onchange: () => updateMarker(m.id, { bpm: Number(bpm.value) }),
    });
    const label = el('input', {
      class: 'name', value: m.label || '', placeholder: 'section', title: 'Label',
      onclick: (ev) => ev.stopPropagation(),
      onchange: () => updateMarker(m.id, { label: label.value.trim() }),
    });
    return el('div', { class: 'loop-row tempo-row', title: 'Click to jump here', onclick: () => player.seek(m.timeSec, { manual: true }) },
      el('span', { class: 'mono range', text: fmtTime(m.timeSec) }),
      bpm,
      label,
      el('button', {
        class: 'btn icon small', html: icon('close'), title: 'Delete marker',
        onclick: (ev) => { ev.stopPropagation(); deleteMarker(m.id); },
      }));
  }

  function render() {
    const marks = sortedMarkers();
    root.replaceChildren(
      el('h3', { text: 'Tempo map' }),
      marks.length
        ? el('div', { class: 'loop-list' }, ...marks.map(row))
        : el('p', { class: 'hint', text: state.currentKey
          ? 'No tempo markers. Click in the slate lane under the loops to drop one at the metronome’s tempo; drag markers to move them.'
          : 'Pick a track to see its tempo map.' }));
  }

  on('tempo track library', render);
  render();
}
