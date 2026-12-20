import { describe, it, expect } from 'vitest';
import { masterBus, integratedLufs, gainTo, truePeakLimit, truePeakDb, glueCompress, TARGET_LUFS } from '../src/hq/loudness';

const SR = 48000;
const sine = (f: number, peakDb: number, sec: number, phase = 0) => {
  const x = new Float32Array(Math.round(sec * SR));
  const a = Math.pow(10, peakDb / 20);
  for (let i = 0; i < x.length; i++) x[i] = a * Math.sin(2 * Math.PI * f * (i / SR) + phase);
  return x;
};

describe('integratedLufs (BS.1770-4)', () => {
  it('a 1 kHz sine at -23 dBFS peak in both channels reads about -23 LUFS', () => {
    const l = integratedLufs([sine(1000, -23, 6), sine(1000, -23, 6)], SR);
    expect(l).toBeGreaterThan(-23.3);
    expect(l).toBeLessThan(-22.7);
  });
  it('a 1 kHz sine at -20 dBFS in one channel only reads about -23 LUFS (3 dB less than both channels)', () => {
    const l = integratedLufs([sine(1000, -20, 6), new Float32Array(6 * SR)], SR);
    expect(l).toBeGreaterThan(-23.3);
    expect(l).toBeLessThan(-22.7);
    const both = integratedLufs([sine(1000, -20, 6), sine(1000, -20, 6)], SR);
    expect(both - l).toBeGreaterThan(2.9);
    expect(both - l).toBeLessThan(3.1);
  });
  it('is -Infinity for silence and for clips shorter than one block', () => {
    expect(integratedLufs([new Float32Array(SR * 2), new Float32Array(SR * 2)], SR)).toBe(-Infinity);
    expect(integratedLufs([new Float32Array(100), new Float32Array(100)], SR)).toBe(-Infinity);
  });
  it('the relative gate ignores quiet passages', () => {
    const loud = sine(1000, -15, 4), quiet = sine(1000, -50, 4);
    const mix = new Float32Array(loud.length + quiet.length); mix.set(loud); mix.set(quiet, loud.length);
    const l = integratedLufs([mix, mix], SR);
    const ref = integratedLufs([loud, loud], SR);
    expect(Math.abs(l - ref)).toBeLessThan(0.3);
  });
});

describe('gainTo', () => {
  it('normalises a test signal to -14 LUFS', () => {
    const L = sine(220, -30, 8), R = sine(330, -28, 8);
    const g = gainTo([L, R], SR);
    expect(Number.isFinite(g)).toBe(true);
    expect(integratedLufs([L, R], SR)).toBeGreaterThan(TARGET_LUFS - 0.05);
    expect(integratedLufs([L, R], SR)).toBeLessThan(TARGET_LUFS + 0.05);
  });
  it('leaves silence alone', () => {
    const L = new Float32Array(SR), R = new Float32Array(SR);
    expect(gainTo([L, R], SR)).toBe(0);
    expect(L.every((v) => v === 0)).toBe(true);
  });
});

describe('truePeakLimit', () => {
  const noisy = (len: number, seed = 1) => {
    let s = seed;
    const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 * 2 - 1; };
    const L = new Float32Array(len), R = new Float32Array(len);
    for (let i = 0; i < len; i++) { const env = 0.3 + 0.9 * Math.abs(Math.sin(i / 9000)); L[i] = env * (0.6 * r() + 0.5 * Math.sin(i * 0.05)); R[i] = env * (0.6 * r() + 0.5 * Math.sin(i * 0.07)); }
    return [L, R] as const;
  };
  it('keeps the oversampled peak under the ceiling and keeps the length', () => {
    const [L, R] = noisy(SR * 3);
    expect(truePeakDb([L, R])).toBeGreaterThan(0);
    const n = L.length;
    truePeakLimit(L, R, SR, -1);
    expect(L.length).toBe(n);
    expect(truePeakDb([L, R])).toBeLessThanOrEqual(-1 + 0.05);
    expect(L.every(Number.isFinite) && R.every(Number.isFinite)).toBe(true);
  });
  it('does not touch a signal that is already under the ceiling', () => {
    const a = sine(440, -12, 1), b = sine(440, -12, 1);
    const ref = Float32Array.from(a);
    truePeakLimit(a, b, SR, -1);
    for (let i = 0; i < a.length; i += 997) expect(a[i]).toBeCloseTo(ref[i], 5);
  });
  it('catches an inter-sample peak', () => {
    // a sine at fs/4 sampled 45 degrees off its crest: samples read 0.707 of the real peak
    const x = new Float32Array(SR / 10), y = new Float32Array(SR / 10);
    for (let i = 0; i < x.length; i++) { x[i] = 1.2 * Math.sin((Math.PI / 2) * i + Math.PI / 4); y[i] = x[i]; }
    expect(truePeakDb([x, y])).toBeGreaterThan(1);
    truePeakLimit(x, y, SR, -1);
    expect(truePeakDb([x, y])).toBeLessThanOrEqual(-0.95);
  });
});

describe('glueCompress', () => {
  it('turns loud material down and leaves quiet material alone', () => {
    const quiet = sine(200, -40, 2), loud = sine(200, -3, 2);
    const q2 = Float32Array.from(quiet), l2 = Float32Array.from(loud);
    glueCompress(q2, Float32Array.from(quiet), SR);
    glueCompress(l2, Float32Array.from(loud), SR);
    const rms = (x: Float32Array, from: number) => Math.sqrt(x.slice(from).reduce((p, c) => p + c * c, 0) / (x.length - from));
    expect(rms(q2, SR) / rms(quiet, SR)).toBeGreaterThan(0.99);
    expect(rms(l2, SR) / rms(loud, SR)).toBeLessThan(0.7);
  });
});

describe('masterBus', () => {
  it('lands near -14 LUFS with true peak under the ceiling', () => {
    const sr = 48000, n = sr * 6;
    const L = new Float32Array(n), R = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const env = 0.5 + 0.5 * Math.sin((i / sr) * 3);
      L[i] = 0.2 * env * Math.sin((2 * Math.PI * 220 * i) / sr);
      R[i] = 0.2 * env * Math.sin((2 * Math.PI * 330 * i) / sr);
    }
    const r = masterBus(L, R, sr);
    expect(Math.abs(r.lufs - -14)).toBeLessThan(0.7);
    expect(r.truePeakDb).toBeLessThanOrEqual(-0.9);
  });
});
