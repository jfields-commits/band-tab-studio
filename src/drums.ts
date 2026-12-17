import { exclusive } from './renderlock';
// Drum engine: records each kit piece once at a few strengths (from the kit's sound file),
// then plays the song's drum part from those hits with small human variations, mixed like a
// record (separate kick, snare, toms and cymbals, room mics, bus compression).
import * as alphaTab from '@coderline/alphatab';

export interface KitDef {
  label: string;
  note: string;
  file: string; // /kits/<file>.sf3
  preset: number; // drum kit number inside the file
  room: number; // room mic level
  roomSize: number; // seconds
  roomSmash: number; // 0..1 how hard the room mics are compressed
  kickClick: number; // dB of beater click
  kickLow: number; // dB of low thump
  snareBody: number; // dB at 200 Hz
  snareCrack: number; // dB at 5 kHz
  glue: number; // 0..1 drum bus compression
  drive: number; // 0..1 tape-style saturation
  tight: number; // 0..1 shortens ringing (gate)
}

export const KITS: Record<string, KitDef> = {
  garage: { label: 'Garage room', note: 'Roomy, natural – Midwest emo, indie', file: 'gu-std', preset: 0, room: 0.9, roomSize: 1.1, roomSmash: 0.3, kickClick: 0, kickLow: 2, snareBody: 2, snareCrack: 1, glue: 0.3, drive: 0.15, tight: 0 },
  punchy: { label: 'Punchy studio', note: 'Tight and bright – emo, pop punk', file: 'gu-std', preset: 0, room: 0.4, roomSize: 0.7, roomSmash: 0.4, kickClick: 3, kickLow: 3, snareBody: 1, snareCrack: 3, glue: 0.5, drive: 0.2, tight: 0.2 },
  hardcore: { label: 'Hardcore room', note: 'Big smashed room mics – hardcore, punk', file: 'gu-std', preset: 0, room: 1.2, roomSize: 0.9, roomSmash: 0.9, kickClick: 2, kickLow: 3, snareBody: 3, snareCrack: 2, glue: 0.7, drive: 0.45, tight: 0.1 },
  djent: { label: 'Tight modern', note: 'Clicky kick, dry and gated – djent, metalcore', file: 'gu-std', preset: 0, room: 0.15, roomSize: 0.5, roomSmash: 0.5, kickClick: 8, kickLow: 4, snareBody: 1, snareCrack: 4, glue: 0.6, drive: 0.25, tight: 0.7 },
  numetal: { label: 'Big nu metal', note: 'Huge low end and fat snare – nu metal, alt metal', file: 'gu-std', preset: 0, room: 0.6, roomSize: 0.8, roomSmash: 0.6, kickClick: 4, kickLow: 6, snareBody: 4, snareCrack: 2, glue: 0.65, drive: 0.35, tight: 0.3 },
  muse: { label: 'Natural kit', note: 'Plain, lightly mixed kit', file: 'gu-std', preset: 0, room: 0.45, roomSize: 0.7, roomSmash: 0.3, kickClick: 2, kickLow: 2, snareBody: 1, snareCrack: 2, glue: 0.4, drive: 0.15, tight: 0.1 },
  jazz: { label: 'Jazz kit', note: 'Open, light and roomy', file: 'gu-std', preset: 0, room: 0.7, roomSize: 1.0, roomSmash: 0.1, kickClick: 0, kickLow: 0, snareBody: 1, snareCrack: 0, glue: 0.2, drive: 0, tight: 0 },
  brush: { label: 'Soft kit', note: 'Soft and quiet, for ballads', file: 'gu-std', preset: 0, room: 0.7, roomSize: 1.0, roomSmash: 0.1, kickClick: 0, kickLow: 0, snareBody: 0, snareCrack: 0, glue: 0.2, drive: 0, tight: 0 },
};

