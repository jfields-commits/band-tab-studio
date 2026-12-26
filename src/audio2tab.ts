import { asset } from './base';
import { h, toast } from './ui';
import type { BeatData, NoteData } from './model';
import type { TrackSnap } from './store';
import { transcribeRiff3, lowestRiffNote, suggestTuning } from './riff3';
import { buildGuitabSection, buildTuningPicker, creditLine } from './guitab/panel';

export interface Host {
  tempo: () => number;
  track: () => TrackSnap;
  insert: (bars: BeatData[][], asNew: boolean) => void;
  playPreview: () => void;
  setTuning?: (strings: number[]) => void;
  /** Guitab: apply the detected tempo to the song */
  setTempo?: (bpm: number) => void;
  /** Guitab: the time signature at the cursor bar */
  meter?: () => { num: number; den: number };
}

interface DetNote { start: number; dur: number; pitch: number; amp: number }

let modelPromise: Promise<any> | null = null;
async function loadBasicPitch() {
  const bp = await import('@spotify/basic-pitch');
  if (!modelPromise) modelPromise = Promise.resolve(new bp.BasicPitch(asset('/basic-pitch/model.json')));
  return { bp, model: await modelPromise };
}

async function decodeTo22k(file: Blob): Promise<{ mono: Float32Array; original: AudioBuffer }> {
  const ctx = new AudioContext();
  const buf = await ctx.decodeAudioData(await file.arrayBuffer());
  void ctx.close();
  const rate = 22050;
  const off = new OfflineAudioContext(1, Math.ceil(buf.duration * rate), rate);
  const src = off.createBufferSource();
  src.buffer = buf;
  src.connect(off.destination);
  src.start();
  const out = await off.startRendering();
  return { mono: out.getChannelData(0), original: buf };
}

/** Basic Pitch note activations per frame (88 notes, 256-sample hops at 22,050 Hz) */
async function detectFrames(mono: Float32Array, onProgress: (p: number) => void): Promise<{ frames: number[][]; onsets: number[][] }> {
  const { model } = await loadBasicPitch();
  const frames: number[][] = [], onsets: number[][] = [];
  await model.evaluateModel(mono, (f: number[][], o: number[][]) => { frames.push(...f); onsets.push(...o); }, onProgress);
  return { frames, onsets };
}

async function detect(mono: Float32Array, onProgress: (p: number) => void, sensitivity: number): Promise<DetNote[]> {
  const { bp, model } = await loadBasicPitch();
  const frames: number[][] = [], onsets: number[][] = [], contours: number[][] = [];
  await model.evaluateModel(mono, (f: number[][], o: number[][], c: number[][]) => { frames.push(...f); onsets.push(...o); contours.push(...c); }, onProgress);
  const onsetT = 0.6 - sensitivity * 0.35; // 0.25..0.6
  const frameT = 0.4 - sensitivity * 0.2;
  const notes = bp.noteFramesToTime(bp.addPitchBendsToNoteEvents(contours, bp.outputToNotesPoly(frames, onsets, onsetT, frameT, 5, true, null, null, true)));
  return notes.map((n: any) => ({ start: n.startTimeSeconds, dur: n.durationSeconds, pitch: n.pitchMidi, amp: n.amplitude }));
}

// ---------------- Riff mode: onset + pitch detection made for guitar riffs ----------------
const SR = 22050;
const HOP = 256;

function stft(x: Float32Array, n: number, hop: number) {
  const win = new Float32Array(n).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  const frames: Float32Array[] = [];
  const re = new Float32Array(n), im = new Float32Array(n);
  for (let start = 0; start + n <= x.length; start += hop) {
    for (let i = 0; i < n; i++) { re[i] = x[start + i] * win[i]; im[i] = 0; }
    fft(re, im);
    const mag = new Float32Array(n / 2);
    for (let k = 0; k < n / 2; k++) mag[k] = Math.hypot(re[k], im[k]);
    frames.push(mag);
  }
  return frames;
}
function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k], ai = im[i + k];
        const br = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const bi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ar + br; im[i + k] = ai + bi;
        re[i + k + len / 2] = ar - br; im[i + k + len / 2] = ai - bi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

/** Onset strength (spectral flux) and picked onset times in seconds */
function onsetDetect(x: Float32Array, sensitivity: number) {
  const frames = stft(x, 1024, HOP);
  const env = new Float32Array(frames.length);
  const lo = Math.floor((50 / SR) * 1024);
  for (let t = 1; t < frames.length; t++) {
    let f = 0;
    const a = frames[t], b = frames[t - 1];
    for (let k = lo; k < a.length; k++) {
      const d = Math.log1p(a[k] * 10) - Math.log1p(b[k] * 10);
      if (d > 0) f += d;
    }
    env[t] = f;
  }
  const max = Math.max(...env) || 1;
  for (let i = 0; i < env.length; i++) env[i] /= max;
  // adaptive threshold
  const out: number[] = [];
  const delta = 0.14 - sensitivity * 0.1; // 0.04..0.14
  const minGap = Math.round(0.055 * SR / HOP);
  let last = -minGap;
  for (let t = 2; t < env.length - 2; t++) {
    let sum = 0, cnt = 0;
    for (let k = Math.max(0, t - 10); k <= Math.min(env.length - 1, t + 4); k++) { sum += env[k]; cnt++; }
    const thr = sum / cnt + delta;
    if (env[t] > thr && env[t] >= env[t - 1] && env[t] >= env[t + 1] && t - last >= minGap) {
      out.push((t * HOP) / SR);
      last = t;
    }
  }
  return { onsets: out, env };
}

/** YIN pitch for one window; returns [f0, confidence] */
function yin(x: Float32Array, start: number, w: number, minF: number, maxF: number): [number, number] {
  const tauMin = Math.floor(SR / maxF), tauMax = Math.min(Math.ceil(SR / minF), w - 1);
  const d = new Float32Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau++) {
    let s = 0;
    for (let i = 0; i < w - tauMax; i++) { const v = x[start + i] - x[start + i + tau]; s += v * v; }
    d[tau] = s;
  }
  // cumulative mean normalized difference
  let run = 0;
  const cm = new Float32Array(tauMax + 1);
  cm[0] = 1;
  for (let tau = 1; tau <= tauMax; tau++) { run += d[tau]; cm[tau] = run ? (d[tau] * tau) / run : 1; }
  let best = -1;
  for (let tau = tauMin; tau <= tauMax; tau++) {
    if (cm[tau] < 0.2) { while (tau + 1 <= tauMax && cm[tau + 1] < cm[tau]) tau++; best = tau; break; }
  }
  if (best < 0) {
    let m = Infinity;
    for (let tau = tauMin; tau <= tauMax; tau++) if (cm[tau] < m) { m = cm[tau]; best = tau; }
    if (m > 0.45) return [0, 0];
  }
  // parabolic interpolation
  const a = cm[best - 1] ?? cm[best], b = cm[best], c = cm[best + 1] ?? cm[best];
  const shift = (a - c) / (2 * (a - 2 * b + c) || 1);
  return [SR / (best + (Number.isFinite(shift) ? shift : 0)), 1 - b];
}

