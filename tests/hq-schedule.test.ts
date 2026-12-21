import { describe, it, expect } from 'vitest';
import { scheduleTake, techniqueCurve, type NoteEvent } from '../src/hq/schedule';

const DROP_D = [64, 59, 55, 50, 45, 38];
let chordId = 0;
const note = (pitch: number, string: number, t: number, dur: number, extra: Partial<NoteEvent> = {}): NoteEvent =>
  ({ t, dur, pitch, string, fret: 0, vel: 0.8, chord: chordId++, ...extra });

describe('schedule: pitch curves', () => {
  it('techniqueCurve: vibrato wobbles, slides land, nothing else moves the pitch', () => {
    const plain = techniqueCurve(note(40, 6, 0, 1));
    expect(plain(0.5)).toBe(0);
    const vib = techniqueCurve(note(40, 6, 0, 2, { vib: 2 }));
    const samples = Array.from({ length: 200 }, (_, i) => vib(0.5 + i * 0.005));
    expect(Math.max(...samples)).toBeGreaterThan(0.3);
    expect(Math.min(...samples)).toBeLessThan(-0.3);
    const slide = techniqueCurve(note(40, 6, 0, 1, { slideOut: 'shift', slideTo: 5 }));
    expect(slide(0)).toBe(0);
    expect(slide(1)).toBeCloseTo(5, 3);
    const inFrom = techniqueCurve(note(40, 6, 0, 1, { slideIn: 'below' }));
    expect(inFrom(0)).toBeCloseTo(-3, 3);
    expect(inFrom(0.5)).toBeCloseTo(0, 3);
  });
});

describe('schedule: strums and loose timing', () => {
  it('a full chord is spread over 3-8 ms from the low string to the high one', () => {
    const c = chordId++;
    const chord = [[38, 6], [45, 5], [50, 4], [54, 3], [59, 2]].map(([p, s]) => ({ ...note(p, s, 1, 0.5), chord: c }));
    const sched = scheduleTake(chord, { seed: 3, tuning: DROP_D, loose: { base: 0, spread: 0 } });
    const starts = sched.map((s) => s.start);
    const spread = Math.max(...starts) - Math.min(...starts);
    expect(spread).toBeGreaterThanOrEqual(0.003 - 1e-9);
    expect(spread).toBeLessThanOrEqual(0.008 + 1e-9);
    // low string (6) first
    const order = [...sched].sort((a, b) => a.start - b.start).map((s) => s.ev.string);
    expect(order).toEqual([6, 5, 4, 3, 2]);
  });
  it('a power chord is struck tighter (2-4 ms)', () => {
    const c = chordId++;
    const chord = [[38, 6], [45, 5], [50, 4]].map(([p, s]) => ({ ...note(p, s, 1, 0.5), chord: c }));
    const sched = scheduleTake(chord, { seed: 9, tuning: DROP_D, loose: { base: 0, spread: 0 } });
    const starts = sched.map((s) => s.start);
    const spread = Math.max(...starts) - Math.min(...starts);
    expect(spread).toBeGreaterThanOrEqual(0.002 - 1e-9);
    expect(spread).toBeLessThanOrEqual(0.004 + 1e-9);
  });
  it('two takes land the same notes at different times, within their looseness', () => {
    const ev = Array.from({ length: 12 }, (_, i) => note(38, 6, i * 0.2, 0.15));
    const t1 = scheduleTake(ev, { seed: 11, tuning: DROP_D, loose: { base: 0.003, spread: 0.003 } });
    const t2 = scheduleTake(ev, { seed: 29, tuning: DROP_D, loose: { base: 0.012, spread: 0.008 } });
    t1.forEach((s, i) => {
      expect(s.start - ev[i].t).toBeGreaterThanOrEqual(0);
      expect(s.start - ev[i].t).toBeLessThanOrEqual(0.0061);
      expect(t2[i].start - ev[i].t).toBeGreaterThanOrEqual(0.004 - 1e-9);
      expect(t2[i].start - ev[i].t).toBeLessThanOrEqual(0.02 + 1e-9);
    });
    expect(t1.some((s, i) => Math.abs(s.start - t2[i].start) > 0.003)).toBe(true);
  });
  it('a note stops when the next one on its string starts', () => {
    const ev = [note(38, 6, 0, 1), note(40, 6, 0.3, 0.2)];
    const sched = scheduleTake(ev, { seed: 1, tuning: DROP_D, loose: { base: 0, spread: 0 } });
    expect(sched[0].stop).toBeCloseTo(0.3, 3);
    const ring = [note(38, 6, 0, 1, { letRing: true }), note(45, 5, 0.3, 0.2)];
    const s2 = scheduleTake(ring, { seed: 1, tuning: DROP_D, loose: { base: 0, spread: 0 } });
    expect(s2[0].stop).toBe(Infinity);
  });
});
