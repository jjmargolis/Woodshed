// Metronome panel: the one skeuomorphic element (a wooden pendulum body with a
// swinging arm), plus BPM slider/field/tap, beats-per-bar, start/stop, mute, sync,
// and the effective tempo when the track is slowed down.
import { on } from '../core/state.js';
import { metronome } from '../core/metronome.js';
import { player } from '../core/player.js';
import { MIN_BPM, MAX_BPM } from '../core/tempo.js';
import { el, icon } from '../core/format.js';

const PENDULUM = `
<svg class="pendulum" viewBox="0 0 120 210" aria-hidden="true">
  <polygon points="28,200 92,200 76,14 44,14" fill="#9B6B3F" stroke="#2A241C" stroke-width="1.2"/>
  <polygon points="36,192 84,192 71,24 49,24" fill="#B8865A"/>
  <rect x="57" y="34" width="6" height="132" fill="#2A241C" rx="1"/>
  <g stroke="#2A241C" stroke-width="1">
    <path d="M50 44h6M64 44h6M50 64h6M64 64h6M50 84h6M64 84h6M50 104h6M64 104h6M50 124h6M64 124h6M50 144h6M64 144h6"/>
  </g>
  <g class="arm">
    <line x1="60" y1="172" x2="60" y2="26" stroke="#2A241C" stroke-width="2.5" stroke-linecap="round"/>
    <rect class="weight" x="52" y="90" width="16" height="11" fill="#2A241C" rx="1"/>
  </g>
  <circle cx="60" cy="172" r="4.5" fill="#2A241C"/>
</svg>`;

export function initMetronome(root) {
  root.innerHTML = `<h3>Metronome</h3><div class="metro-body">${PENDULUM}<div class="metro-controls"></div></div>`;
  const arm = root.querySelector('.arm');
  const weight = root.querySelector('.weight');
  const controls = root.querySelector('.metro-controls');

  const slider = el('input', { type: 'range', min: MIN_BPM, max: MAX_BPM, step: 1, class: 'bpm-slider', title: 'Tempo',
    oninput: () => metronome.setBpm(Number(slider.value)) });
  const field = el('input', { type: 'number', min: MIN_BPM, max: MAX_BPM, class: 'mono bpm-field', title: 'Written tempo (BPM)',
    onchange: () => metronome.setBpm(Number(field.value)) });
  const fromMap = el('span', { class: 'badge slate', text: 'map', title: 'Tempo comes from the track’s tempo map' });
  const effective = el('div', { class: 'effective mono' });
  const dots = el('div', { class: 'beats' });
  const beatsSel = el('select', { title: 'Beats per bar', onchange: () => metronome.setBeatsPerBar(Number(beatsSel.value)) },
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 12].map((n) => el('option', { value: n, text: `${n}/bar` })));
  const tapBtn = el('button', { class: 'btn small', text: 'Tap', title: 'Tap tempo (T)', onclick: () => metronome.tap() });
  const runBtn = el('button', { class: 'btn small run', onclick: () => metronome.toggle() });
  const muteBtn = el('button', { class: 'btn icon', onclick: () => metronome.setMuted(!metronome.muted) });
  const syncCb = el('input', { type: 'checkbox', onchange: () => metronome.setSyncToMap(syncCb.checked) });

  controls.append(
    el('div', { class: 'bpm-row' }, field, el('span', { class: 'unit', text: 'bpm' }), fromMap),
    slider,
    effective,
    dots,
    el('div', { class: 'metro-row' }, runBtn, tapBtn, beatsSel, muteBtn),
    el('label', { class: 'check' }, syncCb, 'Sync to tempo map'));

  function renderTempo() {
    const base = metronome.baseBpm;
    const bpm = metronome.bpm;
    slider.value = base;
    if (document.activeElement !== field) field.value = base;
    fromMap.hidden = !metronome.fromMap;
    slider.disabled = field.disabled = metronome.fromMap;
    const r = player.rate;
    effective.textContent = r === 1 ? '' : `× ${r} speed → ${Math.round(bpm)} bpm`;
    effective.hidden = r === 1;
    // Slow tempo = weight high on the arm, like the real thing.
    weight.setAttribute('y', 40 + ((Math.min(MAX_BPM, Math.max(MIN_BPM, bpm)) - MIN_BPM) / (MAX_BPM - MIN_BPM)) * 105);
    root.style.setProperty('--beat', `${60 / bpm}s`);
    if (metronome.running) restartSwing();
  }

  function restartSwing() {
    arm.style.animation = 'none';
    void arm.getBoundingClientRect();
    arm.style.animation = '';
  }

  function renderState() {
    root.classList.toggle('running', metronome.running);
    runBtn.textContent = metronome.running ? 'Stop' : 'Start';
    runBtn.classList.toggle('active', metronome.running);
    muteBtn.innerHTML = icon(metronome.muted ? 'muted' : 'sound');
    muteBtn.title = metronome.muted ? 'Click is silent. Click to hear it' : 'Click is audible. Click to silence';
    beatsSel.value = metronome.beatsPerBar;
    syncCb.checked = metronome.syncToMap;
    dots.replaceChildren(...Array.from({ length: metronome.beatsPerBar }, (_, i) =>
      el('span', { class: `dot${i === 0 ? ' accent' : ''}` })));
    if (metronome.running) restartSwing();
  }

  on('tempo', renderTempo);
  on('metronome', renderState);
  on('beat', (b) => {
    [...dots.children].forEach((d, i) => d.classList.toggle('on', i === b));
  });
  on('tap', () => { tapBtn.classList.add('tapped'); setTimeout(() => tapBtn.classList.remove('tapped'), 120); });
  renderState();
  renderTempo();
}
