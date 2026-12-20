import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { encodeMp3, MP3_BITRATE } from '../src/hq/encode';

const SR = 48000;
const wasm = new Uint8Array(readFileSync('node_modules/wasm-media-encoders/wasm/mp3.wasm'));
const tone = (sec: number) => {
  const L = new Float32Array(sec * SR), R = new Float32Array(sec * SR);
  for (let i = 0; i < L.length; i++) { L[i] = 0.4 * Math.sin(2 * Math.PI * 440 * i / SR); R[i] = 0.4 * Math.sin(2 * Math.PI * 660 * i / SR); }
  return [L, R] as const;
};

/** walk the MPEG frames: header sync, version, layer, bitrate index, sample rate; returns frame count and details */
function frames(b: Uint8Array) {
  let i = 0, n = 0, first: { bitrate: number; sr: number; layer: number; version: number; stereo: boolean } | null = null;
  // skip an ID3v2 tag if the encoder wrote one
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) i = 10 + (((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f));
  const BR = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
  const SRS = [44100, 48000, 32000, 0];
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) break;
    const version = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3;
    const bitrate = BR[b[i + 2] >> 4], sr = SRS[(b[i + 2] >> 2) & 3], pad = (b[i + 2] >> 1) & 1;
    if (!bitrate || !sr) break;
    first ??= { bitrate, sr, layer, version, stereo: (b[i + 3] >> 6) !== 3 };
    i += Math.floor((144 * bitrate * 1000) / sr) + pad;
    n++;
  }
  return { n, first, end: i };
}

describe('encodeMp3', () => {
  it('writes CBR 192 kbps 48 kHz stereo MPEG-1 Layer III frames, about 192 kbps x duration', async () => {
    const [L, R] = tone(6);
    const progress: number[] = [];
    const blob = await encodeMp3(L, R, SR, (p) => progress.push(p), wasm);
    expect(blob.type).toBe('audio/mpeg');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const f = frames(bytes);
    expect(f.first).toEqual({ bitrate: MP3_BITRATE, sr: 48000, layer: 1, version: 3, stereo: true }); // layer bits 01 = Layer III, version bits 11 = MPEG-1
    expect(f.end).toBeGreaterThan(bytes.length - 2000); // frames run to the end of the file
    expect(bytes.length).toBeGreaterThan((MP3_BITRATE * 1000 / 8) * 6 * 0.97);
    expect(bytes.length).toBeLessThan((MP3_BITRATE * 1000 / 8) * 6 * 1.06);
    // one frame is 1152 samples
    expect(f.n * 1152).toBeGreaterThanOrEqual(6 * SR);
    expect(f.n * 1152).toBeLessThan(6 * SR + 4 * 1152);
    expect(progress[progress.length - 1]).toBe(1);
    expect(progress.every((p, i) => i === 0 || p >= progress[i - 1])).toBe(true);
  });
  it('a 4-minute song stays about 5.8 MB and parts of 2 MiB cover it in 3 requests', () => {
    const bytes = (MP3_BITRATE * 1000 / 8) * 240;
    expect(bytes).toBeGreaterThan(5.5e6);
    expect(bytes).toBeLessThan(6.0e6);
    expect(Math.ceil(bytes / 2097152)).toBe(3);
  });
  it('can be cancelled', async () => {
    const [L, R] = tone(6);
    const ac = new AbortController(); ac.abort();
    await expect(encodeMp3(L, R, SR, undefined, wasm, ac.signal)).rejects.toThrow(/cancel/i);
  });
});
