// Pure helpers shared by the timeline, tempo map, metronome and waveform cache. Unit-tested.

// BPM of the tempo-map segment containing time t, or null before the first marker.
export function bpmAt(tempoMap, t) {
  let bpm = null;
  let best = -Infinity;
  for (const m of tempoMap || []) {
    if (m.timeSec <= t && m.timeSec > best) { best = m.timeSec; bpm = m.bpm; }
  }
  return bpm;
}

// Peak |sample| per column across all channels. channels: Float32Array[].
export function computePeaks(channels, length, columns) {
  const out = new Float32Array(columns);
  const per = length / columns;
  for (let c = 0; c < columns; c++) {
    const s = Math.floor(c * per);
    const e = Math.min(length, Math.max(s + 1, Math.floor((c + 1) * per)));
    let peak = 0;
    for (const ch of channels) {
      for (let i = s; i < e; i++) {
        const v = ch[i] < 0 ? -ch[i] : ch[i];
        if (v > peak) peak = v;
      }
    }
    out[c] = peak;
  }
  return out;
}

// Max-pool a peaks array down (or nearest-sample up) to `cols` columns.
export function resamplePeaks(peaks, cols) {
  const out = new Float32Array(cols);
  const per = peaks.length / cols;
  for (let c = 0; c < cols; c++) {
    const lo = Math.floor(c * per);
    const hi = Math.min(peaks.length, Math.max(lo + 1, Math.floor((c + 1) * per)));
    let m = 0;
    for (let i = lo; i < hi; i++) if (peaks[i] > m) m = peaks[i];
    out[c] = m;
  }
  return out;
}

// 8-bit quantised peaks as base64, for the on-disk waveform cache.
export function encodePeaks(peaks) {
  let s = '';
  for (let i = 0; i < peaks.length; i++) s += String.fromCharCode(Math.round(Math.min(1, Math.max(0, peaks[i])) * 255));
  return btoa(s);
}
export function decodePeaks(b64) {
  const s = atob(b64);
  const out = new Float32Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) / 255;
  return out;
}

// Rolling tap tempo: average of the intervals between the last `maxTaps` taps,
// ignoring anything before a pause longer than maxGapMs. Null until two taps.
export function tapTempoBpm(tapsMs, { maxTaps = 5, maxGapMs = 2000 } = {}) {
  let recent = tapsMs.slice(-maxTaps);
  for (let i = recent.length - 1; i > 0; i--) {
    if (recent[i] - recent[i - 1] > maxGapMs) { recent = recent.slice(i); break; }
  }
  if (recent.length < 2) return null;
  const avg = (recent[recent.length - 1] - recent[0]) / (recent.length - 1);
  return Math.round(60000 / avg);
}
