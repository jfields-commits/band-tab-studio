// Plays the shipped recordings (decoded with ffmpeg, skipped when it is missing) and checks the level against the
// reference DI that the amp gain staging was set against, and that nothing goes wrong on real material.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { SampleBank, requiredEntries, renderSampleTake, trimLead, type Manifest, type SampleSetId } from '../src/hq/sampler';
import { DI_RMS_REF, type NoteEvent } from '../src/hq/schedule';

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const SR = 48000;
let c = 0;
const note = (pitch: number, string: number, t: number, dur: number, extra: Partial<NoteEvent> = {}): NoteEvent => ({ t, dur, pitch, string, fret: 0, vel: 0.8, chord: c++, ...extra });
const rms = (x: Float32Array) => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / x.length); };
const db = (a: number, b: number) => 20 * Math.log10(a / b);

function load(set: SampleSetId, events: NoteEvent[]) {
  const dir = `public/hq/samples/${set}`;
  const bank = new SampleBank(JSON.parse(readFileSync(`${dir}/manifest.json`, 'utf8')) as Manifest);
  for (const e of requiredEntries(bank, events)) {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-i', `${dir}/${e.file}`, '-f', 'f32le', '-ac', '1', '-ar', '48000', '-'], { maxBuffer: 1 << 28 });
    bank.data.set(e.file, trimLead(new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.byteLength))));
  }
  return bank;
}
const opts = (n = 4) => ({ sr: SR, seed: 1, tuning: [64, 59, 55, 50, 45, 38], loose: { base: 0, spread: 0 }, length: SR * n });

describe.skipIf(!hasFfmpeg)('sampler with the real recordings', () => {
  const riff = (pitchShift = 0): NoteEvent[] => {
    const ev: NoteEvent[] = [];
    for (let i = 0; i < 8; i++) ev.push(note(38 + pitchShift, 6, i * 0.25, 0.22, { pm: i % 4 !== 3, vel: i % 4 === 0 ? 0.9 : 0.75 }));
    for (let i = 0; i < 4; i++) {
      const cc = c++;
      ev.push({ ...note(38 + (i % 2) * 3, 6, 2 + i * 0.5, 0.45), chord: cc }, { ...note(45 + (i % 2) * 3, 5, 2 + i * 0.5, 0.45), chord: cc }, { ...note(50 + (i % 2) * 3, 4, 2 + i * 0.5, 0.45), chord: cc });
    }
    return ev;
  };
  for (const set of ['guitar-dist', 'guitar-clean'] as const) {
    it(`${set}: a loud Drop D riff lands within 1.5 dB of the reference DI level, finite and unclipped`, () => {
      const ev = riff();
      const out = renderSampleTake(ev, load(set, ev), opts());
      let pk = 0;
      for (const v of out) { expect(Number.isFinite(v)).toBe(true); pk = Math.max(pk, Math.abs(v)); }
      expect(Math.abs(db(rms(out), DI_RMS_REF))).toBeLessThan(1.5);
      expect(pk).toBeLessThan(1);
      expect(pk).toBeGreaterThan(0.1);
    });
  }
  it('bass riff lands within 1.5 dB of the reference DI level', () => {
    const ev: NoteEvent[] = [];
    for (let i = 0; i < 16; i++) ev.push(note(i % 4 === 3 ? 41 : 38, 3, i * 0.25, 0.22, { vel: i % 4 === 0 ? 0.9 : 0.78 }));
    const out = renderSampleTake(ev, load('bass', ev), { ...opts(), tuning: [43, 38, 33, 28] });
    expect(Math.abs(db(rms(out), DI_RMS_REF))).toBeLessThan(1.5);
  });
  it('Drop B (B1) palm mutes render, are finite and are quieter late than early', () => {
    const ev = Array.from({ length: 8 }, (_, i) => note(35, 6, i * 0.25, 0.2, { pm: true }));
    const out = renderSampleTake(ev, load('guitar-dist', ev), opts(2));
    expect(out.every(Number.isFinite)).toBe(true);
    expect(rms(out.subarray(Math.round(0.1 * SR), Math.round(0.2 * SR)))).toBeGreaterThan(0.005);
    expect(rms(out.subarray(Math.round(0.215 * SR), Math.round(0.245 * SR)))).toBeLessThan(rms(out.subarray(Math.round(0.1 * SR), Math.round(0.13 * SR))));
  });
  it('double-tracked takes differ (different round robins and timing) yet hold the same notes', () => {
    const ev = riff();
    const bank = load('guitar-dist', ev);
    const a = renderSampleTake(ev, bank, { ...opts(), seed: 11, takeIndex: 0, loose: { base: 0.003, spread: 0.003 } });
    const b = renderSampleTake(ev, bank, { ...opts(), seed: 29, takeIndex: 1, loose: { base: 0.012, spread: 0.008 } });
    let diff = 0, na = 0;
    for (let i = 0; i < a.length; i++) { diff += (a[i] - b[i]) ** 2; na += a[i] ** 2; }
    expect(diff / na).toBeGreaterThan(0.5); // far from one take panned twice
    expect(Math.abs(db(rms(a), rms(b)))).toBeLessThan(2);
  });
});