type Bus = 'kick' | 'snare' | 'toms' | 'cym';
const CRASH_KEYS = [49, 57, 55, 52];
const CRASH_LEVEL = 0.45; // about -7 dB
// MIDI drum keys -> which hit to play and which channel of the drum mix it goes to
const PIECES: { art: string; key: number; bus: Bus; len: number; also: number[] }[] = [
  { art: 'Kick (hit) 2', key: 36, bus: 'kick', len: 0.8, also: [35] },
  { art: 'Snare (hit)', key: 38, bus: 'snare', len: 1.0, also: [40, 37, 91] },
  { art: 'Hi-Hat (closed)', key: 42, bus: 'cym', len: 0.5, also: [] },
  { art: 'Hi-Hat (open)', key: 46, bus: 'cym', len: 1.6, also: [92] },
  { art: 'Pedal Hi-Hat (hit)', key: 44, bus: 'cym', len: 0.5, also: [] },
  { art: 'High Tom (hit)', key: 48, bus: 'toms', len: 1.3, also: [50] },
  { art: 'Mid Tom (hit)', key: 47, bus: 'toms', len: 1.3, also: [45] },
  { art: 'Very Low Tom (hit)', key: 43, bus: 'toms', len: 1.5, also: [41] },
  { art: 'Crash high (hit)', key: 49, bus: 'cym', len: 2.6, also: [57, 55, 52] },
  { art: 'Ride (middle)', key: 51, bus: 'cym', len: 2.2, also: [59, 93] },
  { art: 'Ride (bell)', key: 53, bus: 'cym', len: 2.2, also: [] },
];
const LAYERS = [{ dy: 'p', vel: 47 }, { dy: 'mf', vel: 79 }, { dy: 'ff', vel: 111 }, { dy: 'fff', vel: 127 }];
const SR = 44100;

interface Shot { buf: AudioBuffer; vel: number }
const shotCache = new Map<string, Promise<Map<number, Shot[]>>>();

function shotsTex() {
  const bars: string[] = [];
  for (const p of PIECES) for (const l of LAYERS) bars.push(`"${p.art}".4 { dy ${l.dy} } r.4 r.4 r.4`);
  return ['\\title "shots"', '\\tempo 120', '\\track "Drums"', '\\instrument percussion', '\\staff { score }', '\\clef neutral', '\\articulation defaults', bars.join(' |\n')].join('\n');
}

/** Render each piece of a kit, at each strength, to separate one-shot buffers */
async function recordKit(api: alphaTab.AlphaTabApi, kit: KitDef): Promise<Map<number, Shot[]>> {
  const imp = new alphaTab.importer.AlphaTexImporter();
  imp.initFromString(shotsTex(), api.settings);
  const score = imp.readScore();
  score.tracks[0].playbackInfo.program = kit.preset;
  const sf = new Uint8Array(await (await fetch(`/kits/${kit.file}.sf3`)).arrayBuffer());
  const o = new alphaTab.synth.AudioExportOptions();
  o.sampleRate = SR; o.soundFonts = [sf]; o.metronomeVolume = 0; o.masterVolume = 1;
  // exportAudio builds its MIDI from api.score right away, so swap our hit list in for that call
  const anyApi = api as any;
  const chunks: Float32Array[] = await exclusive(async () => {
    const real = anyApi._score;
    anyApi._score = score;
    const got: Float32Array[] = [];
    try {
      const ex = await api.exportAudio(o);
      try { for (;;) { const c = await ex.render(5000); if (!c) break; got.push(c.samples); } } finally { ex.destroy(); }
    } finally { if (anyApi._score === score) anyApi._score = real; }
    return got;
  });
  const all = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let off = 0; for (const c of chunks) { all.set(c, off); off += c.length; }
  const barLen = 2 * SR; // one bar at 120 BPM
  const out = new Map<number, Shot[]>();
  let bar = 0;
  for (const p of PIECES) {
    const list: Shot[] = [];
    for (const l of LAYERS) {
      const len = Math.min(barLen, Math.floor(p.len * SR));
      const buf = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: SR });
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      const start = bar * barLen * 2;
      for (let i = 0; i < len; i++) {
        const fade = i > len - 2000 ? (len - i) / 2000 : 1;
        L[i] = (all[start + i * 2] ?? 0) * fade; R[i] = (all[start + i * 2 + 1] ?? 0) * fade;
      }
      trimRepeat(buf);
      list.push({ buf, vel: l.vel });
      bar++;
    }
    out.set(p.key, list);
    for (const k of p.also) out.set(k, list);
  }
  return out;
}

