import { describe, expect, it } from 'vitest';
import type { SongSnap } from '../src/store';
import { bestOffset, evaluate, f1, fingerEstimates, matchNotes, refNotes, type EvalNote } from '../src/guitab/eval';
import { TUNINGS } from '../src/model';
import { DEFAULT_CHOICE, TUNING_CHOICES, choiceFor, defaultTuning, formatCustom, parseCustom } from '../src/guitab/tuning';
import { modelUrl, GUITAB_MODELS } from '../src/guitab/models';

const STD = TUNINGS.guitar6[0].strings;
const beat = (d: number, notes: { s: number; f: number; tie?: boolean; dead?: boolean }[] = [], rest = false) => ({ d, notes, ...(rest ? { rest: true } : {}) });
const snap = (): SongSnap => ({
  title: 't', tempo: 120, notes: '',
  master: [{ num: 4, den: 4 }, { num: 4, den: 4, tempo: 60 }],
  tracks: [{ id: 'a', name: 'Gtr', kind: 'guitar', tuning: STD, capo: 0, tone: { amp: 'clean' } as any, bars: [
    [beat(4, [{ s: 6, f: 0 }]), beat(4, [], true), beat(4, [{ s: 5, f: 2, tie: true }]), beat(4, [{ s: 4, f: 2, dead: true }])],
    [beat(4, [{ s: 1, f: 0 }]), beat(4, [{ s: 1, f: 1 }]), beat(2, [{ s: 2, f: 0 }])],
  ] }],
});

describe('refNotes', () => {
  it('times notes from bars and tempo changes; skips rests, ties and dead notes', () => {
    const { notes } = refNotes(snap(), 0);
    expect(notes.map((n) => [n.t, n.pitch])).toEqual([[0, 40], [2, 64], [3, 65], [4, 59]]);
  });
  it('warns about repeats and rejects drums', () => {
    const s = snap();
    s.master[0].rc = 1;
    expect(refNotes(s, 0).warnings.length).toBe(1);
    s.tracks[0].kind = 'drums';
    expect(() => refNotes(s, 0)).toThrow();
  });
});

describe('matching', () => {
  const ref: EvalNote[] = [{ t: 1, pitch: 40, s: 6, f: 0 }, { t: 2, pitch: 45, s: 5, f: 0 }, { t: 2.02, pitch: 50, s: 4, f: 0 }];
  it('is one-to-one', () => {
    expect(matchNotes(ref, [{ t: 1.01, pitch: 40 }, { t: 1.02, pitch: 40 }])).toBe(1);
  });
  it('pitch and string+fret kinds are stricter', () => {
    const est: EvalNote[] = [{ t: 1, pitch: 40, s: 5, f: 5 }, { t: 2, pitch: 45, s: 5, f: 0 }, { t: 2.02, pitch: 51, s: 4, f: 1 }];
    const r = evaluate(ref, est);
    expect(r.onset.tp).toBe(3);
    expect(r.pitch.tp).toBe(2);
    expect(r.stringFret.tp).toBe(1);
  });
  it('tolerance is ±50 ms', () => {
    expect(matchNotes(ref, [{ t: 1.049, pitch: 40 }])).toBe(1);
    expect(matchNotes(ref, [{ t: 1.06, pitch: 40 }])).toBe(0);
  });
  it('f1 maths', () => {
    expect(f1(8, 10, 8)).toMatchObject({ p: 1, r: 0.8 });
    expect(f1(8, 10, 8).f1).toBeCloseTo(0.8889, 3);
    expect(f1(0, 0, 0).f1).toBe(0);
  });
  it('bestOffset finds a global delay', () => {
    const r: EvalNote[] = Array.from({ length: 30 }, (_, i) => ({ t: 1 + i * 0.37, pitch: 40 }));
    const e = r.map((n) => ({ ...n, t: n.t + 0.31 }));
    const { offset, f1: score } = bestOffset(r, e);
    expect(Math.abs(offset + 0.31)).toBeLessThanOrEqual(0.02);
    expect(score).toBe(1);
  });
});

describe('fingerEstimates', () => {
  it('groups near-simultaneous notes and fingers them in the tuning', () => {
    const notes = [38, 45, 50].map((p, i) => ({ onset: 1 + i * 0.01, offset: 1.5, pitch: p, score: 1 }));
    const { notes: out, dropped } = fingerEstimates(notes, TUNINGS.guitar6[1].strings, 0, false);
    expect(dropped).toBe(0);
    expect(out.map((n) => `${n.s}:${n.f}`).sort()).toEqual(['4:0', '5:0', '6:0']);
  });
});

describe('tuning helpers', () => {
  it('presets are the ones asked for', () => {
    expect(TUNING_CHOICES.map((c) => c.label)).toEqual(['Standard', 'Drop D', 'Eb standard', 'D standard', 'Drop C', 'C standard', 'Drop B', 'B standard']);
    expect(DEFAULT_CHOICE).toBe('dropd');
    expect(choiceFor(TUNINGS.guitar6[7].strings)).toBe('dropb');
    expect(choiceFor(TUNINGS.guitar6[10].strings)).toBe('custom');
  });
  it('custom tunings parse low-to-high and round-trip', () => {
    expect(parseCustom('D2 A2 D3 G3 B3 E4')).toEqual(TUNINGS.guitar6[1].strings);
    expect(formatCustom(TUNINGS.guitar6[1].strings)).toBe('D2 A2 D3 G3 B3 E4');
    expect(parseCustom('D2 A2 nope')).toBeNull();
    expect(parseCustom('E4 B3 G3 D3 A2 E2')).toBeNull();
  });
  it('default tuning: Drop D for an empty standard track; the track\'s own otherwise', () => {
    const empty = [[{ d: 4, rest: true, notes: [] }]];
    const full = [[{ d: 4, notes: [{ s: 6, f: 0 }] }]];
    expect(defaultTuning({ tuning: STD, bars: empty })).toEqual(TUNINGS.guitar6[1].strings);
    expect(defaultTuning({ tuning: STD, bars: full })).toEqual(STD);
    expect(defaultTuning({ tuning: TUNINGS.guitar6[6].strings, bars: empty })).toEqual(TUNINGS.guitar6[6].strings);
  });
});

describe('model urls', () => {
  it('Hugging Face by default, local files with a base override', () => {
    expect(modelUrl(GUITAB_MODELS[0], null)).toBe('https://huggingface.co/danmor/guitab/resolve/main/guitab_e25.onnx');
    expect(modelUrl(GUITAB_MODELS[0], '/guitab-models')).toBe('/guitab-models/guitab_e25.onnx');
  });
});
