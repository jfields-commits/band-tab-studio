import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import { alignLayer, evenMutes, harmonicOf, type SampleEntry } from '../src/hq/sampler';
import { trackEvents } from '../src/hq/events';
import { scoreToSnap } from '../src/importers';
import { songToTex } from '../src/tex';

const SR = 48000;
const string = (f: number, parts = 8, phase = 0) => Float32Array.from({ length: SR }, (_, i) => { let v = 0; for (let h = 1; h <= parts; h++) v += Math.sin((2 * Math.PI * f * h * i) / SR + phase * h) / h; return v * 0.2; });
const level = (x: Float32Array, f: number) => { let a = 0, b = 0; for (let i = SR / 4; i < SR / 2; i++) { a += x[i] * Math.cos((2 * Math.PI * f * i) / SR); b += x[i] * Math.sin((2 * Math.PI * f * i) / SR); } return Math.hypot(a, b); };
const parse = (tex: string) => { const s = new alphaTab.Settings(), i = new alphaTab.importer.AlphaTexImporter(); i.initFromString(tex, s); return { score: i.readScore(), s }; };

describe('pinch harmonics', () => {
  it('leaves only the partials that ring at the touch point', () => {
    const y = harmonicOf(string(100), SR / 100, 4, true, SR);
    for (const f of [100, 200, 300, 500]) expect(level(y, f)).toBeLessThan(level(y, 400) / 50);
  });
  it('squeals two octaves up when typed in, and as written when imported', () => {
    const { score, s } = parse('\\track "G" \\staff { tabs } \\tuning (E4 B3 G3 D3 A2 E2) 3.6 { ph }.4 3.6 { ph 7 }.4 3.6 { ph 2.4 }.4 12.6 { nh }.4');
    const e = trackEvents(score, s, 0).events;
    expect(e.map((x) => x.partial)).toEqual([4, 3, 8, undefined]);
    expect(e.slice(0, 3).map((x) => x.pitch)).toEqual([43, 43, 43]);
    const { song } = scoreToSnap(score, 't');
    expect(song.tracks[0].bars[0].map((b) => b.notes[0].hv)).toEqual([undefined, 7, 2.4, undefined]);
    const again = parse(songToTex(song));
    expect(trackEvents(again.score, again.s, 0).events.map((x) => x.partial)).toEqual([4, 3, 8, undefined]);
  });
});

describe('palm mutes', () => {
  const e = (keycenter: number, rr: number, articulation: SampleEntry['articulation'] = 'palm') => ({ keycenter, rr, articulation, file: `${articulation}${keycenter}-${rr}` }) as SampleEntry;
  it('come from one player, with the next fret as the second take', () => {
    const out = evenMutes([e(40, 1), e(40, 2), e(41, 1), e(41, 2), e(40, 2, 'sustain')]);
    expect(out.filter((x) => x.keycenter === 40 && x.articulation === 'palm').map((x) => x.file)).toEqual(['palm40-1', 'palm41-1']);
    expect(out.some((x) => x.articulation === 'sustain')).toBe(true);
  });
  it('line the second guitar up with the first, so their low end adds up', () => {
    const a = string(80), b = string(80, 8, 2.5);
    const off = Math.round(alignLayer(a, 1, b, 1, SR / 80, SR));
    const sum = Float32Array.from({ length: SR - 700 }, (_, i) => a[i] + b[i + off]);
    expect(level(sum, 80)).toBeGreaterThan(1.8 * level(a, 80));
  });
});
