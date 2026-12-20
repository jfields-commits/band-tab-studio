import { describe, expect, it } from 'vitest';
import { TUNINGS } from '../src/model';
import { candidates, DEFAULT_WEIGHTS, fingerGroups, fingerNotes, isDropTuning, type PitchedNote } from '../src/guitab/fingering';

const tun = (name: string) => TUNINGS.guitar6.find((t) => t.name === name)!.strings;
const STD = tun('E standard'), DROP_D = tun('Drop D'), DROP_B = tun('Drop B');
const note = (pitch: number, t = 0, score = 1): PitchedNote => ({ onset: t, offset: t + 0.2, pitch, score });
const group = (...p: number[]) => p.map((x) => note(x));
const pos = (g: { s: number; f: number }[]) => g.map((n) => `${n.s}:${n.f}`).sort().join(' ');
const pitchOf = (tuning: number[], capo: number, n: { s: number; f: number }) => tuning[n.s - 1] + capo + n.f;

describe('isDropTuning', () => {
  it('detects drop tunings', () => {
    expect(isDropTuning(DROP_D)).toBe(true);
    expect(isDropTuning(DROP_B)).toBe(true);
    expect(isDropTuning(tun('Drop C'))).toBe(true);
    expect(isDropTuning(STD)).toBe(false);
    expect(isDropTuning(tun('D standard'))).toBe(false);
  });
});

describe('Drop D power chords', () => {
  it('D2 A2 D3 -> strings 6-5-4 open', () => {
    const [g] = fingerGroups([group(38, 45, 50)], { tuning: DROP_D, capo: 0, useModel: false });
    expect(pos(g)).toBe('4:0 5:0 6:0');
  });
  it('F2 C3 F3 -> all fret 3 on 6-5-4', () => {
    const [g] = fingerGroups([group(41, 48, 53)], { tuning: DROP_D, capo: 0, useModel: false });
    expect(pos(g)).toBe('4:3 5:3 6:3');
  });
  it('two-note power chord stays on strings 6-5 at one fret', () => {
    const [g] = fingerGroups([group(43, 50)], { tuning: DROP_D, capo: 0, useModel: false });
    expect(pos(g)).toBe('5:5 6:5');
  });
  it('a riff of power chords keeps the hand in one place (6-5-4, frets 0, 3, 5, 3)', () => {
    const roots = [38, 41, 43, 41];
    const groups = roots.map((r, i) => [note(r, i), note(r + 7, i), note(r + 12, i)]);
    const out = fingerGroups(groups, { tuning: DROP_D, capo: 0, useModel: false });
    out.forEach((g, i) => {
      expect(g.map((n) => n.s).sort()).toEqual([4, 5, 6]);
      expect(new Set(g.map((n) => n.f)).size).toBe(1);
      expect(g[0].f).toBe(roots[i] - 38);
    });
  });
});

describe('Drop B riff', () => {
  const tuning = DROP_B; // B1 F#2 B2 E3 G#3 C#4
  it('open and low chugs stay on the lowest string', () => {
    const line = [35, 35, 37, 35, 38, 35, 35, 41].map((p, i) => [note(p, i * 0.25)]);
    const out = fingerGroups(line, { tuning, capo: 0, useModel: false });
    out.forEach((g) => expect(g[0].s).toBe(6));
    expect(out.map((g) => g[0].f)).toEqual([0, 0, 2, 0, 3, 0, 0, 6]);
  });
  it('B5 power chord is open on 6-5-4', () => {
    const [g] = fingerGroups([group(35, 42, 47)], { tuning, capo: 0, useModel: false });
    expect(pos(g)).toBe('4:0 5:0 6:0');
  });
  it('every note plays its own pitch', () => {
    const groups = [group(35, 42, 47), group(37, 44, 49), group(40, 47, 52), group(38)];
    fingerGroups(groups, { tuning, capo: 0, useModel: false }).forEach((g, i) => {
      expect(g.map((n) => pitchOf(tuning, 0, n)).sort()).toEqual([...groups[i].map((n) => n.pitch)].sort());
    });
  });
});

