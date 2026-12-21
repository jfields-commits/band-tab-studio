// Riff transcription core (pure, no DOM): attack picking on a drift-tolerant 16th grid, and per-attack analysis of what was
// played (root from harmonic salience, power-chord / octave evidence, palm-mute decay) for distorted, low-tuned guitar.
// Used by src/riff3.ts. Everything works on 22,050 Hz mono, like Basic Pitch's input.

export const SR = 22050;
export const HOP = 256;
export const FPS = SR / HOP;

export function fft(re: Float32Array, im: Float32Array) {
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

const median = (w: number[]) => { if (!w.length) return 0; const s = [...w].sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const quantile = (w: number[], q: number) => { if (!w.length) return 0; const s = [...w].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };

/* ---------------- attacks on a tracked grid ---------------- */

export interface FluxPeak { t: number; v: number }

/** Local maxima of the onset strength, with parabolic time refinement */
export function fluxPeaks(flux: Float32Array, floor = 0.01): FluxPeak[] {
  const out: FluxPeak[] = [];
  for (let i = 1; i < flux.length - 1; i++) {
    const v = flux[i];
    if (v < floor || v < flux[i - 1] || v <= flux[i + 1]) continue;
    const a = flux[i - 1], c = flux[i + 1], d = a - 2 * v + c;
    const off = d < 0 ? (0.5 * (a - c)) / d : 0;
    out.push({ t: (i + off) / FPS, v });
  }
  return out;
}

export interface Tracked {
  bpm: number; origin: number;
  /** per 16th slot: grid time (with the drift correction), the attack found for it (null = none) */
  slotT: number[]; peak: (FluxPeak | null)[]; hit: boolean[];
  /** why: attack strength relative to its surroundings */
  score: number[];
  /** how far the slots had to wander from a straight grid to meet the attacks, in steps (rms) */
  wander: number;
}

export interface TrackOpts {
  /** an attack must reach this share of the clear attacks around it */ rel?: number;
  /** a peak must stand this far above the quietest point between it and the neighbouring slots */ peaky?: number;
  /** how far (in steps) an attack may sit from its slot */ reach?: number; passes?: number;
  /** Basic Pitch onset activations per frame (max over pitches): catches soft attacks of notes that ring into each other */ bp?: Float32Array; bpThr?: number;
  /** the onset strength the peaks came from */ flux?: Float32Array;
}

/**
 * Put the attacks on a 16th grid that is allowed to drift: each slot looks for the strongest peak near its (corrected) time,
 * the offsets of the clear peaks are median-smoothed along the riff and the slots move with them. The overall slope of the
 * correction also refines the tempo, so a take that is 1 % fast still lands on the right slots at the end.
 * A slot counts as an attack when the peak is strong for its surroundings AND stands out from the valley next to it
 * (ringing distortion has flux noise but no valleys), or when the Basic Pitch onset head says a new note starts there.
 */
export function trackSlots(peaks: FluxPeak[], dur: number, bpm0: number, origin0: number, o: TrackOpts = {}): Tracked {
  const rel = o.rel ?? 0.3, reach = o.reach ?? 0.42, passes = o.passes ?? 3, peaky = o.peaky ?? 1.7, bpThr = o.bpThr ?? 0.25;
  const flux = o.flux, bp = o.bp;
  let bpm = bpm0, origin = origin0;
  let last: Tracked | null = null;
  const minIn = (a: Float32Array | undefined, t0: number, t1: number) => {
    if (!a) return 0;
    let m = Infinity;
    for (let i = Math.max(0, Math.floor(t0 * FPS)); i <= Math.min(a.length - 1, Math.ceil(t1 * FPS)); i++) m = Math.min(m, a[i]);
    return m === Infinity ? 0 : m;
  };
  const maxIn = (a: Float32Array | undefined, t0: number, t1: number) => {
    if (!a) return 0;
    let m = 0;
    for (let i = Math.max(0, Math.floor(t0 * FPS)); i <= Math.min(a.length - 1, Math.ceil(t1 * FPS)); i++) m = Math.max(m, a[i]);
    return m;
  };
  for (let round = 0; round < 2; round++) {
    const step = 60 / bpm / 4;
    const N = Math.max(0, Math.floor((dur - origin) / step));
    let adj = new Float64Array(N);
    const slotT = (k: number) => origin + k * step + adj[k];
    // reference strength: what a clear attack looks like around here
    const refAt = (t: number) => Math.max(0.1, quantile(peaks.filter((p) => Math.abs(p.t - t) < 1.5 && p.v > 0.05).map((p) => p.v), 0.85));
    const refs = new Float64Array(N);
    for (let k = 0; k < N; k++) refs[k] = refAt(origin + k * step);
    let found: (FluxPeak | null)[] = new Array(N).fill(null);
    let strong: boolean[] = new Array(N).fill(false);
    let scores: number[] = new Array(N).fill(0);
    for (let pass = 0; pass < passes; pass++) {
      found = new Array(N).fill(null);
      strong = new Array(N).fill(false);
      scores = new Array(N).fill(0);
      let pi = 0;
      for (let k = 0; k < N; k++) {
        const t = slotT(k);
        while (pi < peaks.length && peaks[pi].t < t - step * reach - 0.05) pi++;
        let best: FluxPeak | null = null, bs = 0;
        for (let j = pi; j < peaks.length && peaks[j].t <= t + step * reach; j++) {
          const p = peaks[j];
          const sc = p.v * (1 - 0.5 * Math.abs(p.t - t) / (step * reach));
          if (sc > bs) { bs = sc; best = p; }
        }
        let ok = false, sc = 0;
        if (best && best.v >= rel * refs[k]) {
          // stands out from the quiet point between this slot and its neighbours?
          const vb = minIn(flux, best.t - 0.85 * step, best.t - 0.1 * step), va = minIn(flux, best.t + 0.1 * step, best.t + 0.85 * step);
          const ratio = best.v / (Math.max(vb, va) + 0.015);
          sc = ratio;
          ok = !flux || ratio >= peaky;
        }
        if (ok) { found[k] = best; strong[k] = best!.v >= 0.6 * refs[k]; scores[k] = sc; continue; }
        // a soft attack that only the note model hears
        if (bp) {
          const v = maxIn(bp, t - 0.03, t + 0.05);
          if (v >= bpThr) {
            const bv = minIn(bp, t - 0.9 * step, t - 0.15 * step);
            if (v >= 2 * (bv + 0.02)) { found[k] = best ?? { t: t - 0.01, v: 0 }; scores[k] = v; }
          }
        }
      }
      // smooth the offsets of the clear ones
      const pts: [number, number][] = [];
      for (let k = 0; k < N; k++) { const p = found[k]; if (p && strong[k]) pts.push([k, p.t - (origin + k * step)]); }
      if (pts.length < 3) break;
      const next = new Float64Array(N);
      let lo = 0;
      for (let k = 0; k < N; k++) {
        while (lo < pts.length && pts[lo][0] < k - 12) lo++;
        let hi = lo; const w: number[] = [];
        while (hi < pts.length && pts[hi][0] <= k + 12) w.push(pts[hi++][1]);
        if (w.length >= 3) next[k] = median(w);
        else { let b = pts[0]; for (const q of pts) if (Math.abs(q[0] - k) < Math.abs(b[0] - k)) b = q; next[k] = b[1]; }
      }
      adj = next;
    }
    // slope + offset of the correction -> tempo and origin
    const xs: number[] = [], ys: number[] = [];
    for (let k = 0; k < N; k++) if (found[k] && strong[k]) { xs.push(k * step); ys.push(found[k]!.t - (origin + k * step)); }
    let slope = 0, icpt = 0;
    if (xs.length > 8) {
      const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
      let sxx = 0, sxy = 0; for (let i = 0; i < xs.length; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); }
      slope = sxx > 0 ? sxy / sxx : 0; icpt = my - slope * mx;
      slope = Math.max(-0.04, Math.min(0.04, slope)); // the grid search already found the tempo
    }
    const st: number[] = [];
    for (let k = 0; k < N; k++) st.push(slotT(k));
    // the grid had to bend this much (beyond its overall slope) to meet the attacks
    let wsum = 0;
    for (let k = 0; k < N; k++) wsum += (adj[k] - (icpt + slope * k * step)) ** 2;
    last = { bpm, origin, slotT: st, peak: found, hit: found.map((p) => !!p), score: scores, wander: N ? Math.sqrt(wsum / N) / step : 0 };
    if (Math.abs(slope) < 0.0008 && round === 0) break;
    if (round === 0) { bpm = bpm / (1 + slope); origin = origin + icpt; }
  }
  return last!;
}

/**
 * Attacks without any grid, from two witnesses: flux peaks that rise clearly above the valleys next to them (chops and chugs
 * have those; ringing distortion has flux noise but no valleys) and peaks of the note model's onset head (clean for notes that
 * ring, noisy on chugs). The sparser list is the cleaner one.
 */
export function attackList(peaks: FluxPeak[], flux: Float32Array, bp?: Float32Array): number[] {
  const minIn = (a: Float32Array, t0: number, t1: number) => { let m = Infinity; for (let i = Math.max(0, Math.floor(t0 * FPS)); i <= Math.min(a.length - 1, Math.ceil(t1 * FPS)); i++) m = Math.min(m, a[i]); return m === Infinity ? 0 : m; };
  const fl: number[] = [];
  for (const p of peaks) {
    const ref = Math.max(0.1, quantile(peaks.filter((q) => Math.abs(q.t - p.t) < 1.5 && q.v > 0.05).map((q) => q.v), 0.85));
    if (p.v < 0.3 * ref) continue;
    const vb = minIn(flux, p.t - 0.05, p.t - 0.012), va = minIn(flux, p.t + 0.012, p.t + 0.05);
    if (p.v / (Math.max(vb, va) + 0.015) >= 1.7) fl.push(p.t);
  }
  if (!bp) return fl;
  const nb: number[] = [];
  for (let i = 2; i < bp.length - 2; i++) if (bp[i] >= 0.3 && bp[i] >= bp[i - 1] && bp[i] > bp[i + 1]) nb.push(i / FPS - ATTACK_LAG); // same clock as the flux peaks
  const [few, many] = nb.length < fl.length ? [nb, fl] : [fl, nb];
  // a list far shorter than the other one has just missed most attacks; otherwise the sparser one has fewer false ones
  return few.length >= 0.45 * many.length ? few : many;
}

/** How well a tracked grid explains the attacks (share that sit near a slot) and how well its hit pattern repeats bar after bar */
export function gridFit(tr: Tracked, attacks: number[]): { explained: number; tight: number; repeat: number; hits: number; wander: number } {
  const step = 60 / tr.bpm / 4;
  let near = 0, tight = 0;
  let si = 0;
  for (const a of attacks) {
    while (si + 1 < tr.slotT.length && tr.slotT[si + 1] < a) si++;
    const d = Math.min(Math.abs(a - tr.slotT[si]), Math.abs(a - (tr.slotT[si + 1] ?? 1e9)));
    if (d < 0.22 * step) near++;
    if (d < 0.11 * step) tight++;
  }
  const hit = tr.hit;
  let repeat = 0;
  for (const P of [16, 32, 64]) {
    if (hit.length < P * 1.5) continue;
    let both = 0, any = 0;
    for (let k = 0; k + P < hit.length; k++) { if (hit[k] || hit[k + P]) { any++; if (hit[k] && hit[k + P]) both++; } }
    if (any > 8) repeat = Math.max(repeat, both / any);
  }
  return { explained: attacks.length ? near / attacks.length : 0, tight: attacks.length ? tight / attacks.length : 0, repeat, hits: hit.filter(Boolean).length, wander: tr.wander };
}

/* ---------------- what was played at one attack ---------------- */

export interface HitInfo {
  /** harmonic salience for MIDI lo..hi */
  sal: Float32Array; lo: number;
  /** salience + period evidence, for lo..hi */
  comb: Float32Array;
  /** period evidence (1 - normalized difference function) for the same pitches */
  nac: Float32Array;
  /** MIDI root (octave-checked) */
  root: number;
  /** evidence of a fifth above the root / of an extra octave, 0..1-ish */
  fifth: number; octave: number;
  /** level (rms) over the first 50 ms and how much is left 60 ms later (1 = rings, 0 = chopped) */
  level: number; ring: number;
  /** share of the energy above 1.2 kHz */
  bright: number;
  /** how much of the high end (above 1 kHz) is still there ~50 ms into the note: a palm mute closes the tone fast (0 = gone, 1 = same) */
  hfKeep: number;
}

/** the pick is really in this long after the flux peak (its analysis window starts ~half a window early) */
export const ATTACK_LAG = 0.023;
/** weight of the period evidence next to the harmonic salience */
export let NAC_W = 1.5;
export const setNacW = (v: number) => { NAC_W = v; };

const m2f = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

function spectrum(x: Float32Array, start: number, len: number, N: number): Float32Array {
  const re = new Float32Array(N), im = new Float32Array(N);
  const n = Math.min(len, x.length - start);
  for (let i = 0; i < n; i++) re[i] = x[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / len));
  fft(re, im);
  const m = new Float32Array(N / 2);
  for (let k = 0; k < N / 2; k++) m[k] = Math.hypot(re[k], im[k]);
  return m;
}

