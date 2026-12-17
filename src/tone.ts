// Master tone rack. alphaTab's synth plays every track through one audio
// node, so we catch that node when it connects to the speakers and route it
// through our own effects chain instead.

export interface RackSettings {
  on: boolean;
  drive: number; // 0..1
  bass: number; // dB -12..12
  mid: number;
  treble: number;
  presence: number; // dB 0..12
  reverb: number; // 0..1 wet
  volume: number; // 0..1.5
}
export const DEFAULT_RACK: RackSettings = { on: true, drive: 0, bass: 1, mid: 0, treble: 0, presence: 1, reverb: 0.1, volume: 1 };

interface Chain {
  ctx: BaseAudioContext;
  input: GainNode;
  pre: GainNode;
  shaper: WaveShaperNode;
  low: BiquadFilterNode; mid: BiquadFilterNode; high: BiquadFilterNode; pres: BiquadFilterNode;
  dry: GainNode; wet: GainNode; conv: ConvolverNode; out: GainNode; limiter: DynamicsCompressorNode;
}

let chain: Chain | null = null;
let settings: RackSettings = loadRack();

function loadRack(): RackSettings {
  try { return { ...DEFAULT_RACK, ...JSON.parse(localStorage.getItem('bts-rack2') || '{}') }; } catch { return { ...DEFAULT_RACK }; }
}

function curve(amount: number) {
  const k = amount * 120;
  const n = 2048;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    c[i] = k === 0 ? x : ((1 + k / 100) * x) / (1 + (k / 100) * Math.abs(x)) * (Math.PI / 3 + 0.1) / (Math.PI / 3 + 0.1);
  }
  // soft clip with tanh for higher gain
  if (k > 0) for (let i = 0; i < n; i++) { const x = (i * 2) / n - 1; c[i] = Math.tanh(x * (1 + amount * 12)) / Math.tanh(1 + amount * 12); }
  return c;
}

function impulse(ctx: BaseAudioContext, seconds = 1.8) {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  return buf;
}

function build(ctx: BaseAudioContext, dest: AudioNode): Chain {
  const input = ctx.createGain();
  const pre = ctx.createGain();
  const shaper = ctx.createWaveShaper();
  shaper.oversample = '4x';
  const low = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 180;
  const mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 800; mid.Q.value = 0.8;
  const high = ctx.createBiquadFilter(); high.type = 'highshelf'; high.frequency.value = 3200;
  const pres = ctx.createBiquadFilter(); pres.type = 'peaking'; pres.frequency.value = 5000; pres.Q.value = 1.2;
  const dry = ctx.createGain(); const wet = ctx.createGain();
  const conv = ctx.createConvolver(); conv.buffer = impulse(ctx);
  const out = ctx.createGain();
  // brickwall-style limiter so EQ boosts never clip the speakers
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.12;
  input.gain.value = 0.8;
  input.connect(pre); pre.connect(shaper); shaper.connect(low); low.connect(mid); mid.connect(high); high.connect(pres);
  pres.connect(dry); pres.connect(conv); conv.connect(wet);
  dry.connect(out); wet.connect(out);
  out.connect(limiter);
  origConnect.call(limiter, dest);
  return { ctx, input, pre, shaper, low, mid, high, pres, dry, wet, conv, out, limiter };
}

function apply() {
  if (!chain) return;
  const s = settings;
  const t = chain.ctx.currentTime;
  const on = s.on;
  chain.pre.gain.setTargetAtTime(on ? 1 + s.drive * 2 : 1, t, 0.02);
  chain.shaper.curve = on && s.drive > 0.01 ? curve(s.drive) : null;
  chain.low.gain.setTargetAtTime(on ? s.bass : 0, t, 0.02);
  chain.mid.gain.setTargetAtTime(on ? s.mid : 0, t, 0.02);
  chain.high.gain.setTargetAtTime(on ? s.treble : 0, t, 0.02);
  chain.pres.gain.setTargetAtTime(on ? s.presence : 0, t, 0.02);
  chain.wet.gain.setTargetAtTime(on ? s.reverb * 0.6 : 0, t, 0.02);
  chain.dry.gain.setTargetAtTime(1 - (on ? s.reverb * 0.3 : 0), t, 0.02);
  // keep loudness in check when the drive is up
  chain.out.gain.setTargetAtTime(s.volume * (on ? 1 / (1 + s.drive * 1.2) : 1), t, 0.02);
}

export function getRack() { return { ...settings }; }
export function setRack(patch: Partial<RackSettings>) {
  settings = { ...settings, ...patch };
  localStorage.setItem('bts-rack2', JSON.stringify(settings));
  apply();
}

const origConnect = AudioNode.prototype.connect as any;
let installed = false;
export function installToneRack() {
  if (installed) return;
  installed = true;
  (AudioNode.prototype as any).connect = function (this: AudioNode, dest: any, ...rest: any[]) {
    if (dest instanceof AudioDestinationNode && typeof AudioWorkletNode !== 'undefined' && this instanceof AudioWorkletNode) {
      if (!chain || chain.ctx !== this.context) { chain = build(this.context, dest); apply(); }
      return origConnect.call(this, chain.input, ...rest);
    }
    if (dest instanceof AudioDestinationNode && this instanceof ScriptProcessorNode) {
      if (!chain || chain.ctx !== this.context) { chain = build(this.context, dest); apply(); }
      return origConnect.call(this, chain.input, ...rest);
    }
    return origConnect.call(this, dest, ...rest);
  };
}
