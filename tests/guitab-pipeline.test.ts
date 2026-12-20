// The whole Guitab path with made-up model output (the real weights cannot be downloaded in CI):
// features -> windows -> notes -> shift back -> beats -> chord names -> grid -> fingering -> bars.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TUNINGS, barTiming } from '../src/model';
import { runGuitabPipeline, type PipelineIO } from '../src/guitab/pipeline';
import { GUITAB_MODELS, BEAT_MODEL } from '../src/guitab/models';
import { planShift } from '../src/guitab/shift';
import { makeGrid } from '../src/guitab/grid';
import { guitabToBars } from '../src/guitab/tobars';
import { FPS } from '../src/guitab/vendor/guitar.js';
import type { DspConsts } from '../src/guitab/vendor/dsp.js';

const dsp: DspConsts = JSON.parse(readFileSync(new URL('../public/guitab/dsp.json', import.meta.url), 'utf8'));
const DROP_D = TUNINGS.guitar6[1].strings;
const C = 21;

interface FakeNote { col: number; fret: number; from: number; to: number }
/** model output for a window: the given notes (frame numbers are window-relative; one window only here) */
function fakeTab(notes: FakeNote[]) {
  return async (_x: Float32Array, win: number) => {
    const tab = new Float32Array(win * 6 * C), onset = new Float32Array(win * 6);
    for (let t = 0; t < win; t++) for (let c = 0; c < 6; c++) tab[(t * 6 + c) * C] = 1;
    for (const n of notes) {
      for (let t = n.from; t < n.to; t++) { tab[(t * 6 + n.col) * C] = 0; tab[(t * 6 + n.col) * C + 1 + n.fret] = 1; }
      onset[n.from * 6 + n.col] = 1;
    }
    return { tab, onset };
  };
}
const io = (runTab: PipelineIO['runTab'], extra: Partial<PipelineIO> = {}): PipelineIO => ({ dsp, runTab, progress: () => {}, backend: () => 'fake', ...extra });
const E25 = GUITAB_MODELS[0];

// In the shifted audio (Drop D -> +2 semitones) a D5 power chord (D2 A2 D3) sounds as E2 B2 E3: strings 6/5/4 at frets 0/2/2.
// Then chugs on the low string (open), 20 frames apart.
const shifted: FakeNote[] = [
  { col: 0, fret: 0, from: 20, to: 40 }, { col: 1, fret: 2, from: 20, to: 40 }, { col: 2, fret: 2, from: 20, to: 40 },
  ...[60, 80, 100, 120, 140].map((f) => ({ col: 0, fret: 0, from: f, to: f + 8 })),
];

