// Benchmark riffs for Audio -> tab, written as tab data. Pure TS (no DOM), shared by the renderer and the scorer.
//
// Notation, one bar = 16 sixteenth steps, bars separated by "|":
//   .          rest (one step)            _        sustain the previous note one more step
//   F@S        fret F on string S (1 = high e, 6 = low string); chords join with "+", e.g. 0@6+0@5
//   flags after the note: p palm mute, h hammer-on/pull-off into the next note, / legato slide into the next note, a accent
import type { BeatData, NoteData } from '../../src/model';
import type { SongSnap } from '../../src/store';
import type { NoteEvent } from '../../src/hq/schedule';

export const DROP_D = [64, 59, 55, 50, 45, 38];
export const STD_E = [64, 59, 55, 50, 45, 40];
export const DROP_C = [62, 57, 53, 48, 43, 36];

export interface RiffDef { id: string; label: string; bpm: number; tuning: number[]; split: 'train' | 'test' | 'holdout'; bars: string; repeat: number }

const R = (s: string) => s.replace(/\s+/g, ' ').trim();

export const RIFFS: RiffDef[] = [
  { id: 'chug16', label: 'Drop D open 16th chugs, palm muted', bpm: 140, tuning: DROP_D, split: 'train', repeat: 2, bars: R(`
    0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p |
    0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 3@6a _ 0@6p 0@6p 0@6p 0@6p |
    0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p |
    0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 5@6a _ 3@6a _ 2@6a _ _ _`) },
  { id: 'gallop', label: 'Drop D gallops (8th + two 16ths)', bpm: 150, tuning: DROP_D, split: 'train', repeat: 2, bars: R(`
    0@6p _ 0@6p 0@6p 0@6p _ 0@6p 0@6p 0@6p _ 0@6p 0@6p 0@6p _ 0@6p 0@6p |
    3@6p _ 3@6p 3@6p 3@6p _ 3@6p 3@6p 0@6p _ 0@6p 0@6p 0@6p _ 0@6p 0@6p |
    0@6p _ 0@6p 0@6p 0@6p _ 0@6p 0@6p 5@6p _ 5@6p 5@6p 5@6p _ 5@6p 5@6p |
    3@6p _ 3@6p 3@6p 3@6p _ 3@6p 3@6p 0@6a _ _ _ . . . .`) },
  { id: 'power', label: 'Drop D power chords', bpm: 110, tuning: DROP_D, split: 'train', repeat: 2, bars: R(`
    0@6+0@5 _ _ _ _ _ _ _ 3@6+3@5 _ _ _ 5@6+5@5 _ _ _ |
    7@6+7@5 _ _ _ _ _ _ _ 5@6+5@5 _ _ _ _ _ _ _ |
    0@6+0@5 _ _ _ . . 0@6+0@5 _ 3@6+3@5 _ _ _ 5@6+5@5 _ _ _ |
    7@6+7@5 _ _ _ 5@6+5@5 _ _ _ 3@6+3@5 _ 0@6+0@5 _ _ _ _ _`) },
  { id: 'singles', label: 'Std E single-note riff across strings', bpm: 130, tuning: STD_E, split: 'train', repeat: 2, bars: R(`
    0@5 _ 3@5 _ 5@5 _ 3@5 _ 0@4 _ 2@4 _ 3@4 _ 2@4 _ |
    0@3 _ 2@3 _ 0@3 _ 2@4 _ 0@4 _ 3@5 _ 0@5 _ _ _ |
    0@5 _ 3@5 _ 5@5 _ 3@5 _ 0@4 _ 2@4 _ 3@4 _ 5@4 _ |
    7@4 _ 5@4 _ 3@4 _ 0@4 _ 5@5 _ 3@5 _ 0@5 _ _ _`) },
  { id: 'octaves', label: 'Drop D octave riff', bpm: 120, tuning: DROP_D, split: 'train', repeat: 2, bars: R(`
    0@6+0@4 _ . 0@6+0@4 _ . 3@6+3@4 _ . 3@6+3@4 _ . 5@6+5@4 _ _ _ |
    0@6+0@4 _ . 0@6+0@4 _ . 3@6+3@4 _ . 5@6+5@4 _ . 7@6+7@4 _ _ _ |
    0@6+0@4 _ . 0@6+0@4 _ . 3@6+3@4 _ . 3@6+3@4 _ . 5@6+5@4 _ _ _ |
    7@6+7@4 _ . 5@6+5@4 _ . 3@6+3@4 _ . 0@6+0@4 _ _ _ _ _ _`) },
  { id: 'legato', label: 'Std E hammer-ons / pull-offs', bpm: 100, tuning: STD_E, split: 'train', repeat: 2, bars: R(`
    0@3h 2@3 _ 0@3h 2@3 _ 4@3h 5@3 _ 4@3 _ 2@3 _ 0@3 _ _ |
    0@2h 2@2 _ 0@2h 2@2 _ 3@2h 5@2 _ 3@2 _ 0@2 _ _ _ _ |
    0@3h 2@3 _ 0@3h 2@3 _ 4@3h 5@3 _ 7@3h 9@3 _ 7@3 _ 5@3 _ |
    4@3 _ 2@3 _ 0@3 _ 2@4 _ 0@4 _ _ _ _ _ _ _`) },
  { id: 'slides', label: 'Drop D slides', bpm: 120, tuning: DROP_D, split: 'train', repeat: 2, bars: R(`
    0@6p 0@6p 0@6p 0@6p 3@6/ 5@6 _ _ 0@6p 0@6p 0@6p 0@6p 5@6/ 7@6 _ _ |
    0@6p 0@6p 0@6p 0@6p 3@6/ 5@6 _ _ 7@6/ 5@6 _ _ 3@6 _ _ _ |
    0@6p 0@6p 0@6p 0@6p 3@6/ 5@6 _ _ 0@6p 0@6p 0@6p 0@6p 5@6/ 7@6 _ _ |
    7@6/ 10@6 _ _ 7@6/ 5@6 _ _ 3@6/ 0@6 _ _ _ _ _ _`) },
  { id: 'syncop', label: 'Drop D syncopation with rests', bpm: 160, tuning: DROP_D, split: 'train', repeat: 2, bars: R(`
    . . 0@6p 0@6p . . 0@6p . . 0@6p 0@6p . 3@6a _ . . |
    . . 0@6p 0@6p . . 0@6p . . 0@6p 0@6p . 5@6a _ . . |
    0@6p . . 0@6p 0@6p . . 0@6p . . 0@6p 0@6p . . 0@6p . |
    . 0@6p . . 3@6a _ . . 0@6p 0@6p . . 5@6a _ _ _`) },
  { id: 'run', label: 'Drop D low-string run', bpm: 125, tuning: DROP_D, split: 'train', repeat: 2, bars: R(`
    0@6 _ 0@6 _ 3@6 _ 5@6 _ 3@6 _ 0@6 _ 2@5 _ 0@5 _ |
    0@6 _ 0@6 _ 3@6 _ 5@6 _ 7@6 _ 5@6 _ 3@6 _ 0@6 _ |
    0@6 _ 0@6 _ 3@6 _ 5@6 _ 3@6 _ 0@6 _ 2@5 _ 0@5 _ |
    3@5 _ 2@5 _ 0@5 _ 5@6 _ 3@6 _ 0@6 _ _ _ _ _`) },
  { id: 'djent', label: 'Drop D djent off-beat chug (held out)', bpm: 120, tuning: DROP_D, split: 'test', repeat: 2, bars: R(`
    0@6p 0@6p . 0@6p . 0@6p 3@6a _ 0@6p 0@6p . 0@6p . 0@6p 0@6p 0@6p |
    0@6p 0@6p . 0@6p . 0@6p 5@6a _ 0@6p 0@6p . 0@6p . 0@6p 3@6a _ |
    0@6p 0@6p . 0@6p . 0@6p 3@6a _ 0@6p 0@6p . 0@6p . 0@6p 0@6p 0@6p |
    0@6p . 0@6p 0@6p . 0@6p 0@6p . 6@6a _ _ _ 5@6a _ _ _`) },
  { id: 'stdchug', label: 'Std E 16th chugs at 180 (held out)', bpm: 180, tuning: STD_E, split: 'test', repeat: 2, bars: R(`
    0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 3@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p |
    0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 5@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p |
    0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 3@6p 0@6p 0@6p 0@6p 6@6p 6@6p 5@6p 5@6p |
    3@6p 3@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6a _ _ _ . . . .`) },
  { id: 'emo', label: 'Drop D emo arpeggio (held out)', bpm: 95, tuning: DROP_D, split: 'test', repeat: 2, bars: R(`
    0@4 _ 2@3 _ 3@2 _ 2@3 _ 0@4 _ 2@3 _ 3@2 _ 2@3 _ |
    0@4 _ 2@3 _ 0@2 _ 2@3 _ 0@4 _ 2@3 _ 0@2 _ 2@3 _ |
    2@4 _ 4@3 _ 5@2 _ 4@3 _ 2@4 _ 4@3 _ 5@2 _ 4@3 _ |
    0@4 _ 2@3 _ 3@2 _ 2@3 _ 0@4+0@6 _ _ _ _ _ _ _`) },
  { id: 'breakdown', label: 'Drop D breakdown: stabs + chugs (held out)', bpm: 100, tuning: DROP_D, split: 'test', repeat: 2, bars: R(`
    0@6+0@5a _ _ _ . . 0@6p 0@6p . . 0@6p 0@6p 0@6p 0@6p . . |
    3@6+3@5a _ _ _ . . 0@6p 0@6p 5@6+5@5a _ _ _ 3@6+3@5a _ _ _ |
    0@6+0@5a _ _ _ . . 0@6p 0@6p . . 0@6p 0@6p 0@6p 0@6p . . |
    3@6+3@5a _ . . 0@6p 0@6p 0@6p 0@6p 0@6+0@5a _ _ _ _ _ _ _`) },
  // written after the parameters were frozen and never looked at while tuning
  { id: 'ho-dropc', label: 'Drop C 16th chugs with accents (never seen)', bpm: 150, tuning: DROP_C, split: 'holdout', repeat: 2, bars: R(`
    0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 3@6p 0@6p 0@6p 0@6p 5@6a _ _ _ |
    0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 3@6p 3@6p 0@6p 0@6p 0@6p 0@6p |
    0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 0@6p 3@6p 0@6p 0@6p 0@6p 5@6a _ _ _ |
    0@6p 0@6p 6@6a _ 5@6a _ 3@6a _ 0@6p 0@6p 0@6p 0@6p 0@6a _ _ _`) },
  { id: 'ho-power8', label: 'Drop D palm-muted power chord 8ths (never seen)', bpm: 135, tuning: DROP_D, split: 'holdout', repeat: 2, bars: R(`
    0@6+0@5p _ 0@6+0@5p _ 0@6+0@5p _ 3@6+3@5p _ 0@6+0@5p _ 0@6+0@5p _ 5@6+5@5a _ _ _ |
    0@6+0@5p _ 0@6+0@5p _ 0@6+0@5p _ 3@6+3@5p _ 0@6+0@5p _ 0@6+0@5p _ 7@6+7@5a _ _ _ |
    0@6+0@5p _ 0@6+0@5p _ 0@6+0@5p _ 3@6+3@5p _ 0@6+0@5p _ 0@6+0@5p _ 5@6+5@5a _ _ _ |
    3@6+3@5a _ _ _ 5@6+5@5a _ _ _ 0@6+0@5a _ _ _ _ _ _ _`) },
  { id: 'ho-melody', label: 'Std E single-note melody on the middle strings (never seen)', bpm: 105, tuning: STD_E, split: 'holdout', repeat: 2, bars: R(`
    7@5 _ 5@5 _ 7@5 _ 9@5 _ 7@5 _ 5@5 _ 0@4 _ 2@4 _ |
    4@4 _ 2@4 _ 4@4 _ 5@4 _ 4@4 _ 2@4 _ 0@4 _ 7@5 _ |
    7@5 _ 5@5 _ 7@5 _ 9@5 _ 10@5 _ 9@5 _ 7@5 _ 5@5 _ |
    4@4 _ 2@4 _ 0@4 _ 2@4 _ 0@4 _ _ _ _ _ _ _`) },
];

