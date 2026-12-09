// Renderer side of the decoded-audio cache: Float32 channels <-> 16-bit PCM files.
import { api } from './state.js';
import { audioContext } from './engine.js';

// { channels: Float32Array[], sampleRate, length, duration } or null on a miss.
export async function loadCachedPcm(file) {
  const meta = await api.pcmMeta(file.key, file.sizeBytes, file.mtimeMs);
  if (!meta || meta.sampleRate !== audioContext.sampleRate) return null;
  const channels = [];
  for (let c = 0; c < meta.channels; c++) {
    const bytes = await api.pcmChannel(file.key, c);
    if (!bytes || bytes.byteLength !== meta.length * 2) return null;
    const i16 = new Int16Array(bytes.buffer, bytes.byteOffset, meta.length);
    const f32 = new Float32Array(meta.length);
    for (let i = 0; i < meta.length; i++) f32[i] = i16[i] / 32768;
    channels.push(f32);
  }
  return { channels, sampleRate: meta.sampleRate, length: meta.length, duration: meta.length / meta.sampleRate };
}

// Synchronous: must run before the channels are transferred to the worklet.
export function encodePcm(source) {
  return source.channels.map((f32) => {
    const i16 = new Int16Array(source.length);
    for (let i = 0; i < source.length; i++) {
      const v = f32[i];
      i16[i] = v >= 1 ? 32767 : v <= -1 ? -32768 : Math.round(v * 32767);
    }
    return new Uint8Array(i16.buffer);
  });
}

export async function storePcm(file, source, encoded) {
  const meta = { sampleRate: source.sampleRate, channels: encoded.length, length: source.length, sizeBytes: file.sizeBytes, mtimeMs: file.mtimeMs };
  for (let c = 0; c < encoded.length; c++) await api.pcmPut(file.key, meta, c, encoded[c]);
}
