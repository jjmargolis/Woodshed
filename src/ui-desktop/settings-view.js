// Settings overlay: library folder, skip increments, hotkey bindings with
// press-to-capture fields and inline registration errors.
import { state, api, on, saveSettings } from '../core/state.js';
import { actionList, applyHotkeys } from './hotkeys.js';
import { keyToAccelerator } from './accelerator.js';
import { rescan } from './library-view.js';
import { el, icon } from '../core/format.js';

export function initSettings(root, openBtn) {
  openBtn.innerHTML = icon('gear');
  const close = () => { root.hidden = true; };
  openBtn.addEventListener('click', () => { root.hidden = false; render(); });
  root.addEventListener('click', (ev) => { if (ev.target === root) close(); });

  const section = (title, ...kids) => el('div', { class: 'section' }, el('h4', { text: title }), ...kids);

  function render() {
    const s = state.settings;
    const rootField = el('input', {
      class: 'path', value: s.libraryRoot, spellcheck: 'false',
      onchange: async () => { s.libraryRoot = rootField.value.trim(); saveSettings(); await rescan(); },
    });
    const choose = el('button', {
      class: 'btn small', text: 'Choose…',
      onclick: async () => {
        const p = await api.chooseFolder(s.libraryRoot);
        if (!p) return;
        s.libraryRoot = p;
        saveSettings();
        render();
        await rescan();
      },
    });
    const incField = el('input', {
      class: 'mono', value: s.skipIncrementsSec.join(', '),
      onchange: () => {
        const v = [...new Set(incField.value.split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n) && n > 0))].sort((a, b) => a - b);
        if (!v.length) { incField.value = s.skipIncrementsSec.join(', '); return; }
        s.skipIncrementsSec = v;
        saveSettings();
        applyHotkeys();
        render();
      },
    });
    const ratesField = el('input', {
      class: 'mono', value: s.slowRates.join(', '),
      onchange: () => {
        const v = [...new Set(ratesField.value.split(/[,\s]+/).map(Number).filter((n) => n >= 0.25 && n < 1))].sort((a, b) => a - b);
        if (!v.length) { ratesField.value = s.slowRates.join(', '); return; }
        s.slowRates = v;
        saveSettings();
        applyHotkeys();
        render();
      },
    });
    const constrainCb = el('input', {
      type: 'checkbox', checked: s.constrainSkipToLoop,
      onchange: () => { s.constrainSkipToLoop = constrainCb.checked; saveSettings(); },
    });
    const globalCb = el('input', {
      type: 'checkbox', checked: s.hotkeysEnabled,
      onchange: () => { s.hotkeysEnabled = globalCb.checked; saveSettings(); applyHotkeys(); },
    });

    root.replaceChildren(el('div', { class: 'panel' },
      el('div', { class: 'panel-head' },
        el('h2', { text: 'Settings' }),
        el('button', { class: 'btn icon', html: icon('close'), title: 'Close', onclick: close })),
      section('Library folder', el('div', { class: 'inline' }, rootField, choose)),
      section('Skip increments (seconds)', incField,
        el('p', { class: 'hint', text: 'Comma-separated. Each one gets skip, scan and quick-loop buttons plus hotkey rows.' })),
      section('Practice speeds', ratesField,
        el('p', { class: 'hint', text: 'Fractions of normal speed, slowest first; each gets a toggle button under the rewind ladder and a hotkey row. Pitch is preserved.' })),
      section('Looping',
        el('label', { class: 'check' }, constrainCb, 'Keep skips and scans inside the active loop'),
        el('p', { class: 'hint', text: 'Off: skipping or scanning turns the loop off so you can hear more context.' })),
      section('Hotkeys',
        el('label', { class: 'check' }, globalCb, 'Global: fire even when another app has focus'),
        el('p', { class: 'hint', text: 'Click a key field, then press the key combination. Esc cancels, Backspace clears.' }),
        el('div', { class: 'hotkey-table' }, ...actionList().map(hotkeyRow)))));
  }

  function hotkeyRow(a) {
    const st = state.hotkeyStatus[a.id];
    const bad = st && !st.ok;
    const field = el('button', {
      class: `btn key mono${bad ? ' bad' : ''}`,
      text: state.settings.hotkeys[a.id] || '—',
      onclick: () => capture(a.id, field),
    });
    return el('div', { class: 'hotkey-row' },
      el('span', { class: 'label', text: a.label }),
      field,
      el('span', { class: 'err', text: bad ? st.error : '' }));
  }

  async function capture(actionId, field) {
    if (state.captureActive) return;
    state.captureActive = true;
    field.classList.add('capturing');
    field.textContent = 'press a key…';
    await api.suspendHotkeys(); // otherwise a bound key never reaches this window
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.removeEventListener('keydown', onKey, true);
      field.removeEventListener('blur', finish);
      state.captureActive = false;
      saveSettings();
      applyHotkeys(); // re-registers and triggers a re-render via 'hotkeyStatus'
    };
    const onKey = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.key === 'Escape') return finish();
      if ((ev.key === 'Backspace' || ev.key === 'Delete') && !ev.ctrlKey && !ev.altKey && !ev.shiftKey) {
        state.settings.hotkeys[actionId] = '';
        return finish();
      }
      const acc = keyToAccelerator(ev);
      if (!acc) return; // modifier only: keep waiting
      state.settings.hotkeys[actionId] = acc;
      finish();
    };
    window.addEventListener('keydown', onKey, true);
    field.addEventListener('blur', finish);
  }

  on('hotkeyStatus', () => { if (!root.hidden && !state.captureActive) render(); });
}