/** YIN-style cumulative mean normalized difference, 0 at a clean period */
function cmnd(x: Float32Array, start: number, W: number, maxLag: number): Float32Array {
  const d = new Float32Array(maxLag + 2);
  for (let tau = 1; tau <= maxLag + 1; tau++) {
    let a = 0;
    for (let i = 0; i < W; i++) { const v = (x[start + i] ?? 0) - (x[start + i + tau] ?? 0); a += v * v; }
    d[tau] = a;
  }
  const out = new Float32Array(maxLag + 2);
  let run = 0;
  for (let tau = 1; tau <= maxLag + 1; tau++) { run += d[tau]; out[tau] = run > 0 ? (d[tau] * tau) / run : 1; }
  return out;
}

const rms = (x: Float32Array, a: number, n: number) => { let s = 0, c = 0; for (let i = Math.max(0, a); i < a + n && i < x.length; i++) { s += x[i] * x[i]; c++; } return c ? Math.sqrt(s / c) : 0; };

/** Analyse the sound of one attack; t = when the pick lands (s), `until` = when the next attack lands (s) */
export function analyzeHit(x: Float32Array, t: number, until: number, lo: number, hi: number): HitInfo {
  const N = 8192;
  // A short window smears the low strings and the first ~10 ms are pick noise: read the note through three windows that
  // start a little apart and add up what they find.
  const specs: { m: Float32Array; w: number }[] = [];
  for (const lead of [0.01, 0.025, 0.04]) {
    const start = Math.floor((t + lead) * SR);
    const w = Math.min(0.25, until - t - lead - 0.008);
    if (w < 0.035 && specs.length) continue;
    const len = Math.max(Math.floor(0.035 * SR), Math.floor(w * SR));
    specs.push({ m: spectrum(x, Math.max(0, start), len, N), w });
  }
  // noise floor of each window: a harmonic only counts for what it stands above the typical level around it
  const floors = specs.map(({ m }) => {
    const a = Math.round((60 * N) / SR), b = Math.round((3000 * N) / SR);
    const v: number[] = [];
    for (let k = a; k < b; k += 3) v.push(Math.log1p(m[k] * 0.2));
    return quantile(v, 0.6);
  });
  const peakAt = (f: number, tol = 0.025) => {
    const b = (f * N) / SR, r = Math.max(1.2, b * tol);
    let tot = 0;
    specs.forEach(({ m }, si) => {
      let v = 0;
      for (let k = Math.max(1, Math.round(b - r)); k <= Math.min(N / 2 - 1, Math.round(b + r)); k++) v = Math.max(v, m[k]);
      tot += Math.max(0, Math.log1p(v * 0.2) - floors[si]);
    });
    return tot / specs.length;
  };
  const a0 = t;
  const sal = new Float32Array(hi - lo + 1);
  for (let p = lo; p <= hi; p++) {
    const f = m2f(p);
    let s = 0;
    for (let h = 1; h <= 10; h++) s += peakAt(f * h) / Math.pow(h, 0.3);
    sal[p - lo] = s;
  }
  const nac = new Float32Array(hi - lo + 1);
  {
    const maxLag = Math.ceil(SR / m2f(lo)) + 2;
    const W = Math.min(Math.floor(0.05 * SR), Math.max(Math.floor(0.03 * SR), Math.floor((until - t - 0.03) * SR - maxLag)));
    let n = 0;
    for (const lead of [0.012, 0.03]) {
      const st = Math.floor((t + lead) * SR);
      if (st + W + maxLag >= x.length) continue;
      const c = cmnd(x, st, W, maxLag);
      for (let p = lo; p <= hi; p++) {
        const lag = SR / m2f(p), l0 = Math.floor(lag), fr = lag - l0;
        nac[p - lo] += 1 - ((c[l0] ?? 1) * (1 - fr) + (c[l0 + 1] ?? 1) * fr);
      }
      n++;
    }
    if (n) for (let i = 0; i < nac.length; i++) nac[i] /= n;
  }
  const comb = new Float32Array(sal.length);
  for (let i = 0; i < sal.length; i++) comb[i] = sal[i] + NAC_W * nac[i];
  let best = 0;
  for (let i = 1; i < comb.length; i++) if (comb[i] > comb[best]) best = i;
  let root = lo + best;
  // an octave too high: the real note would show energy at its odd harmonics
  while (root - 12 >= lo) {
    const f = m2f(root - 12);
    const oddLow = peakAt(f) + peakAt(f * 3) + peakAt(f * 5);
    const evenLow = peakAt(f * 2) + peakAt(f * 4) + peakAt(f * 6);
    if (comb[root - 12 - lo] >= 0.93 * comb[root - lo] && oddLow >= 0.8 * evenLow) root -= 12; else break;
  }
  const f0 = m2f(root);
  const base = peakAt(f0) + peakAt(f0 * 2) + peakAt(f0 * 3) + peakAt(f0 * 4) + peakAt(f0 * 5) + 1e-6;
  const fifth = (peakAt(f0 * 1.5) + peakAt(f0 * 4.5) + peakAt(f0 * 7.5)) / base;
  const octave = (peakAt(f0 * 2) + peakAt(f0 * 4) + peakAt(f0 * 6)) / (peakAt(f0) + peakAt(f0 * 3) + peakAt(f0 * 5) + 1e-6);
  const s0 = Math.floor(a0 * SR);
  const win = Math.floor(0.03 * SR);
  const early = rms(x, s0, win), late = rms(x, s0 + Math.floor(Math.min(0.06, Math.max(0.03, until - a0 - 0.035)) * SR), win);
  const hf = (() => { const mm = spectrum(x, s0, Math.floor(0.06 * SR), 2048); let a = 0, b = 0; for (let k = 2; k < mm.length; k++) { const e = mm[k] * mm[k]; b += e; if ((k * SR) / 2048 > 1200) a += e; } return b ? a / b : 0; })();
  const band = (st: number, n: number) => { const mm = spectrum(x, st, n, 1024); let a = 0, b = 0; for (let k = 2; k < mm.length; k++) { const e = mm[k] * mm[k]; b += e; if ((k * SR) / 1024 > 1000) a += e; } return { hf: a, all: b }; };
  const wn = Math.floor(0.03 * SR);
  const e1 = band(s0, wn), e2 = band(s0 + Math.floor(Math.min(0.05, Math.max(0.025, until - a0 - 0.035)) * SR), wn);
  const hfKeep = e1.hf > 0 ? Math.min(2, Math.sqrt(e2.hf / e1.hf)) : 1;
  return { sal, comb, nac, hfKeep, lo, root, fifth, octave, level: early, ring: early > 0 ? late / early : 0, bright: hf };
}

