// Left pane: scan status, search/folder/favorite filters, sortable track list.
// Also owns duration probing for tracks that haven't been opened yet.
import { state, api, on, emit, entry, fingerprint, isModified, toggleFavorite, saveLibrary } from '../core/state.js';
import { player } from '../core/player.js';
import { el, fmtTime, icon } from '../core/format.js';
import { precomputeWaveforms } from '../core/waveform.js';

export async function rescan() {
  state.scanning = true;
  state.scanError = null;
  emit('files');
  try {
    state.files = await api.scanLibrary(state.settings.libraryRoot);
  } catch (err) {
    state.files = [];
    state.scanError = String(err.message || err).replace(/^.*?Error: /, '');
  }
  state.scanning = false;
  emit('files');
  probeDurations();
}

let probing = false;
async function probeDurations() {
  if (probing) return;
  probing = true;
  const queue = state.files.filter((f) => {
    const e = state.library.tracks[f.key];
    return !e || e.durationSec == null || (isModified(f.key) && !e.loops.length);
  });
  let dirty = 0;
  const worker = async () => {
    while (queue.length) {
      const f = queue.shift();
      const d = await probe(f.fileUrl);
      if (d == null) continue;
      const e = entry(f.key, true);
      e.durationSec = d;
      fingerprint(e, f);
      if (++dirty % 10 === 0) saveLibrary();
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (dirty) saveLibrary();
  probing = false;
  precomputeWaveforms(state.files, () => player.loading);
}

function probe(url) {
  return new Promise((resolve) => {
    const a = new Audio();
    a.preload = 'metadata';
    const done = (v) => { a.removeAttribute('src'); a.load(); resolve(v); };
    a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? a.duration : null);
    a.onerror = () => done(null);
    a.src = url;
  });
}

const cmpName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
const cmpKey = (a, b) => a.key.localeCompare(b.key, undefined, { numeric: true, sensitivity: 'base' });

export function initLibrary(root) {
  const search = el('input', {
    class: 'search', type: 'search', placeholder: 'Search…',
    oninput: () => { state.filter.text = search.value.trim().toLowerCase(); render(); },
  });
  const favBtn = el('button', {
    class: 'btn icon', title: 'Favorites only',
    onclick: () => { state.filter.favoritesOnly = !state.filter.favoritesOnly; render(); },
  });
  const loopsBtn = el('button', {
    class: 'btn icon', title: 'Tracks with saved loops only', html: icon('loop'),
    onclick: () => { state.filter.withLoops = !state.filter.withLoops; render(); },
  });
  const sortSel = el('select', { onchange: () => { state.sort = sortSel.value; render(); } },
    el('option', { value: 'name', text: 'Sort: name' }),
    el('option', { value: 'folder', text: 'Sort: folder' }),
    el('option', { value: 'favorite', text: 'Sort: favorites first' }));
  const rescanBtn = el('button', { class: 'btn icon', title: 'Rescan library folder', html: icon('loop'), onclick: rescan });
  const folderSel = el('select', { class: 'folder', onchange: () => { state.filter.folder = folderSel.value; render(); } });
  const list = el('div', { class: 'list' });
  const status = el('div', { class: 'status' });
  root.append(el('div', { class: 'toolbar' }, search, favBtn, loopsBtn, sortSel, rescanBtn), folderSel, list, status);

  function rebuildFolders() {
    const folders = [...new Set(state.files.map((f) => f.folder).filter(Boolean))].sort();
    folderSel.replaceChildren(
      el('option', { value: '', text: 'All folders' }),
      ...folders.map((f) => el('option', { value: f, text: f })));
    folderSel.value = folders.includes(state.filter.folder) ? state.filter.folder : '';
    state.filter.folder = folderSel.value;
  }

  function visible() {
    const { text, folder, favoritesOnly, withLoops } = state.filter;
    const terms = text.split(/\s+/).filter(Boolean); // every term must match name or folder
    const files = state.files.filter((f) => {
      const e = state.library.tracks[f.key];
      const hay = `${f.name} ${f.folder}`.toLowerCase();
      return (!folder || f.folder === folder || f.folder.startsWith(`${folder}/`)) &&
        terms.every((t) => hay.includes(t)) &&
        (!favoritesOnly || e?.favorite) &&
        (!withLoops || e?.loops.length);
    });
    const fav = (f) => (state.library.tracks[f.key]?.favorite ? 1 : 0);
    if (state.sort === 'folder') files.sort(cmpKey);
    else if (state.sort === 'favorite') files.sort((a, b) => fav(b) - fav(a) || cmpName(a, b));
    else files.sort(cmpName);
    return files;
  }

  let lastCurrent = null;
  function render() {
    favBtn.classList.toggle('active', state.filter.favoritesOnly);
    favBtn.innerHTML = icon(state.filter.favoritesOnly ? 'starFilled' : 'star');
    loopsBtn.classList.toggle('active', !!state.filter.withLoops);
    const files = visible();
    state.visibleKeys = files.map((f) => f.key);
    list.replaceChildren(...files.map(row));
    status.textContent = state.scanning ? 'Scanning…'
      : state.scanError ? state.scanError
      : `${files.length} of ${state.files.length} tracks`;
    if (state.currentKey !== lastCurrent) {
      lastCurrent = state.currentKey;
      list.querySelector('.row.current')?.scrollIntoView({ block: 'nearest' });
    }
  }

  function row(f) {
    const e = state.library.tracks[f.key];
    const changed = e?.loops.length && isModified(f.key);
    return el('div', { class: `row${f.key === state.currentKey ? ' current' : ''}`, onclick: () => player.load(f.key) },
      el('button', {
        class: `star${e?.favorite ? ' on' : ''}`, title: 'Favorite',
        html: icon(e?.favorite ? 'starFilled' : 'star'),
        onclick: (ev) => { ev.stopPropagation(); toggleFavorite(f.key); },
      }),
      el('div', { class: 'meta' },
        el('div', { class: 'name', text: f.name }),
        el('div', { class: 'sub', text: f.folder || '—' })),
      changed ? el('span', { class: 'badge', title: 'File changed since its loops were saved', text: 'changed' }) : null,
      el('span', { class: 'mono dur', text: e?.durationSec != null ? fmtTime(e.durationSec) : '' }));
  }

  on('files', () => { rebuildFolders(); render(); });
  on('library track', render);
  render();
}
