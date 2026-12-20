// Physical-model guitar DI for "Render HQ audio": an extended Karplus-Strong string, played from note events.
// Pure TypeScript (no browser APIs), so it runs in a Worker and in Node tests. One call renders one "take"
// (one performance of the whole part); double-tracked guitars render two takes with different seeds.
//
// Per note (voice): a delay-line string with a tuning all-pass (exact pitch), a light dispersion all-pass,
// a one-pole loop filter (per-string brightness) and a loop gain set from a decay time (T60) that falls with pitch.
// The pick excites it with shaped noise through a pick-position comb; a short click adds pick attack noise.
// Techniques come from the tab: palm mutes (dark, 0.25 s), dead notes (click only), ghost notes, accents,
// hammer-ons and legato slides (no pick), slides in/out, bends, vibrato and harmonics. Chords are strummed
// with a few ms between strings, every take gets its own loose timing, slow pitch drift and pick positions.
// The summed string goes through a bridge-pickup comb, a humbucker resonance and a 6 kHz roll-off.

export interface NoteEvent {
  /** start time, seconds from the top of the song (repeats played out) */
  t: number;
  /** sounding length in seconds (ties merged) */
  dur: number;
  /** sounding MIDI pitch (tuning + capo + fret, harmonics included) */
  pitch: number;
  /** 1 = highest string */
  string: number;
  fret: number;
  /** 0..1 */
  vel: number;
  pm?: boolean;
  dead?: boolean;
  ghost?: boolean;
  acc?: boolean;
  letRing?: boolean;
  stacc?: boolean;
  /** hammer-on, pull-off or legato slide arrival: no pick */
  legato?: boolean;
  slideIn?: 'below' | 'above';
  /** 'shift' and 'legato' glide to the next note (slideTo semitones away); 'down' / 'up' fall off the end */
  slideOut?: 'down' | 'up' | 'shift' | 'legato';
  slideTo?: number;
  /** bend curve: [fraction of the note 0..1, semitones] */
  bend?: [number, number][];
  /** 1 = slight, 2 = wide */
  vib?: 0 | 1 | 2;
  harm?: 'natural' | 'artificial' | 'pinch' | 'tap';
  /** events with the same chord id were struck together */
  chord: number;
  up?: boolean;
}

export interface PluckOpts {
  sr: number;
  seed: number;
  /** MIDI pitch of each string, high to low (its length also tells wound from plain strings) */
  tuning: number[];
  kind: 'guitar' | 'bass';
  /** how late and how loose this take plays, in seconds: chord onsets move by base +- spread */
  loose?: { base: number; spread: number };
  /** output length in samples */
  length: number;
  /** scales the random detune and drift (1 = a human; 0 = exactly in tune, for tests) */
  pitchJitter?: number;
}

