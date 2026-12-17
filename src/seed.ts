import type { SongSnap } from './store';
import { BeatData, NoteData, TUNINGS } from './model';

const n = (s: number, f: number, extra: Partial<NoteData> = {}): NoteData => ({ s, f, ...extra });
const b = (d: number, notes: NoteData[], extra: Partial<BeatData> = {}): BeatData => ({ d, notes, ...extra });
const r = (d: number): BeatData => ({ d, rest: true, notes: [] });
const pc = (f: number, extra: Partial<NoteData> = {}) => [n(6, f, extra), n(5, f, extra), n(4, f, extra)]; // drop D power chord

// Drum rows: 0 crash,1 ride,2 hh open,3 hh closed,4 hi tom,5 mid tom,6 snare,7 floor tom,8 kick,9 pedal hh
const groove = (crash = false): BeatData[] => [
  b(8, [n(crash ? 0 : 3, 0), n(8, 0)]),
  b(8, [n(3, 0)]),
  b(8, [n(3, 0), n(6, 0)]),
  b(8, [n(3, 0), n(8, 0)]),
  b(8, [n(3, 0), n(8, 0)]),
  b(8, [n(3, 0)]),
  b(8, [n(3, 0), n(6, 0)]),
  b(8, [n(2, 0)]),
];

export function exampleSong(): SongSnap {
  const riffA: BeatData[] = [
    b(8, [n(6, 0, { pm: true })]), b(8, [n(6, 0, { pm: true })]),
    b(8, pc(3)), b(8, [n(6, 0, { pm: true })]),
    b(8, [n(6, 0, { pm: true })]), b(8, pc(5)),
    b(8, [n(5, 3, { h: true })]), b(8, [n(5, 5)]),
  ];
  const riffB: BeatData[] = [
    b(8, [n(6, 0, { pm: true })]), b(8, [n(6, 0, { pm: true })]),
    b(8, pc(7, { lr: true })), b(8, [n(6, 0, { pm: true })]),
    b(4, pc(5)), b(8, [n(3, 7, { bend: 'full' })]), b(8, [n(3, 5, { vib: true })]),
  ];
  const bassA: BeatData[] = [b(4, [n(4, 0)]), b(4, [n(4, 3)]), b(4, [n(4, 0)]), b(8, [n(4, 5)]), b(8, [n(3, 3)])];
  const bassB: BeatData[] = [b(4, [n(4, 0)]), b(4, [n(4, 7)]), b(4, [n(4, 5)]), b(4, [n(4, 3)])];
  return {
    title: 'Example riff (Drop D)',
    tempo: 140,
    notes: 'Example song to try the editor, playback, loops and live editing. Delete it any time.',
    master: [
      { num: 4, den: 4, section: 'Intro', ro: true },
      { num: 4, den: 4, rc: 2 },
      { num: 4, den: 4, section: 'Verse' },
      { num: 4, den: 4 },
    ],
    tracks: [
      { id: 'gtr', name: 'Guitar', kind: 'guitar', tuning: TUNINGS.guitar6[1].strings, capo: 0, tone: { amp: 'highgain' },
        bars: [riffA, riffB, riffA, [b(1, pc(0, { lr: true }), { fadeIn: false })]] },
      { id: 'bass', name: 'Bass', kind: 'bass', tuning: TUNINGS.bass4[1].strings, capo: 0, tone: { amp: 'bassdrive' },
        bars: [bassA, bassB, bassA, [b(1, [n(4, 0)])]] },
      { id: 'drums', name: 'Drums', kind: 'drums', tuning: [], capo: 0, tone: { amp: 'clean' },
        bars: [groove(true), groove(), groove(true), [b(1, [n(0, 0), n(8, 0)])]] },
    ],
  };
}

export function blankSong(title = 'New song'): SongSnap {
  return {
    title, tempo: 120, notes: '',
    master: [{ num: 4, den: 4 }, { num: 4, den: 4 }, { num: 4, den: 4 }, { num: 4, den: 4 }],
    tracks: [{ id: 'gtr', name: 'Guitar', kind: 'guitar', tuning: TUNINGS.guitar6[1].strings, capo: 0, tone: { amp: 'crunch' },
      bars: [0, 1, 2, 3].map(() => [r(4), r(4), r(4), r(4)]) }],
  };
}
