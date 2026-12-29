import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import { songToTex } from '../src/tex';
import type { SongSnap, TrackSnap } from '../src/store';
import type { BeatData, MasterBarData } from '../src/model';

const track = (kind: 'drums' | 'guitar', beat: BeatData, n: number): TrackSnap => ({
  id: kind, name: kind, kind, tuning: kind === 'drums' ? [] : [64, 59, 55, 50, 45, 38], capo: 0, tone: { amp: 'clean' },
  bars: Array.from({ length: n }, () => [beat, beat, beat, beat]),
});
const read = (song: SongSnap) => {
  const imp = new alphaTab.importer.AlphaTexImporter();
  imp.initFromString(songToTex(song), new alphaTab.Settings());
  return imp.readScore();
};

describe('bar settings right before a single note', () => {
  const cases: [string, Partial<MasterBarData>][] = [
    ['section', { section: 'Intro' }], ['tempo', { tempo: 90 }], ['repeat', { ro: true, rc: 2 }], ['ending', { alt: 1 }],
    ['everything', { section: 'Verse', tempo: 90, ro: true, rc: 2, alt: 1, dbl: true }],
  ];
  for (const [name, extra] of cases) {
    it(`${name}: every note is kept`, () => {
      const master = [0, 1].map(() => ({ num: 4, den: 4, ...extra }));
      const score = read({
        title: 'T', tempo: 145, notes: '', master,
        tracks: [track('guitar', { d: 4, notes: [{ s: 6, f: 3 }] }, 2), track('drums', { d: 4, notes: [{ s: 8, f: 0 }] }, 2)],
      });
      for (const t of score.tracks) {
        for (const bar of t.staves[0].bars) expect(bar.voices[0].beats.map((b) => b.notes.length)).toEqual([1, 1, 1, 1]);
      }
      if (extra.section) expect(score.masterBars[1].section?.text || score.masterBars[1].section?.marker).toBe(extra.section);
      if (extra.rc) expect(score.masterBars[1].repeatCount).toBe(2);
      if (extra.alt) expect(score.masterBars[1].alternateEndings).toBe(1);
      if (extra.tempo) expect(score.masterBars[1].tempoAutomations[0].value).toBe(90);
    });
  }
});
