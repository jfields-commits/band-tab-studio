// Loudness measurement. Pure functions on Float32Array channels, no browser APIs.
//  - integratedLufs: ITU-R BS.1770-4 K-weighting, 400 ms blocks (75 % overlap), -70 LUFS absolute and -10 LU relative gates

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