/**
 * A riff uses few pitches and plays them again and again: pull each attack's root toward the notes the riff keeps coming back
 * to. `mu` is how strongly (in salience units per e-fold of how common a note is). Returns the new roots.
 */
export function settleRoots(infos: HitInfo[], mu = 0.6): number[] {
  if (!infos.length) return [];
  const lo = infos[0].lo, n = infos[0].comb.length;
  const votes = new Float64Array(n);
  for (const h of infos) {
    votes[h.root - lo] += 1;
    // runners-up count a little, so a note that is second everywhere still gets known
    const idx = Array.from(h.comb.keys()).sort((a, b) => h.comb[b] - h.comb[a]).filter((i) => i !== h.root - lo).slice(0, 2);
    idx.forEach((i, r) => { votes[i] += 0.25 / (r + 1); });
  }
  const top = Math.max(...votes);
  return infos.map((h) => {
    let best = h.root - lo, bs = -Infinity;
    const cand = Array.from(h.comb.keys()).sort((a, b) => h.comb[b] - h.comb[a]).slice(0, 6);
    if (!cand.includes(h.root - lo)) cand.push(h.root - lo);
    for (const i of cand) {
      const sc = h.comb[i] + mu * Math.log(votes[i] / top + 0.03) + (i === h.root - lo ? 0.15 : 0);
      if (sc > bs) { bs = sc; best = i; }
    }
    return lo + best;
  });
}
