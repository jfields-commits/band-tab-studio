import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import {
  SampleBank, renderSampleTake, requiredEntries, loadBank, layersFor, nextRr, setFor, MF_LEVEL,
  type Manifest, type SampleEntry, type SampleIO, type PlayedNote, type Dynamic,
} from '../src/hq/sampler';
import type { NoteEvent } from '../src/hq/schedule';

const SR = 48000;
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const KEYS = [36, 39, 42, 45, 48, 51, 54, 57, 60, 63, 66, 69];
const DYN_AMP: Record<Dynamic, number> = { p: 0.1, mf: 0.3, f: 0.6 };

/** a tiny synthetic library: sines at each key, a different amplitude per dynamic, rr2 slightly louder, decaying */
function fakeBank(opts: { hammer?: boolean; mfRms?: number } = {}) {
  const samples: SampleEntry[] = [];
  const data = new Map<string, Float32Array>();
  const add = (art: SampleEntry['articulation'], key: number, dynamic: Dynamic | null, rr: number, amp: number, dur: number, tau: number) => {
    const file = `${art}_${key}_${dynamic ?? 'x'}_rr${rr}.mp3`;
    const n = Math.round(dur * SR);
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = amp * (1 + 0.05 * rr) * (Math.sin((2 * Math.PI * hz(key) * i) / SR) + (art === 'stac' ? 0.6 * Math.sin((2 * Math.PI * hz(key) * 5 * i) / SR) : 0)) * Math.exp(-i / SR / tau) * Math.min(1, i / 48);
    data.set(file, x);
    samples.push({ note: String(key), keycenter: key, tune: 0, articulation: art, dynamic, rr, file, dur, peak: amp, rms: amp * 0.7 });
  };
  for (const k of KEYS) {
    for (const d of ['p', 'mf', 'f'] as Dynamic[]) for (const rr of [1, 2]) add('sustain', k, d, rr, DYN_AMP[d], 4, 2);
    for (const rr of [1, 2]) { add('stac', k, null, rr, 0.5, 0.6, 0.15); add('release', k, null, rr, 0.1, 0.3, 0.08); if (opts.hammer) add('hammer', k, null, rr, 0.3, 4, 2); }
  }
  const manifest: Manifest = { set: 'guitar-dist', kind: 'guitar', sampleRate: SR, keyStep: 3, mfRms: opts.mfRms ?? 0.3 * 0.7, source: 'test', samples };
  return new SampleBank(manifest, data);
}