function bandMag(x: Float32Array, start: number, n: number, freq: number) {
  // Goertzel magnitude at a frequency, averaged over a small band
  let total = 0;
  for (const f of [freq * 0.985, freq, freq * 1.015]) {
    const k = (2 * Math.PI * f) / SR;
    const c = 2 * Math.cos(k);
    let s1 = 0, s2 = 0;
    for (let i = 0; i < n; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
      const s0 = x[start + i] * w + c * s1 - s2; s2 = s1; s1 = s0;
    }
    total += Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2));
  }
  return total / 3;
}

const m2f = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
function spectrum(x: Float32Array, start: number, len: number, n: number) {
  const re = new Float32Array(n), im = new Float32Array(n);
  for (let i = 0; i < len && start + i < x.length; i++) re[i] = x[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / len));
  fft(re, im);
  const mag = new Float32Array(n / 2);
  for (let k = 0; k < n / 2; k++) mag[k] = Math.hypot(re[k], im[k]);
  return mag;
}
function peakAt(mag: Float32Array, f: number, n: number) {
  const bin = (f * n) / SR;
  if (bin >= mag.length - 2) return 0;
  const w = Math.max(1, Math.round(bin * 0.012));
  let m = 0;
  for (let k = Math.max(1, Math.floor(bin) - w); k <= Math.ceil(bin) + w && k < mag.length; k++) if (mag[k] > m) m = mag[k];
  return m;
}

export interface RiffOpts { tuning: number[]; capo: number; sensitivity: number; powerChords: boolean }

/** Detect single notes / power chords in a guitar or bass riff */
export function detectRiff(x: Float32Array, o: RiffOpts): { notes: DetNote[]; env: Float32Array; onsets: number[] } {
  const { onsets, env } = onsetDetect(x, o.sensitivity);
  const lowest = Math.min(...o.tuning) + o.capo;
  const highest = Math.max(...o.tuning) + o.capo + 22;
  const minF = 440 * Math.pow(2, (lowest - 1 - 69) / 12);
  const maxF = 440 * Math.pow(2, (highest + 1 - 69) / 12);
  const W = Math.max(1024, Math.ceil((SR / minF) * 2.6));
  const notes: DetNote[] = [];
  // loudness per onset to drop tiny ones
  const rms = (s: number, n: number) => { let v = 0; for (let i = 0; i < n && s + i < x.length; i++) v += x[s + i] * x[s + i]; return Math.sqrt(v / n); };
  const levels = onsets.map((t) => rms(Math.floor((t + 0.01) * SR), Math.floor(0.06 * SR)));
  const loud = Math.max(...levels, 1e-9);
  onsets.forEach((t, i) => {
    if (levels[i] < loud * 0.08) return;
    const next = onsets[i + 1] ?? x.length / SR;
    const segEnd = Math.min(next, t + 0.4);
    // pitch from the harmonic pattern of the note (handles distortion and missing low end)
    const segStart = Math.floor((t + 0.018) * SR);
    const segLen = Math.min(Math.floor((segEnd - t - 0.02) * SR), 8192);
    if (segLen < 600) return;
    const spec = spectrum(x, segStart, segLen, 8192);
    const peak = (f: number) => peakAt(spec, f, 8192);
    const hs = (m: number) => { const f = m2f(m); let v = 0; for (let k = 1; k <= 8; k++) v += peak(f * k) / Math.pow(k, 0.3); return v; };
    const odd = (m: number) => { const f = m2f(m); return peak(f) + peak(3 * f) + peak(5 * f) + peak(7 * f); };
    const even = (m: number) => { const f = m2f(m); return peak(2 * f) + peak(4 * f) + peak(6 * f) + peak(8 * f); };
    let midi = lowest, bestV = -1;
    for (let m = lowest; m <= highest; m++) { const v = hs(m); if (v > bestV) { bestV = v; midi = m; } }
    if (bestV <= 0) return;
    // octave fixes: a real note has odd harmonics; the octave below a note does not
    for (let guard = 0; guard < 3 && midi + 12 <= highest && odd(midi) < 0.22 * even(midi); guard++) midi += 12;
    while (midi - 12 >= lowest && odd(midi - 12) >= 0.45 * even(midi - 12) && hs(midi - 12) >= 0.92 * hs(midi)) midi -= 12;
    let isPower = false;
    const st = segStart, n = segLen;
    // note length: until the level falls off or the next attack
    const peakLevel = levels[i];
    let end = t + 0.05;
    while (end < next - 0.01 && rms(Math.floor(end * SR), 256) > peakLevel * 0.22) end += 0.01;
    // power chord where the root's low end is weak: we may have locked onto the fifth
    if (o.powerChords && midi - 7 >= lowest) {
      const fr = m2f(midi - 7);
      const rootOnly = peak(fr * 2) + peak(fr * 4) + peak(fr * 5) + peak(fr * 7) + peak(fr * 8);
      const fifthOnly = peak(fr * 1.5) + peak(fr * 4.5) + peak(fr * 7.5) + 1e-9;
      if (rootOnly > fifthOnly * 0.55) {
        isPower = true;
        midi -= 7;
      }
    }
    const pitches = [midi];
    if (isPower) pitches.push(midi + 7);
    else if (o.powerChords && midi + 7 <= highest) {
      // the fifth adds partials at 1.5x, 4.5x and 7.5x the root that a single note never has
      const f0 = m2f(midi);
      const fifth = peak(f0 * 1.5) + peak(f0 * 4.5) + peak(f0 * 7.5);
      const root = peak(f0) + peak(f0 * 5) + peak(f0 * 7) + 0.5 * peak(f0 * 2);
      if (fifth > root * 0.4) pitches.push(midi + 7);
    }
    void st; void n;
    for (const p of pitches) notes.push({ start: t, dur: Math.max(0.05, end - t), pitch: p, amp: 1 });
  });
  return { notes, env, onsets };
}

// ---------------- Riff mode v2: chord-shape matching ----------------
interface Shape { notes: { s: number; f: number }[]; pitches: number[]; key: string; tpl: Float32Array; norm: number }
const T_N = 8192, T_LO = Math.floor((50 * T_N) / SR), T_HI = Math.floor((2600 * T_N) / SR);
let shapeCache: { key: string; shapes: Shape[] } | null = null;

