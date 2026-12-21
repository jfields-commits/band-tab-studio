// Audio -> tab riff transcriber on synthetic distorted-guitar-like signals (no model needed): grid, drift, roots in drop D.
import { describe, it, expect } from 'vitest';
import { transcribeRiff3, lowestRiffNote, suggestTuning } from '../src/riff3';
import { barsFromEvents } from '../src/audio2tab';

const SR = 22050;
const DROP_D = [64, 59, 55, 50, 45, 38];
const f = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** a clipped sawtooth stack with a fast decay: close enough to a chug for the attack + pitch logic */
function synth(notes: { t: number; pitch: number; dur: number }[], seconds: number, warp: (t: number) => number = (t) => t): Float32Array {
  const x = new Float32Array(Math.ceil(seconds * SR));
  for (const n of notes) {
    const t0 = warp(n.t), len = Math.floor(n.dur * SR), f0 = f(n.pitch);
    for (let i = 0; i < len; i++) {
      const s = Math.floor(t0 * SR) + i;
      if (s >= x.length) break;
      const t = i / SR;
      let v = 0;
      for (let h = 1; h <= 14; h++) if (f0 * h < 8000) v += Math.sin(2 * Math.PI * f0 * h * t) / Math.pow(h, 0.9);
      v = Math.tanh(3 * v) * Math.exp(-t / 0.09) * Math.min(1, t / 0.002);
      x[s] += 0.4 * v;
    }
  }
  return x;
}

function chugRiff(bpm: number, bars: number, accent: Record<number, number> = {}) {
  const step = 60 / bpm / 4, notes: { t: number; pitch: number; dur: number }[] = [];
  for (let k = 0; k < bars * 16; k++) notes.push({ t: 0.05 + k * step, pitch: 38 + (accent[k] ?? 0), dur: step * 0.95 });
  return { notes, seconds: 0.05 + bars * 16 * step + 0.5, step };
}

describe('riff transcriber (synthetic drop D chugs)', () => {
  it('finds tempo, every 16th and the open low D', () => {
    const r = chugRiff(140, 4);
    const out = transcribeRiff3(synth(r.notes, r.seconds), [], DROP_D, 0, {});
    expect(Math.abs(out.bpm - 140)).toBeLessThan(2);
    expect(out.events.length).toBeGreaterThan(56);
    const open = out.events.filter((e) => e.notes.length === 1 && e.notes[0].s === 6 && e.notes[0].f === 0).length;
    expect(open / out.events.length).toBeGreaterThan(0.8);
  });

  it('follows a take that speeds up and slows down by a few percent', () => {
    const r = chugRiff(120, 8);
    const warp = (t: number) => t * 1.01 + 0.03 * Math.sin((2 * Math.PI * t) / 7);
    const out = transcribeRiff3(synth(r.notes, r.seconds * 1.1, warp), [], DROP_D, 0, {});
    expect(Math.abs(out.bpm / (120 / 1.01) - 1)).toBeLessThan(0.03);
    const bars = barsFromEvents(out.events, { bpm: out.bpm, origin: out.origin, num: 4, den: 4, grid: 16, maxBars: 12, pm: true, style: 'riff' });
    // 8 bars of 16ths: nearly every slot written
    const written = bars.flat().filter((b) => !b.rest).length;
    expect(written).toBeGreaterThan(100);
    expect(written).toBeLessThan(135);
  });

  it('keeps rests where nothing is played', () => {
    const step = 60 / 130 / 4, notes: { t: number; pitch: number; dur: number }[] = [];
    for (let k = 0; k < 64; k++) if (k % 4 !== 1 && k % 8 !== 6) notes.push({ t: 0.05 + k * step, pitch: 38, dur: step * 0.9 });
    const out = transcribeRiff3(synth(notes, 0.05 + 64 * step + 0.5), [], DROP_D, 0, {});
    const slots = new Set(out.events.map((e) => Math.round((e.start - out.origin) / (60 / out.bpm / 4))));
    expect(slots.has(1)).toBe(false);
    expect(slots.has(2)).toBe(true);
  });

  it('reports the lowest note so the tuning can be suggested', () => {
    const r = chugRiff(140, 4);
    const low = lowestRiffNote(synth(r.notes, r.seconds), []);
    expect(low).toBe(38);
    expect(suggestTuning(low!, [64, 59, 55, 50, 45, 40])?.name).toBe('Drop D');
    expect(suggestTuning(low!, DROP_D)).toBeNull();
  });
});
