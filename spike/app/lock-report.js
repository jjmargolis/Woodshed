// Spike 2 measurement: what the audio did while the page was hidden (screen locked, or the app
// in the background). On hide it notes the wall clock, the AudioContext clock and the underrun
// counters; on return it shows the difference. The context clock only advances while the
// device is pulling audio, so "audio ran" short of "hidden for" means playback stalled.
// Reports are kept in localStorage and the banner lists the recent ones, so dismissing it
// loses nothing.
import { audioContext as ctx } from '../../src/core/engine.js';

const HISTORY_KEY = 'woodshed-spike:lock-reports';
const HISTORY_SHOWN = 4;

const stats = () => {
  const s = ctx.playbackStats ?? ctx.playoutStats;
  if (!s) return null;
  return {
    events: s.underrunEvents ?? s.fallbackFramesEvents ?? 0,
    sec: s.underrunDuration ?? s.fallbackFramesDuration ?? 0,
    total: s.totalDuration ?? 0,
  };
};
const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

const box = document.createElement('div');
box.className = 'diagnostic';
box.style.cssText = 'position:fixed;left:8px;right:8px;top:calc(env(safe-area-inset-top) + 64px);z-index:1000;'
  + 'padding:12px;border-radius:6px;color:#fff;font:13px/1.5 monospace;white-space:pre-wrap';
box.hidden = true;
box.onclick = () => { box.hidden = true; };
const mount = () => document.body.append(box);
if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);

let hiddenAt = null;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = { wall: Date.now(), audio: ctx.currentTime, stats: stats() };
    return;
  }
  if (!hiddenAt) return;
  const wallSec = (Date.now() - hiddenAt.wall) / 1000;
  const audioSec = ctx.currentTime - hiddenAt.audio;
  const lostSec = Math.max(0, wallSec - audioSec);
  const now = stats();
  const counted = now && hiddenAt.stats;
  // The counters cover only the audio the WebView reported on. If that is less than the time
  // hidden, a low underrun count says less than it seems to.
  const underruns = counted
    ? `${now.events - hiddenAt.stats.events}, ${((now.sec - hiddenAt.stats.sec) * 1000).toFixed(0)} ms, counted over ${clock(now.total - hiddenAt.stats.total)}`
    : 'no playbackStats in this WebView';
  const at = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const summary = `${at}  hidden ${clock(wallSec)}  ran ${clock(audioSec)}  lost ${lostSec.toFixed(1)} s  underruns ${underruns}`;

  let history = [];
  try { history = JSON.parse(localStorage.getItem(HISTORY_KEY)) ?? []; } catch { /* start over */ }
  const earlier = history.slice(-HISTORY_SHOWN);
  localStorage.setItem(HISTORY_KEY, JSON.stringify([...history, summary].slice(-20)));

  const lines = [
    `Hidden for ${clock(wallSec)}`,
    `Audio ran  ${clock(audioSec)} (lost ${lostSec.toFixed(1)} s)`,
    `Underruns  ${underruns}`,
    `Build ${__BUILD__} · tap to dismiss`,
    ...(earlier.length ? ['', 'Earlier:', ...earlier.reverse()] : []),
  ];
  // Half a second of slack covers the gap between the two clock reads.
  box.style.background = lostSec < 0.5 ? '#2f5d3a' : '#8b2e1a';
  box.textContent = lines.join('\n');
  box.hidden = false;
  hiddenAt = null;
});
