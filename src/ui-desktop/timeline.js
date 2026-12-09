// Canvas timeline, three lanes: waveform seek bar, loop bands (terracotta),
// tempo map (slate). Handles scrubbing, click-to-activate, edge-drag resize of
// the active loop, drag-to-create, and tempo markers (click to add/edit, drag to move).
import { state, on } from '../core/state.js';
import { player } from '../core/player.js';
import { createLoop, setLoopBounds, commitLoop } from '../core/loops.js';
import { sortedMarkers, addMarker, updateMarker, moveMarker, commitMarkers, deleteMarker, MIN_BPM, MAX_BPM } from '../core/tempo.js';
import { metronome } from '../core/metronome.js';
import { resamplePeaks } from '../core/audio-math.js';
import { clamp, el, icon } from '../core/format.js';

const PAD = 14;
const BAR_Y = 8, BAR_H = 44;
const LANE_Y = 58, LANE_H = 28;
const TEMPO_Y = 92, TEMPO_H = 18;
const HEIGHT = 114;
const EDGE_PX = 7;
const C = { ink: '#2A241C', panel: '#CBB994', line: '#A6926C', parchment: '#EAE2D0', slate: '#51636B' };

export function initTimeline(wrap) {
  const canvas = wrap.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  let width = 0;
  let drag = null;
  let peaks = { src: null, cols: 0, data: null };
  let editor = null;

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    width = canvas.clientWidth;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(HEIGHT * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  const innerW = () => width - 2 * PAD;
  const xOf = (t) => PAD + (player.duration ? (t / player.duration) * innerW() : 0);
  const tOf = (x) => (player.duration ? clamp((x - PAD) / innerW(), 0, 1) * player.duration : 0);
  const loops = () => player.entry?.loops || [];

  function hit(x, y) {
    if (y >= BAR_Y - 6 && y <= BAR_Y + BAR_H + 2) return { zone: 'bar' };
    if (y >= LANE_Y && y <= LANE_Y + LANE_H) {
      const active = player.activeLoop;
      if (active) {
        if (Math.abs(x - xOf(active.startSec)) <= EDGE_PX) return { zone: 'edge', edge: 'start', loop: active };
        if (Math.abs(x - xOf(active.endSec)) <= EDGE_PX) return { zone: 'edge', edge: 'end', loop: active };
      }
      const t = tOf(x);
      const over = loops()
        .filter((l) => t >= l.startSec && t <= l.endSec)
        .sort((a, b) => (a.endSec - a.startSec) - (b.endSec - b.startSec))[0];
      return over ? { zone: 'band', loop: over } : { zone: 'lane' };
    }
    if (y >= TEMPO_Y && y <= TEMPO_Y + TEMPO_H + 2) {
      const m = sortedMarkers().find((mk) => Math.abs(x - xOf(mk.timeSec)) <= EDGE_PX);
      return m ? { zone: 'marker', marker: m } : { zone: 'tempo' };
    }
    return { zone: 'none' };
  }

  function pos(ev) {
    const r = canvas.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  }

  canvas.addEventListener('pointerdown', (ev) => {
    closeEditor();
    if (!state.currentKey || !player.duration) return;
    const { x, y } = pos(ev);
    const h = hit(x, y);
    canvas.setPointerCapture(ev.pointerId);
    if (h.zone === 'bar') { drag = { mode: 'scrub' }; player.seek(tOf(x), { manual: true }); }
    else if (h.zone === 'edge') drag = { mode: h.edge, loopId: h.loop.id };
    else if (h.zone === 'band') drag = { mode: 'maybe-activate', loopId: h.loop.id, x0: x };
    else if (h.zone === 'lane') drag = { mode: 'create', t0: tOf(x), t1: tOf(x) };
    else if (h.zone === 'marker') drag = { mode: 'marker', id: h.marker.id, x0: x, moved: false };
    else if (h.zone === 'tempo') drag = { mode: 'add-marker', t: tOf(x) };
    else drag = null;
  });

  canvas.addEventListener('pointermove', (ev) => {
    const { x, y } = pos(ev);
    if (!drag) {
      const z = hit(x, y).zone;
      canvas.style.cursor = { edge: 'ew-resize', band: 'pointer', lane: 'crosshair', bar: 'pointer', marker: 'ew-resize', tempo: 'copy' }[z] || 'default';
      return;
    }
    const t = tOf(x);
    if (drag.mode === 'scrub') player.seek(t, { manual: true });
    else if (drag.mode === 'start') setLoopBounds(drag.loopId, { startSec: t });
    else if (drag.mode === 'end') setLoopBounds(drag.loopId, { endSec: t });
    else if (drag.mode === 'create') drag.t1 = t;
    else if (drag.mode === 'marker' && (drag.moved || Math.abs(x - drag.x0) > 3)) { drag.moved = true; moveMarker(drag.id, t); }
    else if (drag.mode === 'maybe-activate' && Math.abs(x - drag.x0) > 4) {
      drag = { mode: 'create', t0: tOf(drag.x0), t1: t };
    }
  });

  canvas.addEventListener('pointerup', () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.mode === 'start' || d.mode === 'end') commitLoop();
    else if (d.mode === 'maybe-activate') player.setActiveLoop(d.loopId);
    else if (d.mode === 'create') createLoop(d.t0, d.t1);
    else if (d.mode === 'marker') d.moved ? commitMarkers() : openEditor(d.id);
    else if (d.mode === 'add-marker') { const m = addMarker(d.t, metronome.baseBpm); if (m) openEditor(m.id); }
  });
  canvas.addEventListener('pointercancel', () => { drag = null; });

  // ---- tempo marker editor (small popover above the tempo lane) ----
  function openEditor(id) {
    closeEditor();
    const m = player.entry?.tempoMap.find((x) => x.id === id);
    if (!m) return;
    const bpm = el('input', { type: 'number', class: 'mono', min: MIN_BPM, max: MAX_BPM, value: m.bpm, title: 'BPM',
      onchange: () => updateMarker(id, { bpm: Number(bpm.value) }) });
    const label = el('input', { class: 'label', placeholder: 'label', value: m.label || '',
      onchange: () => updateMarker(id, { label: label.value.trim() }) });
    editor = el('div', { class: 'marker-editor', onkeydown: (ev) => { if (ev.key === 'Escape' || ev.key === 'Enter') closeEditor(); } },
      bpm, el('span', { class: 'unit', text: 'bpm' }), label,
      el('button', { class: 'btn icon small', html: icon('close'), title: 'Delete marker', onclick: () => { deleteMarker(id); closeEditor(); } }));
    wrap.append(editor);
    editor.style.left = `${clamp(xOf(m.timeSec) - 20, 0, width - editor.offsetWidth - 4)}px`;
    editor.style.top = `${TEMPO_Y - editor.offsetHeight - 4}px`;
    bpm.focus();
    bpm.select();
  }
  function closeEditor() { if (editor) { editor.remove(); editor = null; } }
  document.addEventListener('pointerdown', (ev) => { if (editor && !editor.contains(ev.target) && ev.target !== canvas) closeEditor(); });
  on('track', closeEditor);

  // ---- drawing ----
  function hairline(x, y, w, h, color = C.line) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.max(1, Math.round(w) - 1), Math.round(h) - 1);
  }

  // The 1200-column peaks (cached or freshly computed) resampled to the canvas width.
  function peakColumns(cols) {
    const src = state.currentPeaks;
    if (!src) return null;
    if (peaks.src !== src || peaks.cols !== cols) peaks = { src, cols, data: resamplePeaks(src, cols) };
    return peaks.data;
  }

  function waveform(w) {
    const cols = Math.max(1, Math.floor(w));
    const data = peakColumns(cols);
    if (!data) return false;
    const mid = BAR_Y + BAR_H / 2;
    const playedX = xOf(player.time);
    const scale = BAR_H / 2 - 3;
    for (let i = 0; i < cols; i++) {
      const x = PAD + i;
      const h = Math.max(1, data[i] * scale);
      ctx.fillStyle = x < playedX ? C.ink : C.line;
      ctx.fillRect(x, mid - h, 1, h * 2);
    }
    return true;
  }

  function clippedText(text, x, y, clipX, clipW, color) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(clipX, 0, clipW, HEIGHT);
    ctx.clip();
    ctx.fillStyle = color;
    ctx.font = '10px "IBM Plex Mono", Consolas, monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  function band(l, alpha, active) {
    const x0 = xOf(l.startSec);
    const bw = Math.max(2, xOf(l.endSec) - x0);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = l.color || '#B15C36';
    ctx.fillRect(x0, LANE_Y + 2, bw, LANE_H - 4);
    ctx.globalAlpha = 1;
    if (active) {
      hairline(x0, LANE_Y + 2, bw, LANE_H - 4, C.ink);
      ctx.fillStyle = C.ink;
      ctx.fillRect(Math.round(x0) - 1, LANE_Y, 3, LANE_H);
      ctx.fillRect(Math.round(x0 + bw) - 2, LANE_Y, 3, LANE_H);
    }
    if (bw > 40 && l.name) clippedText(l.name, x0 + 6, LANE_Y + LANE_H / 2, x0 + 2, bw - 4, active ? C.parchment : C.ink);
  }

  function tempoLane(w) {
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD, TEMPO_Y + TEMPO_H + 0.5);
    ctx.lineTo(PAD + w, TEMPO_Y + TEMPO_H + 0.5);
    ctx.stroke();
    if (!player.duration) return;
    const marks = sortedMarkers();
    marks.forEach((m, i) => {
      const x0 = xOf(m.timeSec);
      const x1 = i + 1 < marks.length ? xOf(marks[i + 1].timeSec) : PAD + w;
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = C.slate;
      ctx.fillRect(x0, TEMPO_Y, x1 - x0, TEMPO_H);
      ctx.globalAlpha = 1;
      ctx.fillStyle = C.slate;
      ctx.fillRect(Math.round(x0) - 1, TEMPO_Y - 2, 2, TEMPO_H + 3);
      const text = `${m.bpm}${m.label ? ` ${m.label}` : ''}`;
      if (x1 - x0 > 24) clippedText(text, x0 + 5, TEMPO_Y + TEMPO_H / 2, x0 + 2, x1 - x0 - 4, C.slate);
    });
  }

  function draw() {
    ctx.clearRect(0, 0, width, HEIGHT);
    const dur = player.duration;
    const w = innerW();

    ctx.fillStyle = C.panel;
    ctx.fillRect(PAD, BAR_Y, w, BAR_H);
    const drawn = dur ? waveform(w) : false;
    if (dur && !drawn) { ctx.fillStyle = C.line; ctx.fillRect(PAD, BAR_Y, xOf(player.time) - PAD, BAR_H); }
    hairline(PAD, BAR_Y, w, BAR_H);
    if (player.loading) clippedText('decoding…', PAD + 8, BAR_Y + 10, PAD, w, C.ink);

    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD, LANE_Y + LANE_H + 0.5);
    ctx.lineTo(PAD + w, LANE_Y + LANE_H + 0.5);
    ctx.stroke();

    tempoLane(w);

    if (dur) {
      const active = player.activeLoop;
      for (const l of loops()) if (l !== active) band(l, 0.45, false);
      if (active) band(active, 1, true);
      if (drag?.mode === 'create') {
        const a = xOf(Math.min(drag.t0, drag.t1));
        const b = xOf(Math.max(drag.t0, drag.t1));
        ctx.setLineDash([3, 3]);
        hairline(a, LANE_Y + 2, Math.max(2, b - a), LANE_H - 4, C.ink);
        ctx.setLineDash([]);
      }
      const px = Math.round(xOf(player.time)) + 0.5;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, BAR_Y);
      ctx.lineTo(px, TEMPO_Y + TEMPO_H);
      ctx.stroke();
      ctx.fillStyle = C.ink;
      ctx.beginPath();
      ctx.moveTo(px - 5, BAR_Y - 7);
      ctx.lineTo(px + 5, BAR_Y - 7);
      ctx.lineTo(px, BAR_Y - 1);
      ctx.closePath();
      ctx.fill();
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}
