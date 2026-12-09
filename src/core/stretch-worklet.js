// AudioWorklet processor: plays decoded PCM with a pitch-preserving tempo
// change (WSOLA time-stretch) and owns the read position, so loop wraps happen
// exactly where the source says. At rate 1 it copies samples straight through.
//
// Loaded from a Blob URL (see engine.js); no imports allowed here.

const FRAME_SEC = 0.046;

class WoodshedStretch extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ch = null;      // Float32Array per source channel
    this.mono = null;    // mixdown used for the similarity search
    this.len = 0;
    this.playing = false;
    this.rate = 1;
    this.loop = null;    // { start, end } in samples, or null
    this.pos = 0;        // read head at rate 1 (integer samples)
    this.nominal = 0;    // stretched mode: where the next analysis frame nominally starts
    this.prevStart = 0;  // stretched mode: where the previous frame actually started

    this.N = 2 * Math.round((sampleRate * FRAME_SEC) / 2);
    this.Ho = this.N / 2;            // output hop; Hann at 50% overlap sums to 1
    this.tol = Math.round(this.N / 8);
    this.win = new Float32Array(this.N);
    for (let i = 0; i < this.N; i++) this.win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / this.N));
    this.ref = new Float32Array(this.Ho);

    this.tail = [];
    this.ring = [];
    this.cap = this.N * 4;
    this.rHead = 0;
    this.rTail = 0;
    this.avail = 0;
    this.block = 0;

    this.port.onmessage = (e) => this.handle(e.data);
  }

  handle(m) {
    switch (m.type) {
      case 'load': {
        this.ch = m.channels;
        this.len = m.length;
        this.mono = new Float32Array(this.len);
        for (const c of this.ch) for (let i = 0; i < this.len; i++) this.mono[i] += c[i] / this.ch.length;
        this.ring = this.ch.map(() => new Float32Array(this.cap));
        this.playing = false;
        this.loop = null;
        this.setPos(0);
        break;
      }
      case 'play': this.playing = true; break;
      case 'pause': this.playing = false; this.setPos(this.sourcePos()); break;
      case 'seek': this.setPos(m.pos); break;
      case 'rate': { const p = this.sourcePos(); this.rate = m.rate; this.setPos(p); break; }
      case 'loop': this.loop = m.loop; break;
      default: break;
    }
    this.report(true);
  }

  // Source position of the sample currently leaving the processor.
  sourcePos() {
    return this.rate === 1 ? this.pos : Math.max(0, this.nominal - this.avail * this.rate);
  }

  setPos(p) {
    p = Math.min(Math.max(0, p), this.len);
    this.pos = Math.floor(p);
    this.nominal = p;
    this.avail = 0;
    this.rHead = 0;
    this.rTail = 0;
    // Seed the overlap tail with the real signal at p so playback starts without a fade.
    this.prevStart = this.nominal - this.Ho;
    const at = Math.floor(this.nominal);
    this.tail = (this.ch || []).map((_, c) => {
      const t = new Float32Array(this.Ho);
      for (let i = 0; i < this.Ho; i++) t[i] = this.sample(c, at + i) * this.win[this.Ho + i];
      return t;
    });
  }

  sample(c, i) { return i >= 0 && i < this.len ? this.ch[c][i] : 0; }

  // Best frame start near `nominal`: maximise correlation with the natural continuation
  // of the previous frame. Coarse pass in steps of 4, then refine.
  search() {
    const { Ho, N, tol, mono } = this;
    const natural = this.prevStart + Ho;
    for (let i = 0; i < Ho; i++) { const k = natural + i; this.ref[i] = k >= 0 && k < this.len ? mono[k] : 0; }
    const center = Math.round(this.nominal);
    const lo = Math.max(0, center - tol);
    const hi = Math.min(this.len - N, center + tol);
    if (hi <= lo) return Math.max(0, Math.min(center, this.len - N));
    const score = (cand) => {
      let s = 0;
      for (let i = 0; i < Ho; i += 2) s += this.ref[i] * mono[cand + i];
      return s;
    };
    let best = center;
    let bestScore = -Infinity;
    for (let cand = lo; cand <= hi; cand += 4) { const s = score(cand); if (s > bestScore) { bestScore = s; best = cand; } }
    for (let cand = Math.max(lo, best - 3); cand <= Math.min(hi, best + 3); cand++) {
      if ((cand - best) % 4 === 0) continue;
      const s = score(cand);
      if (s > bestScore) { bestScore = s; best = cand; }
    }
    return best;
  }

  // Synthesise one output hop (Ho samples per channel) into the ring. False when the track ended.
  synth() {
    const { N, Ho } = this;
    if (this.loop && this.nominal >= this.loop.end) {
      this.nominal = this.loop.start + (this.nominal - this.loop.end);
      this.prevStart = this.nominal - Ho;
    }
    if (this.nominal + N > this.len) {
      if (this.loop) { this.nominal = this.loop.start; this.prevStart = this.nominal - Ho; }
      else { this.playing = false; this.nominal = this.len; this.port.postMessage({ type: 'ended' }); return false; }
    }
    const best = this.search();
    for (let c = 0; c < this.ch.length; c++) {
      const ring = this.ring[c];
      const tail = this.tail[c];
      for (let i = 0; i < Ho; i++) {
        ring[(this.rTail + i) % this.cap] = tail[i] + this.sample(c, best + i) * this.win[i];
        tail[i] = this.sample(c, best + Ho + i) * this.win[Ho + i];
      }
    }
    this.rTail = (this.rTail + Ho) % this.cap;
    this.avail += Ho;
    this.prevStart = best;
    this.nominal += Ho * this.rate;
    return true;
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    const n = out[0].length;
    const C = this.ch ? this.ch.length : 0;
    for (const o of out) o.fill(0);
    if (!this.playing || !C) { this.report(false); return true; }

    if (this.rate === 1) {
      for (let i = 0; i < n; i++) {
        if (this.loop && this.pos >= this.loop.end) this.pos = this.loop.start;
        if (this.pos >= this.len) { this.playing = false; this.port.postMessage({ type: 'ended' }); break; }
        for (let o = 0; o < out.length; o++) out[o][i] = this.ch[Math.min(o, C - 1)][this.pos];
        this.pos += 1;
      }
    } else {
      while (this.avail < n && this.playing) if (!this.synth()) break;
      const take = Math.min(n, this.avail);
      for (let o = 0; o < out.length; o++) {
        const ring = this.ring[Math.min(o, C - 1)];
        for (let i = 0; i < take; i++) out[o][i] = ring[(this.rHead + i) % this.cap];
      }
      this.rHead = (this.rHead + take) % this.cap;
      this.avail -= take;
    }
    this.report(false);
    return true;
  }

  report(force) {
    this.block += 1;
    if (force || this.block % 8 === 0) {
      this.port.postMessage({ type: 'pos', pos: this.sourcePos() / sampleRate, playing: this.playing });
    }
  }
}

registerProcessor('woodshed-stretch', WoodshedStretch);
