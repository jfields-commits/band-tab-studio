import { describe, expect, it } from 'vitest';
import { TUNINGS } from '../src/model';
import { GUITAB_MAX_PITCH, guitabSupport, planShift, toRealTime, unshiftNotes, warpOnsets } from '../src/guitab/shift';

const tun = (name: string) => TUNINGS.guitar6.find((t) => t.name === name)!.strings;

describe('planShift', () => {
  const table: [string, number, 'none' | 'lossy'][] = [
    ['E standard', 0, 'none'], ['Drop D', 2, 'none'], ['Eb standard', 1, 'none'], ['D standard', 2, 'none'],
    ['Drop C#', 3, 'none'], ['Drop C', 4, 'lossy'], ['C standard', 4, 'lossy'], ['Drop B', 5, 'lossy'],
    ['B standard', 5, 'lossy'], ['Drop A', 7, 'lossy'],
  ];
  it.each(table)('%s shifts %i semitones', (name, shift, warn) => {
    const p = planShift(tun(name));
    expect(p.shift).toBe(shift);
    expect(p.warn).toBe(warn);
    expect(p.factor).toBeCloseTo(2 ** (shift / 12), 12);
    expect(p.maxPitch).toBe(GUITAB_MAX_PITCH - shift);
  });
  it('the lowest string lands on E2 after the shift', () => {
    for (const t of TUNINGS.guitar6) {
      const p = planShift(t.strings);
      if (p.shift > 0) expect(p.lowest + p.shift).toBe(40);
    }
  });
  it('7-string B1 shifts 5 and warns', () => {
    const p = planShift(TUNINGS.guitar7[0].strings);
    expect(p.shift).toBe(5);
    expect(p.warn).toBe('lossy');
  });
  it('a capo raises the lowest note, so less shift', () => {
    expect(planShift(tun('Drop D'), 2).shift).toBe(0);
    expect(planShift(tun('Drop C'), 2).shift).toBe(2);
  });
  it('never shifts down', () => {
    expect(planShift([67, 62, 57, 52, 47, 43]).shift).toBe(0);
  });
});

describe('unshiftNotes / toRealTime', () => {
  const plan = planShift(tun('Drop D'));
  it('stretches time and lowers pitch', () => {
    const [n] = unshiftNotes([{ onset: 1, offset: 2, pitch: 47, score: 0.9 }], plan);
    expect(n.onset).toBeCloseTo(plan.factor, 9);
    expect(n.offset).toBeCloseTo(2 * plan.factor, 9);
    expect(n.pitch).toBe(45);
    expect(n.score).toBe(0.9);
    expect(toRealTime(10, plan.factor)).toBeCloseTo(10 * 2 ** (2 / 12), 9);
  });
  it('is the identity for shift 0 and does not mutate', () => {
    const src = [{ onset: 1, offset: 2, pitch: 40 }];
    const out = unshiftNotes(src, planShift(tun('E standard')));
    expect(out).toEqual(src);
    expect(out[0]).not.toBe(src[0]);
  });
  it('a pitch-raised, sped-up copy maps back to the original notes', () => {
    // a D2 (38) at 3.0 s in the recording is heard as E2 (40) at 3.0 / factor s
    const heard = { onset: 3 / plan.factor, offset: 3.5 / plan.factor, pitch: 38 + plan.shift };
    const [back] = unshiftNotes([heard], plan);
    expect(back.pitch).toBe(38);
    expect(back.onset).toBeCloseTo(3, 9);
    expect(back.offset).toBeCloseTo(3.5, 9);
  });
});

describe('warpOnsets', () => {
  it('maps model frames to real frames', () => {
    const model = new Float32Array(10 * 6);
    model[4 * 6 + 2] = 1; // frame 4, column 2
    const factor = 2;
    const real = warpOnsets(model, 10, 20, factor);
    expect(real[8 * 6 + 2]).toBe(1); // real frame 8 = model frame 4
    expect(real.length).toBe(120);
  });
});

describe('guitabSupport', () => {
  it('allows guitar and refuses bass, drums and 8 strings', () => {
    expect(guitabSupport('guitar', tun('Drop D')).ok).toBe(true);
    expect(guitabSupport('guitar', TUNINGS.guitar7[0].strings).ok).toBe(true);
    expect(guitabSupport('bass', [43, 38, 33, 28]).ok).toBe(false);
    expect(guitabSupport('drums', []).ok).toBe(false);
    expect(guitabSupport('guitar', TUNINGS.guitar8[0].strings).ok).toBe(false);
  });
});
