// Two short songs written for the demo. Never put the band's own songs here: the demo is public.
import type { SongSnap } from '../store';
import { BeatData, MasterBarData, NoteData, TUNINGS } from '../model';

const n = (s: number, f: number, x: Partial<NoteData> = {}): NoteData => ({ s, f, ...x });
const b = (d: number, notes: NoteData[], x: Partial<BeatData> = {}): BeatData => ({ d, notes, ...x });
const r = (d: number, dots?: number): BeatData => ({ d, rest: true, notes: [], ...(dots ? { dots } : {}) });
const HAT = 3, OPEN = 2, SNARE = 6, KICK = 8, CRASH = 0, RIDE = 1, TOM = 4, FLOOR = 7;
const hit = (d: number, ...rows: number[]) => b(d, rows.map((s) => n(s, 0)));

type DemoSong = SongSnap & { tuningName: string };

/** Drop D, fast and heavy: palm mutes, ringing chords, a lead line and a half-time ending */
function rafters(): DemoSong {
  const chord = (f: number, x: Partial<NoteData> = {}) => [n(6, f, x), n(5, f, x), n(4, f, x)];
  const mute = (f = 0) => b(8, [n(6, f, { pm: true })]);
  const introA = [mute(), mute(), b(8, chord(3)), mute(), mute(), b(8, chord(5)), mute(), b(8, chord(3))];
  const introB = [mute(), mute(), b(8, chord(8)), mute(), b(4, chord(7)), b(4, chord(5))];
  const verse = (f: number) => [mute(f), mute(f), mute(f), b(8, chord(f)), mute(f), mute(f), b(4, chord(f))];
  const ring = (f: number) => [b(4, chord(f, { lr: true }), { dots: 1 }), b(8, chord(f)), b(4, chord(f)), b(8, chord(f)), b(8, chord(f))];
  const heavy = (f: number) => [b(4, chord(f), { dots: 1 }), mute(), b(8, [n(6, 0, { pm: true })]), mute(), b(4, chord(f + 1))];
  const lead = [
    [b(4, [n(1, 5)], { dots: 1 }), b(8, [n(2, 6)]), b(4, [n(2, 8)]), b(4, [n(1, 5)])],
    [b(4, [n(1, 6)], { dots: 1 }), b(8, [n(1, 5)]), b(2, [n(2, 6, { vib: true })])],
    [b(4, [n(1, 8)], { dots: 1 }), b(8, [n(1, 5)]), b(4, [n(1, 5)]), b(4, [n(2, 8)])],
    [b(4, [n(2, 8)], { dots: 1 }), b(8, [n(2, 5)]), b(2, [n(2, 8, { vib: true })])],
  ];
  const rest4 = [r(1)];
  const bassEighths = (f: number) => Array.from({ length: 8 }, () => b(8, [n(4, f)]));
  const bassIntroB = [b(8, [n(4, 0)]), b(8, [n(4, 0)]), b(8, [n(4, 8)]), b(8, [n(4, 0)]), b(4, [n(4, 7)]), b(4, [n(4, 5)])];
  const bassHeavy = (f: number) => [b(4, [n(4, f)], { dots: 1 }), b(8, [n(4, 0)]), b(8, [n(4, 0)]), b(8, [n(4, 0)]), b(4, [n(4, f + 1)])];
  const punk = (crash = false) => [hit(8, crash ? CRASH : HAT, KICK), hit(8, HAT), hit(8, HAT, SNARE), hit(8, HAT, KICK), hit(8, HAT, KICK), hit(8, HAT), hit(8, HAT, SNARE), hit(8, OPEN)];
  const wide = (crash = false) => [hit(8, crash ? CRASH : RIDE, KICK), hit(8, RIDE, KICK), hit(8, RIDE, SNARE), hit(8, RIDE), hit(8, RIDE, KICK), hit(8, RIDE, KICK), hit(8, RIDE, SNARE), hit(8, RIDE)];
  const fill = [hit(8, HAT, KICK), hit(8, HAT), hit(8, HAT, SNARE), hit(8, HAT, KICK), hit(16, SNARE), hit(16, SNARE), hit(16, TOM), hit(16, TOM), hit(16, FLOOR), hit(16, FLOOR), hit(8, FLOOR, KICK)];
  const half = (crash = false) => [hit(4, CRASH, KICK), hit(8, crash ? CRASH : HAT), hit(8, HAT, KICK), hit(4, CRASH, SNARE), hit(8, HAT, KICK), hit(8, HAT, KICK)];
  const last = [b(1, chord(0, { lr: true }))];
  const m = (x: Partial<MasterBarData> = {}): MasterBarData => ({ num: 4, den: 4, ...x });
  return {
    title: 'Static in the Rafters', tempo: 152, notes: 'Written for the demo. Change anything you like.', tuningName: 'Drop D',
    master: [m({ section: 'Intro' }), m(), m(), m(), m({ section: 'Verse' }), m(), m(), m(), m({ section: 'Chorus', ro: true }), m(), m(), m({ rc: 2 }), m({ section: 'Breakdown' }), m(), m(), m(), m({ section: 'End' })],
    tracks: [
      { id: 'gtr', name: 'Rhythm guitar', kind: 'guitar', tuning: TUNINGS.guitar6[1].strings, capo: 0, tone: { amp: 'highgain', double: true },
        bars: [introA, introB, introA, introB, verse(0), verse(0), verse(8), verse(10), ring(0), ring(8), ring(3), ring(10), heavy(0), heavy(0), heavy(3), heavy(0), last] },
      { id: 'lead', name: 'Lead guitar', kind: 'guitar', tuning: TUNINGS.guitar6[1].strings, capo: 0, tone: { amp: 'midLead' },
        bars: [...Array.from({ length: 8 }, () => rest4), ...lead, rest4, rest4, rest4, rest4, [b(1, [n(1, 10, { vib: true })])]] },
      { id: 'bass', name: 'Bass', kind: 'bass', tuning: TUNINGS.bass4[1].strings, capo: 0, tone: { amp: 'bassdrive' },
        bars: [bassEighths(0), bassIntroB, bassEighths(0), bassIntroB, bassEighths(0), bassEighths(0), bassEighths(8), bassEighths(10), bassEighths(0), bassEighths(8), bassEighths(3), bassEighths(10), bassHeavy(0), bassHeavy(0), bassHeavy(3), bassHeavy(0), [b(1, [n(4, 0)])]] },
      { id: 'drums', name: 'Drums', kind: 'drums', tuning: [], capo: 0, tone: { amp: 'clean' },
        bars: [punk(true), punk(), punk(), fill, punk(true), punk(), punk(), fill, wide(true), wide(), wide(), wide(), half(true), half(), half(), half(), [hit(1, CRASH, KICK)]] },
    ],
  };
}