/* ---------------- parse ---------------- */
export interface RefEv { step: number; len: number; notes: { s: number; f: number; pm?: boolean; h?: boolean; sl?: boolean; acc?: boolean }[] }

export function parseBars(def: RiffDef): RefEv[] {
  const evs: RefEv[] = [];
  let step = 0;
  const bars = def.bars.split('|').map((b) => b.trim());
  for (let rep = 0; rep < def.repeat; rep++) {
    for (const bar of bars) {
      const toks = bar.split(' ');
      if (toks.length !== 16) throw new Error(`${def.id}: bar has ${toks.length} slots: ${bar}`);
      for (const tk of toks) {
        if (tk === '_') { if (!evs.length) throw new Error('sustain first'); evs[evs.length - 1].len++; }
        else if (tk === '.') { /* rest */ }
        else {
          const notes = tk.split('+').map((p) => {
            const m = /^(\d+)@(\d)([pha/]*)$/.exec(p);
            if (!m) throw new Error(`${def.id}: bad token ${tk}`);
            return { s: +m[2], f: +m[1], ...(m[3].includes('p') ? { pm: true } : {}), ...(m[3].includes('h') ? { h: true } : {}), ...(m[3].includes('/') ? { sl: true } : {}), ...(m[3].includes('a') ? { acc: true } : {}) };
          });
          evs.push({ step, len: 1, notes });
        }
        step++;
      }
    }
  }
  return evs;
}

