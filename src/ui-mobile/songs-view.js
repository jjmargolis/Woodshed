// Settings > Songs: the only place that decides which tracks the app shows (ANDROID.md §4.2).
// Edits are staged and take effect on Apply; leaving without it discards them.
import { state, api, on, emit, saveSettings, el } from './core.js';
import { back } from './nav.js';
import { allFiles, probeDurations } from './scan.js';
import { chooseMusicFolder } from './library-view.js';
import { iconButton, snackbar, confirmDialog, fleuron } from './ui.js';

export function initSongs() {
  let staged = new Set();
  let applied = false;
  let text = '';

  const shown = () => new Set(state.settings.shownKeys);
  const removed = () => state.settings.shownKeys.filter((k) => !staged.has(k));
  const dirty = () => removed().length > 0 || [...staged].some((k) => !shown().has(k));

  const search = el('input', {
    class: 'search', type: 'search', placeholder: 'Search songs', 'aria-label': 'Search songs',
    oninput: () => { text = search.value.trim().toLowerCase(); render(); },
  });
  const folderPath = el('span', { class: 'sub' });
  const list = el('div', { class: 'list' });
  const applyBtn = el('button', { class: 'btn solid wide', onclick: apply });
  const node = el('section', { class: 'screen' },
    el('header', { class: 'appbar ornate' }, iconButton('back', 'Back', back), el('h1', { text: 'Songs' }), fleuron('inline')),
    el('div', { class: 'folder-row' },
      el('span', { class: 'meta' }, el('span', { class: 'name', text: 'Music folder' }), folderPath),
      el('button', { class: 'btn', text: 'Change', onclick: chooseMusicFolder })),
    el('div', { class: 'toolbar' }, search),
    list,
    el('footer', { class: 'actionbar' }, applyBtn));

  function refresh() {
    const n = staged.size;
    applyBtn.textContent = `Apply · ${n} ${n === 1 ? 'song' : 'songs'}`;
    applyBtn.disabled = !dirty();
    const was = shown();
    for (const r of list.querySelectorAll('.pick')) {
      const on = staged.has(r.dataset.key);
      r.querySelector('input').checked = on;
      r.classList.toggle('unpicking', !on && was.has(r.dataset.key));
    }
    for (const h of list.querySelectorAll('.group')) {
      const keys = h.dataset.keys.split('\n');
      h.querySelector('.count').textContent = `${keys.filter((k) => staged.has(k)).length} of ${keys.length}`;
    }
  }

  function setAll(keys, on) {
    for (const k of keys) on ? staged.add(k) : staged.delete(k);
    refresh();
  }

  function render() {
    const root = state.settings.libraryRoot;
    folderPath.textContent = root ? (api.folderLabel?.(root) ?? root) : 'Not chosen';
    const terms = text.split(/\s+/).filter(Boolean);
    const groups = new Map();
    for (const f of allFiles()) {
      if (!terms.every((t) => `${f.name} ${f.folder}`.toLowerCase().includes(t))) continue;
      if (!groups.has(f.folder)) groups.set(f.folder, []);
      groups.get(f.folder).push(f);
    }
    const nodes = [];
    for (const [folder, files] of groups) {
      const keys = files.map((f) => f.key);
      nodes.push(el('div', { class: 'group', 'data-keys': keys.join('\n') },
        el('span', { class: 'meta' }, el('span', { class: 'name', text: folder || 'Top level' }), el('span', { class: 'sub mono count' })),
        fleuron('inline'),
        el('button', { class: 'btn', text: 'All', onclick: () => setAll(keys, true) }),
        el('button', { class: 'btn', text: 'None', onclick: () => setAll(keys, false) })));
      for (const f of files) {
        nodes.push(el('label', { class: 'pick', 'data-key': f.key },
          el('input', { type: 'checkbox', onchange: (ev) => setAll([f.key], ev.target.checked) }),
          el('span', { class: 'box', html: iconButtonMark }),
          el('span', { class: 'name', text: f.name })));
      }
    }
    if (nodes.length) nodes.push(fleuron('tail'));
    else {
      nodes.push(el('div', { class: 'empty' }, fleuron('centre'), el('p', {
        text: state.scanning ? 'Scanning…' : state.scanError || (state.files.length ? 'No songs match.' : 'No MP3s in the music folder.'),
      })));
    }
    list.replaceChildren(...nodes);
    refresh();
  }

  async function apply() {
    const gone = removed().length;
    if (gone && !(await confirmDialog({
      title: `Remove ${gone} ${gone === 1 ? 'song' : 'songs'}?`,
      body: 'Their loops are kept and come back when you pick the songs again.',
      confirm: 'Remove',
    }))) return;
    state.settings.shownKeys = [...staged];
    saveSettings();
    emit('files');
    probeDurations();
    applied = true;
    back();
  }

  on('files', () => { if (!node.hidden) render(); });
  return {
    node,
    show() {
      staged = shown();
      applied = false;
      search.value = text = '';
      render();
      list.scrollTop = 0;
    },
    hide() { if (!applied && dirty()) snackbar('Song changes discarded'); },
  };
}

const iconButtonMark = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
