// Sample-based DI for clean guitar and bass in HQ renders.
// Source: Karoryfer multisamples from github.com/nbrosowsky/tonejs-instruments (CC BY 3.0), saved in public/hq/samples/.
// Samples sit a minor third apart, so a note is at most 1.5 semitones from its sample (more only outside the sampled range).
// Timing, strums, loose takes and bends/vibrato/slides come from the same code as the string model (pluck.ts).
import { scheduleTake, techniqueCurve, rng, type NoteEvent, type PluckOpts } from './pluck';

export type SampleKind = 'guitar' | 'bass';

/**
 * Were the guitar samples recorded through a mic'd amp? Checked on the files: above 4 kHz they are 40-50 dB below the
 * low mids and the 1-4 kHz band falls steeply, which is what a mic'd cabinet does (a DI keeps its top end). So the
 * guitar samples skip the cab IR. The bass samples keep a plain DI spectrum and still go through the Ampeg cab.
 */
export const SAMPLES_MIKED: Record<SampleKind, boolean> = { guitar: true, bass: false };

/** loudness of a sample note relative to the string model's DI: both are matched on a forte note (see tests/hq-sampler.test.ts) */
export const SAMPLE_GAIN = 0.5;

const ROOTS: Record<SampleKind, string[]> = {
  guitar: ['C#2', 'E2', 'F#2', 'A2', 'C3', 'D#3', 'F#3', 'A3', 'C4', 'D#4', 'F#4', 'A4', 'C5', 'D#5', 'F#5', 'A5', 'C6'],
  bass: ['E1', 'G1', 'A#1', 'C#2', 'E2', 'G2', 'A#2', 'C#3', 'E3', 'G3', 'A#3', 'C#4', 'E4', 'G4', 'A#4'],
};
const NOTE_INDEX: Record<string, number> = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
export const rootMidi = (name: string) => (parseInt(name.slice(-1), 10) + 1) * 12 + NOTE_INDEX[name.slice(0, -1)];
export const sampleFile = (kind: SampleKind, name: string) => `/hq/samples/${kind}/${name.replace('#', 's')}.mp3`;

export interface SampleNote { root: number; data: Float32Array; sr: number }
export type SampleSet = SampleNote[];

const sets = new Map<SampleKind, Promise<SampleSet>>();

/** Fetch and decode every sample of a kind once. `ctx` only decodes (and resamples to its rate). */
export function loadSampleSet(kind: SampleKind, ctx: BaseAudioContext, base = ''): Promise<SampleSet> {
  let p = sets.get(kind);
  if (!p) {
    p = Promise.all(ROOTS[kind].map(async (name) => {
      const res = await fetch(base + sampleFile(kind, name));
      if (!res.ok) throw new Error(`sample ${name}: HTTP ${res.status}`);
      const buf = await ctx.decodeAudioData(await res.arrayBuffer());
      const mono = new Float32Array(buf.length);
      for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] += d[i] / buf.numberOfChannels; }
      return { root: rootMidi(name), data: trimLead(mono), sr: buf.sampleRate };
    }));
    p.catch(() => sets.delete(kind));
    sets.set(kind, p);
  }
  return p;
}

/** drop the silence before the pick, keeping 1 ms */
export function trimLead(x: Float32Array): Float32Array {
  let peak = 0;
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  const thr = peak * 0.03;
  let a = 0;
  while (a < x.length && Math.abs(x[a]) < thr) a++;
  return x.subarray(Math.max(0, a - 48), x.length);
}

/** the sample whose pitch is closest */
export function nearestSample(set: SampleSet, pitch: number): SampleNote {
  let best = set[0];
  for (const s of set) if (Math.abs(s.root - pitch) < Math.abs(best.root - pitch)) best = s;
  return best;
}

/** Cubic (Catmull-Rom) read at a fractional position */
function read(x: Float32Array, p: number) {
  const i = Math.floor(p), f = p - i;
  const a = x[i - 1] ?? x[i] ?? 0, b = x[i] ?? 0, c = x[i + 1] ?? 0, d = x[i + 2] ?? c;
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}

export interface SampleTakeOpts extends Pick<PluckOpts, 'sr' | 'seed' | 'tuning' | 'loose' | 'length'> {
  kind: SampleKind;
}

/** Render one take of a part from samples as mono PCM */
export function renderSampleTake(events: NoteEvent[], set: SampleSet, o: SampleTakeOpts): Float32Array {
  const out = new Float32Array(Math.max(1, o.length));
  const sched = scheduleTake(events, o);
  for (const sc of sched) {
    const ev = sc.ev;
    const r = rng(Math.imul(o.seed + 3, 2654435761) ^ Math.imul(sc.index + 1, 40503));
    const start = Math.round(sc.start * o.sr);
    if (start >= out.length) continue;
    const vel = Math.max(0.05, Math.min(1, ev.vel * (ev.ghost ? 0.5 : 1) * (ev.acc ? 1.22 : 1) * (0.94 + 0.12 * r())));
    const s = nearestSample(set, ev.pitch);
    const curve = techniqueCurve(ev);
    const detune = (r() * 2 - 1) * 0.015;
    const baseSemis = ev.pitch - s.root + detune;
    const tRate = s.sr / o.sr; // sample rate difference
    const gain = SAMPLE_GAIN * vel * (ev.legato ? 0.7 : 1) * (ev.dead ? 0.8 : 1);
    // legato notes skip the pick
    let pos = ev.legato ? 0.008 * s.sr : 0;
    const total = Math.min(out.length - start, Math.round((Math.min(sc.stop - sc.start, 12) + sc.damp) * o.sr));
    const dampStart = (sc.stop - sc.start) * o.sr, dampLen = Math.max(8, sc.damp * o.sr);
    const pmTau = ev.pm ? 0.07 + 0.03 * r() : 0;
    for (let i = 0; i < total; i++) {
      const t = i / o.sr;
      const rate = Math.pow(2, (baseSemis + curve(t)) / 12) * tRate;
      pos += rate;
      if (pos >= s.data.length - 4) break;
      let v = read(s.data, pos) * gain;
      if (ev.dead) v *= Math.exp(-t / 0.015);
      else if (ev.pm) v *= Math.exp(-t / pmTau);
      else if (ev.stacc) v *= Math.exp(-t / 0.12);
      if (i >= dampStart) {
        const k = (i - dampStart) / dampLen;
        if (k >= 1) break;
        v *= 0.5 + 0.5 * Math.cos(Math.PI * k);
      }
      out[start + i] += v;
    }
  }
  for (let i = 0; i < out.length; i++) if (!Number.isFinite(out[i])) out[i] = 0;
  return out;
}
