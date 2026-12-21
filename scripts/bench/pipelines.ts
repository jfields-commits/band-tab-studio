// The Audio -> tab pipelines of the app that can run without a download, as pure functions over cached Basic Pitch output.
// Each mirrors what buildAudioPanel does for the same choice (default controls: auto tempo, 16th grid).
import type { BeatData } from '../../src/model';
import { barsFromEvents, buildBars, detectRiff, estimateTempo } from '../../src/audio2tab';
import { transcribeRiff3 } from '../../src/riff3';
import { transcribeRiff3 as transcribeBaseline } from './riff3-baseline';

export interface BpOut { frames: number[][]; onsets: number[][]; contours: number[][] }
export interface Ctx { mono: Float32Array; bp: BpOut; tuning: number[]; capo: number }
export interface Output { bars: BeatData[][]; bpm: number; origin: number }

/** "Legacy / Riff" (what Legacy does by default): power-chord riff3 -> barsFromEvents */
export function legacyRiff(c: Ctx, base = false, opts: Record<string, unknown> = {}): Output {
  const r = (base ? transcribeBaseline : transcribeRiff3)(c.mono, c.bp.frames, c.tuning, c.capo, { onsets: c.bp.onsets, ...opts });
  const barSec = (60 / r.bpm) * 4;
  const last = r.events.length ? r.events[r.events.length - 1].end - r.origin : 0;
  const maxBars = Math.min(200, Math.max(1, Math.ceil(last / barSec)));
  return { bars: barsFromEvents(r.events, { bpm: r.bpm, origin: r.origin, num: 4, den: 4, grid: 16, maxBars, pm: true, style: 'riff' }), bpm: r.bpm, origin: r.origin };
}

/** "Legacy / AI: chords & clean parts": onset tempo + Basic Pitch notes -> buildBars (single notes, 16th grid) */
export async function legacyAi(c: Ctx): Promise<Output> {
  const bp = await import('@spotify/basic-pitch');
  const sens = 0.5;
  const riff = detectRiff(c.mono, { tuning: c.tuning, capo: c.capo, sensitivity: sens, powerChords: true });
  let bpm = 120, origin = riff.onsets[0] ?? 0;
  if (riff.onsets.length >= 3) { const est = estimateTempo(riff.env, riff.onsets); bpm = est.bpm; origin = est.origin; }
  const onsetT = 0.6 - sens * 0.35, frameT = 0.4 - sens * 0.2;
  const notes = bp.noteFramesToTime(bp.addPitchBendsToNoteEvents(c.bp.contours, bp.outputToNotesPoly(c.bp.frames, c.bp.onsets, onsetT, frameT, 5, true, null, null, true)));
  const det = notes.map((n: any) => ({ start: n.startTimeSeconds, dur: n.durationSeconds, pitch: n.pitchMidi, amp: n.amplitude }));
  return { bars: buildBars(det, { bpm, grid: 16, num: 4, den: 4, mono: true, tuning: c.tuning, capo: c.capo, maxBars: 8, origin }), bpm, origin };
}

export type PipelineFn = (c: Ctx) => Output | Promise<Output>;
export const PIPELINES: Record<string, PipelineFn> = { legacyRiff: (c) => legacyRiff(c), legacyRiffBaseline: (c) => legacyRiff(c, true), legacyAi };

export { legacyRiff as legacyRiffWith };
