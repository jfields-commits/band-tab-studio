// Metrics for the dev evaluation page: reference notes from a corrected tab (a SongSnap), one-to-one matching by time,
// precision / recall / F1, and a global offset search. Pure.

import { beatLength, type BeatData } from '../model';
import type { SongSnap } from '../store';
import { fingerNotes, type PitchedNote } from './fingering';

export interface EvalNote { t: number; pitch: number; s?: number; f?: number }
export interface PRF { p: number; r: number; f1: number; tp: number; nRef: number; nEst: number }
export type Kind = 'onset' | 'pitch' | 'stringFret';

/** Notes of one track in seconds, from the bars and the master tempo changes. Repeats are ignored (warned about). */
export function refNotes(snap: SongSnap, ti: number): { notes: EvalNote[]; warnings: string[] } {
  const tr = snap.tracks[ti];
  const warnings: string[] = [];
  if (!tr) throw new Error('No such track');
  if (tr.kind === 'drums') throw new Error('Pick a guitar or bass track');
  if (snap.master.some((m) => m.ro || m.rc || m.alt)) warnings.push('The tab has repeats; they are not unrolled, so later bars are timed as if played once.');
  const notes: EvalNote[] = [];
  let bpm = snap.tempo || 120;
  let t = 0;
  snap.master.forEach((mb, bi) => {
    if (mb.tempo) bpm = mb.tempo;
    const beats: BeatData[] = tr.bars[bi] ?? [];
    for (const b of beats) {
      if (!b.rest) {
        for (const n of b.notes) {
          if (n.tie || n.dead) continue;
          notes.push({ t, pitch: tr.tuning[n.s - 1] + tr.capo + n.f, s: n.s, f: n.f });
        }
      }
      t += beatLength(b) * (60 / bpm);
    }
    // a short or long bar still takes its full length
    const cap = (mb.num * 4) / mb.den;
    const used = beats.reduce((a, b) => a + beatLength(b), 0);
    if (used < cap) t += (cap - used) * (60 / bpm);
  });
  return { notes: notes.sort((a, b) => a.t - b.t), warnings };
}

/** Group estimated notes that start within `window` s and finger them for a tuning (what Guitab/tobars would do) */
export function fingerEstimates(notes: { onset: number; offset: number; pitch: number; score?: number; stdString?: number; stdFret?: number }[], tuning: number[], capo: number, useModel: boolean, window = 0.04): { notes: EvalNote[]; dropped: number } {
  const sorted = notes.slice().sort((a, b) => a.onset - b.onset);
  const groups: PitchedNote[][] = [];
  let startT = -Infinity;
  for (const n of sorted) {
    if (n.onset - startT > window) { groups.push([]); startT = n.onset; }
    groups[groups.length - 1].push(n);
  }
  const r = fingerNotes(groups, { tuning, capo, useModel });
  const out: EvalNote[] = [];
  r.groups.forEach((g) => g.forEach((n) => out.push({ t: n.onset, pitch: n.pitch, s: n.s, f: n.f })));
  return { notes: out.sort((a, b) => a.t - b.t), dropped: r.dropped.length };
}

const same: Record<Kind, (a: EvalNote, b: EvalNote) => boolean> = {
  onset: () => true,
  pitch: (a, b) => a.pitch === b.pitch,
  stringFret: (a, b) => a.s === b.s && a.f === b.f,
};

/** One-to-one greedy matching in time order: each estimate takes the closest unused reference within tol */
export function matchNotes(ref: EvalNote[], est: EvalNote[], kind: Kind = 'onset', tol = 0.05, offset = 0): number {
  const r = ref.slice().sort((a, b) => a.t - b.t);
  const e = est.map((n) => ({ ...n, t: n.t + offset })).sort((a, b) => a.t - b.t);
  const used = new Uint8Array(r.length);
  let tp = 0, lo = 0;
  for (const n of e) {
    while (lo < r.length && r[lo].t < n.t - tol) lo++;
    let best = -1, bd = Infinity;
    for (let j = lo; j < r.length && r[j].t <= n.t + tol; j++) {
      if (used[j] || !same[kind](r[j], n)) continue;
      const d = Math.abs(r[j].t - n.t);
      if (d < bd) { bd = d; best = j; }
    }
    if (best >= 0) { used[best] = 1; tp++; }
  }
  return tp;
}

export function f1(tp: number, nRef: number, nEst: number): PRF {
  const p = nEst ? tp / nEst : 0, r = nRef ? tp / nRef : 0;
  return { p, r, f1: p + r ? (2 * p * r) / (p + r) : 0, tp, nRef, nEst };
}

export function evaluate(ref: EvalNote[], est: EvalNote[], offset = 0, tol = 0.05): Record<Kind, PRF> {
  const one = (k: Kind) => f1(matchNotes(ref, est, k, tol, offset), ref.length, est.length);
  return { onset: one('onset'), pitch: one('pitch'), stringFret: one('stringFret') };
}

/** The shift (s) of the estimate that gives the best onset F1, searched in [-range, range]; ties go to the middle of the plateau */
export function bestOffset(ref: EvalNote[], est: EvalNote[], range = 3, step = 0.005, tol = 0.05): { offset: number; f1: number } {
  const scan = (from: number, to: number, st: number) => {
    let top = -1;
    let at: number[] = [];
    for (let o = from; o <= to + 1e-9; o += st) {
      const f = f1(matchNotes(ref, est, 'onset', tol, o), ref.length, est.length).f1;
      if (f > top + 1e-12) { top = f; at = [o]; } else if (Math.abs(f - top) <= 1e-12) at.push(o);
    }
    return { offset: at[Math.floor((at.length - 1) / 2) + ((at.length - 1) % 2)], f1: top };
  };
  const best = scan(-range, range, step);
  return { offset: Math.round(best.offset * 1000) / 1000, f1: best.f1 };
}
