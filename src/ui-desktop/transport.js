// Now-playing header, transport buttons, skip / speed / quick-loop ladders,
// time readout and active-loop status.
import { state, on, toggleFavorite, isModified, fileByKey } from '../core/state.js';
import { player } from '../core/player.js';
import { quickLoop } from '../core/loops.js';
import { el, fmtTime, icon } from '../core/format.js';

export function initTransport(root, header) {
  const readout = el('div', { class: 'readout mono' });
  const loopStatus = el('div', { class: 'loop-status' });
  let playBtn = null;
  let speedBtns = [];

  function renderHeader() {
    const f = fileByKey(state.currentKey);
    const e = player.entry;
    header.replaceChildren(
      el('button', {
        class: `star big${e?.favorite ? ' on' : ''}`, title: 'Toggle favorite', disabled: !f,
        html: icon(e?.favorite ? 'starFilled' : 'star'),
        onclick: () => toggleFavorite(state.currentKey),
      }),
      el('div', { class: 'title' },
        el('h2', { text: f ? f.name : 'Nothing playing' }),
        el('div', {
          class: `sub${state.loadError ? ' error' : ''}`,
          text: !f ? 'Pick a track from the library.'
            : state.loadError ? `Could not load: ${state.loadError}`
            : player.loading ? 'decoding…' : f.folder || '—',
        })),
      f && e?.loops.length && isModified(f.key)
        ? el('span', { class: 'badge', text: 'file changed since loops were saved' })
        : null);
  }

  // Speed toggle: pitch stays put, only tempo changes. Pressing the active one returns to 1×.
  function speedBtn(rate) {
    const b = el('button', {
      class: 'btn speed mono', text: `${rate}×`,
      title: `Play at ${Math.round(rate * 100)}% speed (same pitch). Press again for normal speed`,
      onclick: () => player.toggleRate(rate),
    });
    b.dataset.rate = rate;
    speedBtns.push(b);
    return b;
  }

  function ladder(dir) {
    const incs = state.settings.skipIncrementsSec;
    const rates = [...(state.settings.slowRates || [])].sort((a, b) => a - b);
    const ordered = dir < 0 ? [...incs].reverse() : incs;
    return el('div', { class: 'ladder' }, ...ordered.map((n, i) => el('div', { class: 'rung' },
      el('button', {
        class: 'btn skip', text: `${dir < 0 ? '−' : '+'}${n}`,
        title: `${dir < 0 ? 'Back' : 'Forward'} ${n}s`,
        onclick: () => player.skip(dir * n),
      }),
      dir < 0 && rates[i] != null ? speedBtn(rates[i]) : el('span', { class: 'spacer' }),
      el('button', {
        class: 'btn quick', html: icon('loop'),
        title: dir < 0 ? `Loop the last ${n}s` : `Loop the next ${n}s`,
        onclick: () => quickLoop(dir * n),
      }))));
  }

  function render() {
    speedBtns = [];
    playBtn = el('button', { class: 'btn play', title: 'Play / pause', onclick: () => player.toggle() });
    root.replaceChildren(
      el('div', { class: 'controls' },
        el('button', { class: 'btn nav', html: icon('prev'), title: 'Previous track', onclick: () => player.step(-1) }),
        ladder(-1),
        playBtn,
        ladder(1),
        el('button', { class: 'btn nav', html: icon('next'), title: 'Next track', onclick: () => player.step(1) })),
      el('div', { class: 'below' }, readout, loopStatus));
    renderPlay();
    renderRate();
  }

  function renderPlay() {
    if (!playBtn) return;
    playBtn.innerHTML = icon(player.playing ? 'pause' : 'play');
    playBtn.disabled = player.loading;
  }

  function renderRate() {
    for (const b of speedBtns) b.classList.toggle('active', Number(b.dataset.rate) === player.rate);
  }

  function renderLoopStatus() {
    const l = player.activeLoop;
    loopStatus.replaceChildren(
      el('span', { class: 'label', text: 'Loop' }),
      el('button', {
        class: `btn small${l ? ' active' : ''}`,
        text: l ? `${l.name}  ${fmtTime(l.startSec)}–${fmtTime(l.endSec)}` : 'off',
        title: l ? 'Turn loop off' : 'Re-activate the loop nearest the playhead',
        onclick: () => player.toggleLoop(),
      }));
  }

  function tickReadout() {
    const r = player.rate;
    const t = `${fmtTime(player.time)} / ${fmtTime(player.duration)}${r !== 1 ? `   ${r}×` : ''}`;
    if (readout.textContent !== t) readout.textContent = t;
    requestAnimationFrame(tickReadout);
  }

  on('settings', render);
  on('playstate track', renderPlay);
  on('rate', renderRate);
  on('track library', renderHeader);
  on('loop track library', renderLoopStatus);
  render();
  renderHeader();
  renderLoopStatus();
  tickReadout();
}
