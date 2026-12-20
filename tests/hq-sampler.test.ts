import { describe, it, expect } from 'vitest';
import { renderSampleTake, nearestSample, rootMidi, trimLead, sampleFile, SAMPLES_MIKED, type SampleSet } from '../src/hq/sampler';
import { existsSync, readdirSync } from 'node:fs';
import type { NoteEvent } from '../src/hq/pluck';

const SR = 48000;
const sine = (hz: number, sec = 2) => Float32Array.from({ length: sec * SR }, (_, i) => 0.7 * Math.sin(2 * Math.PI * hz * i / SR) * Math.exp(-i / SR));
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const set: SampleSet = [45, 48, 51, 54, 57, 60].map((root) => ({ root, data: sine(hz(root)), sr: SR }));
const ev = (pitch: number, extra: Partial<NoteEvent> = {}): NoteEvent => ({ t: 0.1, dur: 1, pitch, string: 4, fret: 0, vel: 0.8, chord: 0, ...extra });
const base = { sr: SR, seed: 1, tuning: [64, 59, 55, 50, 45, 40], kind: 'guitar' as const, loose: { base: 0, spread: 0 }, length: SR * 2 };

function freq(x: Float32Array, from: number, to: number) {
  let crossings = 0, first = -1, last = -1;
  const a = Math.round(from * SR), b = Math.round(to * SR);
  for (let i = a + 1; i < b; i++) if (x[i - 1] < 0 && x[i] >= 0) { crossings++; if (first < 0) first = i; last = i; }
  return ((crossings - 1) * SR) / (last - first);
}

describe('sampler', () => {
  it('names map to MIDI numbers', () => {
    expect(rootMidi('E2')).toBe(40);
    expect(rootMidi('C#2')).toBe(37);
    expect(rootMidi('A#1')).toBe(34);
    expect(sampleFile('guitar', 'F#3')).toBe('/hq/samples/guitar/Fs3.mp3');
  });
  it('picks the nearest sample and shifts it to the written pitch', () => {
    expect(nearestSample(set, 58).root).toBe(57);
    const out = renderSampleTake([ev(58)], set, base);
    expect(freq(out, 0.15, 0.5)).toBeGreaterThan(hz(58) * 0.995);
    expect(freq(out, 0.15, 0.5)).toBeLessThan(hz(58) * 1.005);
  });
  it('stops at the end of the note and damps without clicks', () => {
    const out = renderSampleTake([ev(57, { dur: 0.3 })], set, base);
    expect(Math.abs(out[Math.round(0.9 * SR)])).toBeLessThan(1e-6);
    let maxStep = 0;
    for (let i = 1; i < out.length; i++) maxStep = Math.max(maxStep, Math.abs(out[i] - out[i - 1]));
    expect(maxStep).toBeLessThan(0.1);
  });
  it('palm mutes and dead notes are short', () => {
    const open = renderSampleTake([ev(57)], set, base), pm = renderSampleTake([ev(57, { pm: true })], set, base), dead = renderSampleTake([ev(57, { dead: true })], set, base);
    const e = (x: Float32Array) => { let s = 0; for (let i = Math.round(0.5 * SR); i < Math.round(0.6 * SR); i++) s += x[i] * x[i]; return s; };
    expect(e(pm)).toBeLessThan(e(open) * 0.01);
    expect(e(dead)).toBeLessThan(e(open) * 0.001);
  });
  it('has no NaN and respects the length', () => {
    const out = renderSampleTake([ev(40), ev(100)], set, { ...base, length: 5000 });
    expect(out.length).toBe(5000);
    expect(out.every(Number.isFinite)).toBe(true);
  });
  it('trimLead removes the silence before the pick', () => {
    const x = new Float32Array(4800); for (let i = 2400; i < 4800; i++) x[i] = 0.5;
    expect(trimLead(x).length).toBeLessThan(2500);
  });
  it('the saved sample files are all there and the guitar samples are treated as mic\'d', () => {
    for (const kind of ['guitar', 'bass'] as const) {
      const dir = `public/hq/samples/${kind}`;
      expect(existsSync(dir)).toBe(true);
      expect(readdirSync(dir).length).toBeGreaterThanOrEqual(15);
    }
    expect(existsSync('public/hq/samples/CREDITS.txt')).toBe(true);
    expect(SAMPLES_MIKED.guitar).toBe(true);
  });
});