function buildShapes(tuning: number[], capo: number): Shape[] {
  const key = tuning.join(',') + '|' + capo;
  if (shapeCache?.key === key) return shapeCache.shapes;
  const strings = tuning.length;
  // intervals above the root, played on the next strings up
  const kinds = [[0], [0, 7], [0, 7, 12], [0, 7, 14], [0, 12], [0, 5], [0, 7, 12, 19]];
  const seen = new Map<string, Shape>();
  const shapes: Shape[] = [];
  for (let s = strings; s >= 1; s--) {
    for (let f = 0; f <= 19; f++) {
      for (const iv of kinds) {
        if (s - (iv.length - 1) < 1) continue;
        const notes: { s: number; f: number }[] = [];
        let ok = true;
        iv.forEach((d, k) => {
          const str = s - k;
          const fret = f + d - (tuning[str - 1] - tuning[s - 1]);
          if (fret < 0 || fret > 22) ok = false;
          notes.push({ s: str, f: fret });
        });
        if (!ok) continue;
        const fr = notes.filter((n) => n.f > 0).map((n) => n.f);
        if (fr.length && Math.max(...fr) - Math.min(...fr) > 4) continue;
        const pitches = notes.map((n) => tuning[n.s - 1] + capo + n.f).sort((a, b) => a - b);
        const pk = pitches.join(',');
        const sh: Shape = { notes, pitches, key: pk, tpl: new Float32Array(0), norm: 0 };
        shapes.push(sh);
        if (!seen.has(pk)) seen.set(pk, sh);
      }
    }
  }
  // spectral template per distinct pitch set
  const tplFor = new Map<string, { tpl: Float32Array; norm: number }>();
  for (const [pk, sh] of seen) {
    const tpl = new Float32Array(T_HI - T_LO);
    for (const p of sh.pitches) {
      const f0 = 440 * Math.pow(2, (p - 69) / 12);
      for (let h = 1; h <= 14; h++) {
        const fh = f0 * h;
        if (fh > 2600) break;
        const c = (fh * T_N) / SR - T_LO;
        const w = Math.max(1.2, c * 0.008);
        const amp = 1 / Math.pow(h, 0.55);
        for (let k = Math.max(0, Math.floor(c - 3 * w)); k <= Math.min(tpl.length - 1, Math.ceil(c + 3 * w)); k++) tpl[k] += amp * Math.exp(-0.5 * ((k - c) / w) ** 2);
      }
    }
    let n = 0; for (const v of tpl) n += v * v;
    tplFor.set(pk, { tpl, norm: Math.sqrt(n) });
  }
  for (const sh of shapes) { const t = tplFor.get(sh.key)!; sh.tpl = t.tpl; sh.norm = t.norm; }
  shapeCache = { key, shapes };
  return shapes;
}

export interface V2Event { start: number; end: number; notes: { s: number; f: number }[]; pm: boolean; score: number }

export const RIFF_PARAMS = { win: 0.12, extraNotePenalty: 0.035, changePenalty: 0.03, posPenalty: 0.004, pmRatio: 0.78, minLevel: 0.06 };

/** Onsets + chord shapes for a riff; returns fixed fingerings */
export function detectRiffV2(x: Float32Array, o: RiffOpts): { events: V2Event[]; env: Float32Array; onsets: number[] } {
  const P = RIFF_PARAMS;
  const { onsets, env } = onsetDetect(x, o.sensitivity);
  const shapes = buildShapes(o.tuning, o.capo);
  const rms = (s: number, n: number) => { let v = 0, c = 0; for (let i = 0; i < n && s + i < x.length; i++) { if (s + i < 0) continue; v += x[s + i] * x[s + i]; c++; } return Math.sqrt(v / Math.max(1, c)); };
  const levels = onsets.map((t) => rms(Math.floor((t + 0.005) * SR), Math.floor(0.03 * SR)));
  const loud = Math.max(...levels, 1e-9);
  const keep = onsets.map((_, i) => levels[i] >= loud * P.minLevel);
  const ons = onsets.filter((_, i) => keep[i]);
  const lv = levels.filter((_, i) => keep[i]);
  // distinct pitch sets
  const groups = new Map<string, Shape[]>();
  for (const sh of shapes) { if (!groups.has(sh.key)) groups.set(sh.key, []); groups.get(sh.key)!.push(sh); }
  const reps = [...groups.values()].map((g) => g[0]);
  // emission scores: how well each pitch set explains each attack
  const E: Float32Array[] = [];
  for (let i = 0; i < ons.length; i++) {
    const t = ons[i];
    const st = Math.floor((t + 0.008) * SR);
    const len = Math.min(T_N, Math.floor(P.win * SR));
    const spec = spectrum(x, st, len, T_N);
    const obs = new Float32Array(T_HI - T_LO);
    let mx = 0; for (let k = T_LO; k < T_HI; k++) mx = Math.max(mx, spec[k]);
    let on = 0;
    for (let k = 0; k < obs.length; k++) { const v = Math.log1p((spec[k + T_LO] / (mx || 1)) * 60); obs[k] = v; on += v * v; }
    on = Math.sqrt(on) || 1;
    const row = new Float32Array(reps.length);
    for (let j = 0; j < reps.length; j++) {
      const sh = reps[j], tpl = sh.tpl;
      let dot = 0;
      for (let k = 0; k < tpl.length; k++) dot += tpl[k] * obs[k];
      row[j] = dot / (sh.norm * on) - P.extraNotePenalty * (sh.pitches.length - 1);
    }
    E.push(row);
  }
  // Viterbi: riffs repeat chords, so changing chord costs a little; big jumps cost more
  const lowOf = reps.map((r) => r.pitches[0]);
  const n = ons.length, m = reps.length;
  const back: Int16Array[] = [];
  let prevScore = E[0] ? Float32Array.from(E[0]) : new Float32Array(0);
  for (let i = 1; i < n; i++) {
    // best previous state overall, to make the transition step O(m) per state with a cheap jump term
    let bestPrev = 0; for (let j = 1; j < m; j++) if (prevScore[j] > prevScore[bestPrev]) bestPrev = j;
    const cur = new Float32Array(m);
    const bp = new Int16Array(m);
    for (let j = 0; j < m; j++) {
      const stay = prevScore[j];
      const jump = prevScore[bestPrev] - P.changePenalty - P.posPenalty * Math.abs(lowOf[j] - lowOf[bestPrev]);
      if (stay >= jump) { cur[j] = stay + E[i][j]; bp[j] = j; } else { cur[j] = jump + E[i][j]; bp[j] = bestPrev; }
    }
    back.push(bp);
    prevScore = cur;
  }
  const path = new Array<number>(n);
  if (n) {
    let j = 0; for (let k = 1; k < m; k++) if (prevScore[k] > prevScore[j]) j = k;
    for (let i = n - 1; i >= 0; i--) { path[i] = j; if (i > 0) j = back[i - 1][j]; }
  }
  // palm mute: chugs die away faster than open chords in the same riff
  const decay = ons.map((t, i) => rms(Math.floor((t + 0.055) * SR), Math.floor(0.025 * SR)) / (lv[i] || 1));
  const sortedDecay = [...decay].sort((a, b) => a - b);
  const hiDecay = sortedDecay[Math.floor(sortedDecay.length * 0.9)] ?? 1;
  const events: V2Event[] = [];
  let prev: { s: number; f: number }[] | null = null;
  for (let i = 0; i < n; i++) {
    const t = ons[i], next = ons[i + 1] ?? x.length / SR;
    const best = reps[path[i]];
    const options = groups.get(best.key)!;
    const pos = prev ? prev.filter((q) => q.f > 0).reduce((a, q, _, arr) => a + q.f / arr.length, 0) || 0 : 0;
    let pick = options[0], pickCost = Infinity;
    for (const op of options) {
      const same = prev && op.notes.length === prev.length && op.notes.every((q, k) => q.s === prev![k].s);
      const center = op.notes.filter((q) => q.f > 0).reduce((a, q, _, arr) => a + q.f / arr.length, 0);
      const cost = (same ? -3 : 0) + Math.abs(center - pos) * 0.4 - Math.max(...op.notes.map((q) => q.s)) * 0.6 + Math.max(...op.notes.map((q) => q.f)) * 0.05;
      if (cost < pickCost) { pickCost = cost; pick = op; }
    }
    prev = pick.notes;
    const pm = decay[i] < hiDecay * P.pmRatio;
    const peak = lv[i];
    let end = t + 0.04;
    while (end < next - 0.005 && rms(Math.floor(end * SR), 220) > peak * 0.1) end += 0.01;
    events.push({ start: t, end: Math.min(end, next), notes: pick.notes, pm, score: E[i][path[i]] });
  }
  return { events, env, onsets: ons };
}

