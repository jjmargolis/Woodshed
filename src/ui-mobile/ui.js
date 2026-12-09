// Small shared pieces: icons the core set lacks, time with tenths, snackbar, confirm dialog.
import { el, icon as coreIcon } from './core.js';
import * as FLEURONS from './fleurons.js';

const PATHS = {
  back: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  more: '<circle cx="12" cy="5.5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="18.5" r="1.2" fill="currentColor"/>',
  pencil: '<path d="M4.5 19.5l1-4.5L16 4.5l3.5 3.5L9 18.5zM14 6.5l3.5 3.5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
};
export function icon(name) {
  if (!PATHS[name]) return coreIcon(name);
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
}

// m:ss.d, the precision loop edges are placed at.
export function fmtTenths(s) {
  const t = Math.max(0, Math.round((s || 0) * 10));
  return `${Math.floor(t / 600)}:${String(Math.floor(t / 10) % 60).padStart(2, '0')}.${t % 10}`;
}

export function iconButton(name, label, onclick) {
  return el('button', { class: 'btn icon', 'aria-label': label, html: icon(name), onclick });
}

// A fleuron in its slot: 'centre' over an empty screen, 'tail' under a list, 'rule' under a
// heading or hint. Three slots live in the spare width of a bar, take what the text leaves and
// disappear when that is too little: 'inline' centred, 'end' and 'end-small' against the right.
// Ornament only, so taps pass through it and screen readers skip it.
const FLEURON = {
  centre: FLEURONS.SCROLL, tail: FLEURONS.VINE, rule: FLEURONS.RULE,
  inline: FLEURONS.SPRIG, end: FLEURONS.TRAIL, 'end-small': FLEURONS.TRAIL_SMALL,
};
export function fleuron(slot) {
  return el('div', { class: `fleuron ${slot}`, 'aria-hidden': 'true', html: FLEURON[slot] });
}

let bar = null;
let barTimer = 0;
// One snackbar at a time; a new one replaces the old. action: { label, run }.
export function snackbar(text, action) {
  bar?.remove();
  clearTimeout(barTimer);
  const mine = bar = el('div', { class: 'snackbar', role: 'status' }, el('span', { text }),
    action && el('button', { class: 'btn', text: action.label, onclick: () => { mine.remove(); action.run(); } }));
  document.body.append(mine);
  barTimer = setTimeout(() => mine.remove(), action ? 6000 : 3000);
}

// Resolves true when the confirm button is tapped, false on cancel or a tap on the scrim.
export function confirmDialog({ title, body, confirm }) {
  return new Promise((resolve) => {
    const close = (v) => { scrim.remove(); resolve(v); };
    const scrim = el('div', { class: 'scrim', onclick: (ev) => { if (ev.target === scrim) close(false); } },
      el('div', { class: 'dialog centered', role: 'alertdialog' },
        el('h2', { text: title }),
        fleuron('rule'),
        el('p', { text: body }),
        el('div', { class: 'dialog-actions' },
          el('button', { class: 'btn', text: 'Cancel', onclick: () => close(false) }),
          el('button', { class: 'btn solid', text: confirm, onclick: () => close(true) }))));
    document.body.append(scrim);
  });
}
