import { describe, expect, it } from 'vitest';
import { applyCapo, extractNotes, predict } from '../src/guitab/vendor/notes.js';
import { BeatGrid, beatsPerMeasure } from '../src/guitab/vendor/tab.js';
import { FPS } from '../src/guitab/vendor/guitar.js';

const C = 21;
/** probabilities for T frames: everything silent, then fill in notes [col, fret, from, to) (col 0 = string 6) */
function probs(T: number, notes: { col: number; fret: number; from: number; to: number; onset?: boolean }[]) {
  const tab = new Float32Array(T * 6 * C), onset = new Float32Array(T * 6);
  for (let t = 0; t < T; t++) for (let c = 0; c < 6; c++) tab[(t * 6 + c) * C] = 1;
  for (const n of notes) {
    for (let t = n.from; t < n.to; t++) {
      tab[(t * 6 + n.col) * C] = 0;
      tab[(t * 6 + n.col) * C + 1 + n.fret] = 1;
    }
    if (n.onset !== false) onset[n.from * 6 + n.col] = 1;
  }
  return { tab, onset, frames: T };
}

describe('extractNotes (vendored)', () => {
  it('one string, one note', () => {
    const out = extractNotes(probs(60, [{ col: 0, fret: 3, from: 10, to: 30 }]));
    expect(out.length).toBe(1);
    expect(out[0]).toMatchObject({ string: 6, fret: 3, pitch: 43 });
    expect(out[0].onset).toBeCloseTo(10 / FPS, 6);
    expect(out[0].offset).toBeCloseTo(30 / FPS, 6);
  });
  it('a chord on three strings becomes three notes', () => {
    const out = extractNotes(probs(60, [
      { col: 0, fret: 0, from: 10, to: 30 }, { col: 1, fret: 2, from: 10, to: 30 }, { col: 2, fret: 2, from: 10, to: 30 },
    ]));
    expect(out.map((n) => [n.string, n.fret]).sort()).toEqual([[4, 2], [5, 2], [6, 0]]);
  });
  it('a fret change without a new onset (legato) starts a second note', () => {
    const out = extractNotes(probs(80, [
      { col: 0, fret: 0, from: 10, to: 30 },
      { col: 0, fret: 3, from: 30, to: 50, onset: false },
    ]));
    expect(out.map((n) => n.fret)).toEqual([0, 3]);
    expect(Math.abs(out[1].onset - 30 / FPS)).toBeLessThan(10 / FPS);
  });
  it('two onsets on one string make two notes; low onset probability is ignored', () => {
    const p = probs(80, [{ col: 1, fret: 5, from: 10, to: 20 }, { col: 1, fret: 5, from: 40, to: 50 }]);
    expect(extractNotes(p).length).toBe(2);
    p.onset[10 * 6 + 1] = 0.2; p.onset[40 * 6 + 1] = 0.2;
    expect(extractNotes(p).length).toBe(0);
  });
  it('the onset threshold is a parameter', () => {
    const p = probs(40, [{ col: 2, fret: 0, from: 5, to: 20 }]);
    p.onset[5 * 6 + 2] = 0.5;
    expect(extractNotes(p, { onset: 0.6 }).length).toBe(0);
    expect(extractNotes(p, { onset: 0.45 }).length).toBe(1);
  });
  it('capo: a note below the capo moves to another string, or is dropped when none fits', () => {
    const moved = applyCapo(extractNotes(probs(60, [{ col: 1, fret: 0, from: 10, to: 30 }])), 2); // open A2 -> string 6 fret 5
    expect(moved.map((n) => [n.string, n.fret])).toEqual([[6, 5]]);
    const gone = applyCapo(extractNotes(probs(60, [{ col: 0, fret: 0, from: 10, to: 30 }])), 2); // E2 cannot be played
    expect(gone.length).toBe(0);
  });
});

describe('predict (vendored)', () => {
  it('stitches windows and averages them', async () => {
    const win = 8, nBins = 3, frames = 20;
    const calls: number[] = [];
    const out = await predict(new Float32Array(frames * nBins), frames, nBins, async () => {
      calls.push(1);
      const tab = new Float32Array(win * 6 * C).fill(0.5), onset = new Float32Array(win * 6).fill(0.25);
      return { tab, onset };
    }, () => {}, win, 4);
    expect(calls.length).toBeGreaterThan(2);
    expect(out.frames).toBe(frames);
    expect(out.tab[0]).toBeCloseTo(0.5, 5);
    expect(out.onset[(frames - 1) * 6]).toBeCloseTo(0.25, 5);
  });
});

describe('BeatGrid (vendored)', () => {
  const beats = Array.from({ length: 16 }, (_, i) => 1 + i * 0.5);
  it('tempo and ticks from beats', () => {
    const g = new BeatGrid(beats);
    expect(g.tempo).toBe(120);
    expect(g.numBeats).toBe(4);
    expect(g.ticks(1.5, 240)).toBe(960);
    expect(g.ticks(1.25, 240)).toBe(480);
    expect(g.ticks(0.5, 240)).toBe(-960); // extrapolates before the first beat
  });
  it('fixed tempo makes its own beats', () => {
    const g = new BeatGrid([], null, 90);
    expect(g.tempo).toBe(90);
    expect(g.ticks(60 / 90, 240)).toBe(960);
  });
  it('beats per bar from downbeats; phase from the first downbeat', () => {
    const downs = beats.filter((_, i) => i % 3 === 1);
    expect(beatsPerMeasure(beats, downs)).toBe(3);
    const g = new BeatGrid(beats, downs);
    expect(g.numBeats).toBe(3);
    expect(g.ticks(1.5, 240) % (3 * 960)).toBe(0); // first downbeat is a bar start
  });
});