/** The synth sometimes sounds a hit a second time a moment later; cut each one-shot before any repeat */
function trimRepeat(buf: AudioBuffer) {
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  const win = 220; // 5 ms
  const peaks: number[] = [];
  for (let i = 0; i < L.length; i += win) { let m = 0; for (let k = i; k < Math.min(L.length, i + win); k++) m = Math.max(m, Math.abs(L[k]), Math.abs(R[k])); peaks.push(m); }
  const first = Math.max(...peaks.slice(0, 8));
  if (first <= 0) return;
  for (let j = 8; j < peaks.length; j++) {
    const before = Math.max(peaks[j - 1], peaks[j - 2] ?? 0);
    if (peaks[j] > 0.25 * first && peaks[j] > 2.5 * before) {
      const cut = (j - 1) * win, fade = 132;
      for (let i = Math.max(0, cut - fade); i < L.length; i++) {
        const g = i >= cut ? 0 : (cut - i) / fade;
        L[i] *= g; R[i] *= g;
      }
      return;
    }
  }
}

function keyBus(key: number): Bus {
  const p = PIECES.find((x) => x.key === key || x.also.includes(key));
  return p?.bus ?? (key < 40 ? 'kick' : key < 41 ? 'snare' : key < 51 ? 'toms' : 'cym');
}

function roomImpulse(ctx: BaseAudioContext, seconds: number) {
  const len = Math.floor(seconds * ctx.sampleRate);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      const n = Math.random() * 2 - 1;
      lp += (n - lp) * (0.25 + 0.5 * Math.exp(-t * 6)); // gets darker over time
      d[i] = lp * Math.exp((-6.9 * t) / seconds) * (t < 0.004 ? t / 0.004 : 1);
    }
    // a few early reflections
    for (const [ms, g] of [[7, 0.6], [11, 0.45], [17, 0.35], [23, 0.3]]) { const k = Math.floor((ms + ch * 1.7) * ctx.sampleRate / 1000); if (k < len) d[k] += g; }
  }
  return buf;
}

function seeded(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function gauss(r: () => number) { return Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r()); }

export interface DrumHit { time: number; key: number; vel: number; beatPos: number }

/** Drum hits of a track, with repeats played out, from the same MIDI alphaTab plays */
export function drumHits(api: alphaTab.AlphaTabApi, trackIndex: number): { hits: DrumHit[]; duration: number } {
  const score = api.score!;
  const mf = new alphaTab.midi.MidiFile();
  const gen = new alphaTab.midi.MidiFileGenerator(score, api.settings, new alphaTab.midi.AlphaSynthMidiFileHandler(mf));
  gen.generate();
  const ch = score.tracks[trackIndex].playbackInfo.primaryChannel;
  const events = [...mf.events].sort((a, b) => a.tick - b.tick);
  const div = mf.division || 960;
  let tempoUs = 500000, lastTick = 0, time = 0;
  const hits: DrumHit[] = [];
  let endTick = 0;
  for (const e of events) {
    time += ((e.tick - lastTick) / div) * (tempoUs / 1e6);
    lastTick = e.tick;
    endTick = Math.max(endTick, e.tick);
    if (e instanceof alphaTab.midi.TempoChangeEvent) tempoUs = e.microSecondsPerQuarterNote;
    else if (e instanceof alphaTab.midi.NoteOnEvent && (e as any).channel === ch && (e as any).noteVelocity > 0) {
      hits.push({ time, key: (e as any).noteKey, vel: (e as any).noteVelocity, beatPos: (e.tick % div) / div });
    }
  }
  return { hits, duration: time + 2.5 };
}