/** Standard tuning, slow and clean, in 3/4 */
function porch(): DemoSong {
  const pick = (...p: [number, number][]) => p.map(([s, f]) => b(8, [n(s, f, { lr: true })]));
  const G = pick([6, 3], [4, 0], [3, 0], [2, 0], [3, 0], [4, 0]), Em = pick([6, 0], [4, 2], [3, 0], [2, 0], [3, 0], [4, 2]);
  const C = pick([5, 3], [4, 2], [3, 0], [2, 1], [3, 0], [4, 2]), D = pick([4, 0], [3, 2], [2, 3], [1, 2], [2, 3], [3, 2]);
  const Am = pick([5, 0], [4, 2], [3, 2], [2, 1], [3, 2], [4, 2]);
  const long = (s: number, f: number) => [b(2, [n(s, f)], { dots: 1 })];
  const two = (f1: number, f2: number) => [b(2, [n(1, f1)]), b(4, [n(1, f2)])];
  const sing = (f: number) => [b(2, [n(1, f, { vib: true })], { dots: 1 })];
  const quiet = [r(2, 1)];
  const brush = [hit(4, RIDE, KICK), hit(4, HAT), hit(4, HAT, SNARE)];
  const strum = [b(2, [n(6, 3), n(5, 2), n(4, 0), n(3, 0), n(2, 0), n(1, 3)].map((x) => ({ ...x, lr: true })), { dots: 1, down: true })];
  const m = (x: Partial<MasterBarData> = {}): MasterBarData => ({ num: 3, den: 4, ...x });
  return {
    title: 'Porch Light Waltz', tempo: 108, notes: 'Written for the demo. Change anything you like.', tuningName: 'E standard',
    master: [m({ section: 'Intro' }), m(), m(), m(), m({ section: 'Melody' }), m(), m(), m(), m(), m(), m(), m(), m({ section: 'End' })],
    tracks: [
      { id: 'gtr', name: 'Clean guitar', kind: 'guitar', tuning: TUNINGS.guitar6[0].strings, capo: 0, tone: { amp: 'clean' },
        bars: [G, Em, C, D, G, Em, C, D, C, Am, D, G, strum] },
      { id: 'lead', name: 'Melody guitar', kind: 'guitar', tuning: TUNINGS.guitar6[0].strings, capo: 0, tone: { amp: 'jcclean' },
        bars: [quiet, quiet, quiet, quiet, two(7, 5), sing(3), two(0, 3), sing(2), two(3, 5), sing(8), two(5, 2), sing(3), quiet] },
      { id: 'bass', name: 'Bass', kind: 'bass', tuning: TUNINGS.bass4[0].strings, capo: 0, tone: { amp: 'bassclean' },
        bars: [quiet, quiet, quiet, quiet, long(4, 3), long(4, 0), long(3, 3), long(3, 5), long(3, 3), long(3, 0), long(3, 5), long(4, 3), long(4, 3)] },
      { id: 'drums', name: 'Drums', kind: 'drums', tuning: [], capo: 0, tone: { amp: 'clean' },
        bars: [quiet, quiet, quiet, quiet, ...Array.from({ length: 8 }, () => brush), [hit(2, RIDE, KICK), r(4)]] },
    ],
  };
}

export const demoSongs = (): DemoSong[] => [rafters(), porch()];