let chord = 0;
const ev = (pitch: number, t: number, extra: Partial<NoteEvent> = {}): NoteEvent => ({ t, dur: 1, pitch, string: 4, fret: 0, vel: 0.8, chord: chord++, ...extra });
const base = { sr: SR, seed: 1, tuning: [64, 59, 55, 50, 45, 38], loose: { base: 0, spread: 0 }, length: SR * 4 };
const rms = (x: Float32Array, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
const sec = (a: number, b: number): [number, number] => [Math.round(a * SR), Math.round(b * SR)];
function freq(x: Float32Array, from: number, to: number) {
  let crossings = 0, first = -1, last = -1;
  const [a, b] = sec(from, to);
  for (let i = a + 1; i < b; i++) if (x[i - 1] < 0 && x[i] >= 0) { crossings++; if (first < 0) first = i; last = i; }
  return ((crossings - 1) * SR) / (last - first);
}
const cents = (f: number, ref: number) => 1200 * Math.log2(f / ref);

describe('sampler: choosing the sample', () => {
  const bank = fakeBank();
  it('prefers the nearest key at or above the pitch (pitch-down is small)', () => {
    expect(bank.keyFor('sustain', 58)).toBe(60);
    expect(bank.keyFor('sustain', 57)).toBe(57);
    expect(bank.keyFor('sustain', 56)).toBe(57);
    expect(bank.keyFor('sustain', 55)).toBe(57);
    expect(bank.keyFor('sustain', 54)).toBe(54);
  });
  it('below the lowest key it uses the lowest, above the highest the highest', () => {
    expect(bank.keyFor('sustain', 30)).toBe(36);
    expect(bank.keyFor('sustain', 80)).toBe(69);
  });
  it('velocity picks a dynamic layer and crossfades neighbours with equal power', () => {
    const dyns: Dynamic[] = ['p', 'mf', 'f'];
    expect(layersFor(0.3, dyns).layers).toEqual([{ dyn: 'p', w: 1 }]);
    expect(layersFor(1, dyns).layers).toEqual([{ dyn: 'f', w: 1 }]);
    const mid = layersFor(0.62, dyns).layers;
    expect(mid.map((l) => l.dyn)).toEqual(['p', 'mf']);
    expect(mid.reduce((s, l) => s + l.w * l.w, 0)).toBeCloseTo(1, 5);
    const ls = [0.5, 0.6, 0.74, 0.8, 0.92].map((v) => layersFor(v, dyns).layers.length);
    expect(Math.max(...ls)).toBeLessThanOrEqual(2);
  });
  it('maps an amp to a sample set: clean amps get the clean guitar, the rest the heavier one', () => {
    expect(setFor('guitar', 'highgain')).toBe('guitar-dist');
    expect(setFor('guitar', 'crunch')).toBe('guitar-dist');
    expect(setFor('guitar', 'jcclean')).toBe('guitar-clean');
    expect(setFor('bass', 'bassdrive')).toBe('bass');
  });
  it('only asks for the files a render needs', () => {
    const need = requiredEntries(bank, [ev(57, 0, { vel: 0.9 }), ev(57, 1, { pm: true })]);
    expect(need.length).toBeGreaterThan(0);
    expect(need.length).toBeLessThan(bank.manifest.samples.length / 5);
    expect(need.some((e) => e.articulation === 'stac')).toBe(true);
    expect(need.every((e) => e.keycenter === 57)).toBe(true);
  });
  it('loadBank fetches just those files (and keeps them for the next render)', async () => {
    const full = fakeBank();
    const fetched: string[] = [];
    const io: SampleIO = { json: async () => full.manifest, pcm: async (url) => { fetched.push(url); return full.data.get(url.split('/').pop()!)!; } };
    const b = await loadBank('guitar-dist', [ev(57, 0)], io, '/x');
    expect(fetched.length).toBe(b.data.size);
    expect(fetched.length).toBeLessThan(full.manifest.samples.length / 5);
    const again = fetched.length;
    await loadBank('guitar-dist', [ev(57, 0)], io, '/x');
    expect(fetched.length).toBe(again);
  });
});

describe('sampler: round robins', () => {
  const bank = fakeBank();
  it('never plays the same sample twice in a row on a key', () => {
    const notes = Array.from({ length: 12 }, (_, i) => ev(57, i * 0.3, { dur: 0.25 }));
    const log: PlayedNote[] = [];
    renderSampleTake(notes, bank, base, log);
    expect(log.length).toBe(12);
    for (let i = 1; i < log.length; i++) expect(log[i].file).not.toBe(log[i - 1].file);
  });
  it('the two takes of a double-tracked part use different round robins on the same note', () => {
    const notes = Array.from({ length: 8 }, (_, i) => ev(57, i * 0.4, { dur: 0.3 }));
    const a: PlayedNote[] = [], b: PlayedNote[] = [];
    renderSampleTake(notes, bank, { ...base, seed: 5, takeIndex: 0 }, a);
    renderSampleTake(notes, bank, { ...base, seed: 9, takeIndex: 1 }, b);
    a.forEach((x, i) => expect(x.rr).not.toBe(b[i].rr));
  });
  it('nextRr avoids the last one even with several', () => {
    const list = [1, 2, 3, 4].map((rr) => ({ rr }) as SampleEntry);
    let last: number | undefined, seed = 7;
    const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 40; i++) { const e = nextRr(list, last, 0, r); expect(e.rr).not.toBe(last); last = e.rr; }
  });
});

