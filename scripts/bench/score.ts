// Scoring for the transcription benchmark. Time domain uses guitab/eval (onset / pitch / string+fret F1, 50 ms);
// the rhythm part works on the written tab: positions in 16th steps and note values after quantizing.
import { beatLength, type BeatData } from '../../src/model';
import type { SongSnap } from '../../src/store';
import { bestOffset, evaluate, f1, refNotes, type EvalNote } from '../../src/guitab/eval';
import { DRIFT, driftInv } from './drift';
import type { RiffDef } from './riffs';
import { riffSnap, parseBars } from './riffs';
import type { Output } from './pipelines';

export interface Metrics {
  onset: number; pitch: number; stringFret: number; // F1, 0..1
  rhythm: number; // F1 of written 16th-step positions (pitch ignored, best whole-step shift)
  pm: number; // of the notes matched in time, share with the right palm-mute flag
  value: number; // of the matched positions, share with the same note value (gap to the next note, up to a beat)
  tempoErr: number; // |est / ref - 1|, 1 = 100 %
  tempoOctave: boolean; // the tempo is within 4 % of half or double the true one
  nRef: number; nEst: number;
}

export interface Est { notes: EvalNote[]; steps: { step: number; len: number; key: string }[]; pms: { t: number; pm: boolean }[] }

/** Notes of the produced bars: seconds (at the tempo and origin the app reports) and 16th-step positions */
export function estNotes(out: Output, tuning: number[]): Est {
  const notes: EvalNote[] = [], steps: Est['steps'] = [], pms: Est['pms'] = [];
  const sec = 60 / out.bpm;
  let q = 0; // quarter notes
  const flat: { q: number; b: BeatData }[] = [];
  for (const bar of out.bars) { for (const b of bar) { flat.push({ q, b }); q += beatLength(b); } }
  flat.forEach(({ q, b }) => {
    if (b.rest) return;
    const fresh = b.notes.filter((n) => !n.tie);
    if (!fresh.length) return;
    for (const n of fresh) notes.push({ t: out.origin + q * sec, pitch: tuning[n.s - 1] + n.f, s: n.s, f: n.f });
    steps.push({ step: Math.round(q * 4 * 1000) / 1000, len: 0, key: fresh.map((n) => tuning[n.s - 1] + n.f).sort().join(',') });
    pms.push({ t: out.origin + q * sec, pm: fresh.some((n) => n.pm) });
  });
  for (let i = 0; i < steps.length; i++) steps[i].len = Math.min(4, (steps[i + 1]?.step ?? steps[i].step + 4) - steps[i].step);
  return { notes: notes.sort((a, b) => a.t - b.t), steps, pms };
}

export function score(def: RiffDef, variant: string, out: Output): Metrics {
  const snap: SongSnap = riffSnap(def);
  const ref = refNotes(snap, 0).notes.map((n) => (variant === 'drift' ? { ...n, t: driftInv(n.t) } : n));
  const refTempo = def.bpm * (variant === 'drift' ? 1 + DRIFT.c : 1);
  const est = estNotes(out, def.tuning);
  const off = bestOffset(ref, est.notes, 1.5, 0.01).offset;
  const r = evaluate(ref, est.notes, off);

  // written rhythm: ref positions from the riff definition, whole-step shift search
  const evs = parseBars(def);
  const refSteps = evs.map((e, i) => ({ step: e.step, len: Math.min(4, (evs[i + 1]?.step ?? e.step + 4) - e.step) }));
  let best = { f: -1, tp: 0, valueOk: 0 };
  for (let sh = -16; sh <= 16; sh++) {
    const m = new Map<number, number>();
    est.steps.forEach((e) => m.set(Math.round(e.step) + sh, e.len));
    let tp = 0, valueOk = 0;
    for (const e of refSteps) if (m.has(e.step)) { tp++; if (Math.abs((m.get(e.step) ?? 0) - e.len) < 0.01) valueOk++; }
    const f = f1(tp, refSteps.length, est.steps.length).f1;
    if (f > best.f) best = { f, tp, valueOk };
  }
  // palm mutes: for every written note near a real one (50 ms), is the flag the same?
  const sec = 60 / def.bpm / 4;
  let pmOk = 0, pmN = 0;
  for (const e of evs) {
    const t0 = e.step * sec, tr = variant === 'drift' ? driftInv(t0) : t0;
    let bd = 0.05, hit: { pm: boolean } | null = null;
    for (const p of est.pms) { const d = Math.abs(p.t + off - tr); if (d < bd) { bd = d; hit = p; } }
    if (hit) { pmN++; if (hit.pm === !!e.notes[0].pm) pmOk++; }
  }
  const ratio = out.bpm / refTempo;
  return {
    onset: r.onset.f1, pitch: r.pitch.f1, stringFret: r.stringFret.f1,
    rhythm: Math.max(0, best.f), pm: pmN ? pmOk / pmN : 0, value: best.tp ? best.valueOk / best.tp : 0,
    tempoErr: Math.abs(ratio - 1), tempoOctave: [0.5, 2].some((k) => Math.abs(ratio / k - 1) < 0.04),
    nRef: ref.length, nEst: est.notes.length,
  };
}
