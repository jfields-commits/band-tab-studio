// The amp chain for one track of an HQ render, run in an OfflineAudioContext at 48 kHz.
// It mirrors StudioEngine.buildVoice (studio.ts) node for node, minus the live-only parts (probes, media elements):
//   source -> hp -> comp -> boost -> pre gain -> [per take: pre-EQ -> NAM amp -> cab IR -> pan] -> palm-mute filter/gain
//   -> voice EQ -> low cut / mid / high cut -> chorus + delay -> level -> master gain (+ plate room send)
// so the same tone settings sound the same, only the source (the DI) is better.
import { asset } from '../base';
import { NamEngine, IrNode, fetchModel, fetchIr } from 'neural-amp-modeler-wasm';
import type { ToneData, TrackKind } from '../model';
import { AMPS, DEFAULT_MASTER, DIV, pmStyleOf, noteRand } from '../studio';
import { buildTightener, schedulePlayPm } from '../playchain';

export const HQ_SR = 48000;

/** palm-mute treatment after the cab. The sampler already uses the staccato layer with a closing low-pass for palm mutes, so this is lighter than live. */
export const HQ_PM = {
  /** Joe's rule: palm mutes about 1.5 dB louder than the other notes */
  liftDb: 1.5,
  /** the palm closes the tone down to this many Hz (live: 550) */
  endHz: 900,
  /** the level then fades to this share of the lift (live: 0.45) */
  gainEnd: 0.7,
};

export interface PmEvent { t: number; pm: boolean; n: number; /** sounding length, s */ dur?: number }

export interface StemInput {
  kind: TrackKind;
  tone: ToneData;
  /** mono DI takes (1 = single, 2 = double-tracked left/right); for drums one stereo buffer instead */
  takes?: Float32Array[];
  stereo?: { L: Float32Array; R: Float32Array; sr: number };
  /** samples of the DI already include a mic'd cab: skip the cab IR */
  bypassCab?: boolean;
  /** the takes are the recorded DI (hq/sampler.ts): an electric guitar then uses its preset's `play` voicing, like live playback */
  sampled?: boolean;
  /** onsets with palm-mute flags (guitar) */
  pm?: PmEvent[];
  bpm: number;
  /** length of the stem in seconds */
  seconds: number;
}

export interface Stem { L: Float32Array; R: Float32Array }

const modelCache = new Map<string, Promise<string>>();
const irCache = new Map<string, Promise<AudioBuffer>>();
const cached = <T>(m: Map<string, Promise<T>>, key: string, make: () => Promise<T>) => {
  let p = m.get(key);
  if (!p) { p = make(); m.set(key, p); p.catch(() => m.delete(key)); }
  return p;
};

const dbl = (db: number) => Math.pow(10, db / 20);

