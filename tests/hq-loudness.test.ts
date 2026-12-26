import { describe, it, expect } from 'vitest';
import { integratedLufs } from '../src/hq/loudness';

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
