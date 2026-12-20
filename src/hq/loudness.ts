// Loudness and mastering helpers for HQ renders. Pure functions on Float32Array channels, no browser APIs.
//  - integratedLufs: ITU-R BS.1770-4 K-weighting, 400 ms blocks (75 % overlap), -70 LUFS absolute and -10 LU relative gates
//  - gainTo: scale to a loudness target
//  - glueCompress: stereo-linked bus compressor (the "glue")
//  - truePeakLimit: look-ahead limiter that keeps the 4x oversampled peak under a ceiling

export const TARGET_LUFS = -14;
export const CEILING_DBTP = -1;

const db = (x: number) => 20 * Math.log10(x);
const lin = (d: number) => Math.pow(10, d / 20);

interface Biquad { b0: number; b1: number; b2: number; a1: number; a2: number }

/** BS.1770-4 stage 1 (head-related high shelf) and stage 2 (revised low-frequency B-curve high-pass) for any sample rate */
export function kWeightingFilters(sr: number): [Biquad, Biquad] {
  const f1 = 1681.974450955533, G = 3.999843853973347, Q1 = 0.7071752369554196;
  let K = Math.tan((Math.PI * f1) / sr);
  const Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q1 + K * K;
  const shelf: Biquad = {
    b0: (Vh + (Vb * K) / Q1 + K * K) / a0, b1: (2 * (K * K - Vh)) / a0, b2: (Vh - (Vb * K) / Q1 + K * K) / a0,
    a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q1 + K * K) / a0,
  };
  const f2 = 38.13547087602444, Q2 = 0.5003270373238773;
  K = Math.tan((Math.PI * f2) / sr);
  a0 = 1 + K / Q2 + K * K;
  const hp: Biquad = { b0: 1, b1: -2, b2: 1, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q2 + K * K) / a0 };
  return [shelf, hp];
}

function filterInto(x: Float32Array, f: Biquad, out: Float64Array) {
  let z1 = 0, z2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    const y = f.b0 * v + z1;
    z1 = f.b1 * v - f.a1 * y + z2;
    z2 = f.b2 * v - f.a2 * y;
    out[i] = y;
  }
}
function filter64(x: Float64Array, f: Biquad) {
  let z1 = 0, z2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    const y = f.b0 * v + z1;
    z1 = f.b1 * v - f.a1 * y + z2;
    z2 = f.b2 * v - f.a2 * y;
    x[i] = y;
  }
}

/** Integrated loudness in LUFS (-Infinity for silence). Channels are weighted 1.0 each (L, R or mono). */
export function integratedLufs(channels: Float32Array[] | Float32Array, sr: number): number {
  const chs = Array.isArray(channels) ? channels : [channels];
  const n = chs[0].length;
  const block = Math.round(0.4 * sr), step = Math.round(0.1 * sr);
  if (n < block) return -Infinity;
  const [shelf, hp] = kWeightingFilters(sr);
  // cumulative sums of squares of the K-weighted signal, per channel (Float64 keeps precision over long songs)
  const cums = chs.map((c) => {
    const y = new Float64Array(n);
    filterInto(c, shelf, y);
    filter64(y, hp);
    const cum = new Float64Array(n + 1);
    let s = 0;
    for (let i = 0; i < n; i++) { s += y[i] * y[i]; cum[i + 1] = s; }
    return cum;
  });
  const z: number[] = [];
  for (let start = 0; start + block <= n; start += step) {
    let sum = 0;
    for (const cum of cums) sum += (cum[start + block] - cum[start]) / block;
    z.push(sum);
  }
  const lk = (m: number) => -0.691 + 10 * Math.log10(m);
  const abs = z.filter((m) => m > 0 && lk(m) > -70);
  if (!abs.length) return -Infinity;
  const mean = (a: number[]) => a.reduce((p, c) => p + c, 0) / a.length;
  const rel = lk(mean(abs)) - 10;
  const gated = abs.filter((m) => lk(m) > rel);
  return gated.length ? lk(mean(gated)) : -Infinity;
}