/** Render one track's stem. `onProgress` gets 0..1; `signal` aborts between checkpoints. */
export async function renderStem(inp: StemInput, onProgress: (frac: number) => void = () => {}, signal?: AbortSignal): Promise<Stem> {
  const { kind, tone } = inp;
  const drums = kind === 'drums';
  const def = drums ? null : AMPS[tone.amp] ?? AMPS.clean;
  const length = Math.max(HQ_SR, Math.ceil(inp.seconds * HQ_SR));
  const ctx = new OfflineAudioContext(2, length, HQ_SR);
  const fx = tone.fx ?? {};
  const aborted = () => { if (signal?.aborted) throw new DOMException('Render cancelled', 'AbortError'); };

  // ---- source ----
  const src = ctx.createBufferSource();
  let takes = 1;
  if (drums) {
    const s = inp.stereo!;
    const buf = ctx.createBuffer(2, s.L.length, s.sr);
    buf.copyToChannel(s.L as Float32Array<ArrayBuffer>, 0); buf.copyToChannel(s.R as Float32Array<ArrayBuffer>, 1);
    src.buffer = buf; // the context resamples 44.1 kHz drums to 48 kHz
  } else {
    const t = inp.takes!;
    takes = Math.max(1, Math.min(2, t.length));
    const buf = ctx.createBuffer(takes, Math.max(...t.map((x) => x.length)), HQ_SR);
    for (let c = 0; c < takes; c++) buf.copyToChannel(t[c] as Float32Array<ArrayBuffer>, c);
    src.buffer = buf;
  }
  const input = ctx.createGain();
  src.connect(input);

  // ---- before the amp ----
  // recorded DI guitars: the same tightener, post EQ and makeup as live playback (studio.ts buildVoice), not the soundfont voicing
  const play = kind === 'guitar' && inp.sampled && def?.play ? def.play : null;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = play?.inHp ?? def?.hp ?? 20; hp.Q.value = 0.7;
  const comp = ctx.createDynamicsCompressor();
  const compAmt = drums ? 0 : fx.comp ?? 0;
  comp.threshold.value = compAmt ? -10 - compAmt * 25 : 0; comp.ratio.value = compAmt ? 2 + compAmt * 6 : 1; comp.attack.value = 0.005; comp.release.value = 0.12;
  const boostAmt = drums ? 0 : fx.boost ?? 0;
  const boost = ctx.createBiquadFilter(); boost.type = 'peaking'; boost.frequency.value = 720; boost.Q.value = 0.9; boost.gain.value = boostAmt ? Math.min(6, boostAmt * 0.6) : 0;
  const boostGain = ctx.createGain(); boostGain.gain.value = boostAmt ? dbl(boostAmt) : 1;
  const pre = ctx.createGain(); pre.gain.value = dbl((tone.gain ?? 0) + (def?.gain ?? 0) + (play?.trimDb ?? 0));
  input.connect(hp); hp.connect(comp); comp.connect(boost); boost.connect(boostGain); boostGain.connect(pre);

  // ---- amp + cab per take ----
  const merge = ctx.createGain();
  const nodesToDispose: { dispose(): Promise<void> }[] = [];
  let post: AudioNode;
  if (drums) post = pre;
  else {
    const split = ctx.createChannelSplitter(Math.max(2, takes));
    pre.connect(split);
    const engine = def?.model ? await NamEngine.attach(ctx, { assetBaseUrl: asset('/nam/') }) : null;
    for (let c = 0; c < takes; c++) {
      aborted();
      let node: AudioNode = ctx.createGain();
      split.connect(node, takes > 1 ? c : 0);
      if (play?.ts) { const ts = buildTightener(ctx, play.ts); node.connect(ts.input); node = ts.output; }
      else for (const [type, f, gain, q] of def?.preVoice ?? []) {
        const bq = ctx.createBiquadFilter(); bq.type = type; bq.frequency.value = f; bq.gain.value = gain; bq.Q.value = q;
        node.connect(bq); node = bq;
      }
      if (def?.model && engine) {
        const amp = await engine.createNode();
        await amp.loadModel(await cached(modelCache, def.model, () => fetchModel(asset(`/amps/${def.model}`))));
        node.connect(amp); node = amp; nodesToDispose.push(amp);
      }
      if (def?.ir && !inp.bypassCab) {
        const ir = new IrNode(ctx);
        const key = def.ir;
        ir.load(await cached(irCache, key, () => fetchIr(ctx, asset(`/amps/${key}`))), { mix: kind === 'bass' && !def.model ? 0.6 : 1 });
        node.connect(ir.input); node = ir.output;
      }
      const pan = ctx.createStereoPanner();
      pan.pan.value = takes > 1 ? [-1, 1][c] : 0; // two takes hard left and right
      const g = ctx.createGain(); g.gain.value = takes === 2 ? 0.75 : 1;
      node.connect(g); g.connect(pan); pan.connect(merge);
    }
    post = merge;
  }

  // ---- palm-mute shaping after the cab ----
  if (kind === 'guitar') {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 20000; lp.Q.value = 0.5;
    const pg = ctx.createGain(); pg.gain.value = 1;
    post.connect(lp); lp.connect(pg); post = pg;
    if (play?.ts) schedulePlayPm(lp.frequency, pg.gain, inp.pm, 0, 0);
    else schedulePm(lp.frequency, pg.gain, inp.pm ?? []);
  }
  if (play) {
    for (const [type, f, gain, q] of play.post) {
      const bq = ctx.createBiquadFilter(); bq.type = type; bq.frequency.value = f; bq.gain.value = gain; bq.Q.value = q;
      post.connect(bq); post = bq;
    }
    const mk = ctx.createGain(); mk.gain.value = dbl(play.makeupDb);
    post.connect(mk); post = mk;
  } else if (!drums && def?.voice?.length) {
    for (const [type, f, gain, q] of def.voice) {
      const bq = ctx.createBiquadFilter(); bq.type = type; bq.frequency.value = f; bq.gain.value = gain; bq.Q.value = q;
      post.connect(bq); post = bq;
    }
  }

  // ---- track EQ, pedals, level ----
  const lowCut = ctx.createBiquadFilter(); lowCut.type = 'highpass'; lowCut.frequency.value = drums ? 20 : fx.lowCut ?? (kind === 'bass' ? 30 : 70);
  const mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 800; mid.Q.value = 0.8; mid.gain.value = drums ? 0 : fx.mid ?? 0;
  const highCut = ctx.createBiquadFilter(); highCut.type = 'lowpass'; highCut.frequency.value = drums ? 20000 : fx.highCut ?? (kind === 'bass' ? 6000 : 10000); highCut.Q.value = 0.6;
  post.connect(lowCut); lowCut.connect(mid); mid.connect(highCut);
  const level = ctx.createGain(); level.gain.value = dbl(tone.level ?? 0);
  highCut.connect(level);
  const chorusAmt = drums ? 0 : fx.chorus ?? 0;
  if (chorusAmt) {
    const wet = ctx.createGain(); wet.gain.value = chorusAmt;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.8;
    const cs = ctx.createChannelSplitter(2), cm = ctx.createChannelMerger(2);
    highCut.connect(cs);
    for (let c = 0; c < 2; c++) {
      const d = ctx.createDelay(0.05); d.delayTime.value = 0.012;
      const depth = ctx.createGain(); depth.gain.value = c === 0 ? 0.0035 : -0.0035;
      lfo.connect(depth); depth.connect(d.delayTime);
      cs.connect(d, c); d.connect(cm, 0, c);
    }
    lfo.start();
    cm.connect(wet); wet.connect(level);
  }
  const delayAmt = drums ? 0 : fx.delay ?? 0;
  if (delayAmt) {
    const delay = ctx.createDelay(2), fb = ctx.createGain(), wet = ctx.createGain(), dlp = ctx.createBiquadFilter();
    delay.delayTime.value = Math.min(1.9, (60 / inp.bpm) * (DIV[fx.delayDiv ?? '8d'] ?? 0.75));
    fb.gain.value = Math.min(0.85, fx.delayFb ?? 0.35); wet.gain.value = delayAmt;
    dlp.type = 'lowpass'; dlp.frequency.value = 3500;
    highCut.connect(delay); delay.connect(dlp); dlp.connect(fb); fb.connect(delay); dlp.connect(wet); wet.connect(level);
  }

  // ---- master: dry through the master volume, a send into the plate room ----
  const out = ctx.createGain(); out.gain.value = DEFAULT_MASTER.volume;
  level.connect(out); out.connect(ctx.destination);
  const sendAmt = drums ? 0.05 : fx.reverb ?? def?.reverb ?? 0.1;
  if (sendAmt > 0) {
    const send = ctx.createGain(); send.gain.value = sendAmt * DEFAULT_MASTER.reverb;
    const room = new IrNode(ctx);
    room.load(await cached(irCache, 'plate.wav', () => fetchIr(ctx, asset('/amps/plate.wav'))), { mix: 1 });
    level.connect(send); send.connect(room.input); room.output.connect(ctx.destination);
  }

  // ---- render, with a checkpoint every 10 s of audio ----
  src.start(0);
  const done = new Promise<AudioBuffer>((resolve, reject) => {
    const total = length / HQ_SR;
    for (let t = 10; t < total; t += 10) {
      ctx.suspend(t).then(() => {
        onProgress(Math.min(0.99, t / total));
        if (signal?.aborted) { reject(new DOMException('Render cancelled', 'AbortError')); return; }
        void ctx.resume();
      }).catch(() => { /* a checkpoint past the end */ });
    }
    ctx.startRendering().then(resolve, reject);
  });
  let buf: AudioBuffer;
  try { buf = await done; } finally { for (const n of nodesToDispose) void n.dispose().catch(() => {}); }
  onProgress(1);
  const L = new Float32Array(buf.length), R = new Float32Array(buf.length);
  buf.copyFromChannel(L, 0); buf.copyFromChannel(R, 1);
  return { L, R };
}

/** Darken and ease off each palm-muted note after the amp (the live version is StudioEngine.schedulePm) */
function schedulePm(f: AudioParam, g: AudioParam, ev: PmEvent[]) {
  const PMF = pmStyleOf().post;
  const lift = dbl(HQ_PM.liftDb);
  f.setValueAtTime(20000, 0); g.setValueAtTime(1, 0);
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i];
    const tt = Math.max(0, e.t - (e.pm ? PMF.lead : 0));
    if (e.pm) {
      f.setValueAtTime(PMF.start * (0.85 + 0.27 * noteRand(i, 5)), tt);
      f.setTargetAtTime(HQ_PM.endHz * (0.9 + 0.2 * noteRand(i, 6)), tt + 0.004, PMF.tau * (0.85 + 0.35 * noteRand(i, 7)));
      g.setTargetAtTime(lift * (0.97 + 0.06 * noteRand(i, 8)), tt, 0.001);
      g.setTargetAtTime(HQ_PM.gainEnd * lift, tt + PMF.gainDelay, PMF.gainTau);
    } else {
      f.setValueAtTime(20000, tt);
      g.setTargetAtTime(1, tt, 0.001);
    }
  }
}