describe('sampler: playing', () => {
  const bank = fakeBank({ hammer: true });
  it('shifts the sample to the written pitch, within 5 cents', () => {
    for (const p of [58, 55, 53]) {
      const out = renderSampleTake([ev(p, 0.1, { dur: 2 })], bank, base);
      expect(Math.abs(cents(freq(out, 0.2, 1.2), hz(p)))).toBeLessThan(5);
    }
  });
  it('a note below the lowest sample is pitched down (Drop B on the lowest key)', () => {
    const out = renderSampleTake([ev(31, 0.1, { dur: 2 })], bank, base);
    expect(Math.abs(cents(freq(out, 0.3, 1.5), hz(31)))).toBeLessThan(5);
  });
  it('has no NaN and respects the length', () => {
    const out = renderSampleTake([ev(20, 0), ev(120, 0.01), ev(57, 3.9)], bank, { ...base, length: 5000 });
    expect(out.length).toBe(5000);
    expect(out.every(Number.isFinite)).toBe(true);
  });
  it('a note stops when the next one on its string starts (choke), but strings ring together', () => {
    const [a, b] = sec(0.55, 0.75);
    const choked = renderSampleTake([ev(54, 0, { dur: 2, string: 3 }), ev(57, 0.4, { dur: 0.1, string: 3 })], bank, base);
    const together = renderSampleTake([ev(54, 0, { dur: 2, string: 3 }), ev(57, 0.4, { dur: 0.1, string: 4 })], bank, base);
    expect(rms(choked, a, b)).toBeLessThan(rms(together, a, b) * 0.1);
  });
  it('a chord keeps ringing on every string until each string is played again', () => {
    const c = chord++;
    const chordNotes = [[45, 6], [52, 5], [57, 4]].map(([p, s]) => ({ ...ev(p, 0.1, { dur: 2, string: s }), chord: c }));
    const out = renderSampleTake(chordNotes, bank, base);
    expect(rms(out, ...sec(1, 1.2))).toBeGreaterThan(1e-3);
  });
  it('a palm mute uses the staccato layer, is darker and dies fast; notes beyond the layer do not ring', () => {
    const log: PlayedNote[] = [];
    const pm = renderSampleTake([ev(57, 0.1, { pm: true, dur: 1.5 })], bank, base, log);
    const open = renderSampleTake([ev(57, 0.1, { dur: 1.5 })], bank, base);
    const plainStac = renderSampleTake([ev(57, 0.1, { stacc: true, dur: 1.5 })], bank, base); // the same layer, without the palm-mute treatment
    expect(log[0].art).toBe('stac');
    expect(rms(pm, ...sec(0.6, 0.7))).toBeLessThan(rms(open, ...sec(0.6, 0.7)) * 0.02);
    const hf = (x: Float32Array) => { let s = 0; for (let i = Math.round(0.11 * SR); i < Math.round(0.2 * SR); i++) { const d = x[i] - x[i - 1]; s += d * d; } return s; };
    const lvl = (x: Float32Array) => rms(x, ...sec(0.11, 0.2)) ** 2;
    expect(hf(pm) / lvl(pm)).toBeLessThan((hf(plainStac) / lvl(plainStac)) * 0.9);
  });
  it('dead notes are staccato and very short', () => {
    const log: PlayedNote[] = [];
    const out = renderSampleTake([ev(57, 0.1, { dead: true, dur: 1 })], bank, base, log);
    expect(log[0].art).toBe('stac');
    expect(rms(out, ...sec(0.3, 0.4))).toBeLessThan(1e-4);
  });
  it('hammer-ons use the hammer samples, pull-offs and legato slides start after the pick without a new attack', () => {
    const log: PlayedNote[] = [];
    renderSampleTake([ev(54, 0, { dur: 0.5, string: 3 }), ev(57, 0.5, { dur: 0.5, string: 3, legato: true })], bank, base, log);
    expect(log[1].art).toBe('hammer');
    const log2: PlayedNote[] = [];
    const out = renderSampleTake([ev(57, 0, { dur: 0.5, string: 3 }), ev(54, 0.5, { dur: 0.5, string: 3, legato: true })], bank, base, log2);
    expect(log2[1].art).toBe('sustain');
    // no click at the join
    let maxStep = 0;
    for (let i = Math.round(0.45 * SR); i < Math.round(0.6 * SR); i++) maxStep = Math.max(maxStep, Math.abs(out[i] - out[i - 1]));
    expect(maxStep).toBeLessThan(0.1);
  });
  it('a bend raises the pitch smoothly by the written interval; a slide lands on the target', () => {
    const bent = renderSampleTake([ev(54, 0.1, { dur: 1.6, bend: [[0, 0], [0.25, 2], [1, 2]] })], bank, base);
    expect(Math.abs(cents(freq(bent, 1.0, 1.4), hz(56)))).toBeLessThan(12);
    const slid = renderSampleTake([ev(54, 0.1, { dur: 1.2, slideOut: 'shift', slideTo: 3 })], bank, base);
    expect(freq(slid, 1.2, 1.3)).toBeGreaterThan(hz(54) * 1.1);
  });
  it('louder velocity gives a louder, not just scaled, note: the f layer beats mf beats p', () => {
    const level = (v: number) => rms(renderSampleTake([ev(57, 0.1, { vel: v, dur: 1 })], bank, base), ...sec(0.12, 0.5));
    expect(level(0.95)).toBeGreaterThan(level(0.74));
    expect(level(0.74)).toBeGreaterThan(level(0.5));
    expect(level(0.5)).toBeGreaterThan(level(0.3));
  });
  it('release noise is added when a long note is lifted off, and only then', () => {
    const [a, b] = sec(0.62, 0.66);
    const short = renderSampleTake([ev(57, 0.1, { dur: 0.2 })], bank, base);
    const long = renderSampleTake([ev(57, 0.1, { dur: 0.5 })], bank, base);
    expect(rms(long, a, b)).toBeGreaterThan(rms(short, a, b));
  });
  it('is deterministic for a seed', () => {
    const n = [ev(57, 0.1), ev(60, 0.5, { pm: true })];
    const x = renderSampleTake(n, bank, base), y = renderSampleTake(n, bank, base);
    expect(x.every((v, i) => v === y[i])).toBe(true);
  });
  it('the level factor brings the mf layer to MF_LEVEL', () => {
    expect(bank.level * bank.manifest.mfRms).toBeCloseTo(MF_LEVEL['guitar-dist'], 6);
  });
});

