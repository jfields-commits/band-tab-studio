// Riff transcriber v3, tuned on a real Drop B chug riff checked against its Songsterr tab.
// 1. Pick attacks: spectral flux, read on a 16th-note grid once the tempo is known.
// 2. Tempo: best-fitting grid; doubled when lots of attacks land between its lines (chugs are 16ths).
// 3. Notes: the Basic Pitch model gives pitch strengths per frame; the root is picked from the
//    root + fifth + octave pattern of a power chord, smoothed across the riff so it doesn't flicker.
// 4. Shape: power chord on the two lowest strings; a strong 9th above adds the third note (accent).
//    Two-note chugs are palm-muted, three-note accents ring out.
import type { V2Event } from './audio2tab';
import { SR as SR_, FPS as FPS_, HOP as HOP_, fft, fluxPeaks, trackSlots, analyzeHit, attackList, gridFit, settleRoots, ATTACK_LAG } from './guitab/riffcore';
import { fingerNotes, type PitchedNote } from './guitab/fingering';

const SR = SR_, HOP = HOP_, FPS = FPS_;

export interface Riff3Result { events: V2Event[]; bpm: number; origin: number; attacks: number[] }

/** Guitar tunings to pick from, by lowest note (drop tunings first: chug riffs live on the two low strings) */
const TUNE_BY_LOW: Record<number, { name: string; strings: number[] }> = {
  40: { name: 'E standard', strings: [64, 59, 55, 50, 45, 40] },
  39: { name: 'Eb standard', strings: [63, 58, 54, 49, 44, 39] },
  38: { name: 'Drop D', strings: [64, 59, 55, 50, 45, 38] },
  37: { name: 'Drop C#', strings: [63, 58, 54, 49, 44, 37] },
  36: { name: 'Drop C', strings: [62, 57, 53, 48, 43, 36] },
  35: { name: 'Drop B', strings: [61, 56, 52, 47, 42, 35] },
  34: { name: 'Drop A#', strings: [60, 55, 51, 46, 41, 34] },
  33: { name: 'Drop A', strings: [59, 54, 50, 45, 40, 33] },
};

/**
 * The riff's lowest note, from the AI pitch frames at each attack: the lowest strongly-sounding pitch,
 * taken at a low percentile so one stray low blip doesn't count. Returns a MIDI note.
 */
export function lowestRiffNote(mono: Float32Array, frames: number[][], fixedBpm?: number, onsets?: number[][]): number | null {
  const tuning = [64, 59, 55, 50, 45, 28]; // anything down to E1 may be in there
  const r = transcribeRiff3(mono, frames, tuning, 0, { fixedBpm, onsets, repeats: false, shapes: false });
  const lows = r.events.map((e) => Math.min(...e.notes.map((n) => tuning[n.s - 1] + n.f)));
  if (lows.length < 4) return null;
  lows.sort((a, b) => a - b);
  return lows[Math.floor(lows.length * 0.1)];
}

/** A tuning that can play a riff whose lowest note is `low` (null if it already fits the given tuning) */
export function suggestTuning(low: number, current: number[]): { name: string; strings: number[] } | null {
  const curLow = current[current.length - 1];
  // only retune when the riff goes lower than this tuning can play; a riff higher up just skips the open string
  if (low >= curLow) return null;
  return TUNE_BY_LOW[low] ?? TUNE_BY_LOW[33];
}

/** Spectral flux (log magnitude rise above 50 Hz), normalized to 0..1, one value per hop */
export function spectralFlux(x: Float32Array): Float32Array {
  const N = 1024;
  const win = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const nFrames = Math.max(0, Math.floor((x.length - N) / HOP) + 1);
  const lo = Math.floor((50 / SR) * N);
  const out = new Float32Array(nFrames);
  let prev = new Float32Array(N / 2);
  const re = new Float32Array(N), im = new Float32Array(N);
  for (let f = 0; f < nFrames; f++) {
    const s = f * HOP;
    for (let i = 0; i < N; i++) { re[i] = x[s + i] * win[i]; im[i] = 0; }
    fft(re, im);
    const cur = new Float32Array(N / 2);
    let sum = 0;
    for (let k = 0; k < N / 2; k++) {
      cur[k] = Math.log1p(Math.hypot(re[k], im[k]) * 10);
      if (f > 0 && k >= lo) sum += Math.max(0, cur[k] - prev[k]);
    }
    out[f] = sum;
    prev = cur;
  }
  let mx = 0;
  for (const v of out) mx = Math.max(mx, v);
  if (mx > 0) for (let i = 0; i < out.length; i++) out[i] /= mx;
  return out;
}