const NOTE_LENS: Record<number, { d: number; dots?: number }> = { 1: { d: 16 }, 2: { d: 8 }, 3: { d: 8, dots: 1 }, 4: { d: 4 }, 6: { d: 4, dots: 1 }, 8: { d: 2 }, 12: { d: 2, dots: 1 }, 16: { d: 1 } };
function pieces(len: number): number[] { const out: number[] = []; for (const L of [16, 12, 8, 6, 4, 3, 2, 1]) while (len >= L) { out.push(L); len -= L; } return out; }

export function riffSnap(def: RiffDef): SongSnap {
  const evs = parseBars(def);
  const total = evs.length ? Math.ceil((evs[evs.length - 1].step + evs[evs.length - 1].len) / 16) * 16 : 16;
  const nBars = total / 16;
  const bars: BeatData[][] = Array.from({ length: nBars }, () => []);
  const put = (pos: number, len: number, ev: RefEv | null) => {
    let p = pos, left = len, first = true;
    while (left > 0) {
      const bi = Math.floor(p / 16), room = (bi + 1) * 16 - p;
      for (const L of pieces(Math.min(left, room))) {
        const nd: NoteData[] | undefined = ev?.notes.map((n) => ({ s: n.s, f: n.f, ...(n.pm ? { pm: true } : {}), ...(n.h ? { h: true } : {}), ...(n.sl ? { sl: 'legato' as const } : {}), ...(n.acc ? { acc: true } : {}), ...(first ? {} : { tie: true }) }));
        bars[bi].push(nd ? { ...NOTE_LENS[L], notes: nd } : { ...NOTE_LENS[L], rest: true, notes: [] });
        first = false; p += L; left -= L;
        if (p >= (bi + 1) * 16) break;
      }
    }
  };
  let t = 0;
  for (const e of evs) { if (e.step > t) put(t, e.step - t, null); put(e.step, e.len, e); t = e.step + e.len; }
  if (t < total) put(t, total - t, null);
  return {
    title: def.id, tempo: def.bpm, notes: '',
    master: bars.map(() => ({ num: 4, den: 4 })),
    tracks: [{ id: 't1', name: 'Guitar', kind: 'guitar', tuning: def.tuning, capo: 0, tone: { amp: 'highgain', double: false }, bars }],
  };
}