/** Tempo by testing how well the attacks line up with a 16th-note grid */
export function estimateTempoGrid(onsets: number[], minBpm = 70, maxBpm = 200): { bpm: number; origin: number } {
  if (onsets.length < 4) return { bpm: 120, origin: onsets[0] ?? 0 };
  const fit = (bpm: number) => {
    const step = 60 / bpm / 4;
    let bestPh = 0, bestErr = Infinity;
    for (let k = 0; k < 32; k++) {
      const ph = (onsets[0] % step) + (k / 32 - 0.5) * step * 0.5;
      let err = 0;
      for (const t of onsets) { const r = (t - ph) / step; const d = r - Math.round(r); err += d * d; }
      if (err < bestErr) { bestErr = err; bestPh = ph; }
    }
    return { err: bestErr / onsets.length, ph: bestPh };
  };
  let best = 120, bestScore = Infinity, bestPh = 0;
  for (let bpm = minBpm; bpm <= maxBpm; bpm += 0.25) {
    const f = fit(bpm);
    // slightly prefer common tempos so half/double ambiguity resolves sensibly
    const prior = 1 + 0.15 * Math.pow(Math.log2(bpm / 130), 2);
    const sc = f.err * prior;
    if (sc < bestScore) { bestScore = sc; best = bpm; bestPh = f.ph; }
  }
  // half/double tempo fit almost equally; pick the one nearer a typical rock tempo (~125)
  for (const alt of [best * 2, best / 2]) {
    if (alt < minBpm || alt > 220) continue;
    const fa = fit(alt), fb = fit(best);
    if (fa.err < fb.err * 1.35 && Math.abs(Math.log2(alt / 125)) < Math.abs(Math.log2(best / 125))) best = alt;
  }
  const rounded = Math.abs(best - Math.round(best)) < 0.6 ? Math.round(best) : best;
  const f = fit(rounded);
  const step = 60 / rounded / 4;
  const origin = f.ph + Math.round((onsets[0] - f.ph) / step) * step;
  void bestPh;
  return { bpm: rounded, origin };
}

/** Turn fixed-fingering events into bars on a 16th grid */
/**
 * Write a riff the way a tab site would: chugs as 16ths or 8ths that never cross a beat, a ringing chord on
 * the beat as a quarter, and rests (not long tied notes) filling the gaps. Steps are 16ths.
 */
function writeRiffBars(list: { s: number; e: number; ev: V2Event }[], barSteps: number, maxBars: number, pm: boolean): BeatData[][] {
  const lastStep = list[list.length - 1].s + 1;
  const totalBars = Math.min(maxBars, Math.ceil(lastStep / barSteps));
  const bars: BeatData[][] = Array.from({ length: totalBars }, () => []);
  const D = { 1: 16, 2: 8, 4: 4, 8: 2, 16: 1 } as Record<number, number>;
  const push = (pos: number, len: number, ev: V2Event | null) => {
    const bi = Math.floor(pos / barSteps);
    if (bi >= totalBars) return;
    if (ev) bars[bi].push({ d: D[len], notes: ev.notes.map((n) => ({ ...n, ...(pm && ev.pm ? { pm: true } : {}) })) });
    else bars[bi].push({ d: D[len], rest: true, notes: [] });
  };
  // rests from a to b, in beat-aligned pieces (16th to the next 8th, 8th to the beat, then whole beats)
  const rests = (a: number, b: number) => {
    let p = a;
    while (p < b) {
      const inBar = p % barSteps, toBarEnd = barSteps - inBar;
      let len = 1;
      if (inBar % 4 === 0 && b - p >= 4) len = inBar % 8 === 0 && b - p >= 8 && toBarEnd >= 8 ? 8 : 4;
      else if (inBar % 2 === 0 && b - p >= 2) len = 2;
      len = Math.min(len, toBarEnd);
      push(p, len, null);
      p += len;
    }
  };
  let t = 0;
  for (let i = 0; i < list.length; i++) {
    const { s, ev } = list[i];
    if (Math.floor(s / barSteps) >= totalBars) break;
    if (s > t) rests(t, s);
    const next = i + 1 < list.length ? list[i + 1].s : Math.min(totalBars * barSteps, s + 4);
    const gap = next - s, inBeat = s % 4;
    let len: number;
    if (!ev.pm && inBeat === 0 && gap >= 4) len = 4; // ringing chord on the beat
    else if (inBeat % 2 === 0 && gap >= 2) len = 2;
    else len = 1;
    len = Math.min(len, barSteps - (s % barSteps));
    push(s, len, ev);
    t = s + len;
  }
  if (t < totalBars * barSteps) rests(t, totalBars * barSteps);
  return bars;
}

