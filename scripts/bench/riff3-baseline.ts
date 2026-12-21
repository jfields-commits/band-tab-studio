// Frozen copy of src/riff3.ts as it was before the accuracy work (baseline for the benchmark; do not edit).
// Riff transcriber v3, tuned on a real Drop B chug riff checked against its Songsterr tab.
// 1. Pick attacks: spectral flux, read on a 16th-note grid once the tempo is known.
// 2. Tempo: best-fitting grid; doubled when lots of attacks land between its lines (chugs are 16ths).
// 3. Notes: the Basic Pitch model gives pitch strengths per frame; the root is picked from the
//    root + fifth + octave pattern of a power chord, smoothed across the riff so it doesn't flicker.
// 4. Shape: power chord on the two lowest strings; a strong 9th above adds the third note (accent).
//    Two-note chugs are palm-muted, three-note accents ring out.
import type { V2Event } from '../../src/audio2tab';

const SR = 22050;
const HOP = 256;
const FPS = SR / HOP;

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
export function lowestRiffNote(mono: Float32Array, frames: number[][], fixedBpm?: number): number | null {
  const flux = spectralFlux(mono);
  const { bpm, origin } = riffTempo(flux, fixedBpm);
  const { slots, hit } = gridAttacks(flux, bpm, origin);
  const lows: number[] = [];
  for (let i = 0; i < slots.length; i++) {
    if (!hit[i]) continue;
    const i0 = Math.floor((slots[i] + 0.05) * FPS);
    const seg = new Float32Array(88);
    for (let f = i0; f < Math.min(frames.length, i0 + 16); f++) for (let k = 0; k < 88; k++) seg[k] = Math.max(seg[k], frames[f][k]);
    for (let k = 0; k < 28 - 21; k++) seg[k] = 0;
    let mx = 0; for (const v of seg) mx = Math.max(mx, v);
    if (mx < 0.1) continue;
    // best power-chord root (root + fifth + octave), which ignores phantom sub-octave blips
    const a = (m: number) => (m <= 63 && m >= 21 ? seg[m - 21] / mx : 0);
    let best = 28, bestScore = -Infinity;
    for (let r = 28; r <= 63; r++) {
      const sc = Math.log(a(r) + 0.05) + 0.5 * Math.log(a(r + 7) + 0.05) + 0.3 * Math.log(a(r + 12) + 0.05);
      if (sc > bestScore) { bestScore = sc; best = r; }
    }
    lows.push(best);
  }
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

function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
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
 * frames: Basic Pitch note activations, one row of 88 values (MIDI 21..108) per hop of 256 at 22,050 Hz.
 * tuning: open-string MIDI notes, highest string first (string 1 = tuning[0]).
 */
export function transcribeRiff3(mono: Float32Array, frames: number[][], tuning: number[], capo: number, o: { fixedBpm?: number; ninth?: number; thr?: number; repeats?: boolean; octave?: number } = {}): Riff3Result {
  const flux = spectralFlux(mono);
  const { bpm, origin } = riffTempo(flux, o.fixedBpm);
  const { slots, hit } = gridAttacks(flux, bpm, origin, o.thr ?? 1.0);
  const attacks = slots.filter((_, i) => hit[i]);
  const nStr = tuning.length;
  const low = tuning[nStr - 1] + capo;
  const R: number[] = [];
  for (let p = low; p <= low + 26; p++) R.push(p);
  const act = (t: number, lag: number, w: number) => {
    const i0 = Math.max(0, Math.floor((t + lag) * FPS));
    const seg = new Float32Array(88);
    for (let i = i0; i < Math.min(frames.length, i0 + w); i++) for (let k = 0; k < 88; k++) seg[k] = Math.max(seg[k], frames[i][k]);
    for (let k = 0; k < Math.max(0, low - 21); k++) seg[k] = 0; // nothing sounds below the lowest string
    return seg;
  };
  const at = (seg: Float32Array, midi: number) => (midi - 21 >= 0 && midi - 21 < 88 ? seg[midi - 21] : 0);
  // emission scores per attack: root + fifth + octave of a power chord
  const E = attacks.map((t) => {
    const seg = act(t, 0.05, 24);
    let mx = 1e-9; for (const v of seg) mx = Math.max(mx, v);
    // the 5th and octave only count inside the riff range, which keeps high false roots unlikely
    const top = R[R.length - 1];
    const a = (p: number) => (p <= top ? at(seg, p) / mx : 0);
    // a strong note an octave below means this candidate is probably an overtone of that lower root
    const oct = o.octave ?? 0;
    const below = (r: number) => (r - 12 >= low ? at(seg, r - 12) / mx : 0);
    return R.map((r) => Math.log(a(r) + 0.05) + 0.5 * Math.log(a(r + 7) + 0.05) + 0.3 * Math.log(a(r + 12) + 0.05) - oct * below(r));
  });
  // smooth the roots across the riff (changing note costs a little)
  const stay = 2.0;
  const m = R.length;
  let S = E.length ? E[0].slice() : [];
  const back: Int16Array[] = [];
  for (let i = 1; i < E.length; i++) {
    let bestPrev = 0;
    for (let j = 1; j < m; j++) if (S[j] > S[bestPrev]) bestPrev = j;
    const bp = new Int16Array(m), next = new Array(m);
    for (let j = 0; j < m; j++) {
      const switchScore = S[bestPrev] - stay;
      if (S[j] >= switchScore) { next[j] = S[j] + E[i][j]; bp[j] = j; } else { next[j] = switchScore + E[i][j]; bp[j] = bestPrev; }
    }
    back.push(bp); S = next;
  }
  const path: number[] = [];
  if (E.length) {
    let j = 0; for (let k = 1; k < m; k++) if (S[k] > S[j]) j = k;
    path.unshift(j);
    for (let i = back.length - 1; i >= 0; i--) { j = back[i][j]; path.unshift(j); }
  }
  const s6 = nStr, s5 = nStr - 1, s4 = nStr - 2;
  const open = (s: number) => tuning[s - 1] + capo;
  const ninth = o.ninth ?? 1.5;
  const events: V2Event[] = attacks.map((t, i) => {
    const r = R[path[i]];
    const seg = act(t, 0.05, 16);
    const sus = at(seg, r + 14) / Math.max(at(seg, r), 1e-3) > ninth;
    const notes: { s: number; f: number }[] = [];
    const add = (s: number, p: number) => { const f = p - open(s); if (s >= 1 && f >= 0 && f <= 24) notes.push({ s, f }); };
    add(s6, r); add(s5, r + 7);
    if (sus && nStr >= 3) add(s4, r + 14);
    if (!notes.length) add(s5, r);
    // never hand back a shape a hand can't hold: keep chords within a 4-fret span
    const fr = notes.filter((n) => n.f > 0).map((n) => n.f);
    if (fr.length && Math.max(...fr) - Math.min(...fr) > 4) notes.splice(1);
    const end = attacks[i + 1] ?? t + 60 / bpm / 4;
    return { start: t, end, notes, pm: notes.length <= 2, score: 1 };
  });
  const cleaned = o.repeats === false ? events : fixByRepeats(events, bpm, origin);
  return { events: cleaned, bpm, origin, attacks };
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