// ---------- small helpers ----------
export function rng(seed: number) {
  let a = (seed ^ 0x9e3779b9) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** repeatable 0..1 random from (seed, index, salt) */
const hashRand = (seed: number, i: number, salt: number) => {
  let x = (Math.imul(i + 1, 374761393) + Math.imul(seed + 1, 668265263) + Math.imul(salt + 1, 2246822519)) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const smooth = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };

/** how the pitch moves during a note because of the tab (bends, vibrato, slides), in semitones; no randomness */
export function techniqueCurve(ev: NoteEvent): (t: number) => number {
  const dur = Math.max(0.02, ev.dur);
  const bend = ev.bend && ev.bend.length ? ev.bend : null;
  const vibDepth = ev.vib === 2 ? 0.45 : ev.vib === 1 ? 0.2 : 0;
  const slideInFrom = ev.slideIn === 'below' ? -3 : ev.slideIn === 'above' ? 3 : 0;
  const so = ev.slideOut;
  const glide = so ? Math.max(0.04, Math.min(0.2, dur * 0.35)) : 0;
  const slideOutTo = so === 'down' ? -6 : so === 'up' ? 6 : (ev.slideTo ?? 0);
  return (t: number) => {
    let s = 0;
    if (bend) {
      const f = t / dur;
      if (f <= bend[0][0]) s += bend[0][1];
      else if (f >= bend[bend.length - 1][0]) s += bend[bend.length - 1][1];
      else for (let k = 1; k < bend.length; k++) if (f <= bend[k][0]) {
        const [f0, v0] = bend[k - 1], [f1, v1] = bend[k];
        s += f1 > f0 ? v0 + ((v1 - v0) * (f - f0)) / (f1 - f0) : v1;
        break;
      }
    }
    if (vibDepth) {
      const ramp = smooth((t - 0.12) / 0.25);
      s += vibDepth * ramp * Math.sin(2 * Math.PI * (ev.vib === 2 ? 5.2 : 5.8) * t);
    }
    if (slideInFrom) s += slideInFrom * (1 - smooth(t / 0.07));
    if (so) s += slideOutTo * smooth((t - (dur - glide)) / glide);
    return s;
  };
}

// ---------- scheduling: loose timing, strums, when each string is stopped ----------
export interface Scheduled { ev: NoteEvent; index: number; start: number; stop: number; damp: number }

/**
 * Decide when every note of one take really starts and stops. Chord onsets are moved together by this take's
 * looseness, then spread low to high (or high to low on an upstroke) by a few ms like a strum; a note ends when
 * its written length is over or the next note on the same string starts, whichever is first (let-ring notes
 * only stop for the next note).
 */
export function scheduleTake(events: NoteEvent[], o: Pick<PluckOpts, 'seed' | 'loose' | 'tuning'>): Scheduled[] {
  const loose = o.loose ?? { base: 0, spread: 0.001 };
  const byChord = new Map<number, number[]>();
  events.forEach((e, i) => { const a = byChord.get(e.chord); if (a) a.push(i); else byChord.set(e.chord, [i]); });
  const start = new Float64Array(events.length);
  for (const [cid, idx] of byChord) {
    const shift = loose.base + (hashRand(o.seed, cid, 11) * 2 - 1) * loose.spread;
    const members = idx.map((i) => events[i]);
    const n = idx.length;
    // power chords (root, fifth, octave) are struck a little tighter than full chords
    const lowest = Math.min(...members.map((e) => e.pitch));
    const power = n <= 3 && members.every((e) => [0, 7, 12, 19, 24].includes(Math.round(e.pitch - lowest)));
    const total = n < 2 ? 0 : power ? 0.002 + 0.002 * hashRand(o.seed, cid, 12) : n >= 3 ? 0.003 + 0.005 * hashRand(o.seed, cid, 12) : 0.0015 + 0.002 * hashRand(o.seed, cid, 12);
    const upstroke = members.some((e) => e.up) && !members.some((e) => e.up === false);
    // order by string: low string (high number) first on a downstroke
    const order = [...idx].sort((a, b) => (upstroke ? events[a].string - events[b].string : events[b].string - events[a].string));
    order.forEach((i, k) => { start[i] = Math.max(0, events[i].t + shift + (n > 1 ? (k / (n - 1)) * total : 0)); });
  }
  // stop times per string
  const perString = new Map<number, number[]>();
  events.forEach((e, i) => { const a = perString.get(e.string); if (a) a.push(i); else perString.set(e.string, [i]); });
  const out: Scheduled[] = new Array(events.length);
  for (const idx of perString.values()) {
    idx.sort((a, b) => start[a] - start[b]);
    for (let k = 0; k < idx.length; k++) {
      const i = idx[k], e = events[i];
      const end = start[i] + (e.stacc ? Math.min(e.dur, 0.09) : e.dur);
      const nextStart = k + 1 < idx.length ? start[idx[k + 1]] : Infinity;
      const natural = e.letRing ? Infinity : end;
      const stop = Math.min(natural, nextStart);
      // a quick damp (15-30 ms), longer when a note rings out over the next one
      const damp = 0.015 + 0.015 * hashRand(o.seed, i, 13);
      out[i] = { ev: e, index: i, start: start[i], stop: Math.max(stop, start[i] + 0.012), damp };
    }
  }
  return out;
}

// ---------- the string ----------
/** phase delay (samples) of the all-pass (c + z^-1) / (1 + c z^-1) at angular frequency w */
function apPhaseDelay(c: number, w: number) {
  const nr = c + Math.cos(w), ni = -Math.sin(w), dr = 1 + c * Math.cos(w), di = -c * Math.sin(w);
  return -(Math.atan2(ni, nr) - Math.atan2(di, dr)) / w;
}
/** all-pass coefficient with phase delay tau at angular frequency w */
const tuningCoef = (w: number, tau: number) => Math.sin((w - w * tau) / 2) / Math.sin((w + w * tau) / 2);

interface Brightness { loop: number; excite: number; t60: number }
/** string brightness: plain strings ring brighter and longer than wound ones */
function stringTone(string: number, nStrings: number, kind: 'guitar' | 'bass', hz: number): Brightness {
  const wound = kind === 'bass' ? true : nStrings <= 6 ? string >= 4 : string >= 4;
  const rank = kind === 'bass' ? 0.45 : wound ? 0.62 - 0.07 * (string - 4) : 0.95 - 0.05 * (string - 1);
  const loop = Math.max(0.05, 0.1 + (1 - rank) * 0.3 + Math.max(0, Math.log2(hz / 400)) * 0.03);
  const t60 = Math.min(kind === 'bass' ? 6 : 4.5, Math.max(1.2, 4 * Math.pow(hz / 82, -0.45)));
  return { loop, excite: rank, t60 };
}

/** one voice mixed into `out` */
function renderVoice(out: Float32Array, sc: Scheduled, o: PluckOpts, amp: number): void {
  const { ev } = sc;
  const sr = o.sr;
  const startS = Math.round(sc.start * sr);
  if (startS >= out.length) return;
  const r = rng(Math.imul(o.seed + 7, 2654435761) ^ Math.imul(sc.index + 1, 40503));
  const vel = Math.max(0.05, Math.min(1, ev.vel * (ev.ghost ? 0.5 : 1) * (ev.acc ? 1.22 : 1) * (0.94 + 0.12 * r())));
  const f0 = midiHz(ev.pitch);

  // ---- dead note: a damped thump, no pitch ----
  if (ev.dead) {
    const len = Math.min(out.length - startS, Math.round(0.03 * sr));
    let lp = 0;
    const a = Math.exp((-2 * Math.PI * (700 + 900 * r())) / sr);
    for (let i = 0; i < len; i++) {
      lp = (1 - a) * (r() * 2 - 1) + a * lp;
      out[startS + i] += amp * 0.9 * vel * lp * Math.exp(-i / (0.007 * sr)) * Math.min(1, i / (0.0008 * sr));
    }
    return;
  }

  const tone = stringTone(ev.string, o.tuning.length, o.kind, f0);
  const pm = !!ev.pm;
  const harm = !!ev.harm;
  // loop filter pole: palm mutes and fretted-and-damped notes are darker
  const a = pm ? Math.min(0.82, tone.loop + 0.4) : harm ? Math.max(0.05, tone.loop - 0.03) : tone.loop;
  const w0 = (2 * Math.PI * f0) / sr;
  const lpMag = (1 - a) / Math.sqrt(1 - 2 * a * Math.cos(w0) + a * a);
  const T60 = pm ? 0.22 + 0.1 * r() : (harm ? 0.7 : 1) * tone.t60 * (ev.fret > 0 ? 0.85 : 1) * (0.9 + 0.2 * r());
  const gTarget = Math.pow(10, -3 / (f0 * T60));
  const g = Math.min(0.99995, gTarget / lpMag);
  const dispC = Math.min(0.2, 0.012 * (ev.string > 3 ? 3 : 1) + 0.00004 * f0); // light stiffness
  const curve = techniqueCurve(ev);
  // slow drift, a little scoop at the pick, per-note detune: nobody plays dead on pitch
  const detune = (r() * 2 - 1) * 0.015 * (o.pitchJitter ?? 1);
  const driftDepth = (0.004 + 0.006 * r()) * (o.pitchJitter ?? 1), driftRate = 0.3 + 0.9 * r(), driftPh = r() * 6.283;
  const pickSharp = pm ? 0 : 0.05 * vel;
  const offset = (t: number) => curve(t) + detune + driftDepth * Math.sin(2 * Math.PI * driftRate * t + driftPh) + pickSharp * Math.exp(-t / 0.035);

  const tuneFor = (semis: number) => {
    const f = f0 * Math.pow(2, semis / 12);
    const w = (2 * Math.PI * f) / sr;
    const lpDelay = Math.atan2(a * Math.sin(w), 1 - a * Math.cos(w)) / w;
    const dispDelay = apPhaseDelay(dispC, w);
    const total = sr / f - lpDelay - dispDelay;
    const N = Math.max(2, Math.floor(total - 0.5));
    const tau = Math.min(1.9, Math.max(0.1, total - N));
    return { N, eta: tuningCoef(w, tau) };
  };

  // ---- how long the voice lives ----
  const maxSec = Math.min(T60 * 1.05 + 0.1, Math.max(0.05, sc.stop - sc.start) + sc.damp);
  const len = Math.min(out.length - startS, Math.round(maxSec * sr));
  if (len <= 8) return;
  const dampStart = Math.round((sc.stop - sc.start) * sr), dampLen = Math.max(8, Math.round(sc.damp * sr));

  const lowest = tuneFor(Math.min(-0.1, offset(0), curve(ev.dur)) - 0.3);
  const first = tuneFor(offset(0));
  const size = 1 << Math.ceil(Math.log2(Math.max(lowest.N, first.N) + 16));
  const mask = size - 1;
  const buf = new Float32Array(size);

  // ---- excitation: noise shaped by pick hardness, then the pick-position comb ----
  const N0 = first.N;
  const hard = ev.legato ? 0.45 : 0.18 + 0.55 * (1 - vel) * (0.6 + 0.4 * (1 - tone.excite)); // one-pole pole: higher = softer pick
  const exPole = harm ? 0.1 : pm ? Math.min(0.8, hard + 0.2) : hard;
  // a harmonic is a string plucked at its node: partial number = pitch ratio to the open string
  const open = o.tuning[ev.string - 1];
  const partial = open ? Math.round(Math.pow(2, (ev.pitch - open) / 12)) : 2;
  const beta = harm ? 1 / Math.min(8, Math.max(2, partial)) : 0.115 + 0.085 * r();
  const e = new Float32Array(N0);
  let lp = 0;
  for (let i = 0; i < N0; i++) { lp = (1 - exPole) * (r() * 2 - 1) + exPole * lp; e[i] = lp; }
  const bd = Math.max(1, Math.round(beta * N0));
  const ec = new Float32Array(N0);
  let mean = 0, pwr = 0;
  for (let i = 0; i < N0; i++) { ec[i] = e[i] - e[(i - bd + N0 * 4) % N0]; mean += ec[i]; }
  mean /= N0;
  for (let i = 0; i < N0; i++) { ec[i] -= mean; pwr += ec[i] * ec[i]; }
  const norm = pwr > 0 ? 1 / Math.sqrt(pwr / N0) : 0;
  const exAmp = amp * vel * (ev.legato ? 0.62 : 1) * (harm ? 0.8 : 1) * (pm ? 0.9 : 1);
  for (let i = 0; i < N0; i++) buf[i] = ec[i] * norm * exAmp;
  let w = N0;

  // bridge pickup comb: the tap sits ~10 % along the string
  const pickBeta = 0.1;
  // pick attack noise: a 1-3 ms click, high-passed
  const clickLen = Math.round((0.001 + 0.002 * r()) * sr);
  const clickAmp = ev.legato || ev.ghost ? 0.02 : (pm ? 0.1 : 0.16) * vel * (0.6 + 0.8 * (1 - tone.excite)) * (harm ? 0.3 : 1);
  let clickPrev = 0;

  let N = first.N, eta = first.eta, apX = 0, apY = 0, dX = 0, dY = 0, lpS = 0;
  for (let i = 0; i < len; i++) {
    if ((i & 7) === 0 && (ev.bend || ev.vib || ev.slideIn || ev.slideOut || i < Math.round(0.3 * sr) || (i & 255) === 0)) {
      const t = tuneFor(offset(i / sr));
      N = t.N; eta = t.eta;
    }
    // read the delay line, then loop filters: tuning all-pass, dispersion all-pass, one-pole low-pass
    const x = buf[(w - N) & mask];
    const y1 = eta * (x - apY) + apX; apX = x; apY = y1;
    const y2 = dispC * (y1 - dY) + dX; dX = y1; dY = y2;
    lpS = (1 - a) * y2 + a * lpS;
    const v = lpS * g;
    buf[w & mask] = v;
    w++;
    // output tap with the pickup comb
    let s = v - buf[(w - 1 - Math.max(1, Math.round(pickBeta * N))) & mask];
    if (i < clickLen) { const n = r() * 2 - 1; s += clickAmp * amp * (n - clickPrev) * 0.5 * (1 - i / clickLen); clickPrev = n; }
    // note end: damp the string
    if (i >= dampStart) {
      const k = (i - dampStart) / dampLen;
      if (k >= 1) break;
      s *= 0.5 + 0.5 * Math.cos(Math.PI * k);
    }
    out[startS + i] += s;
  }
}

// ---------- biquads for the pickup ----------
function biquad(type: 'peaking' | 'lowpass' | 'highpass', f: number, q: number, gainDb: number, sr: number) {
  const A = Math.pow(10, gainDb / 40), w = (2 * Math.PI * f) / sr, al = Math.sin(w) / (2 * q), c = Math.cos(w);
  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
  if (type === 'peaking') { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
  else if (type === 'lowpass') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}
export function applyBiquad(x: Float32Array, f: { b0: number; b1: number; b2: number; a1: number; a2: number }) {
  let z1 = 0, z2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i], y = f.b0 * v + z1;
    z1 = f.b1 * v - f.a1 * y + z2; z2 = f.b2 * v - f.a2 * y;
    x[i] = y;
  }
}

/** Level of the DI: root-mean-square of a loud reference riff, matched to the soundfont DI that the NAM gain staging was set against */
export const DI_RMS_REF = 0.085;
/** overall output gain of the string model (set so the reference riff in tests/hq-pluck.test.ts lands on DI_RMS_REF) */
export const PLUCK_GAIN = 0.17;

/** Render one take of a part as mono PCM */
export function renderPluckTake(events: NoteEvent[], o: PluckOpts): Float32Array {
  const out = new Float32Array(Math.max(1, o.length));
  const sched = scheduleTake(events, o);
  for (const sc of sched) renderVoice(out, sc, o, PLUCK_GAIN);
  // pickup: humbucker resonance (about 3.5 kHz) and a 6 kHz roll-off (guitar only; a bass DI stays full range)
  if (o.kind === 'guitar') {
    applyBiquad(out, biquad('peaking', 3500, 1.5, 4, o.sr));
    applyBiquad(out, biquad('lowpass', 6000, 0.6, 0, o.sr));
  }
  applyBiquad(out, biquad('highpass', 28, 0.7, 0, o.sr));
  for (let i = 0; i < out.length; i++) if (!Number.isFinite(out[i])) out[i] = 0;
  return out;
}
