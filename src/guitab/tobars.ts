// Notes (real time, real pitch) + a beat grid -> bars of BeatData for the tab model: snap to the grid, group by onset,
// finger them (fingering.ts), write beats/rests/ties across beats and bar lines, optional palm-mute marks and chord names.
// Pure: no DOM, no model.

import type { BeatData, NoteData } from '../model';
import { fingerNotes, type Fingered, type FingerWeights, type PitchedNote } from './fingering';

export const TICKS_PER_BEAT = 960;

/** What BeatGrid (vendor/tab.js) offers; tests can pass their own */
export interface TickGrid {
  ticks(t: number, grid: number): number;
  /** seconds per beat (median) */
  period: number;
}

export interface ToBarsOptions {
  grid: TickGrid;
  tuning: number[];
  capo: number;
  /** 8 or 16: the grid note value */
  gridDen: 8 | 16;
  /** beats (quarter notes) per bar */
  num: number;
  maxBars: number;
  /** standard tuning only: honour the model's string choice */
  useModel: boolean;
  /** mark short chugs on the two lowest strings as palm-muted */
  palmMute: boolean;
  /** [start s, end s, name] in real time */
  chords?: [number, number, string][] | null;
  weights?: Partial<FingerWeights>;
}

export interface ToBarsResult {
  bars: BeatData[][];
  /** notes that could not be played in this tuning (dropped) */
  dropped: number;
  noteCount: number;
}

/** Break a length in grid steps into note values (with one dot), for one bar */
export function splitSteps(steps: number, gridDen: number): { d: number; dots?: number }[] {
  const opts: { d: number; dots?: number; len: number }[] = [];
  for (const d of [1, 2, 4, 8, 16, 32]) {
    const len = gridDen / d;
    if (len < 1 || !Number.isInteger(len)) continue;
    opts.push({ d, len });
    if (Number.isInteger(len * 1.5) && d <= 16) opts.push({ d, dots: 1, len: len * 1.5 });
  }
  opts.sort((a, b) => b.len - a.len);
  const out: { d: number; dots?: number }[] = [];
  let left = steps;
  while (left > 0) {
    const o = opts.find((x) => x.len <= left);
    if (!o) break;
    out.push(o.dots ? { d: o.d, dots: 1 } : { d: o.d });
    left -= o.len;
  }
  return out;
}

interface Ev { s: number; end: number; notes: NoteData[]; pm: boolean; played: Fingered[] }

