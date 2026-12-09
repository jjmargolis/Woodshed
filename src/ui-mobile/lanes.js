// The Player's two canvases (ANDROID.md §4.1 items 2 and 3).
//
// Overview: the whole track, every loop as a band, the playhead, and a box marking what the
// main lane shows. Tap a band to activate it; drag the box (or tap elsewhere) to pan.
//
// Main lane: a time ruler, then the zoomable waveform. The ruler is a tape of one-second
// cells that scrolls and scales with the waveform; zooming out, the cells fade into 5, 15,
// 30 and 60 s blocks (ruler.js). One finger seeks and scrubs, two fingers pinch-zoom.
// The active loop carries two knobs in a strip below the waveform: drag one to resize that
// edge, tap one to select the edge for the nudge row. Every loop is a bar under the
// waveform; loops that overlap in time get separate rows. Tap a bar to activate its loop.
//
// Drawing runs on requestAnimationFrame only while audio is playing and the screen is
// visible; otherwise a frame is drawn when something changes.
import { state, on, emit, player, setLoopBounds, commitLoop, clamp, fmtTime } from './core.js';
import { session } from './session.js';
import { packLoops } from './pack-loops.js';
import { rulerScale } from './ruler.js';

const C = { ink: '#2A241C', panel: '#CBB994', line: '#A6926C', parchment: '#EAE2D0', terra: '#B15C36' };
const MONO = '500 15px "IBM Plex Mono", Consolas, monospace';
const SMALL = '500 11px "IBM Plex Mono", Consolas, monospace';
const RULER_H = 26;        // time ruler across the top of the main lane
const CELL_Y = 2, CELL_H = 22;
const PAD = 16;            // side margin, so a knob at 0:00 or at the end is fully on screen
const KNOB_W = 40;         // drawn knob
const KNOB_H = 40;
export const KNOB_STRIP = 48;  // height reserved below the waveform for the knobs
const GRAB_OUT = 48;       // knob touch area: this far outward from the edge,
const GRAB_IN = 24;        // this far inward, the whole strip, and
const GRAB_UP = 36;        // this far up into the waveform
const BAR_H = 12;          // one loop bar in the main lane
const BAR_ROW = 16;        // bar plus the gap to the next row
const BAR_SLOP = 14;       // px beyond a bar that still counts as a tap on it
const TAP_SLOP = 8;        // px a finger may wander and still be a tap
const MIN_SPAN = 2;        // seconds; the tightest zoom