const maxNear = (a: Float32Array, i: number, r: number) => { let m = 0; for (let k = Math.max(0, i - r); k <= Math.min(a.length - 1, i + r); k++) m = Math.max(m, a[k]); return m; };
const median = (w: number[]) => { const s = [...w].sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };

function gridScore(flux: Float32Array, bpm: number): { score: number; origin: number } {
  const step = 60 / bpm / 4, dur = flux.length / FPS - 0.1;
  let best = { score: -Infinity, origin: 0 };
  for (let oi = 0; oi * 0.005 < step; oi++) {
    const org = oi * 0.005;
    let on = 0, off = 0, n = 0;
    for (let k = 0; org + k * step < dur; k++) {
      const t = org + k * step;
      on += maxNear(flux, Math.floor(t * FPS), 1);
      off += maxNear(flux, Math.floor((t + step / 2) * FPS), 1);
      n++;
    }
    if (!n) continue;
    const sc = (on - off) / (on + 1e-9);
    if (sc > best.score) best = { score: sc, origin: org };
  }
  return best;
}

function gridAttacks(flux: Float32Array, bpm: number, origin: number, thr = 1.0): { slots: number[]; hit: boolean[] } {
  const step = 60 / bpm / 4, dur = flux.length / FPS - 0.1;
  const slots: number[] = [], v: number[] = [];
  for (let k = 0; origin + k * step < dur; k++) { const t = origin + k * step; slots.push(t); v.push(maxNear(flux, Math.floor(t * FPS), 2)); }
  // riffs mostly move in 8th notes: an attack on an in-between 16th has to be a bit clearer to count
  const bias = (globalThis as any).__posBias ?? 0.2;
  const hit = v.map((x, k) => {
    const med = median(v.slice(Math.max(0, k - 16), k + 16));
    const need = thr * med * (k % 2 === 1 ? 1 + bias : 1 - bias * 0.5);
    return x > need && x > 0.005;
  });
  return { slots, hit };
}

/** The few tempos whose 16th grid fits the attacks best (local maxima of the grid score, 70-200 BPM) */
export function tempoCandidates(flux: Float32Array, n = 6): number[] {
  const sc: { b: number; s: number }[] = [];
  for (let b = 70; b <= 200; b += 0.5) sc.push({ b, s: gridScore(flux, b).score });
  const peaks = sc.filter((x, i) => i > 0 && i < sc.length - 1 && x.s >= sc[i - 1].s && x.s > sc[i + 1].s).sort((a, c) => c.s - a.s);
  const out: number[] = [];
  for (const p of peaks) { if (out.every((q) => Math.abs(q - p.b) / q > 0.03)) out.push(p.b); if (out.length >= n) break; }
  return out;
}

/** Tempo + first grid line. fixedBpm skips the search but still finds where the beats sit. */
export function riffTempo(flux: Float32Array, fixedBpm?: number): { bpm: number; origin: number } {
  if (fixedBpm) {
    // trust the typed tempo, but fine-tune within half a BPM so long takes don't drift off the grid
    let fine = { bpm: fixedBpm, ...gridScore(flux, fixedBpm) };
    for (let b = fixedBpm - 0.5; b <= fixedBpm + 0.5001; b += 0.05) { const g = gridScore(flux, b); if (g.score > fine.score + 1e-6) fine = { bpm: b, ...g }; }
    return { bpm: Math.round(fine.bpm * 100) / 100, origin: fine.origin };
  }
  let best = { bpm: 120, score: -Infinity, origin: 0 };
  for (let b = 70; b <= 200; b += 0.5) {
    const g = gridScore(flux, b);
    if (g.score > best.score) best = { bpm: b, ...g };
  }
  let { bpm } = best;
  const { origin } = best;
  // a riff of 16th chugs fits a half-speed grid of 32nds just as well; double while many attacks sit between the lines
  while (bpm * 2 <= 200) {
    const { hit } = gridAttacks(flux, bpm * 2, origin);
    const total = hit.filter(Boolean).length, odd = hit.filter((h, i) => h && i % 2 === 1).length;
    if (total && odd / total > 0.2) bpm *= 2; else break;
  }
  if (bpm < 100) bpm *= 2;
  // fine-tune: a recording is rarely exactly on a whole BPM, and 0.2 BPM off drifts a full 16th over a minute
  let fine = { bpm, ...gridScore(flux, bpm) };
  for (let b = bpm - 1; b <= bpm + 1.0001; b += 0.05) {
    const g = gridScore(flux, b);
    if (g.score > fine.score) fine = { bpm: b, ...g };
  }
  return { bpm: Math.round(fine.bpm * 100) / 100, origin: fine.origin };
}

