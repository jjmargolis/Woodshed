// Spike measurement overlay. Reports what ANDROID.md §6 asks for: decode time per track,
// and audio dropouts via AudioContext.playbackStats (Chrome 146+; older builds exposed it as
// playoutStats). "Reset" snapshots the counters so a loop session can be measured alone.
import { latencyHint } from './latency.js';
import { audioContext as ctx } from '../../src/core/engine.js';

const decodes = [];
const origDecode = AudioContext.prototype.decodeAudioData;
AudioContext.prototype.decodeAudioData = async function (ab, ...rest) {
  const t0 = performance.now();
  const buf = await origDecode.call(this, ab, ...rest);
  decodes.push({ ms: performance.now() - t0, sec: buf.duration });
  return buf;
};

const statsObj = () => ctx.playbackStats ?? ctx.playoutStats ?? null;
const snapshot = () => {
  const s = statsObj();
  if (!s) return null;
  const out = {};
  for (const k in s) if (typeof s[k] === 'number') out[k] = s[k];
  return out;
};
let baseline = snapshot();
let resetAt = performance.now();

// A box in the bottom-right corner, over the loops sheet's count and clear of the title and
// controls; it takes no layout space. Tap the numbers for detail.
const box = document.createElement('div');
box.className = 'diagnostic';
box.style.cssText = 'position:fixed;right:6px;bottom:calc(env(safe-area-inset-bottom) + 6px);max-width:min(78vw, 330px);z-index:999;'
  + 'display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:4px 4px 4px 8px;border-radius:6px;'
  + 'background:rgba(20,16,12,.88);color:#f3ead8;font:13px/1.3 monospace';
const summary = document.createElement('div');
summary.style.cssText = 'flex:1;min-width:0';
const detail = document.createElement('div');
detail.style.cssText = 'flex-basis:100%;white-space:pre-wrap;font-size:12px;opacity:.85';
detail.hidden = true;
summary.onclick = () => { detail.hidden = !detail.hidden; };
const resetBtn = Object.assign(document.createElement('button'), { textContent: 'Reset' });
resetBtn.style.cssText = 'font:inherit;padding:8px 10px;color:#1c1611;background:#f3ead8;border:0;border-radius:4px';
resetBtn.onclick = () => { baseline = snapshot(); resetAt = performance.now(); };
box.append(summary, resetBtn, detail);
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => document.body.append(box));
else document.body.append(box);

const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
const ms = (s) => (s == null ? 'n/a' : `${(s * 1000).toFixed(1)} ms`);

setInterval(() => {
  const d = decodes.at(-1);
  const now = snapshot();
  const under = now ? (now.underrunEvents ?? now.fallbackFramesEvents ?? 0) - ((baseline?.underrunEvents ?? baseline?.fallbackFramesEvents) ?? 0) : null;
  summary.textContent = [
    d ? `decode ${(d.ms / 1000).toFixed(1)} s` : 'decode -',
    under == null ? 'no stats' : `underruns ${under}`,
    fmt((performance.now() - resetAt) / 1000),
    `buf ${ms(ctx.baseLatency)}`,
  ].join(' · ');

  const lines = [
    `latencyHint ${latencyHint}`,
    `secure ${window.isSecureContext}  worklet ${!!ctx.audioWorklet}  ${ctx.state}`,
    `rate ${ctx.sampleRate} Hz  base ${ms(ctx.baseLatency)}  out ${ms(ctx.outputLatency)}`,
  ];
  if (d) lines.push(`last decode ${(d.ms / 1000).toFixed(2)} s for ${fmt(d.sec)} (${(d.sec * 1000 / d.ms).toFixed(0)}x RT)`);
  if (decodes.length > 1) lines.push(`slowest ${(Math.max(...decodes.map((x) => x.ms)) / 1000).toFixed(2)} s of ${decodes.length}`);
  if (!now) lines.push('no playbackStats in this Chrome: judge dropouts by ear');
  else for (const k in now) {
    const v = now[k] - (baseline?.[k] ?? 0);
    lines.push(`${k} ${Number.isInteger(v) ? v : v.toFixed(3)}`);
  }
  detail.textContent = lines.join('\n');
}, 1000);