describe('standard tuning', () => {
  it('open E chord: E2 B2 E3 G#3 B3 E4 -> 0 2 2 1 0 0', () => {
    const [g] = fingerGroups([group(40, 47, 52, 56, 59, 64)], { tuning: STD, capo: 0, useModel: false });
    expect(g.sort((a, b) => b.s - a.s).map((n) => n.f)).toEqual([0, 2, 2, 1, 0, 0]);
  });
  it('a lead line stays in one position (no big hand jumps, nothing above fret 12)', () => {
    const line = [64, 66, 68, 69, 71, 73, 74, 76, 74, 73, 71, 69, 68, 66, 64].map((p, i) => [note(p, i * 0.2)]);
    const out = fingerGroups(line, { tuning: STD, capo: 0, useModel: false }).map((g) => g[0]);
    out.forEach((n) => expect(n.f).toBeLessThanOrEqual(12));
    let prev: number | null = null;
    for (const n of out) {
      if (n.f > 0) { if (prev !== null) expect(Math.abs(n.f - prev)).toBeLessThanOrEqual(5); prev = n.f; }
    }
    out.forEach((n, i) => expect(pitchOf(STD, 0, n)).toBe(line[i][0].pitch));
  });
  it('honours the model string choice (standard tuning, useModel)', () => {
    // A3 (57): string 3 fret 2 by cost; the model heard string 4 fret 7
    const n: PitchedNote = { ...note(57), stdString: 4, stdFret: 7 };
    const plain = fingerGroups([[n]], { tuning: STD, capo: 0, useModel: false })[0][0];
    const model = fingerGroups([[n]], { tuning: STD, capo: 0, useModel: true })[0][0];
    expect([plain.s, plain.f]).toEqual([3, 2]);
    expect([model.s, model.f]).toEqual([4, 7]);
  });
  it('the model is overruled when its choice is unplayable in the chord', () => {
    // E2 and a model note claiming string 6 fret 12 for E3 at the same onset: string 6 is taken
    const g: PitchedNote[] = [note(40, 0, 1), { ...note(52, 0, 0.8), stdString: 6, stdFret: 12 }];
    const out = fingerGroups([g], { tuning: STD, capo: 0, useModel: true })[0];
    expect(new Set(out.map((n) => n.s)).size).toBe(2);
  });
});

describe('limits', () => {
  it('candidates never exceed the span limit and use distinct strings', () => {
    const g = group(41, 54); // F2 (6th string fret 1) and F#3 (5th string fret 9, 4th string fret 4)
    const c = candidates(g, STD, 0, DEFAULT_WEIGHTS);
    expect(c.length).toBeGreaterThan(0);
    for (const cand of c) {
      const fr = cand.map(([, f]) => f).filter((f) => f > 0);
      expect(Math.max(...fr) - Math.min(...fr)).toBeLessThanOrEqual(4);
      expect(new Set(cand.map(([s]) => s)).size).toBe(cand.length);
    }
    expect(c.some((cand) => cand[1][0] === 5 && cand[1][1] === 9)).toBe(false);
  });
  it('open strings do not count toward the span', () => {
    const c = candidates(group(40, 64, 69), STD, 0, { ...DEFAULT_WEIGHTS, maxSpan: 1 }); // E2 open, E4 open, A4 (fret 5 on string 1)
    expect(c.length).toBeGreaterThan(0);
  });
  it('splits off the weakest note when no stretch is legal', () => {
    const tuning = [64, 59];
    const g: PitchedNote[] = [note(60, 0, 0.9), note(68, 0, 0.2)]; // s2 f1 and s1 f4: span 3
    const r = fingerNotes([g], { tuning, capo: 0, useModel: false, weights: { maxSpan: 2 } });
    expect(r.groups[0].length).toBe(1);
    expect(r.groups[0][0].pitch).toBe(60);
    expect(r.dropped.map((n) => n.pitch)).toEqual([68]);
  });
  it('drops a pitch below the lowest string and counts it', () => {
    const r = fingerNotes([[note(30), note(45)]], { tuning: DROP_D, capo: 0, useModel: false });
    expect(r.dropped.map((n) => n.pitch)).toEqual([30]);
    expect(r.groups[0].map((n) => n.pitch)).toEqual([45]);
  });
  it('drops the weakest when there are more notes than strings', () => {
    const g = [40, 47, 52, 56, 59, 64, 69].map((p, i) => note(p, 0, 1 - i * 0.1));
    const r = fingerNotes([g], { tuning: STD, capo: 0, useModel: false });
    expect(r.groups[0].length).toBe(6);
    expect(r.dropped.length).toBe(1);
  });
  it('frets are relative to the capo', () => {
    const [g] = fingerGroups([group(45)], { tuning: STD, capo: 2, useModel: false });
    expect(pitchOf(STD, 2, g[0])).toBe(45);
    expect(g[0].f).toBeGreaterThanOrEqual(0);
  });
  it('empty input', () => {
    expect(fingerGroups([], { tuning: STD, capo: 0, useModel: false })).toEqual([]);
  });
});
