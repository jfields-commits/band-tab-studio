import { describe, it, expect } from 'vitest';
import { renderPluckTake, scheduleTake, techniqueCurve, DI_RMS_REF, type NoteEvent, type PluckOpts } from '../src/hq/pluck';

const SR = 48000;
const DROP_D = [64, 59, 55, 50, 45, 38];
const opts = (o: Partial<PluckOpts> = {}): PluckOpts => ({ sr: SR, seed: 1, tuning: DROP_D, kind: 'guitar', length: SR * 2, ...o });
let chordId = 0;
const note = (pitch: number, string: number, t: number, dur: number, extra: Partial<NoteEvent> = {}): NoteEvent =>
  ({ t, dur, pitch, string, fret: 0, vel: 0.8, chord: chordId++, ...extra });

const rms = (x: Float32Array, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
const dbRatio = (a: number, b: number) => 20 * Math.log10((a + 1e-12) / (b + 1e-12));

/** pitch by autocorrelation with parabolic interpolation, over [from, to) seconds */
function pitchOf(x: Float32Array, from: number, to: number, guess: number) {
  const a = Math.round(from * SR), b = Math.round(to * SR), n = b - a;
  const lagMin = Math.floor(SR / (guess * 1.06)), lagMax = Math.ceil(SR / (guess / 1.06));
  const ac = (lag: number) => { let s = 0; for (let i = a; i < b - lag; i++) s += x[i] * x[i + lag]; return s / (n - lag); };
  let best = lagMin, bv = -Infinity;
  const vals: number[] = [];
  for (let lag = lagMin; lag <= lagMax; lag++) { const v = ac(lag); vals.push(v); if (v > bv) { bv = v; best = lag; } }
  const k = best - lagMin;
  const y0 = vals[k - 1] ?? vals[k], y1 = vals[k], y2 = vals[k + 1] ?? vals[k];
  const d = (y0 - 2 * y1 + y2) !== 0 ? (0.5 * (y0 - y2)) / (y0 - 2 * y1 + y2) : 0;
  return SR / (best + d);
}
const cents = (f: number, ref: number) => 1200 * Math.log2(f / ref);
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

describe('pluck: tuning', () => {
  for (const [name, midi, string] of [['E2', 40, 6], ['D2', 38, 6], ['B1', 35, 6], ['A3', 57, 4], ['E4', 64, 1]] as const) {
    it(`${name} plays within 3 cents`, () => {
      const out = renderPluckTake([note(midi, string, 0, 1.5)], opts({ tuning: midi === 35 ? [64, 59, 55, 50, 45, 35] : DROP_D, length: SR * 2 }));
      expect(Math.abs(cents(pitchOf(out, 0.12, 0.6, hz(midi)), hz(midi)))).toBeLessThan(3);
    });
  }
  it('is exactly in tune when the random drift is switched off', () => {
    const out = renderPluckTake([note(38, 6, 0, 1.5)], opts({ pitchJitter: 0 }));
    expect(Math.abs(cents(pitchOf(out, 0.15, 0.8, hz(38)), hz(38)))).toBeLessThan(1);
  });
});

describe('pluck: techniques', () => {
  it('a palm-muted note dies in under 0.3 s while an open note rings', () => {
    const open = renderPluckTake([note(38, 6, 0, 1.6)], opts());
    const pm = renderPluckTake([note(38, 6, 0, 1.6, { pm: true })], opts());
    const early = (x: Float32Array) => rms(x, Math.round(0.02 * SR), Math.round(0.07 * SR));
    const late = (x: Float32Array) => rms(x, Math.round(0.3 * SR), Math.round(0.4 * SR));
    expect(dbRatio(late(pm), early(pm))).toBeLessThan(-25);
    expect(dbRatio(late(open), early(open))).toBeGreaterThan(-10);
  });
  it('a palm mute is darker than an open note', () => {
    const hf = (x: Float32Array) => { let s = 0; for (let i = Math.round(0.02 * SR) + 1; i < Math.round(0.1 * SR); i++) { const d = x[i] - x[i - 1]; s += d * d; } return s; };
    const open = renderPluckTake([note(45, 5, 0, 1)], opts());
    const pm = renderPluckTake([note(45, 5, 0, 1, { pm: true })], opts());
    expect(hf(pm) / rms(pm, 960, 4800) ** 2).toBeLessThan(hf(open) / rms(open, 960, 4800) ** 2);
  });
  it('a dead note is a short thump', () => {
    const out = renderPluckTake([note(45, 5, 0.1, 1, { dead: true })], opts());
    expect(rms(out, Math.round(0.2 * SR), Math.round(0.3 * SR))).toBeLessThan(1e-4);
    expect(rms(out, Math.round(0.1 * SR), Math.round(0.13 * SR))).toBeGreaterThan(1e-3);
  });
  it('a bend rises by the written interval', () => {
    const ev = note(52, 3, 0, 1.6, { bend: [[0, 0], [0.25, 2], [1, 2]] });
    const out = renderPluckTake([ev], opts({ tuning: [64, 59, 50, 50, 45, 38], pitchJitter: 0 }));
    const before = pitchOf(out, 0.05, 0.14, hz(52)), after = pitchOf(out, 0.7, 1.0, hz(54));
    expect(cents(after, hz(54))).toBeGreaterThan(-12);
    expect(cents(after, hz(54))).toBeLessThan(12);
    expect(after).toBeGreaterThan(before);
  });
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

describe('pluck: takes', () => {
  const riff = (): NoteEvent[] => {
    const ev: NoteEvent[] = [];
    for (let i = 0; i < 16; i++) ev.push(note(38 + (i % 4 === 3 ? 3 : 0), 6, i * 0.125, 0.12, { pm: i % 4 !== 3, fret: i % 4 === 3 ? 3 : 0 }));
    return ev;
  };
  it('is deterministic for a seed and differs between seeds', () => {
    const a = renderPluckTake(riff(), opts({ seed: 5 })), b = renderPluckTake(riff(), opts({ seed: 5 })), c = renderPluckTake(riff(), opts({ seed: 6 }));
    expect(Array.from(a.slice(1000, 1100))).toEqual(Array.from(b.slice(1000, 1100)));
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff += Math.abs(a[i] - c[i]);
    expect(diff).toBeGreaterThan(1);
  });
  it('has no NaN or infinities and stays in range', () => {
    const out = renderPluckTake(riff(), opts());
    let peak = 0;
    for (const v of out) { expect(Number.isFinite(v)).toBe(true); peak = Math.max(peak, Math.abs(v)); }
    expect(peak).toBeGreaterThan(0.02);
    expect(peak).toBeLessThan(1);
  });
  it('keeps the requested length', () => {
    expect(renderPluckTake(riff(), opts({ length: 12345 })).length).toBe(12345);
  });
  it('a 2-bar Drop D riff lands near the reference DI level', () => {
    const ev: NoteEvent[] = [];
    // bar 1: palm-muted chugs on the low D with open-string accents; bar 2: power chords
    for (let i = 0; i < 8; i++) ev.push(note(38, 6, i * 0.25, 0.22, { pm: i % 4 !== 3, vel: i % 4 === 0 ? 0.9 : 0.75 }));
    for (let i = 0; i < 4; i++) {
      const c = chordId++;
      ev.push({ ...note(38 + (i % 2) * 3, 6, 2 + i * 0.5, 0.45), chord: c }, { ...note(45 + (i % 2) * 3, 5, 2 + i * 0.5, 0.45), chord: c }, { ...note(50 + (i % 2) * 3, 4, 2 + i * 0.5, 0.45), chord: c });
    }
    const out = renderPluckTake(ev, opts({ length: SR * 4 }));
    const level = rms(out, 0, SR * 4);
    expect(dbRatio(level, DI_RMS_REF)).toBeGreaterThan(-1.5);
    expect(dbRatio(level, DI_RMS_REF)).toBeLessThan(1.5);
  });
});

describe('pluck: strums and loose timing', () => {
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