export function guitabToBars(notesIn: PitchedNote[], o: ToBarsOptions): ToBarsResult {
  const stepTicks = (TICKS_PER_BEAT * 4) / o.gridDen;
  const barSteps = (o.num * TICKS_PER_BEAT) / stepTicks;
  const strings = o.tuning.length;

  // group by snapped onset
  interface Raw extends PitchedNote { on: number; off: number }
  const groups = new Map<number, Raw[]>();
  for (const n of notesIn) {
    const on = o.grid.ticks(n.onset, stepTicks);
    const off = Math.max(on + stepTicks, o.grid.ticks(n.offset, stepTicks));
    if (!groups.has(on)) groups.set(on, []);
    groups.get(on)!.push({ ...n, on, off });
  }
  const onsets = [...groups.keys()].sort((a, b) => a - b);
  if (!onsets.length) return { bars: [], dropped: 0, noteCount: 0 };

  // one note per pitch (keep the stronger), at most one per string
  const grouped: Raw[][] = onsets.map((on) => {
    const best = new Map<number, Raw>();
    for (const n of groups.get(on)!) {
      const b = best.get(n.pitch);
      if (!b || (n.score ?? 0) > (b.score ?? 0)) best.set(n.pitch, n);
    }
    return [...best.values()].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, strings);
  });

  const fr = fingerNotes(grouped, { tuning: o.tuning, capo: o.capo, useModel: o.useModel, weights: o.weights });
  const shift = Math.floor(onsets[0] / (o.num * TICKS_PER_BEAT)) * o.num * TICKS_PER_BEAT; // keep barlines, drop leading empty bars
  const ticksPerSec = TICKS_PER_BEAT / o.grid.period;

  // events on the step grid
  const evs: Ev[] = [];
  onsets.forEach((on, gi) => {
    const fingered = fr.groups[gi];
    if (!fingered.length) return;
    const raw = grouped[gi];
    const s = (on - shift) / stepTicks;
    const offOf = (n: PitchedNote) => raw.find((r) => r.pitch === n.pitch && r.onset === n.onset)?.off ?? on + stepTicks;
    const longest = Math.max(...fingered.map((n) => (offOf(n) - on) / stepTicks));
    evs.push({ s, end: s + Math.max(1, longest), notes: fingered.map((n) => ({ s: n.s, f: n.f })), pm: false, played: fingered });
  });
  for (let i = 0; i < evs.length; i++) {
    const e = evs[i];
    e.end = Math.min(e.end, evs[i + 1]?.s ?? Infinity);
    if (!o.palmMute) continue;
    // palm-mute heuristic: every note on the two lowest strings, clearly shorter than its slot, slot at most one beat
    const slot = e.end - e.s;
    const slotSec = (slot * stepTicks) / ticksPerSec;
    const low = e.played.every((n) => n.s > strings - 2);
    const short = e.played.every((n) => n.offset - n.onset < 0.6 * slotSec);
    e.pm = low && short && slot * stepTicks <= TICKS_PER_BEAT;
    if (e.pm) e.notes = e.notes.map((n) => ({ ...n, pm: true }));
  }
  const maxSteps = barSteps * o.maxBars;
  const kept = evs.filter((e) => e.s < maxSteps);
  if (!kept.length) return { bars: [], dropped: fr.dropped.length, noteCount: 0 };
  const lastEnd = Math.max(...kept.map((e) => Math.min(e.end, maxSteps)));
  const totalBars = Math.min(o.maxBars, Math.max(1, Math.ceil(lastEnd / barSteps)));

  const segs: { s: number; len: number; notes: NoteData[] | null }[] = [];
  let t = 0;
  for (const e of kept) {
    if (e.s > t) segs.push({ s: t, len: e.s - t, notes: null });
    segs.push({ s: e.s, len: Math.min(e.end, totalBars * barSteps) - e.s, notes: e.notes });
    t = Math.min(e.end, totalBars * barSteps);
  }
  if (t < totalBars * barSteps) segs.push({ s: t, len: totalBars * barSteps - t, notes: null });

  const bars: BeatData[][] = Array.from({ length: totalBars }, () => []);
  const beatStart: { bar: number; idx: number; step: number }[] = [];
  for (const seg of segs) {
    let pos = seg.s, left = seg.len, first = true;
    while (left > 0) {
      const bi = Math.floor(pos / barSteps);
      if (bi >= totalBars) break;
      const inBar = Math.min(left, (bi + 1) * barSteps - pos);
      let at = pos;
      for (const part of splitSteps(inBar, o.gridDen)) {
        const beat: BeatData = seg.notes?.length
          ? { d: part.d, ...(part.dots ? { dots: part.dots } : {}), notes: seg.notes.map((n) => ({ ...n, ...(first ? {} : { tie: true }) })) }
          : { d: part.d, ...(part.dots ? { dots: part.dots } : {}), rest: true, notes: [] };
        bars[bi].push(beat);
        beatStart.push({ bar: bi, idx: bars[bi].length - 1, step: at });
        at += part.dots ? (o.gridDen / part.d) * 1.5 : o.gridDen / part.d;
        first = false;
      }
      pos += inBar; left -= inBar;
    }
  }

  // chord names: on the first beat that starts inside each chord's span; the same name again only after 4 beats
  if (o.chords?.length) {
    const lastName: { name: string | null; step: number } = { name: null, step: -1e9 };
    const used = new Set<number>();
    for (const [cs, ce, name] of o.chords) {
      const a = (o.grid.ticks(cs, stepTicks) - shift) / stepTicks, b = (o.grid.ticks(ce, stepTicks) - shift) / stepTicks;
      const k = beatStart.findIndex((x, i) => a <= x.step && x.step < b && !used.has(i));
      if (k < 0) continue;
      if (name === lastName.name && beatStart[k].step - lastName.step < (4 * TICKS_PER_BEAT) / stepTicks) continue;
      used.add(k);
      lastName.name = name; lastName.step = beatStart[k].step;
      bars[beatStart[k].bar][beatStart[k].idx].txt = name;
    }
  }
  return { bars, dropped: fr.dropped.length, noteCount: kept.reduce((a, e) => a + e.notes.length, 0) };
}
