import { describe, it, expect } from 'vitest';
import { barTiming, beatsText, restsToFill, beatLength, BeatData } from '../src/model';

const n = (d: number, extra: Partial<BeatData> = {}): BeatData => ({ d, notes: [{ s: 1, f: 0 }], ...extra });
const sum = (bs: BeatData[]) => bs.reduce((a, b) => a + beatLength(b), 0);

describe('bar timing (#9)', () => {
  it('a 4/4 bar with three quarters has 1 beat remaining', () => {
    const t = barTiming([n(4), n(4), n(4)], 4, 4);
    expect(t.status).toBe('under');
    expect(t.remaining).toBe(1);
    expect(beatsText(t.remaining, 4)).toBe('1 beat');
  });

  it('counts dotted and double-dotted notes', () => {
    expect(barTiming([n(4, { dots: 1 }), n(8), n(2)], 4, 4).status).toBe('full');
    expect(barTiming([n(4, { dots: 2 }), n(16), n(2)], 4, 4).status).toBe('full');
    expect(barTiming([n(2, { dots: 1 })], 4, 4).remaining).toBe(1);
  });

  it('counts triplets and other tuplets', () => {
    const trip = [n(8, { tup: 3 }), n(8, { tup: 3 }), n(8, { tup: 3 })];
    expect(barTiming([...trip, n(4), n(2)], 4, 4).status).toBe('full');
    const t = barTiming([n(8, { tup: 3 }), n(8, { tup: 3 }), n(4), n(2)], 4, 4);
    expect(t.status).toBe('under');
    expect(beatsText(t.remaining, 4)).toBe('⅓ beat');
    expect(barTiming(Array.from({ length: 5 }, () => n(16, { tup: 5 })).concat([n(4, { dots: 1 }), n(8), n(4)]), 4, 4).status).toBe('full');
  });

  it('flags an overfilled bar', () => {
    const t = barTiming([n(2), n(2), n(4)], 4, 4);
    expect(t.status).toBe('over');
    expect(beatsText(t.remaining, 4)).toBe('1 beat');
  });

  it('uses the time signature beat: eighths in 6/8', () => {
    const t = barTiming([n(4, { dots: 1 }), n(8)], 6, 8);
    expect(t.status).toBe('under');
    expect(beatsText(t.remaining, 8)).toBe('2 beats');
    expect(barTiming([n(4, { dots: 1 }), n(4, { dots: 1 })], 6, 8).status).toBe('full');
  });

  it('says fractions of a beat', () => {
    expect(beatsText(0.5, 4)).toBe('½ beat');
    expect(beatsText(1.5, 4)).toBe('1 ½ beats');
    expect(beatsText(2, 4)).toBe('2 beats');
  });

  it('fill with rests makes the bar exactly full', () => {
    for (const beats of [
      [n(4), n(4), n(4)],
      [n(8), n(16)],
      [n(8, { tup: 3 }), n(8, { tup: 3 }), n(4)],
      [n(4, { dots: 1 }), n(32)],
      [],
    ]) {
      const t = barTiming(beats, 4, 4);
      const rests = restsToFill(t.remaining);
      expect(rests.every((r) => r.rest)).toBe(true);
      expect(barTiming([...beats, ...rests], 4, 4).status).toBe('full');
    }
    expect(restsToFill(1)).toEqual([{ d: 4, rest: true, notes: [] }]);
    expect(sum(restsToFill(1 / 3))).toBeCloseTo(1 / 3);
    // after one triplet eighth: a triplet quarter rest finishes the group (not three odd rests)
    expect(restsToFill(2 / 3)).toEqual([{ d: 4, tup: 3, rest: true, notes: [] }]);
    expect(restsToFill(3)).toEqual([{ d: 2, rest: true, notes: [] }, { d: 4, rest: true, notes: [] }]);
    expect(restsToFill(0)).toEqual([]);
  });
});
