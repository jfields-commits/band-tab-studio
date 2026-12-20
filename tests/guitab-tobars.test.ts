import { describe, expect, it } from 'vitest';
import { TUNINGS, barTiming, type BeatData } from '../src/model';
import { guitabToBars, splitSteps, type TickGrid } from '../src/guitab/tobars';
import type { PitchedNote } from '../src/guitab/fingering';

const DROP_D = TUNINGS.guitar6[1].strings;
const STD = TUNINGS.guitar6[0].strings;
/** 120 BPM, beat 1 at t = 0 */
const grid: TickGrid = { period: 0.5, ticks: (t, step) => Math.round((t / 0.5 * 960) / step) * step };
const n = (pitch: number, onset: number, dur = 0.2, score = 1): PitchedNote => ({ onset, offset: onset + dur, pitch, score });
const base = { grid, tuning: DROP_D, capo: 0, gridDen: 16 as const, num: 4, maxBars: 50, useModel: false, palmMute: false };
const full = (bars: BeatData[][], num = 4) => bars.forEach((b) => expect(barTiming(b, num, 4).status).toBe('full'));

describe('splitSteps', () => {
  it('writes lengths as note values, dotted when possible', () => {
    expect(splitSteps(16, 16)).toEqual([{ d: 1 }]);
    expect(splitSteps(6, 16)).toEqual([{ d: 4, dots: 1 }]);
    expect(splitSteps(5, 16)).toEqual([{ d: 4 }, { d: 16 }]);
    expect(splitSteps(1, 8)).toEqual([{ d: 8 }]);
  });
});

describe('guitabToBars', () => {
  it('snaps 16th-note chugs and fills every bar', () => {
    const notes = [0, 0.125, 0.25, 0.5, 0.625, 1.0, 1.5].map((t) => n(38, t, 0.1));
    const { bars } = guitabToBars(notes, base);
    expect(bars.length).toBe(1);
    full(bars);
    // 16th, 16th, 16th(+16th rest?) : the first three beats are 16th notes starting at steps 0,1,2
    expect(bars[0].slice(0, 3).every((b) => b.d === 16 && !b.rest && b.notes[0].s === 6 && b.notes[0].f === 0)).toBe(true);
  });
  it('writes rests between notes', () => {
    const { bars } = guitabToBars([n(38, 0, 0.1), n(38, 1.5, 0.1)], base);
    full(bars);
    expect(bars[0].some((b) => b.rest)).toBe(true);
    expect(bars[0][0].rest).toBeFalsy();
  });
  it('ties a note across the bar line', () => {
    // starts on beat 4 (t = 1.5), rings for two beats into bar 2
    const { bars } = guitabToBars([n(38, 1.5, 1.0), n(38, 3.0, 0.1)], base);
    expect(bars.length).toBe(2);
    full(bars);
    const last = bars[0][bars[0].length - 1];
    expect(last.rest).toBeFalsy();
    expect(last.notes[0].tie).toBeFalsy();
    const first2 = bars[1][0];
    expect(first2.rest).toBeFalsy();
    expect(first2.notes[0].tie).toBe(true);
    expect(first2.notes[0].s).toBe(last.notes[0].s);
  });
  it('splits a long note into note values with ties', () => {
    const { bars } = guitabToBars([n(38, 0, 1.25), n(38, 1.5, 0.1)], base);
    full(bars);
    const ringing = bars[0].filter((b) => !b.rest).slice(0, 2);
    expect(ringing[0].notes[0].tie).toBeFalsy();
    expect(ringing[1].notes[0].tie).toBe(true);
  });
  it('works in 3/4', () => {
    const notes = [0, 0.5, 1.0, 1.5, 2.0, 2.5].map((t) => n(38, t, 0.4));
    const { bars } = guitabToBars(notes, { ...base, num: 3 });
    expect(bars.length).toBe(2);
    full(bars, 3);
  });
  it('drops empty leading bars but keeps the count of rests inside the first bar', () => {
    const { bars } = guitabToBars([n(38, 4.0, 0.2), n(38, 4.5, 0.2)], base); // first note on bar 3
    expect(bars[0][0].rest).toBeFalsy();
    const { bars: late } = guitabToBars([n(38, 0.5, 0.2)], base); // beat 2 of bar 1
    expect(late[0][0].rest).toBe(true);
  });
  it('8th-note grid', () => {
    const { bars } = guitabToBars([0, 0.25, 0.5, 0.75].map((t) => n(38, t, 0.2)), { ...base, gridDen: 8 });
    full(bars);
    expect(bars[0][0].d).toBe(8);
  });
  it('power chords land on strings 6-5-4 in Drop D', () => {
    const { bars } = guitabToBars([n(41, 0), n(48, 0), n(53, 0), n(43, 0.5), n(50, 0.5), n(55, 0.5)], base);
    const beats = bars[0].filter((b) => !b.rest);
    expect(beats[0].notes.map((x) => `${x.s}:${x.f}`).sort()).toEqual(['4:3', '5:3', '6:3']);
    expect(beats[1].notes.map((x) => `${x.s}:${x.f}`).sort()).toEqual(['4:5', '5:5', '6:5']);
  });
  it('keeps one note per pitch (the stronger) at one onset and counts unplayable notes', () => {
    const r = guitabToBars([n(38, 0, 0.2, 0.3), n(38, 0.01, 0.2, 0.9), n(20, 0)], base);
    expect(r.bars[0][0].notes.length).toBe(1);
    expect(r.dropped).toBe(1);
  });
  it('marks short chugs on the two lowest strings as palm-muted, not high notes', () => {
    const chugs = [0, 0.25, 0.5, 0.75].map((t) => n(38, t, 0.05));
    const { bars } = guitabToBars(chugs, { ...base, palmMute: true });
    expect(bars[0][0].notes[0].pm).toBe(true);
    const ring = guitabToBars([n(38, 0, 0.45), n(38, 0.5, 0.45)], { ...base, palmMute: true });
    expect(ring.bars[0][0].notes[0].pm).toBeFalsy();
    const high = guitabToBars([n(64, 0, 0.05), n(64, 0.25, 0.05)], { ...base, palmMute: true });
    expect(high.bars[0][0].notes[0].pm).toBeFalsy();
  });
  it('writes chord names as text on the first beat of each span', () => {
    const notes = [0, 0.5, 1, 1.5, 2, 2.5].map((t) => n(38, t, 0.4));
    const { bars } = guitabToBars(notes, { ...base, chords: [[0, 1.9, 'D5'], [2, 3, 'F5']] });
    expect(bars[0][0].txt).toBe('D5');
    expect(bars[1][0].txt).toBe('F5');
    expect(bars[0].filter((b) => b.txt).length).toBe(1);
  });
  it('respects maxBars and returns nothing for no notes', () => {
    const notes = Array.from({ length: 40 }, (_, i) => n(38, i * 0.5, 0.4));
    expect(guitabToBars(notes, { ...base, maxBars: 3 }).bars.length).toBe(3);
    expect(guitabToBars([], base).bars).toEqual([]);
  });
  it('standard tuning, a model string choice is kept', () => {
    const note: PitchedNote = { ...n(57, 0), stdString: 4, stdFret: 7 };
    const { bars } = guitabToBars([note], { ...base, tuning: STD, useModel: true });
    expect(bars[0][0].notes[0]).toMatchObject({ s: 4, f: 7 });
  });
});
