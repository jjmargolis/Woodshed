// Library screen: the picked songs, searchable. Tapping a row opens it in the Player.
import { state, api, on, player, saveSettings, el, fmtTime } from './core.js';
import { go } from './nav.js';
import { rescan, shownFiles } from './scan.js';
import { fleuron } from './ui.js';

export async function chooseMusicFolder() {
  const picked = await api.chooseFolder(state.settings.libraryRoot);
  if (!picked) return false;
  state.settings.libraryRoot = picked;
  saveSettings();
  await rescan();
  return true;
}

export function initLibrary() {
  const filter = { text: '', withLoops: false };
  const search = el('input', {
    class: 'search', type: 'search', placeholder: 'Search songs', 'aria-label': 'Search songs',
    oninput: () => { filter.text = search.value.trim().toLowerCase(); render(); },
  });
  const loopsChip = el('button', {
    class: 'chip', text: 'With loops',
    onclick: () => { filter.withLoops = !filter.withLoops; render(); },
  });
  const tools = el('div', { class: 'toolbar' }, search, loopsChip);
  const list = el('div', { class: 'list' });
  const node = el('section', { class: 'screen' },
    el('header', { class: 'appbar ornate' },
      el('h1', { text: 'Woodshed' }),
      fleuron('inline'),
      el('button', { class: 'btn', text: 'Songs', onclick: () => go('songs') })),
    tools, list);

  function empty(hint, label, action) {
    return el('div', { class: 'empty' },
      fleuron('centre'),
      el('p', { text: hint }),
      label && el('button', { class: 'btn solid', text: label, onclick: action }));
  }

  function row(f) {
    const e = state.library.tracks[f.key];
    const n = e?.loops.length || 0;
    const sub = [f.folder, n && `${n} ${n === 1 ? 'loop' : 'loops'}`].filter(Boolean).join(' · ');
    return el('button', {
      class: `row${f.key === state.currentKey ? ' current' : ''}`,
      onclick: () => {
        if (f.key !== state.currentKey) player.load(f.key, { autoplay: false });
        go('player');
      },
    },
      el('span', { class: 'meta' },
        el('span', { class: 'name', text: f.name }),
        el('span', { class: 'sub', text: sub || '—' })),
      el('span', { class: 'mono dur', text: e?.durationSec != null ? fmtTime(e.durationSec) : '' }));
  }

  function render() {
    loopsChip.classList.toggle('active', filter.withLoops);
    loopsChip.setAttribute('aria-pressed', filter.withLoops);
    const shown = shownFiles();
    tools.hidden = !shown.length;
    if (state.scanning && !state.files.length) return list.replaceChildren(empty('Scanning…'));
    if (!state.settings.libraryRoot) {
      return list.replaceChildren(empty('Choose the folder that holds your practice MP3s.', 'Music folder',
        async () => { if (await chooseMusicFolder()) go('songs'); }));
    }
    if (state.scanError) return list.replaceChildren(empty(state.scanError, 'Music folder', chooseMusicFolder));
    if (!shown.length) return list.replaceChildren(empty('No songs picked yet. Pick the ones you are working on.', 'Pick songs', () => go('songs')));

    const terms = filter.text.split(/\s+/).filter(Boolean);
    const files = shown.filter((f) => {
      const hay = `${f.name} ${f.folder}`.toLowerCase();
      return terms.every((t) => hay.includes(t)) && (!filter.withLoops || state.library.tracks[f.key]?.loops.length);
    });
    state.visibleKeys = files.map((f) => f.key);
    list.replaceChildren(...(files.length ? [...files.map(row), fleuron('tail')] : [empty('No songs match.')]));
  }

  on('files library track settings', render);
  return { node, show: render };
}