/**
 * frames: Basic Pitch note activations, one row of 88 values (MIDI 21..108) per hop of 256 at 22,050 Hz (kept for callers;
 * the notes come from harmonic analysis of the audio itself, which also sees the low strings of a distorted drop tuning).
 * tuning: open-string MIDI notes, highest string first (string 1 = tuning[0]).
 */
export interface Riff3Opts { /** how strongly roots are pulled toward the notes the riff keeps returning to */ settle?: number; /** false = single notes only (roots), for quick passes */ shapes?: boolean; /** Basic Pitch onset activations (frames x 88): the soft attacks the flux misses */ onsets?: number[][]; peaky?: number; bpThr?: number; fixedBpm?: number; repeats?: boolean; rel?: number; power?: number; pmKeep?: number }
export function transcribeRiff3(mono: Float32Array, frames: number[][], tuning: number[], capo: number, o: Riff3Opts = {}): Riff3Result {
    const flux = spectralFlux(mono);
  const peaks = fluxPeaks(flux);
  const bpCurve = o.onsets ? Float32Array.from(o.onsets, (r) => { let m = 0; for (const v of r) if (v > m) m = v; return m; }) : undefined;
  const tOpts = { rel: o.rel, peaky: o.peaky, bpThr: o.bpThr, flux, bp: bpCurve };
  const dur = mono.length / SR;
  const first = riffTempo(flux, o.fixedBpm);
  let { bpm: bpm0, origin: origin0 } = first;
  if (!o.fixedBpm) {
    // the grid search can lock onto a related tempo; the right one explains the attacks AND repeats bar after bar
    const attacks = attackList(peaks, flux, bpCurve);
    const cands = new Set<number>([first.bpm, ...tempoCandidates(flux)]);
    for (const b of [...cands]) for (const k of [0.5, 2]) if (b * k >= 70 && b * k <= 200) cands.add(b * k);
    let best = { score: -1, bpm: first.bpm, origin: first.origin };
    for (const b of cands) {
      const g = riffTempo(flux, b);
      const tr0 = trackSlots(peaks, dur, g.bpm, g.origin, tOpts);
      const f = gridFit(tr0, attacks);
      // the search's own pick wins ties; very fast or slow readings are rarer than the half or double that fits as well
      const prior = (b === first.bpm ? 1.35 : 1) * (b > 175 || b < 80 ? 0.86 : 1);
      const score = Math.sqrt(f.tight) * (0.4 + f.repeat) * prior * (f.hits > 6 ? 1 : 0.3);
      if (score > best.score) best = { score, bpm: g.bpm, origin: g.origin };
    }
    bpm0 = best.bpm; origin0 = best.origin;
  }
  const tr = trackSlots(peaks, dur, bpm0, origin0, tOpts);
  const { bpm, origin } = tr;
  const step = 60 / bpm / 4;
  const nStr = tuning.length;
  const low = tuning[nStr - 1] + capo;
  const hi = Math.min(tuning[0] + capo + 24, low + 30);
  const ks: number[] = [];
  tr.hit.forEach((h, k) => { if (h) ks.push(k); });
  const infos = ks.map((k, i) => {
    const t = tr.peak[k]!.t + ATTACK_LAG;
    const until = i + 1 < ks.length ? tr.peak[ks[i + 1]]!.t + ATTACK_LAG : t + 0.25;
    return analyzeHit(mono, t, until, low, hi);
  });
  const roots = settleRoots(infos, o.settle ?? 1);
  // a power chord adds the fifth: the note model hears it as its own note, and the spectrum has partials no single note has
  const bp5 = (t: number, root: number) => {
    if (!frames.length || root + 7 > 108) return 0.5;
    const i0 = Math.floor((t + 0.03) * FPS);
    let mx = 1e-6, v = 0;
    for (let i = i0; i < i0 + 7 && i < frames.length; i++) { for (let k = 0; k < 88; k++) if (frames[i][k] > mx) mx = frames[i][k]; v = Math.max(v, frames[i][root + 7 - 21] ?? 0); }
    return v / mx;
  };
  const powerThr = o.power ?? 1.5;
  const groups: PitchedNote[][] = infos.map((h, i) => {
    const t = ks[i] * step;
    const root = roots[i];
    const pitches = [root];
    if (o.shapes !== false) {
      const att = tr.peak[ks[i]]!.t + ATTACK_LAG;
      if (bp5(att, root) + 1.5 * h.fifth > powerThr && root + 7 <= hi) pitches.push(root + 7);
    }
    return pitches.map((pitch, j) => ({ onset: t, offset: t + step, pitch, score: 1 - j * 0.1 }));
  });
  const fingered = fingerNotes(groups, { tuning, capo, useModel: false }).groups;
  const pmKeep = o.pmKeep ?? 0.68;
  const events: V2Event[] = [];
  fingered.forEach((g, i) => {
    if (!g.length) return;
    const t = origin + ks[i] * step;
    events.push({ start: t, end: t + step, notes: g.map((n) => ({ s: n.s, f: n.f })), pm: infos[i].hfKeep < pmKeep, score: 1 });
  });
  for (let i = 0; i < events.length; i++) events[i].end = events[i + 1]?.start ?? events[i].start + step;
  const cleaned = o.repeats === false ? events : fixByRepeats(events, bpm, origin);
  return { events: cleaned, bpm, origin, attacks: events.map((e) => e.start) };
}

