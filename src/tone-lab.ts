// Dev-only tone lab (tone-lab.html, `npm run dev`): renders test riffs through the live sampled-guitar chain
// (studio.ts buildVoice, the 'samples' path) in an OfflineAudioContext, so voicings can be compared by measurement.
// Not part of the build.
import { NamEngine, IrNode, fetchModel, fetchIr } from 'neural-amp-modeler-wasm';
import { AMPS } from './studio';
import { buildTightener, dbToLin, schedulePlayPm, PLAY_PM, type PlayVoicing, type EqBand } from './playchain';
import { loadInstrument, loadBank, browserIO, renderSampleTake } from './hq/sampler';
import { connectPicks, pmOnsets, type NoteEvent } from './hq/schedule';
import { integratedLufs } from './hq/loudness';
import { SAMPLE_DECODE_RATE } from './hq/takes';

const SR = 48000;
const DROP_D = [62, 57, 53, 50, 45, 38]; // string 1 (high) .. 6 (low)

type Riff = { name: string; bpm: number; notes: { b: number; d: number; s: number[]; f: number[]; pm?: boolean; acc?: boolean }[] };
/** b, d in 16th steps */
export const RIFFS: Record<string, Riff> = {
  chug: { name: 'Drop D 16th chugs + open hits', bpm: 140, notes: [
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((b) => ({ b, d: 1, s: [6], f: [0], pm: true })),
    { b: 8, d: 4, s: [6, 5, 4], f: [0, 0, 0], acc: true },
    ...[12, 13, 14, 15, 16, 17].map((b) => ({ b, d: 1, s: [6], f: [0], pm: true })),
    { b: 18, d: 2, s: [6, 5, 4], f: [3, 3, 3], acc: true }, { b: 20, d: 2, s: [6, 5, 4], f: [5, 5, 5] },
    ...[22, 23, 24, 25, 26, 27].map((b) => ({ b, d: 1, s: [6], f: [0], pm: true })),
    { b: 28, d: 4, s: [6, 5, 4], f: [1, 1, 1], acc: true },
  ] },
  single: { name: 'Single-note riff', bpm: 130, notes: [
    { b: 0, d: 1, s: [6], f: [0], pm: true }, { b: 1, d: 1, s: [6], f: [0], pm: true }, { b: 2, d: 2, s: [5], f: [3] },
    { b: 4, d: 1, s: [6], f: [0], pm: true }, { b: 5, d: 1, s: [5], f: [5] }, { b: 6, d: 2, s: [4], f: [3] },
    { b: 8, d: 2, s: [4], f: [5] }, { b: 10, d: 2, s: [5], f: [5] }, { b: 12, d: 2, s: [4], f: [2] }, { b: 14, d: 2, s: [5], f: [3] },
    { b: 16, d: 1, s: [6], f: [0], pm: true }, { b: 17, d: 1, s: [6], f: [0], pm: true }, { b: 18, d: 2, s: [3], f: [2] },
    { b: 20, d: 2, s: [3], f: [3] }, { b: 22, d: 2, s: [3], f: [5] }, { b: 24, d: 4, s: [2], f: [3] }, { b: 28, d: 4, s: [2], f: [5] },
  ] },
};

export function riffEvents(r: Riff): { events: NoteEvent[]; seconds: number } {
  const step = 60 / r.bpm / 4;
  const ev: NoteEvent[] = [];
  let chord = 0;
  for (const n of r.notes) {
    n.s.forEach((s, i) => ev.push({ t: n.b * step, dur: n.d * step, pitch: DROP_D[s - 1] + n.f[i], string: s, fret: n.f[i], vel: n.acc ? 0.92 : 0.8, pm: n.pm, acc: n.acc, chord } as NoteEvent));
    chord++;
  }
  const end = Math.max(...r.notes.map((n) => n.b + n.d)) * step;
  return { events: ev, seconds: end + 1.5 };
}

export interface LabCfg {
  amp: string;
  /** replace parts of the preset's play voicing */
  play?: Partial<PlayVoicing>;
  /** also apply the preset's GM-era `voice` EQ (the old sampled path, for A/B) */
  gmVoice?: boolean;
  /** extra tone.gain + fx.boost like the Djent genre preset */
  toneGain?: number; boost?: number; lowCut?: number; highCut?: number;
  pm?: Partial<typeof PLAY_PM>;
  riff: keyof typeof RIFFS;
  legacy?: boolean;
  takes?: number;
}

let engine: Promise<NamEngine> | null = null;