export function barsFromEvents(events: V2Event[], o: { bpm: number; origin: number; num: number; den: number; grid: number; maxBars: number; pm: boolean; style?: 'riff' }): BeatData[][] {
  if (!events.length) return [];
  const step = (60 / o.bpm) * (4 / o.grid);
  const barSteps = (o.num * o.grid) / o.den;
  const placed: { s: number; e: number; ev: V2Event }[] = [];
  for (const ev of events) {
    const s = Math.round((ev.start - o.origin) / step);
    if (s < 0 || (placed.length && placed[placed.length - 1].s === s)) continue;
    placed.push({ s, e: Math.max(s + 1, Math.round((ev.end - o.origin) / step)), ev });
  }
  const maxSteps = barSteps * o.maxBars;
  const list = placed.filter((p) => p.s < maxSteps);
  for (let i = 0; i < list.length; i++) {
    const nextS = list[i + 1]?.s ?? Infinity;
    // short gaps (under a 16th) just mean the note was muted early: let it ring to the next note
    if (nextS - list[i].e <= 1) list[i].e = nextS;
    list[i].e = Math.min(list[i].e, nextS);
  }
  if (o.grid === 16 && o.style === 'riff') return writeRiffBars(list, barSteps, o.maxBars, o.pm);
  const totalBars = Math.min(o.maxBars, Math.ceil(Math.min(maxSteps, list[list.length - 1].e) / barSteps));
  const bars: BeatData[][] = Array.from({ length: totalBars }, () => []);
  const segs: { s: number; len: number; ev: V2Event | null }[] = [];
  let t = 0;
  for (const p of list) {
    if (p.s > t) segs.push({ s: t, len: p.s - t, ev: null });
    segs.push({ s: p.s, len: Math.min(p.e, totalBars * barSteps) - p.s, ev: p.ev });
    t = p.e;
  }
  if (t < totalBars * barSteps) segs.push({ s: t, len: totalBars * barSteps - t, ev: null });
  for (const seg of segs) {
    let pos = seg.s, left = seg.len, first = true;
    while (left > 0) {
      const bi = Math.floor(pos / barSteps);
      if (bi >= totalBars) break;
      const inBar = Math.min(left, (bi + 1) * barSteps - pos);
      for (const part of splitSteps(inBar, o.grid)) {
        if (seg.ev) bars[bi].push({ d: part.d, dots: part.dots, notes: seg.ev.notes.map((n) => ({ ...n, ...(first ? {} : { tie: true }), ...(o.pm && seg.ev!.pm ? { pm: true } : {}) })) });
        else bars[bi].push({ d: part.d, dots: part.dots, rest: true, notes: [] });
        first = false;
      }
      pos += inBar; left -= inBar;
    }
  }
  return bars;
}

/** Tempo + beat position from the onset strength envelope */
export function estimateTempo(env: Float32Array, onsets: number[]): { bpm: number; origin: number } {
  const fps = SR / HOP;
  let best = 120, bestScore = -Infinity;
  for (let bpm = 60; bpm <= 200; bpm += 0.5) {
    const lag = (60 / bpm) * fps;
    let s = 0, cnt = 0;
    for (let t = 0; t + lag * 2 < env.length; t++) {
      const a = env[t];
      if (a < 0.05) continue;
      const l1 = Math.round(t + lag), l2 = Math.round(t + lag / 2), l4 = Math.round(t + lag / 4);
      s += a * (env[l1] + 0.5 * env[l2] + 0.25 * env[l4]);
      cnt++;
    }
    const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 125) / 0.7, 2));
    const score = (cnt ? s / Math.sqrt(cnt) : 0) * prior;
    if (score > bestScore) { bestScore = score; best = bpm; }
  }
  // refine with onsets: grid of 16ths should line up with the attacks
  const fit = (bpm: number) => {
    const step = 60 / bpm / 4;
    let bestPh = 0, bestErr = Infinity;
    for (let ph = 0; ph < step; ph += step / 24) {
      let err = 0;
      for (const t of onsets) { const r = ((t - ph) / step) % 1; const d = Math.min(r, 1 - r); err += d * d; }
      if (err < bestErr) { bestErr = err; bestPh = ph; }
    }
    return { err: bestErr / Math.max(1, onsets.length), ph: bestPh };
  };
  let bpm = best, f = fit(best);
  for (let b = best - 3; b <= best + 3; b += 0.25) { const g = fit(b); if (g.err < f.err - 1e-6) { f = g; bpm = b; } }
  bpm = Math.round(bpm);
  f = fit(bpm);
  // the first strong attack is usually beat 1
  const step = 60 / bpm / 4;
  const first = onsets[0] ?? 0;
  const origin = f.ph + Math.round((first - f.ph) / step) * step;
  return { bpm, origin };
}

/** Pick playable string/fret positions, keeping the hand near one spot (Viterbi over the riff) */
function fretMap(pitches: number[][], tuning: number[], capo: number): NoteData[][] {
  const place = (chord: number[], anchor: number): NoteData[] | null => {
    const used = new Set<number>();
    const notes: NoteData[] = [];
    for (const p of [...chord].sort((a, b) => a - b)) {
      let best: NoteData | null = null, bestCost = Infinity;
      tuning.forEach((open, i) => {
        const s = i + 1;
        if (used.has(s)) return;
        const f = p - open - capo;
        if (f < 0 || f > 24) return;
        const cost = f === 0 ? 0.5 : Math.abs(f - anchor);
        if (cost < bestCost) { bestCost = cost; best = { s, f }; }
      });
      if (!best) return null;
      used.add((best as NoteData).s);
      notes.push(best);
    }
    return notes;
  };
  const center = (ns: NoteData[]) => { const fr = ns.filter((n) => n.f > 0).map((n) => n.f); return fr.length ? fr.reduce((a, b) => a + b, 0) / fr.length : null; };
  // candidates per event
  const cands = pitches.map((chord) => {
    const out: NoteData[][] = [];
    const seen = new Set<string>();
    if (chord.length === 1) {
      tuning.forEach((open, i) => { const f = chord[0] - open - capo; if (f >= 0 && f <= 24) out.push([{ s: i + 1, f }]); });
    } else {
      for (const a of [0, 2, 3, 5, 7, 9, 10, 12, 14]) {
        const c = place(chord, a);
        if (c) { const k = JSON.stringify(c); if (!seen.has(k)) { seen.add(k); out.push(c); } }
      }
    }
    return out.length ? out : [[]];
  });
  const own = (c: NoteData[]) => c.reduce((t, n) => t + (n.f > 12 ? (n.f - 12) * 0.6 : 0) + n.f * 0.04, 0);
  // dp[i][j] = [cost, prevIndex, handPosition]
  const dp: [number, number, number][][] = [];
  cands.forEach((list, i) => {
    dp.push(list.map((c) => {
      const cc = center(c);
      if (i === 0) return [own(c) + (cc === null ? 0 : Math.abs(cc - 3) * 0.3), -1, cc ?? 3];
      let best: [number, number, number] = [Infinity, 0, 3];
      dp[i - 1].forEach(([pc, , pos], k) => {
        const move = cc === null ? 0 : Math.abs(cc - pos);
        const cost = pc + own(c) + move + (move > 4 ? (move - 4) * 0.8 : 0);
        if (cost < best[0]) best = [cost, k, cc === null ? pos : cc];
      });
      return best;
    }));
  });
  const out: NoteData[][] = new Array(cands.length);
  let j = dp[dp.length - 1].reduce((bi, v, k, arr) => (v[0] < arr[bi][0] ? k : bi), 0);
  for (let i = cands.length - 1; i >= 0; i--) { out[i] = cands[i][j]; j = dp[i][j][1]; }
  return out;
}

