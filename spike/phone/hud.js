// Spike 1 measurement overlay. Reports what ANDROID.md §6 asks for: decode time per track,
// and audio dropouts via AudioContext.playbackStats (Chrome 146+; older builds exposed it as
// playoutStats). "Reset" snapshots the counters so a loop session can be measured alone.
import { audioContext as ctx } from '../../src/renderer/engine.js';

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

const box = document.createElement('div');
box.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:999;max-width:46ch;padding:10px 12px;'
  + 'background:rgba(20,16,12,.88);color:#f3ead8;font:13px/1.4 monospace;border-radius:6px;white-space:pre-wrap';
const text = document.createElement('div');
const resetBtn = Object.assign(document.createElement('button'), { textContent: 'Reset stats' });
resetBtn.style.cssText = 'margin-top:8px;font:inherit;padding:6px 10px';
resetBtn.onclick = () => { baseline = snapshot(); resetAt = performance.now(); };
box.append(text, resetBtn);
document.addEventListener('DOMContentLoaded', () => document.body.append(box));

const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
const ms = (s) => (s == null ? 'n/a' : `${(s * 1000).toFixed(1)} ms`);

setInterval(() => {
  const lines = [
    `secure ${window.isSecureContext}  worklet ${!!ctx.audioWorklet}  ${ctx.state}`,
    `rate ${ctx.sampleRate} Hz  base ${ms(ctx.baseLatency)}  out ${ms(ctx.outputLatency)}`,
  ];
  const d = decodes.at(-1);
  if (d) lines.push(`decode ${(d.ms / 1000).toFixed(2)} s for ${fmt(d.sec)} (${(d.sec * 1000 / d.ms).toFixed(0)}x RT)`);
  if (decodes.length > 1) lines.push(`slowest ${(Math.max(...decodes.map((x) => x.ms)) / 1000).toFixed(2)} s of ${decodes.length}`);
  const now = snapshot();
  if (!now) {
    lines.push('no playbackStats in this Chrome: judge dropouts by ear');
  } else {
    lines.push(`since reset ${fmt((performance.now() - resetAt) / 1000)}:`);
    for (const k in now) {
      const v = now[k] - (baseline?.[k] ?? 0);
      lines.push(`  ${k} ${Number.isInteger(v) ? v : v.toFixed(3)}`);
    }
  }
  text.textContent = lines.join('\n');
}, 1000);