export async function renderLab(cfg: LabCfg) {
  const def = AMPS[cfg.amp as keyof typeof AMPS];
  const play: PlayVoicing = { ...def.play!, ...(cfg.play ?? {}) };
  const { events: raw, seconds } = riffEvents(RIFFS[cfg.riff]);
  const events = connectPicks(raw);
  const bank = await (cfg.legacy ? loadBank : loadInstrument)('guitar-dist', events, browserIO(new OfflineAudioContext(1, 1, SAMPLE_DECODE_RATE)));
  const length = Math.ceil(seconds * SR);
  const nT = cfg.takes ?? 1;
  const takes = Array.from({ length: nT }, (_, k) => renderSampleTake(events, bank, { sr: SR, tuning: DROP_D, length, takeIndex: k, seed: 1013 + k * 7919, loose: { base: 0.003 + k * 0.009, spread: 0.003 + k * 0.005 }, pm: 'punch' }));

  const ctx = new OfflineAudioContext(2, length, SR);
  if (!engine) engine = NamEngine.attach(ctx as any, { assetBaseUrl: '/nam/' });
  const eng = await NamEngine.attach(ctx as any, { assetBaseUrl: '/nam/' });
  const model = await fetchModel(`/amps/${def.model}`);
  const irBuf = await fetchIr(ctx, `/amps/${def.ir}`);
  const merge = ctx.createGain();
  for (let c = 0; c < nT; c++) {
    const b = ctx.createBuffer(1, length, SR); b.copyToChannel(takes[c] as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource(); src.buffer = b;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = play.inHp; hp.Q.value = 0.7;
    const boost = ctx.createBiquadFilter(); boost.type = 'peaking'; boost.frequency.value = 720; boost.Q.value = 0.9; boost.gain.value = cfg.boost ? Math.min(6, cfg.boost * 0.6) : 0;
    const pre = ctx.createGain(); pre.gain.value = dbToLin((cfg.toneGain ?? 0) + (def.gain ?? 0) + play.trimDb + (cfg.boost ?? 0));
    src.connect(hp); hp.connect(boost); boost.connect(pre);
    let node: AudioNode = pre;
    if (play.ts) { const ts = buildTightener(ctx, play.ts); node.connect(ts.input); node = ts.output; }
    const amp = await eng.createNode(); await amp.loadModel(model);
    node.connect(amp); node = amp;
    const ir = new IrNode(ctx); ir.load(irBuf, { mix: 1 }); node.connect(ir.input); node = ir.output;
    const pan = ctx.createStereoPanner(); pan.pan.value = nT > 1 ? [-1, 1][c] : 0;
    const g = ctx.createGain(); g.gain.value = nT === 2 ? 0.75 : 1;
    node.connect(g); g.connect(pan); pan.connect(merge);
    src.start(0);
  }
  const pmLp = ctx.createBiquadFilter(); pmLp.type = 'lowpass'; pmLp.Q.value = 0.5;
  const pmGain = ctx.createGain();
  merge.connect(pmLp); pmLp.connect(pmGain);
  schedulePlayPm(pmLp.frequency, pmGain.gain, pmOnsets(events), 0, 0, { ...PLAY_PM, ...(cfg.pm ?? {}) });
  let post: AudioNode = pmGain;
  const eq = (bands: EqBand[]) => { for (const [type, f, gain, q] of bands) { const bq = ctx.createBiquadFilter(); bq.type = type; bq.frequency.value = f; bq.gain.value = gain; bq.Q.value = q; post.connect(bq); post = bq; } };
  if (cfg.gmVoice) eq((def.voice ?? []) as EqBand[]); // the live sampled path skips the GM-era voice EQ
  eq(play.post);
  const mk = ctx.createGain(); mk.gain.value = dbToLin(play.makeupDb + (cfg.legacy && cfg.amp === 'highgain' ? 4.5 : 0)); post.connect(mk); post = mk;
  eq([['highpass', cfg.lowCut ?? 70, 0, 0.7], ['lowpass', cfg.highCut ?? 10000, 0, 0.6]]);
  post.connect(ctx.destination);
  const out = await ctx.startRendering();
  const L = out.getChannelData(0), R = out.getChannelData(1);
  return { L, R, lufs: integratedLufs([L, R], SR), bands: thirdOctave(L, R), sr: SR };
}

/** long-term average spectrum in 1/3-octave bands, dB relative to the loudest band */
export function thirdOctave(L: Float32Array, R: Float32Array) {
  const n = 8192, hop = 4096;
  const acc = new Float64Array(n / 2);
  const w = new Float32Array(n).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  const re = new Float32Array(n), im = new Float32Array(n);
  let frames = 0;
  for (let s = 0; s + n < L.length; s += hop) {
    for (let i = 0; i < n; i++) { re[i] = (L[s + i] + R[s + i]) * 0.5 * w[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < n / 2; k++) acc[k] += re[k] * re[k] + im[k] * im[k];
    frames++;
  }
  const centers = [50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500];
  const db = centers.map((c) => {
    const lo = Math.floor((c / 1.122) / SR * n), hi = Math.ceil((c * 1.122) / SR * n);
    let p = 0; for (let k = lo; k <= hi; k++) p += acc[k];
    return 10 * Math.log10(p / Math.max(1, frames) + 1e-20);
  });
  const mx = Math.max(...db);
  return centers.map((c, i) => [c, +(db[i] - mx).toFixed(1)] as [number, number]);
}

function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const ur = re[i + j], ui = im[i + j], vr = re[i + j + len / 2] * cr - im[i + j + len / 2] * ci, vi = re[i + j + len / 2] * ci + im[i + j + len / 2] * cr;
        re[i + j] = ur + vr; im[i + j] = ui + vi; re[i + j + len / 2] = ur - vr; im[i + j + len / 2] = ui - vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

export function wav(L: Float32Array, R: Float32Array, sr: number, gainDb = 0): Uint8Array {
  const g = dbToLin(gainDb), n = L.length;
  const buf = new DataView(new ArrayBuffer(44 + n * 4));
  const s = (o: number, t: string) => { for (let i = 0; i < t.length; i++) buf.setUint8(o + i, t.charCodeAt(i)); };
  s(0, 'RIFF'); buf.setUint32(4, 36 + n * 4, true); s(8, 'WAVE'); s(12, 'fmt '); buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 2, true);
  buf.setUint32(24, sr, true); buf.setUint32(28, sr * 4, true); buf.setUint16(32, 4, true); buf.setUint16(34, 16, true); s(36, 'data'); buf.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) { for (const [c, x] of [[0, L[i]], [1, R[i]]] as const) buf.setInt16(44 + i * 4 + c * 2, Math.max(-32767, Math.min(32767, Math.round(x * g * 32767))), true); }
  return new Uint8Array(buf.buffer);
}

(window as any).toneLab = { renderLab, wav, RIFFS, AMPS };
document.body.dataset.ready = '1';