/**
 * Riffs repeat. Find the repeat length (1, 2, 4 or 8 bars); where the same spot one repeat before and one
 * after agree with each other but not with this one, this one is most likely a detection mistake: use theirs.
 */
export function fixByRepeats(events: V2Event[], bpm: number, origin: number): V2Event[] {
  const step = 60 / bpm / 4;
  const key = (e?: V2Event) => (e ? e.notes.map((n) => `${n.f}@${n.s}`).sort().join('+') + (e.pm ? 'p' : '') : '');
  const slots = new Map<number, V2Event>();
  for (const e of events) slots.set(Math.round((e.start - origin) / step), e);
  const last = Math.max(0, ...slots.keys());
  let best = { P: 0, agree: 0 };
  for (const P of [16, 32, 64, 128]) {
    let same = 0, n = 0;
    for (let k = 0; k + P <= last; k++) {
      const a = key(slots.get(k)), b = key(slots.get(k + P));
      if (!a && !b) continue;
      n++; if (a === b) same++;
    }
    const agree = n > 20 ? same / n : 0;
    if (agree > best.agree + 0.02) best = { P, agree };
  }
  if (!best.P || best.agree < 0.35) return events;
  const P = best.P;
  const out = new Map(slots);
  const W = (globalThis as any).__repW ?? 2; // look this many repeats each way
  const need = (globalThis as any).__repNeed ?? 3;
  for (let k = 0; k <= last; k++) {
    const votes = new Map<string, { n: number; ev?: V2Event }>();
    let copies = 0;
    for (let j = -W; j <= W; j++) {
      if (j === 0) continue;
      const q = k + j * P;
      if (q < 0 || q > last) continue;
      copies++;
      const e = slots.get(q), kk = key(e);
      const v = votes.get(kk) ?? { n: 0, ev: e };
      v.n++; votes.set(kk, v);
    }
    if (copies < need) continue;
    let top: [string, { n: number; ev?: V2Event }] | null = null;
    for (const v of votes) if (!top || v[1].n > top[1].n) top = v;
    const cur = slots.get(k);
    if (!top || top[1].n < need || top[0] === key(cur)) continue;
    if (!top[1].ev) out.delete(k);
    else out.set(k, { ...top[1].ev, start: origin + k * step, end: origin + (k + 1) * step });
  }
  const ks = [...out.keys()].sort((a, b) => a - b);
  return ks.map((k, i) => ({ ...out.get(k)!, start: out.get(k)!.start, end: i + 1 < ks.length ? out.get(ks[i + 1])!.start : out.get(k)!.start + step }));
}