describe('sampler: the shipped files', () => {
  for (const set of ['guitar-dist', 'guitar-clean', 'bass'] as const) {
    it(`${set}: manifest, files and levels are consistent`, () => {
      const dir = `public/hq/samples/${set}`;
      const m: Manifest = JSON.parse(readFileSync(`${dir}/manifest.json`, 'utf8'));
      expect(m.set).toBe(set);
      expect(m.sampleRate).toBe(48000);
      for (const e of m.samples) {
        expect(existsSync(`${dir}/${e.file}`)).toBe(true);
        expect(e.peak).toBeLessThan(0.99);
        expect(e.dur).toBeGreaterThan(0.05);
      }
      const bank = new SampleBank(m);
      const lo = set === 'bass' ? 35 : 40;
      expect(bank.keyFor('sustain', lo)).toBe(lo);
      expect(bank.dynamicsOf('sustain', lo)).toEqual(['p', 'mf', 'f']);
      expect(bank.rrList('sustain', lo, 'mf').length).toBeGreaterThanOrEqual(2);
      expect(bank.has('stac')).toBe(true);
      expect(bank.has('release')).toBe(true);
      expect(bank.has('hammer')).toBe(set === 'guitar-clean');
      // a key every 3 semitones
      const keys = [...new Set(m.samples.filter((e) => e.articulation === 'sustain').map((e) => e.keycenter))].sort((a, b) => a - b);
      for (let i = 1; i < keys.length; i++) expect(keys[i] - keys[i - 1]).toBe(3);
      // range: down to Drop B (B1 = 35) is at most 5 semitones below the lowest guitar key; bass reaches B1 itself
      expect(keys[keys.length - 1]).toBeGreaterThanOrEqual(set === 'bass' ? 71 : 82);
    });
  }
  it('all new sample sets together stay under 15 MB', () => {
    let total = 0;
    for (const set of ['guitar-dist', 'guitar-clean', 'bass']) {
      const m: Manifest = JSON.parse(readFileSync(`public/hq/samples/${set}/manifest.json`, 'utf8'));
      total += statSync(`public/hq/samples/${set}/manifest.json`).size + m.samples.reduce((s, e) => s + statSync(`public/hq/samples/${set}/${e.file}`).size, 0);
    }
    expect(total).toBeLessThan(15e6);
  });
  it('the credits file names both CC0 libraries and the old CC BY samples are gone', () => {
    const c = readFileSync('public/hq/samples/CREDITS.txt', 'utf8');
    expect(c).toMatch(/Black and Green Guitars/i);
    expect(c).toMatch(/Black and Blue Basses/i);
    expect(c).toMatch(/CC0/);
    expect(c).not.toMatch(/CC BY 3\.0/);
    expect(existsSync('public/hq/samples/guitar')).toBe(false);
  });
});