describe('Guitab pipeline with fake model output', () => {
  const plan = planShift(DROP_D);
  const audio = new Float32Array(22050 * 3);

  it('shifts notes back to real time and pitch, keeping the model\'s string/fret', async () => {
    const r = await runGuitabPipeline({ audio, beatAudio: null, fixedTempo: 120, plan, model: E25, beatModel: BEAT_MODEL, wantChords: false }, io(fakeTab(shifted)));
    expect(plan.shift).toBe(2);
    expect(r.notes.length).toBe(8);
    const chord = r.notes.filter((n) => Math.abs(n.onset - 20 / FPS * plan.factor) < 1e-6);
    expect(chord.map((n) => n.pitch).sort()).toEqual([38, 45, 50]);
    expect(chord[0].offset).toBeCloseTo(40 / FPS * plan.factor, 6);
    expect(chord.map((n) => [n.stdString, n.stdFret]).sort()).toEqual([[4, 2], [5, 2], [6, 0]]);
    expect(r.tempo).toBe(120);
    expect(r.beats).toEqual([]); // fixed tempo: no beats detected
  });

  it('notes -> grid -> fingering (Drop D) -> bars for the editor', async () => {
    const r = await runGuitabPipeline({ audio, beatAudio: null, fixedTempo: 120, plan, model: E25, beatModel: BEAT_MODEL, wantChords: false }, io(fakeTab(shifted)));
    const g = makeGrid(r, 120, null);
    expect(g.tempo).toBe(120);
    const { bars, noteCount, dropped } = guitabToBars(r.notes, { grid: g.grid, tuning: DROP_D, capo: 0, gridDen: 16, num: g.num, maxBars: 8, useModel: false, palmMute: true });
    expect(dropped).toBe(0);
    expect(noteCount).toBe(8);
    bars.forEach((b) => expect(barTiming(b, 4, 4).status).toBe('full'));
    const beats = bars.flat().filter((b) => !b.rest);
    // beat 1: the power chord, open on 6-5-4
    expect(beats[0].notes.map((n) => `${n.s}:${n.f}`).sort()).toEqual(['4:0', '5:0', '6:0']);
    // then single open low-string chugs
    expect(beats.slice(1).every((b) => b.notes.length === 1 && b.notes[0].s === 6 && b.notes[0].f === 0)).toBe(true);
    // every note in the output is a valid beat for the model (strings 1..6, frets >= 0)
    for (const b of beats) for (const n of b.notes) { expect(n.s).toBeGreaterThanOrEqual(1); expect(n.s).toBeLessThanOrEqual(6); expect(n.f).toBeGreaterThanOrEqual(0); }
  });

  it('unshifted (standard) path keeps pitches and works with the model string choice', async () => {
    const std = planShift(TUNINGS.guitar6[0].strings);
    const r = await runGuitabPipeline({ audio, beatAudio: null, fixedTempo: 100, plan: std, model: E25, beatModel: BEAT_MODEL, wantChords: false }, io(fakeTab(shifted)));
    expect(r.notes.filter((n) => n.onset < 0.3).map((n) => n.pitch).sort()).toEqual([40, 47, 52]);
    const g = makeGrid(r, null, null); // no beats found -> fixed grid from the result's tempo
    expect(g.auto).toBe(false);
    const { bars } = guitabToBars(r.notes, { grid: g.grid, tuning: TUNINGS.guitar6[0].strings, capo: 0, gridDen: 16, num: 4, maxBars: 8, useModel: true, palmMute: false });
    expect(bars.length).toBeGreaterThan(0);
  });

  it('beats from the unshifted audio (fake beat tracker), onsets warped into real time', async () => {
    const beatAudio = new Float32Array(22050 * 4);
    const runBeat = async () => {
      const beat = new Float32Array(1500).fill(-10), downbeat = new Float32Array(1500).fill(-10);
      for (let g = 0; g < 200; g += 25) beat[g + 6] = 10; // a beat every 0.5 s at 50 fps (chunk starts at frame -6)
      for (let g = 0; g < 200; g += 100) downbeat[g + 6] = 10;
      return { beat, downbeat };
    };
    const r = await runGuitabPipeline({ audio, beatAudio, plan, model: E25, beatModel: BEAT_MODEL, wantChords: false }, io(fakeTab(shifted), { runBeat }));
    expect(r.beats.length).toBeGreaterThan(4);
    expect(Math.abs(r.tempo - 120)).toBeLessThanOrEqual(6);
    expect(r.numBeats).toBe(4);
    const g = makeGrid(r, null, null);
    expect(g.auto).toBe(true);
    const out = guitabToBars(r.notes, { grid: g.grid, tuning: DROP_D, capo: 0, gridDen: 16, num: g.num, maxBars: 8, useModel: false, palmMute: false });
    expect(out.bars.length).toBeGreaterThan(0);
    out.bars.forEach((b) => expect(barTiming(b, g.num, 4).status).toBe('full'));
    // editing beats-per-bar re-snaps the same result
    expect(makeGrid(r, null, 3).num).toBe(3);
  });

  it('chord model failures do not break the result', async () => {
    const runChord = async () => { throw new Error('no chord model'); };
    const r = await runGuitabPipeline({ audio, beatAudio: null, fixedTempo: 120, plan, model: E25, beatModel: BEAT_MODEL, wantChords: true }, io(fakeTab(shifted), { runChord }));
    expect(r.chords).toBeNull();
    expect(r.notes.length).toBe(8);
  });

  it('reports progress through the stages', async () => {
    const stages = new Set<string>();
    await runGuitabPipeline({ audio, beatAudio: null, fixedTempo: 120, plan, model: E25, beatModel: BEAT_MODEL, wantChords: false }, io(fakeTab(shifted), { progress: (s) => { stages.add(s); } }));
    expect(stages.has('features')).toBe(true);
    expect(stages.has('model')).toBe(true);
  });
});