/** Break a length in grid steps into note values (with dots), for one bar */
function splitSteps(steps: number, grid: number): { d: number; dots?: number }[] {
  const opts: { d: number; dots?: number; len: number }[] = [];
  for (const d of [1, 2, 4, 8, 16, 32]) {
    const len = grid / d;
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

export function buildBars(notes: DetNote[], opts: { bpm: number; grid: number; num: number; den: number; mono: boolean; tuning: number[]; capo: number; maxBars: number; origin?: number }): BeatData[][] {
  if (!notes.length) return [];
  const maxAmp = Math.max(...notes.map((n) => n.amp));
  notes = notes.filter((n) => n.amp >= maxAmp * 0.25);
  const step = (60 / opts.bpm) * (4 / opts.grid);
  const t0 = opts.origin ?? Math.min(...notes.map((n) => n.start));
  // group notes by quantized start
  const byStep = new Map<number, DetNote[]>();
  for (const n of notes) {
    const s = Math.round((n.start - t0) / step);
    if (s < 0) continue;
    if (!byStep.has(s)) byStep.set(s, []);
    byStep.get(s)!.push(n);
  }
  let starts = [...byStep.keys()].sort((a, b) => a - b);
  const barSteps = (opts.num * opts.grid) / opts.den;
  const maxSteps = barSteps * opts.maxBars;
  starts = starts.filter((s) => s < maxSteps);
  let events = starts.map((s, i) => {
    let group = byStep.get(s)!;
    if (opts.mono) {
      // the fundamental is usually the lowest strong pitch; overtones sit above it
      const loud = Math.max(...group.map((n) => n.amp));
      group = [group.filter((n) => n.amp >= loud * 0.3).reduce((a, b) => (b.pitch < a.pitch ? b : a))];
    }
    const next = starts[i + 1] ?? Infinity;
    const longest = Math.max(...group.map((n) => Math.max(1, Math.round(n.dur / step))));
    const end = Math.min(next, s + longest);
    return { s, end, pitches: [...new Set(group.map((n) => n.pitch))] };
  });
  if (opts.mono && events.length > 3) {
    // drop stray overtones that sit far above where the riff is played
    const ps = events.map((e) => e.pitches[0]).sort((a, b) => a - b);
    const med = ps[Math.floor(ps.length / 2)];
    for (let i = events.length - 1; i >= 0; i--) if (events[i].pitches[0] > med + 15) events.splice(i, 1);
  }
  const frets = fretMap(events.map((e) => e.pitches), opts.tuning, opts.capo);
  const lastEnd = Math.max(...events.map((e) => e.end));
  const totalBars = Math.min(opts.maxBars, Math.ceil(lastEnd / barSteps));
  // timeline of segments: {start, len, notes|null}
  const segs: { s: number; len: number; notes: NoteData[] | null }[] = [];
  let t = 0;
  events.forEach((e, i) => {
    if (e.s > t) segs.push({ s: t, len: e.s - t, notes: null });
    segs.push({ s: e.s, len: e.end - e.s, notes: frets[i] });
    t = e.end;
  });
  if (t < totalBars * barSteps) segs.push({ s: t, len: totalBars * barSteps - t, notes: null });

  const bars: BeatData[][] = Array.from({ length: totalBars }, () => []);
  for (const seg of segs) {
    let pos = seg.s, left = seg.len, first = true;
    while (left > 0) {
      const bi = Math.floor(pos / barSteps);
      if (bi >= totalBars) break;
      const inBar = Math.min(left, (bi + 1) * barSteps - pos);
      for (const part of splitSteps(inBar, opts.grid)) {
        const notesHere = seg.notes?.length ? seg.notes.map((n) => ({ ...n, ...(first ? {} : { tie: true }) })) : null;
        bars[bi].push(notesHere ? { d: part.d, dots: part.dots, notes: notesHere } : { d: part.d, dots: part.dots, rest: true, notes: [] });
        first = false;
      }
      pos += inBar; left -= inBar;
    }
  }
  return bars;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function noteName(m: number) { return NOTE_NAMES[((m % 12) + 12) % 12]; }

export function asciiTab(bars: BeatData[][], strings: number, perLine = 4): string {
  const systems: string[] = [];
  for (let start = 0; start < bars.length; start += perLine) {
    const lines = Array.from({ length: strings }, () => '|');
    let pm = ' ';
    let anyPm = false;
    for (const bar of bars.slice(start, start + perLine)) {
      for (const b of bar) {
        const w = Math.max(2, ...b.notes.map((n) => String(n.f).length + (n.tie ? 2 : 0))) + 1;
        const muted = b.notes.some((n) => n.pm);
        anyPm ||= muted;
        pm += (muted ? 'x' : '').padEnd(w, ' ');
        for (let s = 1; s <= strings; s++) {
          const n = b.notes.find((x) => x.s === s);
          const txt = n ? (n.tie ? `(${n.f})` : String(n.f)) : '';
          lines[s - 1] += txt.padEnd(w, '-').replace(/ /g, '-');
        }
      }
      pm += ' ';
      for (let s = 0; s < strings; s++) lines[s] += '|';
    }
    systems.push(`Bars ${start + 1}-${Math.min(bars.length, start + perLine)}` + (anyPm ? `  (x = palm mute)\n${pm.trimEnd()}` : '') + '\n' + lines.join('\n'));
  }
  return systems.join('\n\n');
}

let previewCtx: AudioContext | null = null;
function stopNotes() { if (previewCtx) { void previewCtx.close(); previewCtx = null; } }
function playNotes(notes: DetNote[], onEnd: () => void) {
  stopNotes();
  const ctx = new AudioContext();
  previewCtx = ctx;
  const t0 = Math.min(...notes.map((n) => n.start));
  for (const n of notes) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = 440 * Math.pow(2, (n.pitch - 69) / 12);
    const st = ctx.currentTime + 0.05 + (n.start - t0);
    g.gain.setValueAtTime(0, st);
    g.gain.linearRampToValueAtTime(0.25, st + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, st + Math.max(0.15, n.dur));
    o.connect(g); g.connect(ctx.destination);
    o.start(st); o.stop(st + n.dur + 0.1);
  }
  setTimeout(() => { if (previewCtx === ctx) { stopNotes(); onEnd(); } }, (Math.max(...notes.map((n) => n.start + n.dur)) - t0 + 1) * 1000);
}

/**
 * Legacy (Basic Pitch + riff logic) without the panel, for the dev evaluation page.
 * Returns the fingered events in seconds from the start of the file.
 */
export async function legacyTranscribe(file: Blob, tuning: number[], capo: number, opts: { fixedBpm?: number } = {}): Promise<{ events: { start: number; end: number; notes: { s: number; f: number }[] }[]; bpm: number; origin: number }> {
  const { mono } = await decodeTo22k(file);
  const { frames, onsets } = await detectFrames(mono, () => {});
  const r = transcribeRiff3(mono, frames, tuning, capo, { fixedBpm: opts.fixedBpm, onsets });
  return { events: r.events.map((e) => ({ start: e.start, end: e.end, notes: e.notes.map((n) => ({ s: n.s, f: n.f })) })), bpm: r.bpm, origin: r.origin };
}

export function buildAudioPanel(host: Host): HTMLElement {
  let file: Blob | null = null;
  let detected: DetNote[] = [];
  let origin: number | undefined;
  let lastMono: Float32Array | null = null;
  let bars: BeatData[][] = [];
  let riffEvents: V2Event[] | null = null;
  let riffFrames: number[][] | null = null;
  let riffOnsets: number[][] | null = null;
  let riffGridBpm = 0; // precise tempo the notes are placed with (the box shows it rounded)
  const audio = h('audio', { controls: true, class: 'hidden' });
  // shared by both engines: the tuning of the recording (Legacy uses it in place of the track's tuning)
  const picker = buildTuningPicker(host);
  const legacyTr = (): TrackSnap => {
    const tr = host.track();
    return tr.kind === 'guitar' ? { ...tr, tuning: picker.get() } : tr;
  };
  const fileInput = h('input', { type: 'file', accept: 'audio/*,.wav,.mp3,.m4a,.ogg' });
  const status = h('div', { class: 'hint' });
  const bar = h('div', { class: 'progress hidden' }, h('div'));
  const bpm = h('input', { type: 'number', min: '30', max: '300', value: String(host.tempo()) });
  const grid = h('select', null, h('option', { value: '8' }, '8th notes'), h('option', { value: '16', selected: true }, '16th notes'));
  const mono = h('input', { type: 'checkbox', checked: true });
  const mode = h('select', null,
    h('option', { value: 'riff', selected: true }, 'Riff: chugs, power chords & accents (AI-assisted)'),
    h('option', { value: 'ai' }, 'AI: chords & clean parts'));
  const autoTempo = h('input', { type: 'checkbox', checked: true });
  const power = h('input', { type: 'checkbox', checked: true });
  const autoTune = h('input', { type: 'checkbox', checked: true });
  const tempoInfo = h('span', { class: 'hint' });
  const sens = h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: '0.5' });
  const maxBars = h('input', { type: 'number', min: '1', max: '200', value: '8' });
  const previewBox = h('pre', { class: 'tab-preview hidden' });
  const actions = h('div', { class: 'btn-col hidden' });

  let taps: number[] = [];
  const tap = h('button', { onclick: () => {
    const now = performance.now();
    taps = taps.filter((t) => now - t < 3000);
    taps.push(now);
    if (taps.length >= 3) {
      const gaps = taps.slice(1).map((t, i) => t - taps[i]);
      bpm.value = String(Math.round(60000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length)));
      autoTempo.checked = false;
      rebuild();
    }
  } }, 'Tap tempo');

  const setFile = (f: Blob, name: string) => {
    file = f;
    audio.src = URL.createObjectURL(f);
    audio.classList.remove('hidden');
    status.textContent = `Loaded ${name}`;
    detected = []; bars = []; riffEvents = null; riffFrames = null; riffOnsets = null;
    previewBox.classList.add('hidden'); actions.classList.add('hidden');
    guitab.reset();
  };
  fileInput.addEventListener('change', () => { const f = fileInput.files?.[0]; if (f) setFile(f, f.name); });

  let rec: MediaRecorder | null = null;
  const recBtn = h('button', null, '● Record from mic');
  recBtn.addEventListener('click', async () => {
    if (rec) { rec.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const chunks: Blob[] = [];
      rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        rec = null; recBtn.textContent = '● Record from mic'; recBtn.classList.remove('danger');
        setFile(new Blob(chunks, { type: chunks[0]?.type || 'audio/webm' }), 'recording');
      };
      rec.start();
      recBtn.textContent = '■ Stop recording'; recBtn.classList.add('danger');
    } catch { toast('Could not use the microphone'); }
  });

  const rebuild = () => {
    if (!detected.length) return;
    const tr = legacyTr();
    if (tr.kind === 'drums') { status.textContent = 'Pick a guitar or bass track first. Audio to tab is for pitched instruments.'; return; }
    const riff = mode.value === 'riff';
    if (riff && riffEvents) {
      const events = power.checked ? riffEvents : riffEvents.map((e) => ({ ...e, notes: e.notes.slice(0, 1) }));
      bars = barsFromEvents(events, { bpm: riffGridBpm || +bpm.value || 120, origin: origin ?? 0, num: 4, den: 4, grid: +grid.value, maxBars: +maxBars.value || 8, pm: true, style: 'riff' });
      previewBox.textContent = bars.length ? asciiTab(bars, tr.tuning.length) : 'No notes found.';
      previewBox.classList.remove('hidden');
      actions.classList.toggle('hidden', !bars.length);
      status.textContent = `Found ${riffEvents.length} pick attacks → ${bars.length} bar${bars.length === 1 ? '' : 's'} for "${tr.name}". Palm mutes and accents are marked; check any odd notes.`;
      return;
    }
    bars = buildBars(detected, { bpm: +bpm.value || 120, grid: +grid.value, num: 4, den: 4, mono: riff ? false : mono.checked, tuning: tr.tuning, capo: tr.capo, maxBars: +maxBars.value || 8, origin });
    previewBox.textContent = bars.length ? asciiTab(bars, tr.tuning.length) : 'No notes found.';
    previewBox.classList.remove('hidden');
    actions.classList.toggle('hidden', !bars.length);
    status.textContent = `Found ${detected.length} notes → ${bars.length} bar${bars.length === 1 ? '' : 's'} for "${tr.name}" (${tr.tuning.length} strings).`;
  };
  const runRiff3 = (fixedBpm?: number) => {
    if (!lastMono || !riffFrames) return;
    const tr = legacyTr();
    const r = transcribeRiff3(lastMono, riffFrames, tr.tuning, tr.capo, { fixedBpm, onsets: riffOnsets ?? undefined });
    riffEvents = r.events; origin = r.origin; riffGridBpm = r.bpm; bpm.value = String(Math.round(r.bpm));
    detected = r.events.flatMap((e) => e.notes.map((n) => ({ start: e.start, dur: Math.max(0.05, e.end - e.start), pitch: tr.tuning[n.s - 1] + tr.capo + n.f, amp: 0.8 })));
    const barSec = (60 / r.bpm) * 4;
    const last = r.events.length ? r.events[r.events.length - 1].end - r.origin : 0;
    maxBars.value = String(Math.min(200, Math.max(1, Math.ceil(last / barSec))));
  };
  bpm.addEventListener('change', () => {
    autoTempo.checked = false;
    if (mode.value === 'riff' && riffFrames) { runRiff3(+bpm.value); rebuild(); return; }
    alignTo(+bpm.value); rebuild();
  });
  [grid, mono, maxBars, power].forEach((el) => el.addEventListener('change', rebuild));
  // keep beat 1 on the first attack when the tempo is set by hand
  let lastOnsets: number[] = [];
  const alignTo = (b: number) => {
    if (!lastOnsets.length || !b) return;
    origin = lastOnsets[0];
  };

  const run = h('button', { class: 'primary', onclick: async () => {
    if (!file) return toast('Choose an audio file or record a riff first');
    run.setAttribute('disabled', '');
    bar.classList.remove('hidden');
    const fill = bar.firstElementChild as HTMLElement;
    try {
      status.textContent = 'Decoding audio…';
      const { mono: pcm, original } = await decodeTo22k(file);
      if (original.duration > 90) toast('Long file: only the start will fit in the bars you picked');
      lastMono = pcm;
      const tr = legacyTr();
      if (tr.kind === 'drums') { status.textContent = 'Pick a guitar or bass track first. Audio to tab is for pitched instruments.'; return; }
      if (mode.value === 'riff') {
        status.textContent = 'Listening with the AI model… (first run downloads it, ~1 MB; about a minute per minute of audio)';
        const det = await detectFrames(pcm, (p) => { fill.style.width = Math.round(p * 90) + '%'; });
        riffFrames = det.frames; riffOnsets = det.onsets;
        status.textContent = 'Finding the tuning, pick attacks, tempo and chord shapes…';
        await new Promise((r) => setTimeout(r, 30));
        let tuneNote = '';
        const t0 = host.track();
        if (autoTune.checked && !picker.explicit() && t0.kind === 'guitar' && t0.tuning.length === 6 && host.setTuning) {
          const low = lowestRiffNote(pcm, riffFrames, autoTempo.checked ? undefined : +bpm.value, riffOnsets ?? undefined);
          const sug = low != null ? suggestTuning(low - t0.capo, t0.tuning) : null;
          if (sug) { host.setTuning(sug.strings); tuneNote = `The riff goes down to ${noteName(low!)}, so I switched "${t0.name}" to ${sug.name}. `; }
        }
        runRiff3(autoTempo.checked ? undefined : +bpm.value);
        tempoInfo.textContent = tuneNote + (autoTempo.checked ? `Detected ${bpm.value} BPM. If it's half or double, type the right tempo and it re-snaps.` : '');
        fill.style.width = '100%';
        if (location.hostname === 'localhost') console.log('RIFF3', JSON.stringify({ bpm: bpm.value, origin, events: riffEvents!.map((e) => [+e.start.toFixed(3), e.notes.map((n) => n.f + '@' + n.s).join('+'), e.pm ? 'pm' : '']) }));
        rebuild();
        return;
      }
      // onsets + tempo come from the riff detector
      status.textContent = 'Finding pick attacks and tempo…';
      fill.style.width = '20%';
      await new Promise((r) => setTimeout(r, 30));
      const riff = detectRiff(pcm, { tuning: tr.tuning, capo: tr.capo, sensitivity: +sens.value, powerChords: power.checked });
      lastOnsets = riff.onsets;
      if (autoTempo.checked && riff.onsets.length >= 3) {
        const est = estimateTempo(riff.env, riff.onsets);
        bpm.value = String(est.bpm);
        origin = est.origin;
        tempoInfo.textContent = `Detected about ${est.bpm} BPM. Change it if that's off (half or double is common).`;
      } else {
        origin = riff.onsets[0];
        tempoInfo.textContent = '';
      }
      if (mode.value === 'riff') {
        detected = riff.notes;
        fill.style.width = '100%';
      } else {
        status.textContent = 'Listening for notes with the AI model… (first run downloads it, ~1 MB)';
        detected = await detect(pcm, (p) => { fill.style.width = Math.round(20 + p * 80) + '%'; }, +sens.value);
      }
      if (location.hostname === 'localhost') console.log('DETECTED', JSON.stringify({ origin, bpm: bpm.value, onsets: lastOnsets.map((t) => +t.toFixed(3)), notes: detected.map((n) => [+n.start.toFixed(3), n.pitch]) }));
      rebuild();
    } catch (e) {
      console.error(e);
      status.textContent = 'Something went wrong reading that audio. Try a WAV or MP3.';
    } finally {
      run.removeAttribute('disabled');
      bar.classList.add('hidden');
    }
  } }, 'Transcribe');

  const hearBtn = h('button', null, '▶ Hear detected notes');
  hearBtn.addEventListener('click', () => {
    if (previewCtx) { stopNotes(); hearBtn.textContent = '▶ Hear detected notes'; return; }
    if (!detected.length) return;
    hearBtn.textContent = '■ Stop';
    playNotes(detected, () => { hearBtn.textContent = '▶ Hear detected notes'; });
  });
  actions.append(
    hearBtn,
    h('button', { class: 'primary', onclick: () => { picker.applyToTrack(); host.insert(bars, false); } }, 'Insert at cursor bar'),
    h('button', { onclick: () => { picker.applyToTrack(); host.insert(bars, true); } }, 'Insert as new bars after cursor'),
  );

  // engine switch: Guitab (default) or the Legacy Basic Pitch controls below
  const guitab = buildGuitabSection(host, { getFile: () => file, picker, ascii: asciiTab });
  const engine = h('select', null,
    h('option', { value: 'guitab' }, 'Guitab AI (recommended)'),
    h('option', { value: 'legacy' }, 'Legacy (Basic Pitch)'));
  const legacyBox = h('div', { class: 'audio-panel' });
  try { engine.value = localStorage.getItem('bts-a2t-engine') === 'legacy' ? 'legacy' : 'guitab'; } catch { /* no storage */ }
  const showEngine = () => {
    const g = engine.value === 'guitab';
    guitab.el.classList.toggle('hidden', !g);
    legacyBox.classList.toggle('hidden', g);
    if (g) guitab.refresh();
    try { localStorage.setItem('bts-a2t-engine', engine.value); } catch { /* ignore */ }
  };
  engine.addEventListener('change', showEngine);

  legacyBox.append(
    h('label', null, 'Detection', mode),
    h('label', { class: 'check' }, power, ' Power chords and accents (riff mode; off = single notes)'),
    h('label', { class: 'check' }, autoTempo, ' Detect tempo automatically'),
    h('label', { class: 'check' }, autoTune, ' Match the track’s tuning to the recording (only when you have not picked a tuning above)'),
    h('div', { class: 'grid2' },
      h('label', null, 'Tempo (BPM)', bpm), h('div', { class: 'tap' }, tap),
      h('label', null, 'Snap to', grid), h('label', null, 'Max bars', maxBars)),
    tempoInfo,
    h('label', { class: 'check' }, mono, ' Single notes only (AI mode)'),
    h('label', { class: 'knob' }, h('span', null, 'Sensitivity'), sens),
    run, bar, status, previewBox, actions,
    h('p', { class: 'hint' }, 'Notes snap to the tempo grid and go on playable strings for the selected tuning. Runs entirely in your browser.'),
    h('p', { class: 'hint' }, 'Legacy uses Spotify’s Basic Pitch (Apache 2.0).'),
  );
  showEngine();
  return h('div', { class: 'audio-panel' },
    h('p', { class: 'hint warn' }, 'Best results: record just the riff (no backing track), start right on beat 1, and pick the right tuning first. Check the result and fix any odd notes.'),
    h('label', null, 'Engine', engine),
    picker.el,
    h('label', null, 'Audio file (WAV, MP3…)', fileInput),
    recBtn,
    audio,
    guitab.el,
    legacyBox,
  );
}