/** Multiply every channel by `gainDb` (in place) */
export function applyGainDb(channels: Float32Array[], gainDb: number) {
  const g = lin(gainDb);
  for (const c of channels) for (let i = 0; i < c.length; i++) c[i] *= g;
}

/** Scale so the integrated loudness hits `target` LUFS. Returns the gain used in dB (0 for silence). */
export function gainTo(channels: Float32Array[], sr: number, target = TARGET_LUFS): number {
  const l = integratedLufs(channels, sr);
  if (!Number.isFinite(l)) return 0;
  const g = target - l;
  applyGainDb(channels, g);
  return g;
}

/** Stereo-linked feed-forward compressor with a soft knee, in place. Defaults: the HQ bus "glue" (-18 dB, 2.5:1, 10 ms / 150 ms). */
export function glueCompress(L: Float32Array, R: Float32Array, sr: number, o: { thresholdDb?: number; ratio?: number; attackMs?: number; releaseMs?: number; kneeDb?: number; makeupDb?: number } = {}) {
  const thr = o.thresholdDb ?? -18, ratio = o.ratio ?? 2.5, knee = o.kneeDb ?? 6;
  const atk = Math.exp(-1 / ((o.attackMs ?? 10) * 0.001 * sr)), rel = Math.exp(-1 / ((o.releaseMs ?? 150) * 0.001 * sr));
  const makeup = lin(o.makeupDb ?? 0);
  let env = 0; // smoothed gain reduction in dB (>= 0)
  for (let i = 0; i < L.length; i++) {
    const peak = Math.max(Math.abs(L[i]), Math.abs(R[i]), 1e-9);
    const x = db(peak);
    let over = x - thr, gr = 0;
    if (2 * over < -knee) gr = 0;
    else if (2 * Math.abs(over) <= knee) gr = ((1 - 1 / ratio) * (over + knee / 2) ** 2) / (2 * knee);
    else gr = (1 - 1 / ratio) * over;
    over = gr;
    env = over > env ? atk * env + (1 - atk) * over : rel * env + (1 - rel) * over;
    const g = lin(-env) * makeup;
    L[i] *= g; R[i] *= g;
  }
}

// ---- true peak ----
// 4x oversampling with a windowed-sinc polyphase filter (BS.1770 Annex 2 style). Phase 0 is the sample itself.
const TP_TAPS = 12; // per phase
const TP_PHASES: Float64Array[] = (() => {
  const L = 4, half = TP_TAPS / 2;
  const out: Float64Array[] = [];
  for (let p = 1; p < L; p++) {
    const h = new Float64Array(TP_TAPS);
    for (let k = 0; k < TP_TAPS; k++) {
      const m = k - half + 1 - p / L; // distance of tap k from the interpolated point, in input samples
      const sinc = Math.abs(m) < 1e-12 ? 1 : Math.sin(Math.PI * m) / (Math.PI * m);
      const w = 0.5 * (1 + Math.cos((Math.PI * m) / half)); // Hann window
      h[k] = sinc * w;
    }
    let s = 0; for (const v of h) s += v;
    for (let k = 0; k < TP_TAPS; k++) h[k] /= s;
    out.push(h);
  }
  return out;
})();

/** Highest absolute value of the 4x oversampled signal around sample i (the sample itself and the 3 points after it) */
function truePeakAt(x: Float32Array, i: number): number {
  let pk = Math.abs(x[i]);
  const half = TP_TAPS / 2, n = x.length;
  for (let p = 0; p < 3; p++) {
    const h = TP_PHASES[p];
    let s = 0;
    for (let k = 0; k < TP_TAPS; k++) {
      const j = i + k - half + 1;
      if (j >= 0 && j < n) s += h[k] * x[j];
    }
    const a = Math.abs(s);
    if (a > pk) pk = a;
  }
  return pk;
}