/** Render a drum part with a kit into a stereo buffer */
export async function renderDrums(api: alphaTab.AlphaTabApi, trackIndex: number, kitId: string, human: number, totalSeconds: number): Promise<AudioBuffer> {
  const kit = KITS[kitId] ?? KITS.punchy;
  if (!shotCache.has(kitId)) shotCache.set(kitId, recordKit(api, kit));
  const shots = await shotCache.get(kitId)!;
  const { hits, duration } = drumHits(api, trackIndex);
  if (location.hostname === 'localhost') {
    const peaks: Record<number, number[]> = {};
    for (const [k, list] of shots) peaks[k] = list.map((sh: any) => { const d = (sh.buf ?? sh).getChannelData(0); let m = 0; for (let i = 0; i < d.length; i += 10) m = Math.max(m, Math.abs(d[i]) || 0); return +m.toFixed(3); });
    (window as any).__drumShots = shots; (window as any).__drumDebug = { hits: hits.length, firstHits: hits.slice(0, 5), keys: [...new Set(hits.map((h) => h.key))], shotKeys: [...shots.keys()], peaks };
  }
  const len = Math.ceil(Math.max(duration, totalSeconds) * SR);
  const ctx = new OfflineAudioContext(2, Math.max(len, SR), SR);
  // channels of the drum mix
  const buses: Record<Bus, { in: GainNode; room: GainNode }> = {} as any;
  const drumBus = ctx.createGain();
  const roomIn = ctx.createGain();
  const roomConv = ctx.createConvolver(); roomConv.buffer = roomImpulse(ctx, kit.roomSize);
  const roomComp = ctx.createDynamicsCompressor();
  roomComp.threshold.value = -10 - kit.roomSmash * 30; roomComp.ratio.value = 4 + kit.roomSmash * 16; roomComp.attack.value = 0.005; roomComp.release.value = 0.12;
  const roomOut = ctx.createGain(); roomOut.gain.value = kit.room * (1 + kit.roomSmash);
  roomIn.connect(roomConv); roomConv.connect(roomComp); roomComp.connect(roomOut); roomOut.connect(drumBus);
  const eq = (type: BiquadFilterType, f: number, g: number, q = 0.8) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.gain.value = g; b.Q.value = q; return b; };
  const chain = (nodes: AudioNode[]) => { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes; };
  const make = (bus: Bus, nodes: AudioNode[], roomSend: number) => {
    const input = ctx.createGain();
    const n = chain([input, ...nodes]);
    n[n.length - 1].connect(drumBus);
    const room = ctx.createGain(); room.gain.value = roomSend;
    input.connect(room); room.connect(roomIn);
    buses[bus] = { in: input, room };
  };
  const comp = (thr: number, ratio: number, atk: number, rel: number) => { const c = ctx.createDynamicsCompressor(); c.threshold.value = thr; c.ratio.value = ratio; c.attack.value = atk; c.release.value = rel; c.knee.value = 4; return c; };
  make('kick', [eq('highpass', 30, 0), eq('peaking', 60, kit.kickLow, 1.2), eq('peaking', 380, -5, 1), eq('peaking', 4000, kit.kickClick, 1.4), comp(-16, 4, 0.008, 0.1)], 0.12);
  make('snare', [eq('highpass', 90, 0), eq('peaking', 200, kit.snareBody, 1.1), eq('peaking', 900, -2, 1), eq('highshelf', 5000, kit.snareCrack), comp(-14, 3, 0.004, 0.12)], 0.55);
  make('toms', [eq('highpass', 55, 0), eq('peaking', 450, -4, 1), eq('peaking', 3500, 2, 1)], 0.4);
  make('cym', [eq('highpass', 280, 0), eq('highshelf', 9000, 1), eq('peaking', 3000, -1.5, 0.8)], 0.3);
  // bus glue + parallel smash + tape-ish drive
  const glue = comp(-12 - kit.glue * 10, 2 + kit.glue * 3, 0.01, 0.15);
  const smash = comp(-30, 12, 0.002, 0.08);
  const smashGain = ctx.createGain(); smashGain.gain.value = kit.glue * 0.5;
  const shaper = ctx.createWaveShaper();
  if (kit.drive > 0) { const c = new Float32Array(1024); const k = 1 + kit.drive * 4; for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); } shaper.curve = c; }
  const out = ctx.createGain(); out.gain.value = 0.9;
  drumBus.connect(glue); glue.connect(shaper); drumBus.connect(smash); smash.connect(smashGain); smashGain.connect(shaper);
  shaper.connect(out); out.connect(ctx.destination);

  const r = seeded(hits.length * 7919 + Math.round(totalSeconds * 13));
  let hatIdx = 0;
  for (const hit of hits) {
    const list = shots.get(hit.key) ?? shots.get(38)!;
    const bus = keyBus(hit.key);
    // humanize: a little looser on cymbals, accents that follow the groove
    let vel = hit.vel;
    if (bus === 'cym' && (hit.key === 42 || hit.key === 44 || hit.key === 51)) {
      const onBeat = hit.beatPos < 0.02 || hit.beatPos > 0.98;
      const onHalf = Math.abs(hit.beatPos - 0.5) < 0.02;
      vel *= onBeat ? 1 + 0.08 * human : onHalf ? 1 - 0.06 * human : 1 - 0.14 * human;
      hatIdx++;
    }
    vel *= 1 + gauss(r) * 0.06 * human;
    vel = Math.max(10, Math.min(127, vel));
    // crashes: pick a lighter sample than the written hit (softer hits are smoother, not just quieter)
    const isCrash = CRASH_KEYS.includes(hit.key) && !(globalThis as any).__crashOld;
    const pickVel = isCrash ? Math.min(vel, 92) : vel;
    let best = list[0];
    for (const s of list) if (Math.abs(s.vel - pickVel) < Math.abs(best.vel - pickVel)) best = s;
    const jitter = gauss(r) * (bus === 'kick' ? 0.0018 : bus === 'snare' ? 0.0025 : 0.0035) * human;
    const t = Math.max(0, hit.time + jitter);
    const src = ctx.createBufferSource();
    src.buffer = best.buf;
    src.playbackRate.value = 1 + gauss(r) * 0.006 * human; // no two hits exactly alike
    const g = ctx.createGain();
    g.gain.value = Math.pow(vel / best.vel, 1.3);
    let last: AudioNode = g;
    if (isCrash) {
      // sit back in the mix, bloom in over a few ms instead of slapping, and take the harsh top off
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(Math.min(1.1, Math.pow(vel / best.vel, 1.3)) * CRASH_LEVEL, t + 0.01);
      const tame = ctx.createBiquadFilter(); tame.type = 'lowpass'; tame.frequency.value = 7000; tame.Q.value = 0.5;
      g.connect(tame); last = tame;
    }
    if (kit.tight > 0 && bus !== 'cym') {
      const gate = ctx.createGain();
      const dur = best.buf.duration * (1 - kit.tight * 0.6);
      gate.gain.setValueAtTime(1, t);
      gate.gain.setTargetAtTime(0, t + dur * 0.5, dur * 0.25);
      last.connect(gate); last = gate;
    }
    src.connect(g); last.connect(buses[bus].in);
    src.start(t);
  }
  void hatIdx;
  return ctx.startRendering();
}

if (typeof location !== 'undefined' && location.hostname === 'localhost') (globalThis as any).__renderDrums = renderDrums;