function fit(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

// Peak for the time span [ta, tb): the max of the cached columns it covers, or an
// interpolated value when the span is narrower than one column (zoomed in).
function peakAt(peaks, dur, ta, tb) {
  const n = peaks.length;
  const a = (ta / dur) * n, b = (tb / dur) * n;
  if (b - a >= 1) {
    let m = 0;
    for (let i = Math.max(0, Math.floor(a)); i < Math.min(n, Math.ceil(b)); i++) if (peaks[i] > m) m = peaks[i];
    return m;
  }
  const c = clamp((a + b) / 2 - 0.5, 0, n - 1);
  const i = Math.floor(c);
  return peaks[i] + (peaks[Math.min(n - 1, i + 1)] - peaks[i]) * (c - i);
}

export function initLanes(overview, lane, { visible, onFrame }) {
  const view = session.view;
  let ov = fit(overview);
  let ln = fit(lane);
  let queued = false;
  let lastActiveId = null;
  let lastTime = 0;

  const dur = () => player.duration;
  const span = () => view.t1 - view.t0;
  const zoomed = () => dur() > 0 && span() < dur() - 0.01;
  const loops = () => player.entry?.loops || [];
  const laneH = () => ln.h - KNOB_STRIP;
  let packed = { row: new Map(), rows: 0 };
  const barsH = () => (packed.rows ? packed.rows * BAR_ROW + 4 : 0);
  const barY = (l) => laneH() - barsH() + 4 + packed.row.get(l.id) * BAR_ROW;

  // ---- time <-> x ----
  const xOf = (t) => PAD + ((t - view.t0) / (span() || 1)) * (ln.w - 2 * PAD);
  const tOfRaw = (x) => view.t0 + ((x - PAD) / (ln.w - 2 * PAD)) * span();
  const tOf = (x) => clamp(view.t0 + ((x - PAD) / (ln.w - 2 * PAD)) * span(), 0, dur());
  const oxOf = (t) => PAD + (dur() ? t / dur() : 0) * (ov.w - 2 * PAD);
  const otOf = (x) => clamp((x - PAD) / (ov.w - 2 * PAD), 0, 1) * dur();

  function setView(t0, len) {
    const d = dur();
    len = clamp(len, Math.min(MIN_SPAN, d), d);
    view.t0 = clamp(t0, 0, d - len);
    view.t1 = view.t0 + len;
    schedule();
  }
  const showAll = () => setView(0, dur());
  // Selecting a loop never changes the zoom. If the loop is wholly off screen (picked from
  // the overview or the loops sheet), the view pans at its current zoom to bring it in:
  // centered when it fits, otherwise with its start near the left edge.
  function reveal(l) {
    if (l.endSec > view.t0 && l.startSec < view.t1) return;
    const len = l.endSec - l.startSec;
    setView(len <= span() ? (l.startSec + l.endSec - span()) / 2 : l.startSec - span() * 0.1, span());
  }

  // ---- drawing ----
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(frame);
  }

  function frame() {
    queued = false;
    if (!visible()) return;
    const t = player.time;
    packed = packLoops(loops());
    // Page forward when playback runs off the right edge of a zoomed view.
    if (player.playing && zoomed() && lastTime <= view.t1 && t > view.t1) setView(t - span() * 0.1, span());
    lastTime = t;
    drawOverview(t);
    drawLane(t);
    onFrame();
    if (player.playing && !document.hidden) schedule();
  }

  function wave(ctx, x0, x1, y, h, tAt, played, quiet) {
    const peaks = state.currentPeaks;
    const d = dur();
    if (!peaks || !d) return;
    const mid = y + h / 2, scale = h / 2 - 3;
    for (let x = Math.floor(x0); x < x1; x++) {
      const ta = tAt(x), tb = tAt(x + 1);
      if (tb <= 0 || ta >= d) continue;
      const half = Math.max(0.5, peakAt(peaks, d, Math.max(0, ta), Math.min(d, tb)) * scale);
      ctx.fillStyle = quiet ? C.line : ta < played ? C.ink : C.line;
      ctx.fillRect(x, mid - half, 1, half * 2);
    }
  }

  function drawOverview(t) {
    const { ctx, w, h } = ov;
    ctx.clearRect(0, 0, w, h);
    const d = dur();
    if (!d) return;
    const inner = w - 2 * PAD;
    const rowH = 5, bandsH = packed.rows * rowH;
    wave(ctx, PAD, PAD + inner, 3, h - 8 - bandsH, (x) => ((x - PAD) / inner) * d, 0, true);
    const active = player.activeLoop;
    for (const l of loops()) {
      ctx.globalAlpha = l === active ? 1 : 0.45;
      ctx.fillStyle = l.color || C.terra;
      ctx.fillRect(oxOf(l.startSec), h - 3 - bandsH + packed.row.get(l.id) * rowH, Math.max(3, oxOf(l.endSec) - oxOf(l.startSec)), rowH - 1);
    }
    ctx.globalAlpha = 1;
    if (session.pendingA != null) { ctx.fillStyle = C.ink; ctx.fillRect(Math.round(oxOf(session.pendingA)), 2, 1, h - 4); }
    if (zoomed()) {
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 1;
      const bx = Math.round(oxOf(view.t0)) + 0.5;
      ctx.strokeRect(bx, 1.5, Math.max(4, Math.round(oxOf(view.t1) - oxOf(view.t0))), h - 3);
    }
    ctx.fillStyle = C.ink;
    ctx.fillRect(Math.round(oxOf(t)) - 1, 0, 2, h);
  }

  // One level of the ruler tape, cells of `cell` seconds, drawn at `alpha`. The `lead` level
  // is ink-outlined, alternately shaded boxes with each cell's length written inside when it
  // fits; the other level is a short tick at each of its cell boundaries.
  function tape(ctx, w, cell, alpha, lead) {
    const last = Math.min(dur(), tOfRaw(w));
    const text = cell < 60 ? `${cell}s` : `${cell / 60}m`;
    const fits = cell * ((w - 2 * PAD) / span()) >= ctx.measureText(text).width + 6;
    for (let i = Math.max(0, Math.floor(tOfRaw(0) / cell)); i * cell < last; i++) {
      const x0 = Math.round(xOf(i * cell)), x1 = Math.round(xOf(Math.min(dur(), (i + 1) * cell)));
      if (lead && i % 2 === 0) { ctx.fillStyle = C.panel; ctx.fillRect(x0, CELL_Y, x1 - x0, CELL_H); }
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = ctx.fillStyle = C.ink;
      if (lead) ctx.strokeRect(x0 + 0.5, CELL_Y + 0.5, x1 - x0, CELL_H - 1);
      else ctx.fillRect(x0, CELL_Y + CELL_H - 5, 1, 5);
      ctx.globalAlpha = 1;
      if (lead && fits && (i + 1) * cell <= dur()) { ctx.fillStyle = C.ink; ctx.fillText(text, (x0 + x1) / 2, CELL_Y + CELL_H / 2 + 1); }
    }
  }

  // The ruler's cells, then its milestones: a bold line on a cell boundary that runs down
  // through the waveform, with the time written against it.
  function ruler(ctx, w, h) {
    const { fine, coarse, mix, tick, label } = rulerScale((w - 2 * PAD) / span());
    ctx.fillStyle = C.parchment;
    ctx.fillRect(0, 0, w, RULER_H);
    ctx.lineWidth = 1;
    ctx.font = SMALL;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // While two levels share the ruler, one leads as boxes and the other shows as ticks
    // fading in or out.
    const fineLeads = !coarse || mix >= 0.5;
    if (coarse) tape(ctx, w, coarse, fineLeads ? 1 - mix : 1, !fineLeads);
    tape(ctx, w, fine, fineLeads ? 1 : mix, fineLeads);
    ctx.fillStyle = C.ink;
    const from = Math.max(0, tOfRaw(0)), to = Math.min(dur(), tOfRaw(w));
    if (tick) for (let k = Math.ceil(from / tick); k * tick < to; k++) ctx.fillRect(Math.round(xOf(k * tick)), CELL_Y + CELL_H - 4, 1, 4);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (let k = Math.floor(from / label); k * label < to; k++) {
      const x = Math.round(xOf(k * label));
      ctx.fillRect(x - 1, 0, 3, RULER_H + 16);
      ctx.globalAlpha = 0.3;
      ctx.fillRect(x, RULER_H + 16, 1, h - RULER_H - 16);
      ctx.globalAlpha = 1;
      ctx.fillText(fmtTime(k * label), x + 6, RULER_H + 4);
    }
  }

  function knob(ctx, x, letter, selected) {
    const top = laneH();
    ctx.fillStyle = C.ink;
    ctx.fillRect(Math.round(x) - 1, 0, 2, top + 6);
    const kx = Math.round(x - KNOB_W / 2), ky = top + 6;
    ctx.fillStyle = selected ? C.parchment : C.ink;
    ctx.fillRect(kx, ky, KNOB_W, KNOB_H);
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = selected ? 3 : 1;
    ctx.strokeRect(kx + 0.5, ky + 0.5, KNOB_W - 1, KNOB_H - 1);
    ctx.fillStyle = selected ? C.ink : C.parchment;
    ctx.font = MONO;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter, x, ky + KNOB_H / 2 + 1);
  }

  function drawLane(t) {
    const { ctx, w } = ln;
    const h = laneH();
    ctx.clearRect(0, 0, w, ln.h);
    ctx.fillStyle = C.panel;
    ctx.fillRect(0, 0, w, h);
    const d = dur();
    if (!d) {
      ctx.fillStyle = C.ink;
      ctx.font = MONO;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(state.loadError ? 'Could not open this song' : player.loading ? 'Decoding…' : '', PAD, h / 2);
      return;
    }
    const active = player.activeLoop;
    if (active) {
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = active.color || C.terra;
      ctx.fillRect(xOf(active.startSec), RULER_H, xOf(active.endSec) - xOf(active.startSec), h - RULER_H);
      ctx.globalAlpha = 1;
    }
    wave(ctx, 0, w, RULER_H + 18, h - RULER_H - 22 - barsH(), (x) => view.t0 + ((x - PAD) / (w - 2 * PAD)) * span(), t, false);
    ruler(ctx, w, h - barsH());
    if (packed.rows) { ctx.fillStyle = C.parchment; ctx.fillRect(0, h - barsH(), w, barsH()); }
    for (const l of loops()) {
      const x0 = xOf(l.startSec), bw = Math.max(3, xOf(l.endSec) - x0);
      ctx.fillStyle = l.color || C.terra;
      ctx.fillRect(x0, barY(l), bw, BAR_H);
      if (l === active) { ctx.strokeStyle = C.ink; ctx.lineWidth = 2; ctx.strokeRect(x0 + 1, barY(l) + 1, bw - 2, BAR_H - 2); }
    }
    if (session.pendingA != null) {
      const ax = Math.round(xOf(session.pendingA)) + 0.5;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(ax, 0); ctx.lineTo(ax, h); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = C.ink;
      ctx.font = MONO;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText('A', ax, h + 8);
    }
    if (active) {
      knob(ctx, xOf(active.startSec), 'A', session.edge === 'start');
      knob(ctx, xOf(active.endSec), 'B', session.edge === 'end');
    }
    const px = Math.round(xOf(t));
    ctx.fillStyle = C.ink;
    ctx.fillRect(px - 1, 0, 2, h);
    ctx.beginPath(); ctx.moveTo(px - 6, 0); ctx.lineTo(px + 6, 0); ctx.lineTo(px, 8); ctx.closePath(); ctx.fill();
  }

  // ---- main lane gestures ----
  const pos = (canvas, ev) => {
    const r = canvas.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };
  const touches = new Map();
  let drag = null;
  let pinch = null;

  // The knob under a touch, if any. Each knob's touch area reaches further outward than
  // inward, so the two stay separable on a short loop; nearest edge wins an overlap.
  function knobAt(x, y) {
    const l = player.activeLoop;
    if (!l || y < laneH() - GRAB_UP) return null;
    const a = xOf(l.startSec), b = xOf(l.endSec);
    const inA = x >= a - GRAB_OUT && x <= a + GRAB_IN;
    const inB = x >= b - GRAB_IN && x <= b + GRAB_OUT;
    if (inA && inB) return Math.abs(x - a) <= Math.abs(x - b) ? 'start' : 'end';
    return inA ? 'start' : inB ? 'end' : null;
  }

  // The inactive loop whose bar is under (or nearest to) a touch in the bar rows.
  function barAt(x, y) {
    if (y < laneH() - barsH() - BAR_SLOP || y > laneH() + BAR_SLOP) return null;
    return loops()
      .filter((l) => l !== player.activeLoop && x >= xOf(l.startSec) - BAR_SLOP && x <= xOf(l.endSec) + BAR_SLOP)
      .sort((a, b) => Math.abs(barY(a) + BAR_H / 2 - y) - Math.abs(barY(b) + BAR_H / 2 - y))[0] || null;
  }

  lane.addEventListener('pointerdown', (ev) => {
    if (!dur()) return;
    lane.setPointerCapture(ev.pointerId);
    const p = pos(lane, ev);
    touches.set(ev.pointerId, p);
    if (touches.size === 2) {
      const [a, b] = [...touches.values()];
      if (drag?.mode === 'edge' && drag.moved) commitLoop();
      drag = null;
      pinch = { dist: Math.max(24, Math.abs(a.x - b.x)), span: span(), focus: tOf((a.x + b.x) / 2) };
      return;
    }
    if (touches.size > 2) return;
    const edge = knobAt(p.x, p.y);
    if (edge) {
      const l = player.activeLoop;
      // Keep the finger's offset from the edge, so the edge does not jump to the touch point.
      drag = { mode: 'edge', edge, loopId: l.id, x0: p.x, moved: false, grab: p.x - xOf(edge === 'start' ? l.startSec : l.endSec) };
      return;
    }
    const band = barAt(p.x, p.y);
    drag = { mode: band ? 'band' : 'scrub', loopId: band?.id, x0: p.x, moved: false };
    if (!band) player.seek(tOf(p.x), { manual: true });
  });

  lane.addEventListener('pointermove', (ev) => {
    if (!touches.has(ev.pointerId)) return;
    const p = pos(lane, ev);
    touches.set(ev.pointerId, p);
    if (pinch && touches.size >= 2) {
      const [a, b] = [...touches.values()];
      const mid = (a.x + b.x) / 2;
      const len = clamp(pinch.span * (pinch.dist / Math.max(24, Math.abs(a.x - b.x))), Math.min(MIN_SPAN, dur()), dur());
      setView(pinch.focus - ((mid - PAD) / (ln.w - 2 * PAD)) * len, len);
      return;
    }
    if (!drag) return;
    if (!drag.moved && Math.abs(p.x - drag.x0) > TAP_SLOP) drag.moved = true;
    if (!drag.moved) return;
    if (drag.mode === 'edge') {
      const t = tOf(p.x - drag.grab);
      setLoopBounds(drag.loopId, drag.edge === 'start' ? { startSec: t } : { endSec: t });
    } else {
      drag.mode = 'scrub'; // a drag that began on a loop bar is a scrub
      player.seek(tOf(p.x), { manual: true });
    }
  });

  function release(ev) {
    if (!touches.delete(ev.pointerId)) return;
    if (pinch) { if (touches.size < 2) pinch = null; return; }
    const d = drag;
    drag = null;
    if (!d || ev.type === 'pointercancel') { if (d?.mode === 'edge' && d.moved) commitLoop(); return; }
    if (d.mode === 'edge') {
      if (d.moved) commitLoop();
      else { session.edge = d.edge; emit('ui'); }
    } else if (d.mode === 'band') player.setActiveLoop(d.loopId);
  }
  lane.addEventListener('pointerup', release);
  lane.addEventListener('pointercancel', release);

  // ---- overview gestures ----
  let odrag = null;
  const bandAt = (t) => loops()
    .filter((l) => t >= l.startSec && t <= l.endSec)
    .sort((a, b) => (a.endSec - a.startSec) - (b.endSec - b.startSec))[0] || null;

  overview.addEventListener('pointerdown', (ev) => {
    if (!dur()) return;
    overview.setPointerCapture(ev.pointerId);
    const { x } = pos(overview, ev);
    const inBox = zoomed() && x >= oxOf(view.t0) - 12 && x <= oxOf(view.t1) + 12;
    odrag = { x0: x, t0: view.t0, inBox, moved: false };
  });
  overview.addEventListener('pointermove', (ev) => {
    if (!odrag) return;
    const { x } = pos(overview, ev);
    if (!odrag.moved && Math.abs(x - odrag.x0) > TAP_SLOP) odrag.moved = true;
    if (odrag.moved && odrag.inBox) setView(odrag.t0 + ((x - odrag.x0) / (ov.w - 2 * PAD)) * dur(), span());
  });
  overview.addEventListener('pointerup', (ev) => {
    const d = odrag;
    odrag = null;
    if (!d || d.moved) return;
    const t = otOf(pos(overview, ev).x);
    const band = bandAt(t);
    if (band) player.setActiveLoop(band.id);
    else if (zoomed()) setView(t - span() / 2, span());
  });
  overview.addEventListener('pointercancel', () => { odrag = null; });

  // ---- reacting to the core ----
  on('track', () => {
    lastActiveId = player.activeLoop?.id || null;
    showAll();
  });
  on('loop', () => {
    const l = player.activeLoop;
    if (l && l.id !== lastActiveId) reveal(l);
    lastActiveId = l?.id || null;
    schedule();
  });
  on('time', () => {
    const t = player.time;
    if (zoomed() && (t < view.t0 || t > view.t1)) setView(t - span() / 2, span());
    lastTime = t;
    schedule();
  });
  on('playstate rate ui library', schedule);
  document.addEventListener('visibilitychange', schedule);
  new ResizeObserver(() => { ov = fit(overview); ln = fit(lane); schedule(); }).observe(lane);

  return { schedule, showAll, zoomed };
}