/** Measured true peak of a stereo signal in dBTP (-Infinity for silence) */
export function truePeakDb(channels: Float32Array[]): number {
  let pk = 0;
  for (const c of channels) for (let i = 0; i < c.length; i++) {
    // cheap pre-check: only run the filter near big samples
    if (Math.abs(c[i]) * 1.5 < pk) continue;
    const v = truePeakAt(c, i);
    if (v > pk) pk = v;
  }
  return pk > 0 ? db(pk) : -Infinity;
}

/**
 * Look-ahead true-peak limiter (in place). Gain is the minimum of the required gain over a window of
 * +-lookahead, smoothed by a moving average of one look-ahead, with a slow release. Output is delayed internally
 * and re-aligned, so the signal keeps its length and timing.
 */
export function truePeakLimit(L: Float32Array, R: Float32Array, sr: number, ceilingDb = CEILING_DBTP, o: { lookaheadMs?: number; releaseMs?: number } = {}) {
  const n = L.length;
  const ceil = lin(ceilingDb - 0.05); // tiny safety margin for the gain changing between oversampled points
  const LA = Math.max(2, Math.round((o.lookaheadMs ?? 5) * 0.001 * sr));
  const D = LA - 1;
  // required gain per sample from the oversampled peak of either channel
  const req = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.abs(L[i]), b = Math.abs(R[i]);
    if (Math.max(a, b) * 1.5 < ceil) { req[i] = 1; continue; } // oversampled peaks are never 1.5x the sample peak
    const pk = Math.max(truePeakAt(L, i), truePeakAt(R, i));
    req[i] = pk > ceil ? ceil / pk : 1;
  }
  // sliding minimum over [m-(LA-1), m+(LA-1)] (monotonic deque)
  const W = LA - 1;
  const g1 = new Float32Array(n);
  const dq = new Int32Array(n + 1);
  let head = 0, tail = 0;
  let next = 0;
  for (let m = 0; m < n; m++) {
    const hi = Math.min(n - 1, m + W);
    while (next <= hi) {
      while (tail > head && req[dq[tail - 1]] >= req[next]) tail--;
      dq[tail++] = next++;
    }
    while (dq[head] < m - W) head++;
    g1[m] = req[dq[head]];
  }
  // release: gain may fall at once but climbs back slowly (never above g1)
  const rel = Math.exp(-1 / ((o.releaseMs ?? 60) * 0.001 * sr));
  let r = 1;
  for (let m = 0; m < n; m++) {
    r = Math.min(g1[m], 1 - rel * (1 - r));
    g1[m] = r;
  }
  // moving average over LA samples, applied with a delay of D samples
  const outL = new Float32Array(n), outR = new Float32Array(n);
  let acc = 0;
  for (let m = 0; m < n + D; m++) {
    acc += m < n ? g1[m] : g1[n - 1];
    if (m - LA >= 0) acc -= g1[Math.min(n - 1, m - LA)];
    const gm = acc / Math.min(LA, m + 1);
    const src = m - D;
    if (src >= 0 && src < n) { outL[src] = L[src] * gm; outR[src] = R[src] * gm; }
  }
  L.set(outL); R.set(outR);
}

export interface MasterReport { lufsBefore: number; gainDb: number; lufs: number; truePeakDb: number }

/**
 * The master bus of an HQ render, in place: bus glue compression, gain to -14 LUFS, then the true-peak limiter
 * (ceiling -1 dBTP). Returns what it measured.
 */
export function masterBus(L: Float32Array, R: Float32Array, sr: number): MasterReport {
  glueCompress(L, R, sr);
  const lufsBefore = integratedLufs([L, R], sr);
  const gainDb = gainTo([L, R], sr, TARGET_LUFS);
  truePeakLimit(L, R, sr, CEILING_DBTP);
  return { lufsBefore, gainDb, lufs: integratedLufs([L, R], sr), truePeakDb: truePeakDb([L, R]) };
}