/** Playable events for the HQ sampler (seconds), straight from the parsed riff */
export function riffEvents(def: RiffDef): { events: NoteEvent[]; seconds: number } {
  const evs = parseBars(def);
  const sec = 60 / def.bpm / 4;
  const out: NoteEvent[] = [];
  let chord = 0;
  evs.forEach((e, i) => {
    const prev = evs[i - 1];
    const c = chord++;
    for (const n of e.notes) {
      const legato = !!prev?.notes.some((q) => (q.h || q.sl) && q.s === n.s);
      const pm = n.pm;
      const ring = pm ? Math.min(e.len, 2) * 0.85 : e.len * 0.97;
      const slideTo = n.sl ? (evs[i + 1]?.notes.find((q) => q.s === n.s)?.f ?? n.f) - n.f : undefined;
      out.push({
        t: e.step * sec, dur: Math.max(0.05, ring * sec), pitch: def.tuning[n.s - 1] + n.f, string: n.s, fret: n.f,
        vel: n.acc ? 0.95 : 0.8, chord: c, ...(pm ? { pm: true } : {}), ...(legato ? { legato: true } : {}),
        ...(n.sl && slideTo ? { slideOut: 'legato' as const, slideTo } : {}), ...(n.acc ? { acc: true } : {}),
      });
    }
  });
  const last = evs[evs.length - 1];
  return { events: out, seconds: (last.step + last.len) * sec };
}
