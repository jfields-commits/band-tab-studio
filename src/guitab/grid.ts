// The beat grid used to snap notes: detected beats (Beat This!) or a fixed tempo, with an editable beats-per-bar.

import { BeatGrid } from './vendor/tab.js';
import type { TickGrid } from './tobars';
import type { GuitabResult } from './pipeline';

export interface GridChoice {
  grid: TickGrid;
  tempo: number;
  /** beats per bar in use */
  num: number;
  /** beats per bar the beat tracker found */
  detectedNum: number;
  auto: boolean;
}

/**
 * tempo = null: use the detected beats (falls back to a fixed grid when none were found).
 * tempo = number: a fixed grid whose first beat is the first note (the recording should start on beat 1).
 * num = null: beats per bar as detected.
 */
export function makeGrid(r: Pick<GuitabResult, 'notes' | 'beats' | 'downbeats' | 'tempo' | 'numBeats'>, tempo: number | null, num: number | null): GridChoice {
  const first = r.notes.length ? Math.min(...r.notes.map((n) => n.onset)) : 0;
  const last = r.notes.length ? Math.max(...r.notes.map((n) => n.offset)) : 0;
  if (tempo === null && r.beats.length >= 2) {
    const g = new BeatGrid(r.beats, r.downbeats);
    const want = num ?? g.numBeats;
    // BeatGrid puts beat 1 on the first downbeat for its own bar length; a different length moves the phase
    const down = r.downbeats.length ? r.beats.reduce((bi, b, i) => (Math.abs(b - r.downbeats[0]) < Math.abs(r.beats[bi] - r.downbeats[0]) ? i : bi), 0) : 0;
    const adjust = ((down % g.numBeats) - (down % want)) * 960;
    return {
      grid: { period: g.period, ticks: (t, step) => g.ticks(t, step) + adjust },
      tempo: g.tempo, num: want, detectedNum: g.numBeats, auto: true,
    };
  }
  const bpm = tempo ?? (r.tempo || 120);
  const period = 60 / bpm;
  const count = Math.ceil((last - first) / period) + 8;
  const beats = Array.from({ length: Math.max(2, count) }, (_, i) => first + i * period);
  const g = new BeatGrid(beats, null);
  return {
    grid: { period: g.period, ticks: (t, step) => g.ticks(t, step) },
    tempo: Math.round(bpm), num: num ?? 4, detectedNum: r.numBeats, auto: false,
  };
}
