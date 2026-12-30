import { asset } from './base';
import { SmoothClock } from './playline';
import { exclusive, exportScore } from './renderlock';
import { audioReady } from './audiounlock';
import { guideEvents } from './guide';
// Studio tone engine.
// Guitar and bass are rendered from the tab as clean "DI" takes (with human picking
// dynamics, and a second take for double-tracking), then played through real amp
// captures (Neural Amp Modeler), speaker cabinet recordings and pedals. Drums come from
// the drum engine (drums.ts). alphaTab follows our playback for the cursor.
import * as alphaTab from '@coderline/alphatab';
import { NamEngine, NamNode, IrNode, fetchModel, fetchIr } from 'neural-amp-modeler-wasm';
import type { ToneData, TrackKind, Fx } from './model';
import { renderDrums, prefetchKit, KITS } from './drums';
import { getCached, putCached, hashKey, warmCache } from './audiocache';
import { buildTightener, schedulePlayPm, isSampledAmp, dbToLin, PLAY_PM, PLAY_PM_CLEAN, type PlayVoicing, type PlayPmEvent } from './playchain';
import { renderPlayTakes, prefetchPlayBank, warmWorkers, headEvents } from './hq/takes';
import { trackEvents, generateMidi, type NoteEvent, type SongMidi } from './hq/events';
import { connectPicks, pmOnsets } from './hq/schedule';

export interface AmpDef {
  /** fixed EQ after the cab that voices the amp like a mic'd real cab: [type, Hz, dB, Q] */
  voice?: [BiquadFilterType, number, number, number][];
  /** EQ before the amp, like a boost pedal's mid hump */
  preVoice?: [BiquadFilterType, number, number, number][];
  label: string;
  kinds: TrackKind[];
  program: number;
  model?: string;
  ir?: string;
  gain: number;
  hp?: number;
  reverb: number;
  double: boolean;
  note: string;
  /** heavier voicing used when the guitar is played from the recorded DI samples (see playchain.ts); the GM fallback ignores it */
  play?: PlayVoicing;
}


/**
 * Re-time a take note by note: each note is moved by its own small offset (around 11 ms late, give or take
 * 5 ms), with short crossfades at the joins. Notes keep their sound, only their timing loosens up.
 */
function humanizeTake(x: Float32Array, sr: number, onsets: number[], seed: number, base = 0.012, spread = 0.008): Float32Array {
  const fade = Math.round(0.003 * sr);
  let st = seed * 2654435761 >>> 0;
  const rnd = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; };
  const out = new Float32Array(x.length + Math.round((base + spread) * sr) + fade);
  const cuts = [0, ...onsets.map((t) => Math.round(t * sr)).filter((c) => c > 0 && c < x.length), x.length];
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = Math.max(0, cuts[i] - fade), b = Math.min(x.length, cuts[i + 1] + fade);
    const shift = Math.round((base + (rnd() * 2 - 1) * spread) * sr);
    for (let k = a; k < b; k++) {
      let g = 1;
      if (i > 0 && k < cuts[i] + fade) g = (k - a) / (2 * fade);
      if (i < cuts.length - 2 && k > cuts[i + 1] - fade) g = Math.min(g, (b - k) / (2 * fade));
      const o = k + shift;
      if (o >= 0 && o < out.length) out[o] += g * x[k];
    }
  }
  return out;
}

/** Note start times (seconds) on one MIDI channel of a score */
function noteOnTimes(score: alphaTab.model.Score, settings: alphaTab.Settings, ch: number): number[] {
  return noteOns(score, settings, ch).map((o) => o.t);
}
/** Note starts with how many notes sound together (1 = single note, 2+ = chord) */
function noteOns(score: alphaTab.model.Score, settings: alphaTab.Settings, ch: number): { t: number; n: number }[] {
  const mf = new alphaTab.midi.MidiFile();
  const gen = new alphaTab.midi.MidiFileGenerator(score, settings, new alphaTab.midi.AlphaSynthMidiFileHandler(mf));
  gen.generate();
  const events = [...mf.events].sort((a, b) => a.tick - b.tick);
  const div = mf.division || 960;
  let tempoUs = 500000, lastTick = 0, time = 0;
  const out: { t: number; n: number }[] = [];
  for (const e of events) {
    time += ((e.tick - lastTick) / div) * (tempoUs / 1e6);
    lastTick = e.tick;
    if (e instanceof alphaTab.midi.TempoChangeEvent) tempoUs = e.microSecondsPerQuarterNote;
    else if (e instanceof alphaTab.midi.NoteOnEvent && (e as any).channel === ch && (e as any).noteVelocity > 0) {
      if (!out.length || time - out[out.length - 1].t > 0.005) out.push({ t: time, n: 1 });
      else out[out.length - 1].n++;
    }
  }
  return out;
}

/** palm-mute feel, measured against real palm-muted chugs: highs close down fast after the pick, the level eases off */
/**
 * Palm-mute styles. 'tight' matches Songsterr (measured on the same song): a palm-muted note keeps nearly the
 * same tone as an open one and holds its level, while open notes ring and ease off ~5 dB. 'dark' is the
 * darkening, fading chug measured from a real recording.
 */
export const PM_STYLES = {
  tight: { pre: { tauF: 0.02, fLow: 20000, fHigh: 20000, tauA: 1, floor: 1, gain: 1, rise: 0.005 },
           post: { start: 20000, end: 20000, tau: 0.03, gainEnd: 1, gainDelay: 0.02, gainTau: 0.06, lead: 0.01, boost: 0.72, single: 1.22 } },
  dark: { pre: { tauF: 0.02, fLow: 300, fHigh: 3500, tauA: 0.12, floor: 0.1, gain: 1, rise: 0.005 },
          post: { start: 5200, end: 550, tau: 0.03, gainEnd: 0.45, gainDelay: 0.025, gainTau: 0.08, lead: 0.01, boost: (globalThis as any).__pmBoost ?? 0.8, single: (globalThis as any).__pmSingle ?? 1.7 } },
};
/** Keep the soundfont fallback ringing after the pick. Recorded notes use their own decay. */
const OPEN = { end: 0.82, delay: 0.075, tau: 0.10, ...((globalThis as any).__open ?? {}) };
// the band always wants the darker chug
export const pmStyleOf = (_tone?: ToneData) => PM_STYLES.dark;
/** repeatable 0..1 random per note, so each pick differs a little but renders the same every time */
export const noteRand = (i: number, salt: number) => { let x = (i * 374761393 + salt * 668265263) >>> 0; x = (x ^ (x >>> 13)) * 1274126177 >>> 0; return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
/** after-the-amp palm mute: filter opens at start Hz and closes toward end Hz; level eases to gainEnd */

/** Interleaved stereo: a filter that starts bright at the pick and closes quickly, plus a gentle level decay */
function shapePalmMute(x: Float32Array, sr: number, starts: number[], PM: typeof PM_STYLES.tight.pre) {
  let yL = 0, yR = 0, y2L = 0, y2R = 0, si = 0, last = -1, idx = -1;
  // per-pick variation: no two picks hit exactly the same way (a fixed attack sounds like a machine gun)
  let rise = PM.rise, hit = 1, fHigh = PM.fHigh, tauF = PM.tauF;
  const frames = x.length / 2;
  for (let i = 0; i < frames; i++) {
    const t = i / sr;
    while (si < starts.length && starts[si] <= t) {
      last = starts[si]; idx = si; si++;
      rise = PM.rise * (0.5 + 0.9 * noteRand(idx, 1));
      hit = 0.89 + 0.23 * noteRand(idx, 2);
      fHigh = PM.fHigh * (0.8 + 0.35 * noteRand(idx, 3));
      tauF = PM.tauF * (0.8 + 0.45 * noteRand(idx, 4));
    }
    const dt = last < 0 ? 1 : t - last;
    const fc = PM.fLow + (fHigh - PM.fLow) * Math.exp(-dt / tauF);
    const a = Math.exp((-2 * Math.PI * fc) / sr);
    // the synth starts each note as a hard step from silence, which the distortion turns into a scratchy click;
    // a real pick rises over a couple of milliseconds, so ease each note in
    const r = dt < rise ? 0.5 - 0.5 * Math.cos((Math.PI * dt) / rise) : 1;
    const env = hit * r * (dt < 0.003 ? 1 : Math.max(PM.floor, Math.exp(-(dt - 0.003) / PM.tauA)));
    // two one-pole stages = a 12 dB/oct sweep, like the palm soaking up the string's overtones
    yL = (1 - a) * x[2 * i] + a * yL; y2L = (1 - a) * yL + a * y2L;
    yR = (1 - a) * x[2 * i + 1] + a * yR; y2R = (1 - a) * yR + a * y2R;
    x[2 * i] = env * y2L;
    x[2 * i + 1] = env * y2R;
  }
}
const concat = (parts: Float32Array[]) => { let n = 0; for (const p of parts) n += p.length; const out = new Float32Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

export const AMPS: Record<ToneData['amp'], AmpDef> = {
  clean: { label: 'Clean (Fender Deluxe)', kinds: ['guitar'], program: 27, model: 'deluxe-a2.nam', ir: 'celestion.wav', gain: 0, reverb: 0.22, double: false, note: 'Sparkly American clean',
    // the recorded guitar is dark: lift the top end back to a sparkly clean (the JC-120 stays on the soundfont, whose top end it needs)
    play: { inHp: 20, trimDb: 0, post: [['highshelf', 2500, 9, 0.7], ['peaking', 5000, 2, 0.8]], makeupDb: -1.1 } },
  jcclean: { label: 'Clean (Roland JC-120)', kinds: ['guitar'], program: 27, model: 'jc.nam', ir: 'celestion.wav', gain: 0, reverb: 0.2, double: false, note: 'Glassy, the Midwest emo twinkle amp' },
  crunch: { label: 'Crunch (Marshall JCM800)', kinds: ['guitar'], program: 27, model: 'jcm.nam', ir: 'celestion.wav', gain: 3, hp: 70, reverb: 0.12, double: true, note: 'Emo, punk, hardcore',
    // sampled DI: a little more push into the JCM800 and a light screamer hump, still crunchy (no clipper)
    play: { inHp: 80, trimDb: 3, ts: { hp: 150, low: [250, -2], hump: [1000, 6, 0.9], driveDb: 0, clip: 1, outDb: 0, lp: 7500 }, post: [['highpass', 90, 0, 0.7], ['peaking', 2800, 4, 0.9], ['peaking', 5000, 2, 0.9], ['lowpass', 9500, 0, 0.7]], makeupDb: -4.3 } },
  highgain: { label: 'Distortion (EVH 5153, boosted)', kinds: ['guitar'], program: 27, model: '5153.nam', ir: 'mesa.wav', gain: 4, hp: 110, reverb: 0.06, double: true, note: 'Djent, metalcore, nu metal',
    // voiced against a real mic'd distorted guitar: tighter low mids, more 500-800 Hz punch, less fizz
    preVoice: [['peaking', 720, 4, 0.9]],
    // then matched to Songsterr's distorted guitar (same song, same notes): steep cuts below ~95 Hz and above
    // ~5.8 kHz like a mixed rhythm guitar, more body at 180 Hz and bite at 2-4 kHz, less 650 Hz box
    voice: [['peaking', 210, -7.5, 1.0], ['peaking', 520, 2, 1.2], ['peaking', 650, 1.5, 0.9], ['peaking', 2600, -6, 0.7], ['lowpass', 5600, 0, 0.7], ['lowpass', 7500, 0, 0.6],
      ['highpass', 95, 0, 0.7], ['highpass', 95, 0, 0.7], ['lowpass', 5800, 0, 0.7], ['lowpass', 5800, 0, 0.7],
      ['peaking', 180, 12.0, 1.53], ['peaking', 450, 12.0, 0.4], ['peaking', 650, -7.2, 1.02], ['peaking', 1600, 3.2, 0.4], ['peaking', 2800, 12.0, 0.4], ['peaking', 3600, 12.0, 0.72],
      ['peaking', 85, -8.0, 1.4], ['peaking', 200, 6.2, 1.4], ['peaking', 420, -5.8, 0.85], ['peaking', 1500, -3.3, 1.4], ['peaking', 3200, -3.8, 1.16], ['peaking', 6200, -7.6, 1.4],
      ['peaking', 3000, -3, 0.6], ['peaking', 6000, -4, 1.4], ['peaking', 400, -3, 1.2], ['peaking', 2000, -1.5, 1.2],
      ['lowshelf', 20000, (globalThis as any).__trim ?? -6, 0.7]], // last one: level trim so the boosts keep headroom
    // Keep the pick transient through the boost, then ease 750–1100 Hz after the cabinet.
    // The `voice` EQ above was fitted to the GM synth; on the recorded DI it stacked into a 140 Hz-4.5 kHz band-pass
    // (-30 dB at Drop D's 73 Hz, -28 dB at 7 kHz). The sampled path skips it: the amp + cab already sound like an amp,
    // so the post EQ only keeps the low end tight (low D stays), adds chug depth near 100 Hz, trims mud and opens the top.
    play: { inHp: 80, trimDb: 2, ts: { hp: 115, low: [300, -4], hump: [760, 8, 0.9], driveDb: 17, clip: 3, outDb: 5, lp: 7000 },
      post: [['highpass', 70, 0, 0.7], ['peaking', 105, 2, 1.1], ['peaking', 420, -2, 1.1], ['peaking', 920, -1.2, 1.2], ['peaking', 1100, 1.2, 1.2], ['peaking', 2600, 1.8, 1], ['highshelf', 4500, 3, 0.7], ['lowpass', 11000, 0, 0.7]], makeupDb: -0.5 } },
  tightRhythm: { label: 'Tight rhythm (EVH 5153)', kinds: ['guitar'], program: 27, model: '5153.nam', ir: 'mesa.wav', gain: 4, hp: 115, reverb: 0.04, double: true, note: 'Focused low end for fast palm-muted riffs',
    preVoice: [['peaking', 850, 3, 0.9]], voice: [['peaking', 300, -3, 0.9], ['peaking', 1700, 2, 1], ['lowpass', 6300, 0, 0.7]],
    play: { inHp: 100, trimDb: 0, ts: { hp: 140, low: [320, -5], hump: [850, 7, 0.9], driveDb: 17, clip: 3, outDb: 2.5, lp: 7000 }, post: [['highpass', 80, 0, 0.7], ['peaking', 110, 2, 1.1], ['peaking', 300, -3, 0.9], ['peaking', 930, -2, 1.3], ['peaking', 1700, 2, 1], ['highshelf', 4500, 2, 0.7], ['lowpass', 10500, 0, 0.7]], makeupDb: 3.9 } },
  scoopedRhythm: { label: 'Scooped rhythm (EVH 5153)', kinds: ['guitar'], program: 27, model: '5153.nam', ir: 'mesa.wav', gain: 3, hp: 85, reverb: 0.06, double: true, note: 'Heavy low end with a wider mid scoop',
    voice: [['peaking', 135, 2, 0.8], ['peaking', 720, -5, 0.9], ['peaking', 2350, 2, 0.9], ['lowpass', 6800, 0, 0.7]],
    play: { inHp: 80, trimDb: 0, ts: { hp: 120, low: [260, -3], hump: [800, 5, 0.9], driveDb: 17, clip: 3, outDb: 2.5, lp: 8000 }, post: [['highpass', 70, 0, 0.7], ['peaking', 100, 3, 1.0], ['peaking', 720, -5, 0.9], ['peaking', 1000, -1.6, 1.3], ['peaking', 2400, 3, 0.9], ['highshelf', 4500, 3, 0.7], ['lowpass', 11000, 0, 0.7]], makeupDb: 1.85 } },
  midLead: { label: 'Mid-forward lead (Marshall JCM800)', kinds: ['guitar'], program: 27, model: 'jcm.nam', ir: 'celestion.wav', gain: 6, hp: 85, reverb: 0.14, double: true, note: 'Saturated mids for leads and harmonies',
    voice: [['peaking', 260, -2, 0.8], ['peaking', 1100, 3, 0.9], ['peaking', 2400, 2, 1.2], ['lowpass', 7100, 0, 0.7]],
    play: { inHp: 80, trimDb: 3, ts: { hp: 150, low: [250, -2], hump: [1300, 6, 0.9], driveDb: 0, clip: 1, outDb: 0, lp: 8000 }, post: [['highpass', 90, 0, 0.7], ['peaking', 1100, 3, 0.9], ['peaking', 2400, 2, 1.2], ['peaking', 2800, 3.5, 0.9], ['peaking', 5000, 1.5, 0.9], ['lowpass', 9000, 0, 0.7]], makeupDb: -2.9 } },
  acoustic: { label: 'Acoustic', kinds: ['guitar'], program: 25, gain: 0, reverb: 0.2, double: false, note: 'Steel-string acoustic' },
  bassclean: { label: 'Bass DI + Ampeg 8x10', kinds: ['bass'], program: 33, ir: 'ampeg.wav', gain: 0, reverb: 0, double: false, note: 'Round clean bass' },
  bassdrive: { label: 'Bass driven (Ampeg)', kinds: ['bass'], program: 34, model: 'ampeg.nam', ir: 'ampeg.wav', gain: -6, hp: 35, reverb: 0, double: false, note: 'Gritty picked bass' },
};

// These presets voice the same dry guitar renders through the existing amp and cabinet pairs.
export function dryAmp(amp: ToneData['amp']): ToneData['amp'] {
  if (amp === 'tightRhythm' || amp === 'scoopedRhythm') return 'highgain';
  if (amp === 'midLead') return 'crunch';
  return amp;
}

export interface MasterSettings { bass: number; mid: number; treble: number; reverb: number; volume: number }
export const DEFAULT_MASTER: MasterSettings = { bass: 0, mid: 0, treble: 0, reverb: 0.5, volume: 0.6 }; // headroom so the limiter only catches peaks

export interface GenrePreset {
  id: string; label: string; note: string;
  guitar: ToneData; bass: ToneData; drums: ToneData; master: Partial<MasterSettings>;
}
export const GENRES: GenrePreset[] = [
  { id: 'mwemo', label: 'Midwest emo', note: 'Twinkly JC clean, chorus and dotted-8th delay, roomy kit',
    guitar: { amp: 'jcclean', gain: 0, level: 0, double: false, human: 0.6, fx: { comp: 0.5, chorus: 0.25, delay: 0.18, delayFb: 0.35, delayDiv: '8d', reverb: 0.3, lowCut: 90, highCut: 9000 } },
    bass: { amp: 'bassclean', fx: { comp: 0.5 } }, drums: { amp: 'clean', kit: 'garage', human: 0.7 }, master: { reverb: 0.6 } },
  { id: 'emo', label: 'Emo', note: 'Crunchy Marshall, double-tracked, punchy kit',
    guitar: { amp: 'crunch', gain: 2, double: true, human: 0.5, fx: { boost: 4, reverb: 0.12, lowCut: 80, highCut: 8500 } },
    bass: { amp: 'bassdrive', gain: -4, fx: { comp: 0.6 } }, drums: { amp: 'clean', kit: 'punchy', human: 0.55 }, master: { reverb: 0.4 } },
  { id: 'hardcore', label: 'Hardcore', note: 'Raw Marshall push, big smashed room drums',
    guitar: { amp: 'crunch', gain: 6, double: true, human: 0.6, fx: { boost: 6, reverb: 0.08, lowCut: 90, mid: 2, highCut: 8000 } },
    bass: { amp: 'bassdrive', gain: 0, fx: { comp: 0.5 } }, drums: { amp: 'clean', kit: 'hardcore', human: 0.65 }, master: { reverb: 0.35 } },
  { id: 'djent', label: 'Djent', note: 'Boosted 5153, tight low end, gated clicky kit',
    guitar: { amp: 'highgain', gain: 2, double: true, human: 0.35, fx: { boost: 8, comp: 0.3, lowCut: 80, mid: 1, highCut: 9500, reverb: 0.05 } },
    bass: { amp: 'bassdrive', gain: 2, fx: { comp: 0.8 } }, drums: { amp: 'clean', kit: 'djent', human: 0.3 }, master: { reverb: 0.2 } },
  { id: 'numetal', label: 'Nu metal', note: 'Scooped high gain, huge kit and low end',
    guitar: { amp: 'highgain', gain: 0, double: true, human: 0.45, fx: { boost: 3, lowCut: 80, mid: -5, highCut: 8000, reverb: 0.08 } },
    bass: { amp: 'bassdrive', gain: 0, fx: { comp: 0.7 } }, drums: { amp: 'clean', kit: 'numetal', human: 0.45 }, master: { bass: 2, reverb: 0.3 } },
];

const SOUND_FILES = ['p024', 'p026', 'p027', 'p028', 'p029', 'p030', 'p033', 'p034', 'p035'];
/** The sound-bank files a General MIDI program can sound from (null: load them all) */
export function soundFileNames(program: number): string[] | null {
  const name = (n: number) => 'p' + String(n).padStart(3, '0');
  const want = program >= 24 && program <= 31 ? [24, 25, 26, 27, 28, 29, 30, 31] : program >= 32 && program <= 39 ? [program] : null;
  const files = want?.map(name).filter((f) => SOUND_FILES.includes(f));
  return files?.length ? files : null;
}
export const DIV: Record<string, number> = { '4': 1, '8': 0.5, '8d': 0.75, '16': 0.25, '4d': 1.5 };

interface TrackVoice {
  id: string; kind: TrackKind;
  el: HTMLAudioElement; url: string; src: MediaElementAudioSourceNode;
  input: GainNode; pre: GainNode; boost: BiquadFilterNode; boostGain: GainNode; comp: DynamicsCompressorNode; comps: DynamicsCompressorNode[];
  amps: NamNode[]; irs: IrNode[];
  lowCut: BiquadFilterNode; mid: BiquadFilterNode; highCut: BiquadFilterNode;
  chorusWet: GainNode; chorusLfo: OscillatorNode;
  delay: DelayNode; delayFb: GainNode; delayWet: GainNode;
  level: GainNode; mix: GainNode; send: GainNode;
  pmLp: BiquadFilterNode | null; pmGain: GainNode | null; pmEv: { t: number; pm: boolean; n?: number; dur?: number }[] | null;
  key: string; ampId: string; tone: ToneData;
  /** where the DI came from: the recorded samples (heavy chain, tight palm mutes) or the GM soundfont */
  dsrc: PlaySource; play: PlayVoicing | null;
  probeIn: AnalyserNode; probeOut: AnalyserNode; bypassed: boolean; postIn: AudioNode; ampOut: AudioNode;
  buf: AudioBuffer | null; bsrc: AudioBufferSourceNode | null; fade: GainNode | null;
  /** the song second `buf` starts at, and the span of it that is exactly what the whole song renders to (validEnd Infinity once the song is there to its end) */
  bufStart: number; validStart: number; validEnd: number;
  /** how far the audio behind `url` is exact (the media element and rewiring use the url, the clock uses `buf`) */
  urlEnd: number;
}
/** What plays on the audio clock: a track voice or the click */
interface ClockSource { buf: AudioBuffer | null; bsrc: AudioBufferSourceNode | null; fade: GainNode | null; bufStart: number; validStart: number; validEnd: number }

/** Timing marks for cold-start measurement (localhost only): window.__btsMarks = [[label, ms since page start], ...] */
export function mark(label: string) {
  try {
    if (location.hostname !== 'localhost') return;
    const g = globalThis as any;
    (g.__btsMarks ??= []).push([label, Math.round(performance.now())]);
  } catch { /* ignore */ }
}
export type PlaySource = 'samples' | 'gm';
export const PLAY_SRC_KEY = 'bts-play-src';
/** A/B and test switch: localStorage['bts-play-src'] = 'gm' plays the old General MIDI synth through the chain */
export function playSourceOverride(): 'auto' | 'gm' {
  try { if (localStorage.getItem(PLAY_SRC_KEY) === 'gm') return 'gm'; } catch { /* ignore */ }
  return 'auto';
}
/** Which source plays a track: recorded DI samples for electric guitars, the soundfont for everything else */
export function playSourceFor(kind: TrackKind, amp: ToneData['amp'], force: 'auto' | 'gm' = 'auto'): PlaySource {
  return kind === 'guitar' && force !== 'gm' && isSampledAmp(amp) ? 'samples' : 'gm';
}
/** pre-amp gain in dB: the preset's, the tone's, and for sampled DI the calibration trim */
export function preGainDb(tone: ToneData, def: AmpDef | null | undefined, src: PlaySource): number {
  return (tone.gain ?? 0) + (def?.gain ?? 0) + (src === 'samples' ? def?.play?.trimDb ?? 0 : 0);
}
/** The audio cache key of the live renders. Bump it whenever a change alters how tracks render. */
export const RENDER_CACHE_VERSION = 'v23';
/**
 * Try the recorded samples first and fall back to the soundfont when they cannot be loaded or play nothing.
 * `onFallback` hears why (for the error log).
 */
export async function sampledOrFallback<T>(samples: () => Promise<T>, fallback: () => Promise<T>, onFallback?: (e: unknown) => void): Promise<{ value: T; src: PlaySource }> {
  try { return { value: await samples(), src: 'samples' }; } catch (e) { onFallback?.(e); return { value: await fallback(), src: 'gm' }; }
}

/** one stretch of audio for a track: a WAV, how many takes (channels) it holds and how much of the start of the song it is exact for */
interface HeadRequest { end: number; out: { validEnd: number } }
/** `start`: the song second the audio begins at; `validStart`: from where it is exact (a window of the song, not its first seconds) */
interface Rendered { blob: Blob; channels: number; seconds: number; validEnd: number; start?: number; validStart?: number }
interface StageOut extends Rendered { dsrc: PlaySource }
interface PendingItem {
  t: { id: string; kind: TrackKind; tone: ToneData; key: string }; url: string; blob?: Blob; channels: number; seconds: number; rk: string;
  pmEv?: { t: number; pm: boolean; n?: number; dur?: number }[] | null; dsrc?: PlaySource; validEnd: number;
}
interface TrackWork {
  t: { id: string; kind: TrackKind; tone: ToneData; key: string }; ti: number; rk: string; ck: string; gk: string;
  wantSamples: boolean; events: NoteEvent[]; tuning: number[];
  /** a whole render found in the browser cache */
  hit: { blob: Blob; channels: number; seconds: number } | null;
  /** seconds from the start that the audio held so far is exact for (0 = none) */
  have: number; settled: boolean; installed: boolean; dsrc: PlaySource;
  pmEv: { t: number; pm: boolean; n?: number; dur?: number }[] | null;
}
interface ChunkJob { from: number; to: number; margin: number; dead: boolean }
interface MetroWork { key: string; hit: { blob: Blob; channels: number; seconds: number } | null; have: number; settled: boolean }
const CANCELLED = new Error('superseded by a newer render');
/** how much playing time the first stretch holds beyond the playhead */
const HEAD_SECONDS = 8;
/** The ends (in seconds from the song's start) of the stretches rendered one after another; the last is the whole song. */
export function stageLadder(from: number, total: number): number[] {
  const first = Math.max(0, from) + HEAD_SECONDS;
  const out: number[] = [];
  if (first < total - 10) {
    out.push(first);
    // a second, longer stretch gives a slow device room to render the whole song while the first one plays
    if (first + 30 < total - 20) out.push(first + 30);
  }
  out.push(Infinity);
  return out;
}

// A stage's usable audio ends a little before the first omitted hit, sometimes
// just short of the requested boundary. Never ask for that same stage again.
export function nextRenderEnd(ladder: number[], have: number, requested: number, position: number) {
  return ladder.find(end => end > Math.max(have, requested, position)) ?? Infinity;
}

export class StudioEngine implements alphaTab.synth.IExternalMediaHandler {
  ctx: AudioContext;
  private engine: Promise<NamEngine>;
  private soundFonts: Promise<Uint8Array[]> | null = null;
  private voices = new Map<string, TrackVoice>();
  private metro: { el: HTMLAudioElement; url: string; gain: GainNode; src: MediaElementAudioSourceNode; key: string; buf: AudioBuffer | null; bsrc: AudioBufferSourceNode | null; fade: GainNode | null; bufStart: number; validStart: number; validEnd: number } | null = null;
  /** When set, tracks play from decoded buffers on the audio clock (sample-locked, immune to page stalls) */
  private clock: { t0: number; pos: number } | null = null;
  private master: GainNode;
  private low: BiquadFilterNode; private midEq: BiquadFilterNode; private high: BiquadFilterNode;
  private room: IrNode; private roomIn: GainNode;
  private limiter: DynamicsCompressorNode;
  private outputGain: GainNode;
  private playing = false;
  private raf = 0;
  private _rate = 1;
  private _vol = 1;
  private durationMs = 0;
  private levels = new Map<string, number>();
  private settings: MasterSettings = { ...DEFAULT_MASTER };
  metronome = false;
  /** sample rate of the track renders */
  private readonly sr = 44100;
  countIn = false;
  countInBeats = 4;
  bpm = 120;
  output: alphaTab.synth.IExternalMediaSynthOutput | null = null;
  onBusy: (busy: boolean, msg?: string) => void = () => {};

  constructor() {
    this.ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
    warmCache();
    warmWorkers();
    this.engine = NamEngine.attach(this.ctx, { assetBaseUrl: asset('/nam/') });
    this.master = this.ctx.createGain();
    this.low = this.ctx.createBiquadFilter(); this.low.type = 'lowshelf'; this.low.frequency.value = 120;
    this.midEq = this.ctx.createBiquadFilter(); this.midEq.type = 'peaking'; this.midEq.frequency.value = 900; this.midEq.Q.value = 0.7;
    this.high = this.ctx.createBiquadFilter(); this.high.type = 'highshelf'; this.high.frequency.value = 4000;
    this.limiter = this.ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -3; this.limiter.knee.value = 2; this.limiter.ratio.value = 20; this.limiter.attack.value = 0.002; this.limiter.release.value = 0.15;
    this.roomIn = this.ctx.createGain();
    this.room = new IrNode(this.ctx);
    this.roomIn.connect(this.room.input);
    this.room.output.connect(this.low);
    this.master.connect(this.low); this.low.connect(this.midEq); this.midEq.connect(this.high); this.high.connect(this.limiter);
    this.outputGain = this.ctx.createGain();
    this.limiter.connect(this.outputGain);
    this.outputGain.connect(this.ctx.destination);
    void fetchIr(this.ctx, asset('/amps/plate.wav')).then((b) => this.room.load(b, { mix: 1 })).catch(() => {});
    this.applyMaster();
  }

  // ---------- IExternalMediaHandler ----------
  get backingTrackDuration() { return this.durationMs; }
  get playbackRate() { return this._rate; }
  set playbackRate(v: number) {
    const wasClock = !!this.clock && this.playing;
    if (wasClock && v !== 1) { this.onHold(); const p = this.stopClock(); this.pendingPos = p; for (const el of this.elements()) el.currentTime = p; this.playing = false; this._rate = v; void this.start(); }
    this._rate = v;
    for (const el of this.elements()) el.playbackRate = v;
    for (const vo of this.voices.values()) this.applyDelayTime(vo);
  }
  get masterVolume() { return this._vol; }
  set masterVolume(v: number) {
    this._vol = Math.max(0, Math.min(1, v));
    this.outputGain.gain.setTargetAtTime(this._vol, this.ctx.currentTime, 0.02);
  }
  private smooth = new SmoothClock();
  onHold: () => void = () => {};
  // alphaTab uses elapsed time at the selected practice speed. Audio elements
  // always seek in source seconds. A speed change seeks before setting playbackRate.
  transportRate = () => this._rate;
  seekTo(ms: number) {
    this.smooth.reset();
    this.onHold();
    const at = Math.max(0, ms * this.transportRate() / 1000);
    this.pendingPos = at;
    for (const el of this.elements()) el.currentTime = at;
    if (this.clock && this.playing) {
      if (this.covers(at)) this.startClock(at);
      else this.stall(at);
    } else this.wantCoverage(at);
    this.output?.updatePosition(ms);
  }
  /** true while the song is meant to be heard (used to tell an interruption from a normal stop) */
  get sounding() { return this.playing; }
  /** set by the editor: stop the transport when audio could not start, so the cursor never runs in silence */
  onStartFailed: () => void = () => {};
  play() {
    this.start().catch((e) => {
      this.errors.push('start: ' + (e?.message || e));
      this.playing = false; this.stopClock();
      this.onNotice('Could not start the sound on this device: ' + (e?.message || e) + '. Try reloading the page.');
      this.onStartFailed();
    });
  }
  pause() {
    this.startEpoch++;
    if (this.stalled) { this.stalled = false; this.onBusy(false); }
    if (this.clock) { const p = this.stopClock(); this.pendingPos = p; for (const el of this.elements()) el.currentTime = p; }
    else if (this.playing) { const live = this.elements().find((el) => !el.paused); if (live) this.pendingPos = live.currentTime; }
    this.playing = false;
    this.loopGen++;
    cancelAnimationFrame(this.raf);
    for (const el of this.elements()) el.pause();
  }

  private elements() {
    const els = [...this.voices.values()].map((v) => v.el);
    if (this.metro) els.push(this.metro.el);
    return els;
  }

  private starting: Promise<void> | null = null;
  private start(resume = false): Promise<void> {
    // one start at a time: a second Play press while starting must not launch a second copy of every track
    if (!this.starting) this.starting = this.startNow(resume).finally(() => { this.starting = null; });
    return this.starting;
  }
  /** bumped by every pause, so a start that was waiting for audio does not begin after the player paused */
  private startEpoch = 0;
  private async startNow(resume: boolean) {
    const epoch = this.startEpoch;
    if (this.ctx.state !== 'running' && !(await audioReady(this.ctx, this.ctx.resume()))) {
      this.onNotice('Sound is blocked, maybe by another app. Pause that app, then press Play again.');
      this.onStartFailed();
      return;
    }
    if (this.pending.length) { await this.buildPending(); for (const el of this.elements()) el.currentTime = this.pendingPos; }
    if (this.metroPending) this.buildMetro();
    if (this.metro && !this.metro.buf) await this.metroDecoded;
    let els = this.elements();
    if (!els.length) return;
    if (this.playing) return;
    // the first seconds of a song are ready before the rest: wait only when the player is about to run past what is rendered
    // (slowed-down playback uses the whole rendered songs, so it waits for them)
    const at0 = this.pendingPos;
    if (this._rate !== 1) await this.waitSettled();
    else if (!this.covers(at0)) await this.waitCovered(at0);
    if (epoch !== this.startEpoch) return;
    if (this.pending.length) await this.buildPending();
    els = this.elements();
    if (!els.length || epoch !== this.startEpoch) return;
    const lead = els[0];
    if (this.countIn && !resume) await this.playCountIn();
    if (epoch !== this.startEpoch) return;
    const t = this.pendingPos;
    void lead;
    for (const el of els) { el.currentTime = t; el.playbackRate = this._rate; (el as any).preservesPitch = true; }
    if (this.canClock()) {
      // sample-locked playback on the audio clock: tracks can't drift apart, even while the page is busy redrawing
      for (const el of els) el.pause();
      this.playing = true;
      this.startClock(t);
      mark('clock started (first sound)');
    } else {
      this.playing = true;
      const results = await Promise.all(els.map((el) => el.play().then(() => true).catch((e) => { this.errors.push('play: ' + e); return false; })));
      if (results.some((r) => !r)) this.onNotice('Your browser stopped the audio from starting. Press Play again.');
    }
    this.watchdog();
    this.runLoop();
  }

  // ---------- what is rendered so far ----------
  /** True while the player is held back because the audio ahead of it is still being rendered */
  private stalled = false;
  /** the first second at which any voice's audio stops matching the whole song (Infinity when everything is rendered) */
  private coveredEnd() {
    let end = Infinity;
    for (const v of this.voices.values()) end = Math.min(end, v.validEnd);
    if (this.metro) end = Math.min(end, this.metro.validEnd);
    return end;
  }
  /** every voice (and the click) has exact audio for the second `t` and a little after it */
  private covers(t: number, margin = 0.6) {
    for (const v of this.voices.values()) if (v.validStart > t || v.validEnd <= t + margin) return false;
    if (this.metro && (this.metro.validStart > t || this.metro.validEnd <= t + margin)) return false;
    return true;
  }
  private playheadNow() { return this.clock && this.playing ? this.clockPos() : this.pendingPos; }
  private covWaiters: { t: number; res: () => void; rej: (e: Error) => void }[] = [];
  private settledWaiters: { res: () => void; rej: (e: Error) => void }[] = [];
  /** the render that was asked for last failed after the first seconds were playable */
  private renderError: Error | null = null;
  /** Ask the renderer to have the audio around `t` ready soon (a seek or a loop jump past what is rendered) */
  private wantCoverage(t: number) {
    if (this.settled || this.covers(t)) return;
    this.requestChunk(t, 0.6);
  }
  /**
   * Have a window of the song around `t` rendered right away (a seek, a loop jump, or the playhead running towards the end of
   * the stretch rendered so far), without waiting for the stretches that are being rendered from the start of the song.
   */
  private requestChunk(t: number, margin: number) {
    const fn = this.chunkFn;
    if (!fn || this.settled) return;
    const j = this.chunkJob;
    if (j && !j.dead && j.from <= t + 0.5 && j.to > t + Math.max(margin, 0.6) && j.margin <= margin) return;
    if (j) j.dead = true;
    const job: ChunkJob = { from: Math.max(0, t), to: 0, margin, dead: false };
    this.chunkJob = job;
    mark(`chunk requested at ${t.toFixed(1)}`);
    void fn(job.from, job).catch((e) => { if (e !== CANCELLED) this.errors.push('chunk: ' + (e as Error)?.message); })
      .finally(() => { if (this.chunkJob === job) this.chunkJob = null; });
  }
  /** a window rendered for a seek takes the place of the audio a voice holds, if it holds the playhead */
  private installChunk(h: ClockSource & { id?: string }, dests: AudioNode[], buf: AudioBuffer, validEnd: number, start: number, validStart: number) {
    const cur = this.clock && this.playing ? this.clockPos() : this.pendingPos;
    if (h.validStart <= validStart && h.validEnd >= validEnd) return; // what is there already reaches as far
    if (validStart > cur + 0.05 || validEnd <= cur + 0.3) return; // the playhead went elsewhere meanwhile
    this.swapSource(h, dests, buf, validEnd, start, validStart);
  }
  private waitCovered(t: number): Promise<void> {
    if (this.covers(t) || this.settled) return Promise.resolve();
    if (this.renderError) return Promise.reject(this.renderError);
    this.onBusy(true, 'Preparing audio…');
    this.wantCoverage(t);
    return new Promise<void>((res, rej) => this.covWaiters.push({ t, res: () => { this.onBusy(false); res(); }, rej: (e) => { this.onBusy(false); rej(e); } }));
  }
  /** resolves when every track (and the click) has its whole song rendered */
  waitSettled(): Promise<void> {
    if (this.settled) return Promise.resolve();
    if (this.renderError) return Promise.reject(this.renderError);
    this.onBusy(true, 'Preparing audio…');
    this.wantAll = true;
    return new Promise<void>((res, rej) => this.settledWaiters.push({ res: () => { this.onBusy(false); res(); }, rej: (e) => { this.onBusy(false); rej(e); } }));
  }
  private notifyCoverage() {
    const left: typeof this.covWaiters = [];
    for (const w of this.covWaiters) if (this.settled || this.covers(w.t)) w.res(); else left.push(w);
    this.covWaiters = left;
    if (this.settled) { for (const w of this.settledWaiters.splice(0)) w.res(); }
  }
  private failWaiters(e: Error) {
    this.renderError = e;
    for (const w of this.covWaiters.splice(0)) w.rej(e);
    for (const w of this.settledWaiters.splice(0)) w.rej(e);
  }
  /** Playback reached the end of the rendered audio before the rest was ready: hold still (silently) until it is, then carry on */
  private stall(at: number) {
    console.debug('[play] stall at', at.toFixed(2), JSON.stringify([...this.voices.values()].map((v) => [v.id, +v.bufStart.toFixed(1), +v.validStart.toFixed(1), v.validEnd === Infinity ? 'inf' : +v.validEnd.toFixed(1)])));
    if (this.clock) this.stopClock();
    cancelAnimationFrame(this.raf);
    this.loopGen++;
    this.playing = false;
    this.pendingPos = at;
    for (const el of this.elements()) { el.pause(); el.currentTime = at; }
    this.stalled = true;
    this.onHold();
    const epoch = this.startEpoch;
    void this.waitCovered(at).then(() => {
      if (!this.stalled || epoch !== this.startEpoch) return;
      this.stalled = false;
      void this.start(true).catch((e) => { this.errors.push('resume: ' + (e?.message || e)); this.onStartFailed(); });
    }, (e) => {
      if (!this.stalled) return;
      this.stalled = false;
      this.onNotice('Could not prepare the sound: ' + (e?.message || e));
      this.onStartFailed();
    });
  }

  /** Moves the cursor from whichever tracks are playing right now, so rebuilt tracks don't leave it behind */
  private loopGen = 0;
  private runLoop() {
    cancelAnimationFrame(this.raf);
    this.smooth.reset();
    const gen = ++this.loopGen;
    let lastFix = 0;
    const tick = (frame: number) => {
      if (!this.playing || gen !== this.loopGen) return;
      try {
        if (this.clock) {
          // The sources start together 60 ms in the future. Keep the line still during that lead-in.
          if (this.ctx.currentTime < this.clock.t0) { this.raf = requestAnimationFrame(tick); return; }
          const now = this.clockPos();
          this.pendingPos = now;
          this.output?.updatePosition(this.smooth.at(now, frame) * 1000);
          if (now * 1000 >= this.durationMs) { this.stopClock(); this.playing = false; for (const el of this.elements()) el.currentTime = now; return; }
          // out of rendered audio (a long song on a slow device): wait for it instead of running on in silence
          if (this.coveredEnd() - now < 0.15) { this.stall(now); return; }
          // a window of a long song: have the next stretch rendered before the playhead gets to the end of this one
          if (!this.settled && this.coveredEnd() - now < 5) this.requestChunk(now, 5);
          this.raf = requestAnimationFrame(tick);
          return;
        }
        const els = this.elements();
        const lead = els.find((el) => !el.paused) ?? els[0];
        if (lead) {
          const now = lead.currentTime;
          this.pendingPos = now;
          const t = performance.now();
          if (t - lastFix > 250) {
            lastFix = t;
            for (const el of els) {
              if (el === lead) continue;
              if (el.paused && !lead.paused && !lead.ended) void el.play().catch(() => {});
              if (Math.abs(el.currentTime - now) > 0.05) el.currentTime = now;
            }
          }
          this.output?.updatePosition(this.smooth.at(now, frame, this._rate) * 1000 / this._rate);
          if (els.every((el) => el.ended)) { this.playing = false; return; }
        }
      } catch (e) { this.errors.push('cursor: ' + (e as Error)?.message); }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private rmsOf(a: AnalyserNode) {
    const d = new Float32Array(a.fftSize);
    a.getFloatTimeDomainData(d);
    let v = 0; for (const x of d) v += x * x;
    return Math.sqrt(v / d.length);
  }
  onNotice: (msg: string) => void = () => {};
  lastCheck: { time: string; ctx: string; rate: number; tracks: { id: string; kind: string; amp: string; playing: boolean; t: number; dry: number; wet: number; bypassed: boolean }[]; master: number; errors: string[] } | null = null;
  errors: string[] = [];
  private rewired = false;
  private masterProbe: AnalyserNode | null = null;
  private pending: PendingItem[] = [];
  private pendingOrder: string[] = [];

  /** Measure what every track is doing right now */
  check() {
    if (!this.masterProbe) { this.masterProbe = this.ctx.createAnalyser(); this.masterProbe.fftSize = 1024; this.limiter.connect(this.masterProbe); }
    this.lastCheck = {
      time: new Date().toLocaleTimeString(), ctx: this.ctx.state + (this.clock ? ' (clock)' : ''), rate: this.ctx.sampleRate,
      tracks: [...this.voices.values()].map((v) => ({ id: v.id, kind: v.kind, amp: v.kind === 'drums' ? (v.tone.kit ?? 'punchy') : v.ampId, playing: this.clock ? !!v.bsrc : !v.el.paused, t: +(this.clock ? this.clockPos() : v.el.currentTime).toFixed(2), dry: +this.rmsOf(v.probeIn).toFixed(4), wet: +this.rmsOf(v.probeOut).toFixed(4), bypassed: v.bypassed })),
      master: +this.rmsOf(this.masterProbe).toFixed(4), errors: this.errors.slice(-5),
    };
    return this.lastCheck;
  }

  /** After playback starts: fix stuck audio and silent amps on this device */
  private watchdog() {
    if (!this.masterProbe) { this.masterProbe = this.ctx.createAnalyser(); this.masterProbe.fftSize = 1024; this.limiter.connect(this.masterProbe); }
    let checks = 0;
    const run = async () => {
      if (!this.playing) return;
      checks++;
      if (this.ctx.state !== 'running') {
        try { await this.ctx.resume(); } catch (e) { this.errors.push('resume: ' + e); }
        if ((this.ctx.state as string) !== 'running') this.onNotice('Your browser blocked sound. Click anywhere on the page, then press Play again.');
      }
      const vs = [...this.voices.values()];
      if (checks === 2 && !this.clock && !this.rewired && vs.length && vs.every((v) => !v.el.paused && this.rmsOf(v.probeIn) === 0)) {
        this.rewired = true;
        this.errors.push('all tracks silent: reconnecting');
        const t = vs[0].el.currentTime;
        this.pause();
        await this.rewireAll();
        for (const el of this.elements()) el.currentTime = t;
        void this.start();
        return;
      }
      for (const v of this.voices.values()) {
        if (!this.clock && v.el.paused) { v.el.play().catch((e) => this.errors.push('play: ' + e)); continue; }
        const dry = this.rmsOf(v.probeIn), wet = this.rmsOf(v.probeOut);
        if (dry > 0.002 && wet < dry * 0.01 && !v.bypassed && v.kind !== 'drums') {
          // the amp stage is silent on this device: go around it
          try { v.ampOut.disconnect(v.postIn); } catch { /* ignore */ }
          v.pre.connect(v.postIn);
          v.bypassed = true;
          this.errors.push(`amp silent on ${v.id}`);
          this.onNotice(`The amp model isn't producing sound on this device, so "${v.id}" is playing without it. Try reloading the page.`);
        }
      }
      if (checks < 4) setTimeout(run, 700);
    };
    setTimeout(run, 900);
  }

  private playCountIn(): Promise<void> {
    const beat = 60 / (this.bpm * this._rate);
    const t0 = this.ctx.currentTime + 0.05;
    for (let i = 0; i < this.countInBeats; i++) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.frequency.value = i === 0 ? 1500 : 1000;
      g.gain.setValueAtTime(0.0001, t0 + i * beat);
      g.gain.exponentialRampToValueAtTime(0.5, t0 + i * beat + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * beat + 0.06);
      o.connect(g); g.connect(this.limiter);
      o.start(t0 + i * beat); o.stop(t0 + i * beat + 0.08);
    }
    return new Promise((r) => setTimeout(r, (0.05 + this.countInBeats * beat) * 1000));
  }

  // ---------- mixing ----------
  setMix(id: string, mute: boolean, solo: boolean, anySolo: boolean, vol: number) {
    const on = anySolo ? solo : !mute;
    this.levels.set(id, on ? vol : 0);
    this.voices.get(id)?.mix.gain.setTargetAtTime(on ? vol : 0, this.ctx.currentTime, 0.01);
  }
  /**
   * Record the whole mix exactly as it plays (tones, effects, mixer), silently, from the top.
   * Runs in real time: the song plays once into the recorder, then the reverb gets a moment to ring out.
   */
  async recordMix(onProgress: (sec: number, total: number) => void): Promise<Blob> {
    if (this.playing) this.pause();
    await this.ctx.resume();
    const ctx = this.ctx;
    const L: Float32Array[] = [], R: Float32Array[] = [];
    const tap = ctx.createScriptProcessor(4096, 2, 2);
    let rec = false;
    tap.onaudioprocess = (e) => { if (!rec) return; L.push(Float32Array.from(e.inputBuffer.getChannelData(0))); R.push(Float32Array.from(e.inputBuffer.getChannelData(1))); };
    const sink = ctx.createGain(); sink.gain.value = 0;
    this.limiter.connect(tap); tap.connect(sink); sink.connect(ctx.destination);
    try { this.outputGain.disconnect(ctx.destination); } catch { /* ignore */ }
    const metroWas = this.metronome, countWas = this.countIn;
    if (metroWas) this.setMetronome(false);
    this.countIn = false;
    try {
      this.seekTo(0);
      rec = true;
      await this.start();
      const total = this.durationMs / 1000;
      await new Promise<void>((done) => {
        const tick = () => {
          const pos = this.clock ? this.clockPos() : (this.elements()[0]?.currentTime ?? 0);
          onProgress(Math.min(pos, total), total);
          if (!this.playing || pos * 1000 >= this.durationMs) { done(); return; }
          setTimeout(tick, 250);
        };
        tick();
      });
      if (this.playing) this.pause();
      await new Promise((r) => setTimeout(r, 1500)); // let delay and reverb tails ring out
    } finally {
      rec = false;
      try { this.limiter.disconnect(tap); } catch { /* ignore */ }
      tap.disconnect(); sink.disconnect();
      this.outputGain.connect(ctx.destination);
      if (metroWas) this.setMetronome(true);
      this.countIn = countWas;
      this.seekTo(0);
    }
    const join = (parts: Float32Array[]) => { let n = 0; for (const p of parts) n += p.length; const out = new Float32Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
    let l = join(L), r = join(R);
    // trim the silence before the first note (the clock starts a few ms ahead)
    let first = 0;
    while (first < l.length && Math.abs(l[first]) < 1e-4 && Math.abs(r[first]) < 1e-4) first++;
    first = Math.max(0, first - Math.round(0.01 * ctx.sampleRate));
    l = l.subarray(first); r = r.subarray(first);
    return this.toWavBlob([l, r], ctx.sampleRate);
  }

  setMetronome(on: boolean) {
    this.metronome = on;
    if (this.metro) this.metro.gain.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.01);
  }
  setMaster(p: Partial<MasterSettings>) { this.settings = { ...this.settings, ...p }; this.applyMaster(); }
  getMaster() { return { ...this.settings }; }
  private applyMaster() {
    const s = this.settings, t = this.ctx.currentTime;
    this.low.gain.setTargetAtTime(s.bass, t, 0.02);
    this.midEq.gain.setTargetAtTime(s.mid, t, 0.02);
    this.high.gain.setTargetAtTime(s.treble, t, 0.02);
    this.roomIn.gain.setTargetAtTime(s.reverb, t, 0.02);
    this.master.gain.setTargetAtTime(s.volume, t, 0.02);
  }

  private applyDelayTime(v: TrackVoice) {
    const mult = DIV[v.tone.fx?.delayDiv ?? '8d'] ?? 0.75;
    v.delay.delayTime.setTargetAtTime(Math.min(1.9, ((60 / this.bpm) * mult) / this._rate), this.ctx.currentTime, 0.05);
  }

  /** Live tone changes (no re-render needed) */
  setTrackTone(id: string, tone: ToneData) {
    const v = this.voices.get(id);
    if (!v) return;
    v.tone = tone;
    const t = this.ctx.currentTime;
    const fx: Fx = tone.fx ?? {};
    const drums = v.kind === 'drums';
    const def = drums ? null : AMPS[tone.amp];
    v.pre.gain.setTargetAtTime(dbToLin(preGainDb(tone, def, v.dsrc)), t, 0.02);
    v.level.gain.setTargetAtTime(Math.pow(10, (tone.level ?? 0) / 20), t, 0.02);
    v.send.gain.setTargetAtTime(drums ? 0.05 : (fx.reverb ?? def?.reverb ?? 0.1), t, 0.02);
    // pedals
    const boost = drums ? 0 : fx.boost ?? 0;
    v.boost.gain.setTargetAtTime(boost ? Math.min(6, boost * 0.6) : 0, t, 0.02);
    v.boostGain.gain.setTargetAtTime(boost ? Math.pow(10, boost / 20) : 1, t, 0.02);
    v.boost.frequency.value = 720;
    const comp = drums ? 0 : fx.comp ?? 0;
    for (const c of v.comps) {
      c.threshold.setTargetAtTime(comp ? -10 - comp * 25 : 0, t, 0.02);
      c.ratio.setTargetAtTime(comp ? 2 + comp * 6 : 1, t, 0.02);
    }
    v.lowCut.frequency.setTargetAtTime(drums ? 20 : fx.lowCut ?? (v.kind === 'bass' ? 43 : 70), t, 0.02);
    v.highCut.frequency.setTargetAtTime(drums ? 20000 : fx.highCut ?? (v.kind === 'bass' ? 6000 : 10000), t, 0.02);
    v.mid.gain.setTargetAtTime(drums ? 0 : fx.mid ?? 0, t, 0.02);
    v.chorusWet.gain.setTargetAtTime(drums ? 0 : fx.chorus ?? 0, t, 0.02);
    v.delayWet.gain.setTargetAtTime(drums ? 0 : fx.delay ?? 0, t, 0.02);
    v.delayFb.gain.setTargetAtTime(Math.min(0.85, fx.delayFb ?? 0.35), t, 0.02);
    this.applyDelayTime(v);
  }

  // ---------- rendering ----------
  private soundFile(f: string) {
    let p = this.soundFileCache.get(f);
    if (!p) { p = fetch(asset(`/sounds/${f}.sf3`)).then(async (r) => { if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); return new Uint8Array(await r.arrayBuffer()); }); p.catch(() => this.soundFileCache.delete(f)); this.soundFileCache.set(f, p); }
    return p;
  }
  private soundFileCache = new Map<string, Promise<Uint8Array>>();
  private loadSoundFonts() {
    if (!this.soundFonts) this.soundFonts = Promise.all(SOUND_FILES.map((f) => this.soundFile(f)));
    return this.soundFonts;
  }
  /**
   * The sound banks a track's program can sound from: the guitar family for a guitar, only its own for a bass (the synth parses every
   * bank it is given, which costs about a second of a first render for the nine; the sound is the same). Everything else gets them all.
   */
  private soundFontsFor(program: number): Promise<Uint8Array[]> {
    const files = soundFileNames(program);
    return files ? Promise.all(files.map((f) => this.soundFile(f))) : this.loadSoundFonts();
  }

  /** One take of a pitched track; seed changes the picking dynamics */
  private renderPcm(api: alphaTab.AlphaTabApi, keep: number | 'metronome', human = 0, seed = 1, tone?: ToneData, head?: HeadRequest, gen?: number): Promise<AudioBuffer> {
    return exclusive(async () => {
      // a render that a newer one has replaced does not take its turn at the synth
      if (gen !== undefined && gen !== this.syncGen) throw CANCELLED;
      return this.renderPcmNow(api, keep, human, seed, tone, head);
    });
  }
  private async renderPcmNow(api: alphaTab.AlphaTabApi, keep: number | 'metronome', human = 0, seed = 1, tone?: ToneData, head?: HeadRequest): Promise<AudioBuffer> {
    const score = api.score!;
    const soundFonts = await (typeof keep === 'number' ? this.soundFontsFor(score.tracks[keep].playbackInfo.program) : this.loadSoundFonts());
    mark(`gm ${keep} soundfonts ready`);
    const o = new alphaTab.synth.AudioExportOptions();
    const sr = this.sr;
    o.sampleRate = sr;
    o.soundFonts = soundFonts;
    o.metronomeVolume = keep === 'metronome' ? 1 : 0;
    o.masterVolume = 1;
    score.tracks.forEach((_, i) => o.trackVolume.set(i, keep === i ? 1 : 0));
    // humanize the picking, start the export (it reads the notes right away), then put the notes back.
    // No awaits in between, so takes rendered at the same time can't mix up each other's notes.
    const touched: [any, number][] = [];
    const humanize = (sc: alphaTab.model.Score, record: [any, number][] | null) => {
      let s = seed * 9301 + 49297;
      const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
      for (const bar of sc.tracks[keep as number].staves[0].bars) for (const voice of bar.voices) for (const beat of voice.beats) {
        const onBeat = beat.playbackStart % 960 === 0;
        for (const n of beat.notes) {
          record?.push([n, n.dynamics]);
          const r = rnd();
          let d = n.dynamics;
          if (onBeat && r < 0.35 * human) d++;
          else if (!onBeat && r < 0.45 * human) d--;
          else if (r > 1 - 0.15 * human) d++;
          n.dynamics = Math.max(2, Math.min(7, d));
        }
      }
    };
    if (typeof keep === 'number' && human > 0) humanize(score, touched);
    const runExport = async (source = score): Promise<Float32Array[]> => {
      const out: Float32Array[] = [];
      let n = 0;
      const pending = exportScore(api, source, o);
      for (const [n, d] of touched.splice(0)) n.dynamics = d;
      const ex = await pending;
      mark(`gm ${keep} export created`);
      try {
        for (;;) {
          const c = await ex.render(10000);
          if (!c) break;
          out.push(c.samples); n += c.samples.length;
          if (n > sr * 2 * 60 * 20) break;
        }
      } finally { ex.destroy(); }
      return out;
    };
    let chunks: Float32Array[] = [];
    // only the first bars of the song (a render of them is the start of the whole render): `plain` is then that shorter score
    const J = alphaTab.model.JsonConverter;
    let plain: any = null;
    if (head) {
      try {
        const cut = this.headCut(api, J.scoreToJsObject(score), head.end);
        if (cut) { plain = cut.plain; head.out.validEnd = cut.validEnd; } else head.out.validEnd = Infinity;
      } catch (e) { this.errors.push('head: ' + (e as Error)?.message); head.out.validEnd = Infinity; }
    }
    if (head) mark(`gm ${keep} head cut ${head.out.validEnd === Infinity ? 'none' : 'ok'}`);
    // palm mutes: the synth plays them as slightly shorter open notes, so they ring like open strings.
    // Render them separately with the muted-guitar sound and mix that in, so chugs actually chug.
    const track = typeof keep === 'number' ? score.tracks[keep] : null;
    const prog = track?.playbackInfo.program ?? -1;
    const beats = track && !track.staves[0].isPercussion && prog >= 26 && prog <= 31
      ? track.staves[0].bars.flatMap((b) => b.voices.flatMap((v) => v.beats)) : [];
    const hasPm = !(globalThis as any).__noPmSplit && beats.some((b) => b.notes.some((n) => n.isPalmMute));
    try {
      if (track && hasPm) {
        // work on copies of the score, never the one on screen (the editor reads its notes while we render)
        plain ??= J.scoreToJsObject(score);
        const copyWith = (pm: boolean) => {
          const c = J.jsObjectToScore(plain, api.settings);
          const ct = c.tracks[keep as number];
          for (const bar of ct.staves[0].bars) for (const v of bar.voices) for (const b of v.beats) b.notes = b.notes.filter((n) => n.isPalmMute === pm);
          c.finish(api.settings);
          return c;
        };
        const openScore = copyWith(false), mutedScore = copyWith(true);
        const open = await runExport(openScore);
        const muted = concat(await runExport(mutedScore));
        // shape the palm-muted pass like a palm on the strings: each note dies away fast after the pick,
        // and the tone is darker. The amp turns that into the chug.
        const starts = noteOnTimes(mutedScore, api.settings, mutedScore.tracks[keep as number].playbackInfo.primaryChannel);
        const style = pmStyleOf(tone);
        shapePalmMute(muted, sr, starts, style.pre);
        const flatOpen = concat(open);
        const len = Math.max(flatOpen.length, muted.length);
        const mix = new Float32Array(len);
        for (let k = 0; k < len; k++) mix[k] = (flatOpen[k] ?? 0) + style.pre.gain * (muted[k] ?? 0);
        chunks = [mix];
      } else if (plain) {
        const c = J.jsObjectToScore(plain, api.settings);
        c.finish(api.settings);
        // the copy does not carry the picking dynamics the whole-song render got on the real score: same draws, same notes
        if (typeof keep === 'number' && human > 0) humanize(c, null);
        chunks = await runExport(c);
      } else chunks = await runExport();
    } finally { for (const [n, d] of touched) n.dynamics = d; }
    let total = 0;
    for (const c of chunks) total += c.length;
    // a broken sample in a sound bank can make the synth output NaN, which silences everything downstream
    let bad = 0;
    for (const c of chunks) for (let k = 0; k < c.length; k++) if (!Number.isFinite(c[k])) { c[k] = 0; bad++; }
    if (bad > total * 0.01) this.errors.push(`render ${keep}: ${(100 * bad / total).toFixed(0)}% bad samples (scrubbed)`);
    const frames = total / 2;
    const buf = new AudioBuffer({ numberOfChannels: 2, length: Math.max(1, frames), sampleRate: sr });
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    let i = 0;
    for (const c of chunks) for (let k = 0; k < c.length; k += 2) { L[i] = c[k]; R[i] = c[k + 1]; i++; }
    return buf;
  }

  private async toWavBlob(channels: Float32Array[], rate: number) {
    const ch = channels.length;
    const n = channels[0].length;
    const data = new DataView(new ArrayBuffer(44 + n * ch * 2));
    const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); data.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, ch, true);
    data.setUint32(24, rate, true); data.setUint32(28, rate * ch * 2, true);
    data.setUint16(32, ch * 2, true); data.setUint16(34, 16, true); w(36, 'data'); data.setUint32(40, n * ch * 2, true);
    // Yield during long encodes so a full track can't block several beats of playback.
    let o = 44, slice = performance.now();
    for (let start = 0; start < n; start += 32768) {
      const stop = Math.min(start + 32768, n);
      for (let i = start; i < stop; i++) for (let c = 0; c < ch; c++) {
        data.setInt16(o, Math.max(-1, Math.min(1, channels[c][i])) * 32767, true);
        o += 2;
      }
      if (performance.now() - slice >= 6 && stop < n) {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        slice = performance.now();
      }
    }
    return new Blob([data.buffer], { type: 'audio/wav' });
  }
  private mono(buf: AudioBuffer, delaySamples = 0) {
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    const out = new Float32Array(buf.length);
    for (let i = delaySamples; i < buf.length; i++) out[i] = (L[i - delaySamples] + R[i - delaySamples]) * 0.5;
    return out;
  }

  private makeElement(url: string) {
    const el = new Audio();
    el.preload = 'auto';
    (el as any).preservesPitch = true;
    el.src = url;
    el.playbackRate = this._rate;
    return el;
  }

  private ampCache = new Map<string, Promise<string>>();
  private irCache = new Map<string, Promise<AudioBuffer>>();

  private async buildVoice(id: string, kind: TrackKind, tone: ToneData, url: string, key: string, channels: number, pmEv?: { t: number; pm: boolean; n?: number; dur?: number }[] | null, dsrc: PlaySource = 'gm', blob?: Blob, validEnd = Infinity): Promise<TrackVoice> {
    const ctx = this.ctx;
    const def = kind === 'drums' ? null : AMPS[tone.amp] ?? AMPS.clean;
    // recorded DI through the heavy chain (tightener, hotter amp, post EQ, tight palm mutes); the soundfont keeps the old voicing
    const play = kind === 'guitar' && dsrc === 'samples' && def?.play ? def.play : null;
    mark(`voice ${id} build start`);
    const el = this.makeElement(url);
    const src = ctx.createMediaElementSource(el);
    const input = ctx.createGain();
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = play?.inHp ?? def?.hp ?? 20; hp.Q.value = 0.7;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = 0; comp.ratio.value = 1; comp.attack.value = 0.005; comp.release.value = 0.12;
    const boost = ctx.createBiquadFilter(); boost.type = 'peaking'; boost.frequency.value = 720; boost.Q.value = 0.9; boost.gain.value = 0;
    const boostGain = ctx.createGain();
    const pre = ctx.createGain();
    const probeIn = ctx.createAnalyser(); probeIn.fftSize = 1024;
    src.connect(probeIn);
    const comps = [comp];
    src.connect(input); input.connect(hp);
    if (kind !== 'drums' && channels > 2) {
      // a compressor only handles two channels: give each pair of takes its own
      const s4 = ctx.createChannelSplitter(channels), m4 = ctx.createChannelMerger(channels);
      hp.connect(s4);
      for (let p = 0; p < channels; p += 2) {
        const c = p === 0 ? comp : ctx.createDynamicsCompressor();
        if (p) { c.threshold.value = 0; c.ratio.value = 1; c.attack.value = 0.005; c.release.value = 0.12; comps.push(c); }
        const m2 = ctx.createChannelMerger(2), s2 = ctx.createChannelSplitter(2);
        s4.connect(m2, p, 0); s4.connect(m2, Math.min(channels - 1, p + 1), 1);
        m2.connect(c); c.connect(s2); s2.connect(m4, 0, p); if (p + 1 < channels) s2.connect(m4, 1, p + 1);
      }
      m4.connect(boost);
    } else { hp.connect(comp); comp.connect(boost); }
    boost.connect(boostGain); boostGain.connect(pre);
    // amp + cab per channel (two takes when double-tracked)
    const amps: NamNode[] = [], irs: IrNode[] = [];
    const takes = kind === 'drums' ? 1 : Math.max(1, channels);
    const split = ctx.createChannelSplitter(Math.max(2, takes)), merge = ctx.createGain();
    pre.connect(split);
    for (let c = 0; c < takes; c++) {
      const srcCh = takes > 1 ? c : 0;
      let node: AudioNode = ctx.createGain();
      split.connect(node, srcCh);
      if (play?.ts) { const ts = buildTightener(ctx, play.ts); node.connect(ts.input); node = ts.output; }
      else for (const [type, f, gain, q] of def?.preVoice ?? []) {
        const bq = ctx.createBiquadFilter(); bq.type = type; bq.frequency.value = f; bq.gain.value = gain; bq.Q.value = q;
        node.connect(bq); node = bq;
      }
      if (def?.model) {
        const engine = await this.engine;
        mark(`voice ${id} nam engine ready`);
        const amp = await engine.createNode();
        if (!this.ampCache.has(def.model)) this.ampCache.set(def.model, fetchModel(asset(`/amps/${def.model}`)));
        const modelData = await this.ampCache.get(def.model)!;
        mark(`voice ${id} nam model fetched`);
        await amp.loadModel(modelData);
        mark(`voice ${id} nam model loaded`);
        node.connect(amp); node = amp; amps.push(amp);
      }
      if (def?.ir) {
        const ir = new IrNode(ctx);
        if (!this.irCache.has(def.ir)) this.irCache.set(def.ir, fetchIr(ctx, asset(`/amps/${def.ir}`)));
        const irBuf = await this.irCache.get(def.ir)!;
        mark(`voice ${id} ir fetched`);
        ir.load(irBuf, { mix: kind === 'bass' && !def.model ? 0.6 : 1 });
        node.connect(ir.input); node = ir.output; irs.push(ir);
      }
      // a single take sits in the middle; two takes go hard left and right
      const pan = ctx.createStereoPanner();
      // two takes hard left and right, like a real double-tracked guitar
      pan.pan.value = takes > 1 ? [-1, 1][c] : 0;
      const g = ctx.createGain(); g.gain.value = takes === 2 ? 0.75 : 1;
      node.connect(g); g.connect(pan); pan.connect(merge);
    }
    // drums are already a stereo mix: skip the per-channel amp path
    let post: AudioNode = merge;
    if (kind === 'drums') {
      try { pre.disconnect(split); } catch { /* ignore */ }
      post = pre;
    }
    // palm-mute darkening after the cab: scheduled at each palm-muted pick while playing on the clock
    let pmLp: BiquadFilterNode | null = null, pmGain: GainNode | null = null;
    if (kind === 'guitar') {
      pmLp = ctx.createBiquadFilter(); pmLp.type = 'lowpass'; pmLp.frequency.value = 20000; pmLp.Q.value = 0.5;
      pmGain = ctx.createGain(); pmGain.gain.value = 1;
      post.connect(pmLp); pmLp.connect(pmGain); post = pmGain;
    }
    // the GM-era voice EQ is for the soundfont only: a sampled guitar's `play` voicing owns its post EQ
    if (kind !== 'drums' && !play && def?.voice?.length) {
      for (const [type, f, gain, q] of def.voice) {
        const bq = ctx.createBiquadFilter(); bq.type = type; bq.frequency.value = f; bq.gain.value = gain; bq.Q.value = q;
        post.connect(bq); post = bq;
      }
    }
    if (play) {
      // the heavy voicing's own EQ (tight lows, chug bump, less fizz), then a makeup gain so the guitar sits where it did
      for (const [type, f, gain, q] of play.post) {
        const bq = ctx.createBiquadFilter(); bq.type = type; bq.frequency.value = f; bq.gain.value = gain; bq.Q.value = q;
        post.connect(bq); post = bq;
      }
      const mk = ctx.createGain(); mk.gain.value = dbToLin(play.makeupDb);
      post.connect(mk); post = mk;
    }
    const probeOut = ctx.createAnalyser(); probeOut.fftSize = 1024;
    post.connect(probeOut);
    const lowCut = ctx.createBiquadFilter(); lowCut.type = 'highpass'; lowCut.frequency.value = 70;
    const mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 800; mid.Q.value = 0.8; mid.gain.value = 0;
    const highCut = ctx.createBiquadFilter(); highCut.type = 'lowpass'; highCut.frequency.value = 10000; highCut.Q.value = 0.6;
    post.connect(lowCut); lowCut.connect(mid); mid.connect(highCut);
    const level = ctx.createGain();
    highCut.connect(level);
    // chorus: two modulated delay lines, opposite phase left/right
    const chorusWet = ctx.createGain(); chorusWet.gain.value = 0;
    const chorusLfo = ctx.createOscillator(); chorusLfo.frequency.value = 0.8;
    const csplit = ctx.createChannelSplitter(2), cmerge = ctx.createChannelMerger(2);
    highCut.connect(csplit);
    for (let c = 0; c < 2; c++) {
      const d = ctx.createDelay(0.05); d.delayTime.value = 0.012;
      const depth = ctx.createGain(); depth.gain.value = c === 0 ? 0.0035 : -0.0035;
      chorusLfo.connect(depth); depth.connect(d.delayTime);
      csplit.connect(d, c); d.connect(cmerge, 0, c);
    }
    chorusLfo.start();
    cmerge.connect(chorusWet); chorusWet.connect(level);
    // tempo-synced delay with darker repeats
    const delay = ctx.createDelay(2); const delayFb = ctx.createGain(); const delayWet = ctx.createGain(); delayWet.gain.value = 0;
    const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 3500;
    highCut.connect(delay); delay.connect(dlp); dlp.connect(delayFb); delayFb.connect(delay); dlp.connect(delayWet); delayWet.connect(level);
    const mixG = ctx.createGain(); const send = ctx.createGain();
    level.connect(mixG); mixG.connect(this.master); mixG.connect(send); send.connect(this.roomIn);
    mark(`voice ${id} chain wired`);
    const buf = blob ? await this.decodeBlob(blob) : await this.decodeUrl(url);
    mark(`voice ${id} decoded`);
    const v: TrackVoice = { id, kind, el, url, src, input, pre, boost, boostGain, comp, comps, amps, irs, lowCut, mid, highCut, chorusWet, chorusLfo, delay, delayFb, delayWet, level, mix: mixG, send, key, ampId: tone.amp, tone, dsrc, play, probeIn, probeOut, bypassed: false, postIn: lowCut, ampOut: post, buf, bsrc: null, fade: null, bufStart: 0, validStart: 0, validEnd, urlEnd: validEnd, pmLp, pmGain, pmEv: pmEv ?? null };
    return v;
  }

  private disposeVoice(v: TrackVoice) {
    v.el.pause();
    try { v.src.disconnect(); v.mix.disconnect(); v.send.disconnect(); v.chorusLfo.stop(); } catch { /* ignore */ }
    for (const a of v.amps) void a.dispose();
    URL.revokeObjectURL(v.url);
  }

  // ---------- staged rendering ----------
  // A song is not rendered in one go any more. The first seconds from the playhead of every changed track are rendered first
  // (a few percent of the work), so Play can start the real tone almost at once; longer and longer stretches follow in the
  // background and replace the short ones sample-for-sample (a render of the first N seconds is identical to the start of the
  // whole render: same notes, same random seeds, same chain). Only whole renders are kept in the browser cache.

  /** Everything the song has is rendered (nothing left to do in the background) */
  private settled = true;
  private syncGen = 0;
  /** somebody needs every track whole (slowed-down playback, export) */
  private wantAll = false;
  /** renders a window of the song around a second the stretches so far do not reach (set by the running sync) */
  private chunkFn: ((from: number, job: ChunkJob) => Promise<void>) | null = null;
  private chunkJob: ChunkJob | null = null;
  private songSec = 0;
  private runner: Promise<void> | null = null;
  /** the click render key the running render is producing */
  private metroTarget = '';

  /** Seconds the song runs, from the same MIDI the player follows (repeats played out) */
  private songSecondsOf(api: alphaTab.AlphaTabApi, midi?: SongMidi): number {
    try { return guideEvents(api.score!, api.settings, [], midi?.mf).duration; } catch { return 0; }
  }

  /**
   * The first bars of a song as a score of its own, long enough to play `end` seconds. Its audio is the same as the song's up to
   * `validEnd`. Null when it would be the whole song.
   */
  private headCut(api: alphaTab.AlphaTabApi, plain: any, end: number): { plain: any; validEnd: number } | null {
    const J = alphaTab.model.JsonConverter;
    const masterBars: any[] = plain.get('masterbars');
    const total = masterBars.length;
    const whole = this.songSec;
    if (total < 3 || !(whole > end + 2)) return null;
    let K = Math.min(total, Math.max(2, Math.ceil((total * end) / whole) + 1));
    for (;;) {
      if (K >= total) return null;
      const cut = new Map(plain);
      cut.set('masterbars', masterBars.slice(0, K));
      cut.set('tracks', (plain.get('tracks') as any[]).map((t) => {
        const t2 = new Map(t);
        t2.set('staves', (t.get('staves') as any[]).map((st) => { const s2 = new Map(st); s2.set('bars', (st.get('bars') as any[]).slice(0, K)); return s2; }));
        return t2;
      }));
      const c = J.jsObjectToScore(cut, api.settings);
      c.finish(api.settings);
      const dur = this.songSecondsOf2(c, api.settings);
      if (dur >= end + 1) return { plain: cut, validEnd: dur - 0.1 };
      K = Math.min(total, Math.ceil(K * 1.5) + 1);
    }
  }
  private songSecondsOf2(score: alphaTab.model.Score, settings: alphaTab.Settings): number {
    try { return guideEvents(score, settings, []).duration; } catch { return 0; }
  }

  /** Make sure every track has audio for the current tab. Only changed tracks are rendered again, short stretch first. */
  async sync(api: alphaTab.AlphaTabApi, tracks: { id: string; kind: TrackKind; tone: ToneData; key: string }[], metroKey: string) {
    if (!api.score) return;
    const wasPlaying = this.playing;
    // where the playhead is, when it is running (otherwise a seek that comes while this renders is the position to keep)
    const pos = this.clock ? this.clockPos() : this.playing ? this.pendingPos : undefined;
    const force = playSourceOverride();
    const renderKey = (t: { kind: TrackKind; tone: ToneData; key: string }, amp = t.tone.amp, src: PlaySource = playSourceFor(t.kind, t.tone.amp, force)) => t.key + '|' + (t.kind === 'drums' ? `${t.tone.kit}|${t.tone.human}` : `${amp}|${this.isDouble(t)}|${t.tone.human}|${t.tone.pmStyle ?? 'tight'}`) + (src === 'samples' ? '|smp' : '');
    // what each track has: nothing, audio of an older version, the first seconds of this version, or all of it
    const stateOf = (id: string, rk: string): 'none' | 'stale' | 'head' | 'full' => {
      const p = this.pending.find((q) => q.t.id === id);
      const v = this.voices.get(id);
      const have = p ? { rk: p.rk, end: p.validEnd } : v ? { rk: v.key, end: v.validEnd } : null;
      if (!have) return 'none';
      return have.rk !== rk ? 'stale' : have.end === Infinity ? 'full' : 'head';
    };
    const states = tracks.map((t, ti) => ({ t, ti, st: stateOf(t.id, renderKey(t)) }));
    const stale = states.filter((x) => x.st === 'none' || x.st === 'stale');
    const partial = states.filter((x) => x.st === 'head');
    const metroRenderKey = `${this.sr}|${metroKey}`;
    const metroHave = this.metroPending ?? this.metro;
    const metroChanged = metroHave?.key !== metroRenderKey && !(this.runner && this.metroTarget === metroRenderKey);
    const metroPartial = !metroChanged && !!metroHave && metroHave.validEnd !== Infinity;
    if (!stale.length && !metroChanged && !((partial.length || metroPartial) && !this.runner)) return;

    const gen = ++this.syncGen;
    this.metroTarget = metroRenderKey;
    this.settled = false;
    this.wantAll = this.settledWaiters.length > 0;
    this.chunkFn = null;
    if (this.chunkJob) { this.chunkJob.dead = true; this.chunkJob = null; }
    this.renderError = null;
    const syncT0 = performance.now();
    mark(`sync start (${stale.length} changed, ${partial.length} unfinished)`);
    // the song's MIDI is walked once and shared (every read of it walks the whole score)
    let midi: SongMidi | undefined;
    try { midi = generateMidi(api.score, api.settings); } catch { midi = undefined; }
    const D = this.songSecondsOf(api, midi);
    this.songSec = D;
    let first: { res: () => void; rej: (e: Error) => void };
    const firstDone = new Promise<void>((res, rej) => { first = { res, rej }; });
    let firstSettled = false;
    const finishFirst = (e?: Error) => { if (firstSettled) return; firstSettled = true; if (e) first.rej(e); else first.res(); };
    try {
      if (wasPlaying) this.pause();
      for (const [id, v] of this.voices) if (!tracks.some((t) => t.id === id)) { this.disposeVoice(v); this.voices.delete(id); }
      this.onBusy(true, 'Preparing audio…');
      this.pendingOrder = tracks.map((t) => t.id);
      // Fetch amp and cabinet assets (and the soundfont) while the first stretch renders.
      // Voice construction uses these same promises rather than fetching them again.
      for (const { t } of [...stale, ...partial]) {
        if (t.kind === 'drums') continue;
        const { model, ir } = AMPS[t.tone.amp] ?? AMPS.clean;
        if (model && !this.ampCache.has(model)) {
          const load = fetchModel(asset(`/amps/${model}`));
          this.ampCache.set(model, load);
          void load.catch(() => this.ampCache.delete(model));
        }
        if (ir && !this.irCache.has(ir)) {
          const load = fetchIr(this.ctx, asset(`/amps/${ir}`));
          this.irCache.set(ir, load);
          void load.catch(() => this.irCache.delete(ir));
        }
      }
      for (const { t, ti } of [...stale, ...partial]) {
        if (t.kind === 'drums') prefetchKit(api, ti, t.tone.kit ?? 'punchy', midi?.mf);
        else if (playSourceFor(t.kind, t.tone.amp, force) !== 'samples') void this.soundFontsFor(api.score.tracks[ti].playbackInfo.program).catch(() => {});
      }
      if (metroChanged) void this.loadSoundFonts().catch(() => { this.soundFonts = null; });

      const startAt = wasPlaying ? pos ?? 0 : this.pendingPos;
      // the stretches grow from the start of the song; a playhead further in is served by a window of its own (see chunkFn)
      const ladder = stageLadder(0, D);
      const firstEnd = ladder[0] === Infinity ? Infinity : ladder[0];
      // 1. what is in the browser cache already, and the notes of the sampled guitars
      const works: TrackWork[] = await Promise.all([...stale, ...partial].map(async ({ t, ti, st }): Promise<TrackWork> => {
        const wantSamples = playSourceFor(t.kind, t.tone.amp, force) === 'samples';
        const rk = renderKey(t);
        // the notes of a sampled guitar (also needed on a cache hit, for the palm-mute gate)
        let events: NoteEvent[] = [];
        let tuning: number[] = [];
        if (wantSamples) {
          try {
            ({ events } = trackEvents(api.score!, api.settings, ti, midi));
            if (t.kind === 'guitar' && t.tone.amp !== 'clean' && t.tone.amp !== 'jcclean') events = connectPicks(events);
            tuning = [...api.score!.tracks[ti].staves[0].tuning];
            // start loading the recordings of the first stretch while the cache is asked
            if (st !== 'head') prefetchPlayBank('guitar', t.tone.amp, events.filter((e) => e.t < firstEnd));
          } catch (e) { this.errors.push('notes: ' + (e as Error)?.message); }
        }
        const ck = await hashKey(RENDER_CACHE_VERSION + '|' + renderKey(t, dryAmp(t.tone.amp)));
        const gk = wantSamples ? await hashKey(RENDER_CACHE_VERSION + '|gm|' + renderKey(t, dryAmp(t.tone.amp), 'gm')) : ck;
        const hit = st === 'head' ? null : await getCached(ck);
        mark(`${t.id} cache lookup ${hit ? 'hit' : 'miss'}`);
        const old = this.pending.find((q) => q.t.id === t.id) ?? this.voices.get(t.id);
        return { t, ti, rk, ck, gk, wantSamples, events, tuning, hit, have: st === 'head' ? old!.validEnd : 0, settled: false, installed: false, dsrc: wantSamples ? 'samples' : 'gm', pmEv: null };
      }));
      const metroWork: MetroWork | null = metroChanged || metroPartial ? {
        key: metroRenderKey, hit: metroChanged ? await getCached(await hashKey(`metronome-v1|${metroRenderKey}`)) : null,
        have: metroPartial ? metroHave!.validEnd : 0, settled: false,
      } : null;
      if (gen !== this.syncGen) throw CANCELLED;

      const total = works.length;
      const needFirst = new Set(stale.map((x) => x.t.id));

      // 2. stage by stage: install what is ready, then render the next, longer stretch
      const install = (w: TrackWork, r: StageOut) => {
        const prior = this.pending.find((q) => q.t.id === w.t.id);
        if (prior) URL.revokeObjectURL(prior.url);
        this.pending = this.pending.filter((q) => q.t.id !== w.t.id);
        w.dsrc = r.dsrc;
        w.have = r.validEnd; w.settled = r.validEnd === Infinity; w.installed = true;
        w.pmEv = w.t.kind !== 'guitar' ? null : r.dsrc === 'samples' && w.events.length ? pmOnsets(w.events) : (w.pmEv ?? this.pmEventsFor(api, w.ti));
        this.pending.push({ t: w.t, url: URL.createObjectURL(r.blob), blob: r.blob, channels: r.channels, seconds: r.seconds, rk: w.rk, pmEv: w.pmEv, dsrc: r.dsrc, validEnd: r.validEnd });
      };
      // a window of the song around `from`, for the voices that do not hold it (a seek, a loop jump, or a long song's next stretch)
      const chunk = async (from: number, job: ChunkJob) => {
        const to = from + HEAD_SECONDS + 4 >= D - 6 ? Infinity : from + HEAD_SECONDS + 4;
        job.to = to;
        const holds = (h: { validStart: number; validEnd: number }) => h.validStart <= from && h.validEnd > from + job.margin;
        const t0 = performance.now();
        const parts = works.filter((w) => { const v = this.voices.get(w.t.id); return !w.settled && v && v.key === w.rk && v.dsrc === w.dsrc && !holds(v); });
        const mt = this.metro && metroWork && !metroWork.settled && this.metro.key === metroWork.key && !holds(this.metro) ? metroWork : null;
        if (!parts.length && !mt) return;
        const outs = await Promise.all([
          ...parts.map(async (w) => {
            const r = await this.renderStage(api, w, to, 0, gen, midi?.mf, from);
            return { w, r, buf: await this.decodeBlob(r.blob) };
          }),
          ...(mt ? [(async () => { const r = await this.renderMetro(api, mt.key, to, gen); return { w: null, r, buf: await this.decodeBlob(r.blob) }; })()] : []),
        ]);
        if (job.dead || gen !== this.syncGen) return;
        // all at once, so the voices change together
        for (const { w, r, buf } of outs) {
          if (!buf) continue;
          if (w) { const v = this.voices.get(w.t.id); if (v && v.key === w.rk && v.dsrc === r.dsrc) this.installChunk(v, [v.input, v.probeIn], buf, r.validEnd, r.start ?? 0, r.validStart ?? 0); }
          else if (this.metro) this.installChunk(this.metro, [this.metro.gain], buf, r.validEnd, r.start ?? 0, r.validStart ?? 0);
        }
        console.debug(`[play] window from ${from.toFixed(1)} s ready in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
        mark(`chunk at ${from.toFixed(1)} installed`);
        this.refreshDuration();
        this.notifyCoverage();
      };
      this.chunkFn = chunk;
      const run = async () => {
        let stage = 0, requested = 0;
        for (;;) {
          if (gen !== this.syncGen) throw CANCELLED;
          // whole renders from the cache are installed as they are
          for (const w of works) if (!w.settled && w.hit) { install(w, { ...w.hit, validEnd: Infinity, dsrc: w.dsrc }); w.hit = null; }
          if (metroWork && !metroWork.settled && metroWork.hit) { await this.installMetro(metroWork, { ...metroWork.hit, validEnd: Infinity }); metroWork.hit = null; }
          const todo = works.filter((w) => !w.settled);
          if (todo.length) {
            const have = Math.min(...todo.map((w) => w.have));
            // slowed-down playback needs the whole song: no steps in between
            // (a playhead already past the next stretch makes it pointless: go to the one that reaches it)
            const end = this.wantAll ? Infinity : nextRenderEnd(ladder, have, requested, stage > 0 ? this.playheadNow() : 0);
            requested = end;
            // a window for a seek is being rendered: let it have the processor first
            for (let waited = 0; this.chunkJob && !this.chunkJob.dead && waited < 8000; waited += 100) await new Promise<void>((r) => setTimeout(r, 100));
            if (gen !== this.syncGen) throw CANCELLED;
            const prio = stage === 0 || this.covWaiters.length ? 0 : 1;
            const results = new Map<TrackWork, StageOut>();
            const jobs: Promise<void>[] = todo.filter((w) => w.have < end).map((w) => this.renderStage(api, w, end, prio, gen, midi?.mf).then((r) => { results.set(w, r); }));
            // the click goes along only when it is on (it is not needed to play); otherwise it follows the tracks
            let metroOut: StageOut | null = null;
            if (metroWork && !metroWork.settled && metroWork.have < end && (this.metronome || this.countIn)) jobs.push(this.renderMetro(api, metroWork.key, end, gen).then((r) => { metroOut = r; }));
            if (!jobs.length) throw new Error('the render made no progress');
            await Promise.all(jobs);
            if (gen !== this.syncGen) throw CANCELLED;
            mark(`stage ${end === Infinity ? 'full' : end.toFixed(0) + 's'} rendered`);
            for (const [w, r] of results) install(w, r);
            if (metroOut) await this.installMetro(metroWork!, metroOut);
          }
          stage++;
          // short stretches are enough to play: wire them up (this is what Play waits for)
          this.refreshDuration();
          if (this.ctx.state === 'running') await this.buildPending();
          if (gen !== this.syncGen) throw CANCELLED;
          if (this.metroPending && this.ctx.state === 'running') this.buildMetro();
          if (needFirst.size && works.every((w) => !needFirst.has(w.t.id) || w.installed)) { mark('first stage playable'); finishFirst(); }
          this.notifyCoverage();
          // somebody is waiting for a stretch the voices that were not ready yet could not take part in
          if (this.covWaiters.length) this.wantCoverage(this.covWaiters[0].t);
          // the cursor sits further in than the first stretch: have the audio there ready before Play is pressed
          else if (!this.playing && this.pendingPos > HEAD_SECONDS - 1) this.wantCoverage(this.pendingPos);
          if (!works.some((w) => !w.settled) && metroWork && !metroWork.settled) {
            // every track is whole: now the click for the whole song
            const out = await this.renderMetro(api, metroWork.key, Infinity, gen);
            if (gen !== this.syncGen) throw CANCELLED;
            await this.installMetro(metroWork, out);
            this.refreshDuration();
            if (this.metroPending && this.ctx.state === 'running') this.buildMetro();
            this.notifyCoverage();
          }
          if (works.every((w) => w.settled) && (!metroWork || metroWork.settled)) break;
          // Play is probably being pressed right now: let it have the page for a moment before the next stretch starts
          if (stage === 1) await new Promise<void>((r) => setTimeout(r, 350));
        }
      };
      this.runner = run().then(() => {
        if (gen !== this.syncGen) return;
        this.settled = true;
        this.refreshDuration();
        mark('whole song rendered');
        finishFirst();
        this.notifyCoverage();
      }, (e) => {
        if (e === CANCELLED || gen !== this.syncGen) { finishFirst(); return; }
        this.errors.push('render: ' + (e as Error)?.message);
        finishFirst(e as Error);
        this.failWaiters(e as Error);
      }).finally(() => { if (gen === this.syncGen) this.runner = null; });
      if (!needFirst.size && !total) finishFirst();
      if (!needFirst.size) finishFirst();
      await firstDone;
    } catch (e) {
      if (e === CANCELLED) return;
      this.errors.push('render: ' + (e as Error)?.message);
      this.onBusy(false);
      throw e;
    }
    if (gen !== this.syncGen) return;
    console.debug(`[play] first stage ready after ${((performance.now() - syncT0) / 1000).toFixed(1)} s`);
    this.onBusy(false);
    const resumeAt = pos ?? this.pendingPos;
    for (const el of this.elements()) el.currentTime = resumeAt;
    this.pendingPos = resumeAt;
    if (wasPlaying) void this.start();
  }

  private refreshDuration() {
    let have = 0;
    for (const v of this.voices.values()) have = Math.max(have, v.buf ? v.bufStart + v.buf.duration : 0);
    for (const q of this.pending) have = Math.max(have, q.seconds);
    if (this.metro) have = Math.max(have, this.metro.buf ? this.metro.bufStart + this.metro.buf.duration : 0);
    // while only the first stretches exist, the song's own length (from its notes) stands in for the whole render
    this.durationMs = (this.settled ? have : Math.max(have, this.songSec + 2.5)) * 1000;
  }

  /** One track, rendered for the first `end` seconds (Infinity = the whole song) */
  private async renderStage(api: alphaTab.AlphaTabApi, w: TrackWork, end: number, priority: number, gen: number, midi?: alphaTab.midi.MidiFile, from = 0): Promise<StageOut> {
    if (gen !== this.syncGen) throw CANCELLED;
    const { t, ti } = w;
    const sr = this.sr;
    const t0 = performance.now();
    const part = (from > 0 ? `from ${from.toFixed(0)} s to ` : '') + (end === Infinity ? 'the end' : `${end.toFixed(0)} s`);
    const done = (r: StageOut) => {
      console.debug(`[play] ${t.id} (${t.kind}) ${part} in ${((performance.now() - t0) / 1000).toFixed(1)} s, ${r.dsrc === 'samples' ? 'recorded samples' : 'soundfont/drum engine'}`);
      return r;
    };
    if (t.kind === 'drums') {
      const out: { validEnd: number; start?: number } = { validEnd: Infinity };
      const buf = await renderDrums(api, ti, t.tone.kit ?? 'punchy', t.tone.human ?? 0.5, 0, { endSec: end, fromSec: from > 0 ? from : undefined, out, midi });
      const windowed = (out.start ?? 0) > 0;
      mark(`${t.id} drums rendered (${part})`);
      const blob = await this.toWavBlob([buf.getChannelData(0), buf.getChannelData(1)], buf.sampleRate);
      mark(`${t.id} drums wav encoded`);
      const r = { blob, channels: 2, seconds: buf.duration };
      if (out.validEnd === Infinity && !windowed) void putCached(w.ck, r);
      return done({ ...r, validEnd: out.validEnd, dsrc: 'gm', start: out.start ?? 0, validStart: windowed ? from - 1 : 0 });
    }
    const n = this.takes(t);
    // the General MIDI soundfont take(s): the fallback for guitars, and the source for bass and acoustic
    const soundfont = async (): Promise<Rendered> => {
      const human = t.tone.human ?? 0.5;
      const head = end < Infinity ? { end, out: { validEnd: Infinity } } : undefined;
      const takes = await Promise.all(Array.from({ length: n }, (_, k) => this.renderPcm(api, ti, human, k + 1, t.tone, head, gen)));
      mark(`${t.id} gm synth rendered (${part})`);
      const a = takes[0];
      let b: Blob, ch: number;
      if (n > 1) {
        // every take lands each note a few ms differently, like separate real performances
        const onsets = noteOnTimes(api.score!, api.settings, api.score!.tracks[ti].playbackInfo.primaryChannel);
        // take 1: a few ms of natural looseness; take 2: its own, later and looser
        const loose: [number, number, number][] = [[3, 0.003, 0.003], [7, 0.012, 0.008]];
        b = await this.toWavBlob(takes.map((x, k) => humanizeTake(this.mono(x), sr, onsets, ti + loose[k][0], loose[k][1], loose[k][2])), sr); ch = n;
      } else { b = await this.toWavBlob([this.mono(a)], sr); ch = 1; }
      mark(`${t.id} gm wav encoded`);
      return { blob: b, channels: ch, seconds: a.duration, validEnd: head ? head.out.validEnd : Infinity };
    };
    // the recorded DI guitar through the take workers: one take per guitar of a double, no GM synth in sight
    const sampled = async (): Promise<Rendered> => {
      const ev = w.events;
      if (!ev.length) throw new Error('no notes read');
      const { used, validEnd } = headEvents(ev, end);
      if (!used.length) {
        // nothing plays in this stretch (a long intro rest): a short silence is enough, the next stage brings the notes
        const quiet = Array.from({ length: n }, () => new Float32Array(sr));
        return { blob: await this.toWavBlob(quiet, sr), channels: n, seconds: 1, validEnd };
      }
      const last = used.reduce((m, e) => Math.max(m, e.t + e.dur), 0);
      // a window: the notes before it still take their turn in the dice, but only the last few seconds before it are played
      const skipBefore = from > 6 ? from - 6 : 0;
      const takes = await renderPlayTakes({ events: used, kind: 'guitar', amp: t.tone.amp, human: t.tone.human, tuning: w.tuning, sr, seconds: last + 2, takes: n, seedBase: ti, priority, skipBefore: skipBefore || undefined });
      mark(`${t.id} sampler takes done (${part})`);
      const first = Math.floor(skipBefore * sr);
      const cut = skipBefore > 0 && first < takes[0].length - sr ? takes.map((x) => x.subarray(first)) : takes;
      const windowed = cut !== takes;
      const wav = await this.toWavBlob(cut, sr);
      mark(`${t.id} sampler wav encoded`);
      return { blob: wav, channels: cut.length, seconds: cut[0].length / sr, validEnd, start: windowed ? skipBefore : 0, validStart: windowed ? from - 1 : 0 };
    };
    if (gen !== this.syncGen) throw CANCELLED;
    if (w.wantSamples) {
      const out = await sampledOrFallback(sampled, async () => {
        // samples failed: look for a soundfont render of this exact track before playing the notes again
        const old = await getCached(w.gk);
        if (old) return { ...old, validEnd: Infinity };
        const made = await soundfont();
        if (made.validEnd === Infinity) void putCached(w.gk, made);
        return made;
      }, (e) => { this.errors.push('samples: ' + ((e as Error)?.message ?? e)); console.warn('Guitar recordings unavailable, using the soundfont', e); });
      if (out.src === 'gm') w.wantSamples = false; // the same voicing for every stretch of this track
      if (out.src === 'samples' && out.value.validEnd === Infinity && !out.value.start) void putCached(w.ck, out.value);
      return done({ ...out.value, dsrc: out.src });
    }
    const r = await soundfont();
    if (r.validEnd === Infinity) void putCached(w.ck, r);
    return done({ ...r, dsrc: 'gm' });
  }

  private async renderMetro(api: alphaTab.AlphaTabApi, renderKey: string, end: number, gen: number): Promise<StageOut> {
    const key = await hashKey(`metronome-v1|${renderKey}`);
    if (end === Infinity) {
      const hit = await getCached(key);
      if (hit) return { ...hit, validEnd: Infinity, dsrc: 'gm' };
    }
    const head = end < Infinity ? { end, out: { validEnd: Infinity } } : undefined;
    const buf = await this.renderPcm(api, 'metronome', 0, 1, undefined, head, gen);
    mark(`click rendered (${end === Infinity ? 'whole song' : end.toFixed(0) + ' s'})`);
    const audio = { blob: await this.toWavBlob([this.mono(buf)], buf.sampleRate), channels: 1, seconds: buf.duration };
    if (!head) void putCached(key, audio);
    return { ...audio, validEnd: head ? head.out.validEnd : Infinity, dsrc: 'gm' };
  }

  private async installMetro(work: MetroWork, r: Rendered) {
    work.have = r.validEnd; work.settled = r.validEnd === Infinity;
    if (this.metroPending) URL.revokeObjectURL(this.metroPending.url);
    this.metroPending = { url: URL.createObjectURL(r.blob), blob: r.blob, key: work.key, validEnd: r.validEnd };
    if (this.ctx.state === 'running') this.buildMetro();
  }

  private pendingPos = 0;
  private metroDecoded: Promise<void> = Promise.resolve();
  private metroPending: { url: string; blob: Blob; key: string; validEnd: number } | null = null;
  private buildMetro() {
    const m = this.metroPending;
    if (!m) return;
    this.metroPending = null;
    if (this.metro && this.metro.key === m.key) { void this.upgradeMetro(m); return; }
    if (this.metro) { this.metro.el.pause(); try { this.metro.src.disconnect(); } catch { /* ignore */ } this.killSource(this.metro); URL.revokeObjectURL(this.metro.url); }
    const el = this.makeElement(m.url);
    const src = this.ctx.createMediaElementSource(el);
    const gain = this.ctx.createGain();
    gain.gain.value = this.metronome ? 0.9 : 0;
    src.connect(gain); gain.connect(this.limiter);
    this.metro = { el, url: m.url, gain, src, key: m.key, buf: null, bsrc: null, fade: null, bufStart: 0, validStart: 0, validEnd: m.validEnd };
    const mm = this.metro;
    this.metroDecoded = this.decodeBlob(m.blob).then((b) => { mm.buf = b; });
  }
  /** the click grew from its first stretch to the whole song: swap the buffer in, in step with the clock */
  private async upgradeMetro(m: { url: string; blob: Blob; key: string; validEnd: number }) {
    const mt = this.metro;
    if (!mt) return;
    const buf = await this.decodeBlob(m.blob);
    if (!buf || this.metro !== mt) return;
    const old = mt.url;
    mt.url = m.url; mt.el.src = m.url; mt.el.playbackRate = this._rate;
    URL.revokeObjectURL(old);
    this.swapSource(mt, [mt.gain], buf, m.validEnd);
    this.refreshDuration();
    this.notifyCoverage();
  }
  /** a voice's audio grew from its first stretch to a longer one (or the whole song) with the same chain: swap the buffer in */
  private async upgradeVoice(v: TrackVoice, r: PendingItem) {
    const buf = r.blob ? await this.decodeBlob(r.blob) : await this.decodeUrl(r.url);
    if (!buf) { URL.revokeObjectURL(r.url); return; }
    const old = v.url;
    const t = this.clock && this.playing ? this.clockPos() : v.el.currentTime;
    v.url = r.url; v.el.src = r.url; v.el.playbackRate = this._rate; (v.el as any).preservesPitch = true;
    try { v.el.currentTime = t; } catch { /* set again once loaded */ }
    URL.revokeObjectURL(old);
    v.pmEv = r.pmEv ?? v.pmEv;
    v.urlEnd = r.validEnd;
    // a render made meanwhile (for a seek) that reaches further than this stretch stays
    if (r.validEnd !== Infinity && v.validEnd > r.validEnd) return;
    this.swapSource(v, [v.input, v.probeIn], buf, r.validEnd, 0, 0);
  }
  /**
   * Put a longer render in place of a shorter one. While playing on the clock the new buffer takes over a few ms from now with a
   * short crossfade; the two are the same signal there, so nothing is heard but the audio carrying on.
   */
  private swapSource(h: ClockSource, dests: AudioNode[], buf: AudioBuffer, validEnd: number, start = 0, validStart = 0) {
    h.buf = buf;
    h.bufStart = start; h.validStart = validStart;
    h.validEnd = validEnd;
    if (!this.clock || !this.playing) return;
    const ctx = this.ctx, XF = 0.012;
    const when = ctx.currentTime + 0.08;
    const at = this.clock.pos + Math.max(0, when - this.clock.t0);
    const old = h.bsrc, oldFade = h.fade;
    h.bsrc = null; h.fade = null;
    if (at - start >= buf.duration || at < start) { if (old) this.killNodes(old, oldFade); return; }
    const s = ctx.createBufferSource();
    s.buffer = buf;
    const fade = ctx.createGain();
    fade.gain.setValueAtTime(0, when);
    fade.gain.linearRampToValueAtTime(1, when + XF);
    s.connect(fade);
    for (const d of dests) fade.connect(d);
    s.start(when, at - start);
    h.bsrc = s; h.fade = fade;
    if (old && oldFade) {
      oldFade.gain.setValueAtTime(1, when);
      oldFade.gain.linearRampToValueAtTime(0, when + XF);
      try { old.stop(when + XF + 0.01); } catch { /* ignore */ }
      setTimeout(() => this.killNodes(old, oldFade), (when - ctx.currentTime + XF + 0.2) * 1000);
    }
  }
  private killNodes(s: AudioBufferSourceNode | null, fade: GainNode | null) {
    if (s) { try { s.stop(); } catch { /* ignore */ } try { s.disconnect(); } catch { /* ignore */ } }
    if (fade) { try { fade.disconnect(); } catch { /* ignore */ } }
  }
  private killSource(h: { bsrc: AudioBufferSourceNode | null; fade: GainNode | null }) {
    this.killNodes(h.bsrc, h.fade);
    h.bsrc = null; h.fade = null;
  }

  private async decodeUrl(url: string): Promise<AudioBuffer | null> {
    try { return await this.ctx.decodeAudioData(await (await fetch(url)).arrayBuffer()); } catch (e) { this.errors.push('decode: ' + (e as Error)?.message); return null; }
  }
  private async decodeBlob(blob: Blob): Promise<AudioBuffer | null> {
    try { return await this.ctx.decodeAudioData(await blob.arrayBuffer()); } catch (e) { this.errors.push('decode: ' + (e as Error)?.message); return null; }
  }

  // ---------- clock playback ----------
  private canClock() {
    const vs = [...this.voices.values()];
    return this._rate === 1 && vs.length > 0 && vs.every((v) => v.buf) && (!this.metro || !!this.metro.buf);
  }
  private clockPos() { return this.clock ? this.clock.pos + Math.max(0, this.ctx.currentTime - this.clock.t0) : 0; }
  private startVoiceSource(v: ClockSource, dests: AudioNode[], when: number, at: number) {
    this.killSource(v);
    const off = at - v.bufStart;
    if (!v.buf || off >= v.buf.duration || off < 0) return;
    const s = this.ctx.createBufferSource();
    s.buffer = v.buf;
    // every source goes through its own gain, so a longer render can take over from it with a crossfade (swapSource)
    const fade = this.ctx.createGain();
    s.connect(fade);
    for (const d of dests) fade.connect(d);
    s.start(when, off);
    v.bsrc = s; v.fade = fade;
  }
  private startClock(at: number) {
    const when = this.ctx.currentTime + 0.06;
    for (const v of this.voices.values()) { this.startVoiceSource(v, [v.input, v.probeIn], when, at); this.schedulePm(v, when, at); }
    if (this.metro) this.startVoiceSource(this.metro, [this.metro.gain], when, at);
    this.clock = { t0: when, pos: at };
  }
  /** Darken and ease off each palm-muted note after the amp, like a real chug; open notes ring bright */
  private schedulePm(v: TrackVoice, when: number, at: number) {
    if (!v.pmLp || !v.pmGain) return;
    // recorded DI: preserve the recorded mute and ease out before the next pick
    if (v.dsrc === 'samples') { schedulePlayPm(v.pmLp.frequency, v.pmGain.gain, v.pmEv as PlayPmEvent[] | null, when, at, v.play?.ts ? PLAY_PM : PLAY_PM_CLEAN); return; }
    const f = v.pmLp.frequency, g = v.pmGain.gain;
    f.cancelScheduledValues(0); g.cancelScheduledValues(0);
    f.setValueAtTime(20000, when); g.setValueAtTime(1, when);
    if (!v.pmEv?.length) return;
    const PMF = pmStyleOf(v.tone).post;
    const amp = dryAmp(v.tone.amp);
    const distorted = amp === 'highgain' || amp === 'crunch';
    for (let ei = 0; ei < v.pmEv.length; ei++) {
      const ev = v.pmEv[ei];
      // open a touch early so the pick itself comes through bright
      const tt = when + (ev.t - at) - (ev.pm ? PMF.lead : 0);
      if (tt < when) continue;
      if (ev.pm) {
        // each pick a little different: how bright it starts and how fast the palm closes it down
        f.setValueAtTime(PMF.start * (0.85 + 0.27 * noteRand(ei, 5)), tt);
        f.setTargetAtTime(PMF.end * (0.9 + 0.2 * noteRand(ei, 6)), tt + 0.004, PMF.tau * (0.85 + 0.35 * noteRand(ei, 7)));
        // glide up over 3 ms instead of jumping, so quick runs of palm mutes flow instead of pumping
        const lift = PMF.boost * ((ev.n ?? 2) <= 1 ? PMF.single : 1) * (0.94 + 0.1 * noteRand(ei, 8));
        g.setTargetAtTime(lift, tt, 0.001);
        g.setTargetAtTime(PMF.gainEnd * lift, tt + PMF.gainDelay, PMF.gainTau);
      } else {
        f.setValueAtTime(20000, tt);
        g.setTargetAtTime(1, tt, 0.001);
        if (distorted) g.setTargetAtTime(OPEN.end, tt + OPEN.delay, OPEN.tau);
      }
    }
  }
  private resetPm() {
    for (const v of this.voices.values()) if (v.pmLp && v.pmGain) {
      v.pmLp.frequency.cancelScheduledValues(0); v.pmGain.gain.cancelScheduledValues(0);
      v.pmLp.frequency.value = 20000; v.pmGain.gain.value = 1;
    }
  }
  /** Start times of a guitar track's notes, marking which are palm-muted (from the song, no audio needed) */
  private pmEventsFor(api: alphaTab.AlphaTabApi, ti: number): { t: number; pm: boolean; n?: number }[] | null {
    try {
      const score = api.score!;
      const tr = score.tracks[ti];
      if (!tr) return null;
      const J = alphaTab.model.JsonConverter;
      const plain = J.scoreToJsObject(score);
      const only = (pm: boolean) => {
        const c = J.jsObjectToScore(plain, api.settings);
        for (const bar of c.tracks[ti].staves[0].bars) for (const v of bar.voices) for (const b of v.beats) b.notes = b.notes.filter((n) => n.isPalmMute === pm);
        c.finish(api.settings);
        return noteOns(c, api.settings, c.tracks[ti].playbackInfo.primaryChannel);
      };
      return [...only(true).map((o) => ({ t: o.t, n: o.n, pm: true })), ...only(false).map((o) => ({ t: o.t, n: o.n, pm: false }))].sort((a, b) => a.t - b.t);
    } catch (e) { this.errors.push('palm mute timing: ' + (e as Error)?.message); return null; }
  }
  private stopClock() {
    for (const v of this.voices.values()) this.killSource(v);
    if (this.metro) this.killSource(this.metro);
    const p = this.clockPos();
    this.clock = null;
    this.resetPm();
    return p;
  }

  private buildChain: Promise<void> = Promise.resolve();
  private buildPending(): Promise<void> {
    // one rebuild at a time, so two rebuilds can't both keep a copy of the same track playing
    const run = this.buildChain.then(() => this.buildPendingNow());
    this.buildChain = run.catch(() => undefined);
    return run;
  }
  private async buildPendingNow() {
    const list = this.pending.splice(0);
    // a track that already plays its first stretch with this very chain just gets the longer audio; the others are wired up (all at once)
    const built = await Promise.all(list.map(async (r) => {
      const old = this.voices.get(r.t.id);
      if (old && old.key === r.rk && old.dsrc === (r.dsrc ?? 'gm') && !old.bypassed) { await this.upgradeVoice(old, r); return null; }
      return this.buildVoice(r.t.id, r.t.kind, r.t.tone, r.url, r.rk, r.channels, r.pmEv, r.dsrc, r.blob, r.validEnd);
    }));
    for (let i = 0; i < list.length; i++) {
      const r = list[i], v = built[i];
      if (!v) continue;
      const old = this.voices.get(r.t.id);
      if (this.clock && this.playing) {
        const when = this.ctx.currentTime + 0.03;
        this.startVoiceSource(v, [v.input, v.probeIn], when, this.clockPos() + 0.03);
        this.schedulePm(v, when, this.clockPos() + 0.03);
        v.el.currentTime = this.clockPos();
      } else {
        const live = this.elements().find((el) => !el.paused);
        const at = live ? live.currentTime : old ? old.el.currentTime : null;
        if (at != null) v.el.currentTime = at;
        if (this.playing && live) void v.el.play().catch(() => {});
      }
      this.voices.set(r.t.id, v);
      v.mix.gain.value = this.levels.get(r.t.id) ?? 1;
      if (old) {
        v.mix.gain.value = old.mix.gain.value;
        this.killSource(old);
        this.disposeVoice(old);
      }
      this.setTrackTone(r.t.id, r.t.tone);
    }
    const ordered = new Map<string, TrackVoice>();
    for (const id of this.pendingOrder) { const v = this.voices.get(id); if (v) ordered.set(id, v); }
    for (const [id, v] of this.voices) if (!ordered.has(id)) { this.killSource(v); v.el.pause(); }
    // tracks that were removed from the song stop playing
    for (const [id] of this.voices) if (!ordered.has(id)) this.voices.delete(id);
    this.voices = ordered;
    await Promise.all(this.elements().map((el) => new Promise<void>((res) => { if (el.readyState >= 1) res(); else el.addEventListener('loadedmetadata', () => res(), { once: true }); })));
    this.refreshDuration();
    this.notifyCoverage();
  }


  /** Rebuild every track's audio wiring (used if a track stays silent) */
  private async rewireAll() {
    for (const v of this.voices.values()) this.pending.push({ t: { id: v.id, kind: v.kind, tone: v.tone, key: '' }, url: v.url, channels: v.kind === 'drums' ? 2 : Math.max(1, v.amps.length, v.irs.length), seconds: 0, rk: v.key, pmEv: v.pmEv, dsrc: v.dsrc, validEnd: v.urlEnd });
    for (const v of this.voices.values()) { v.el.pause(); try { v.src.disconnect(); v.mix.disconnect(); } catch { /* ignore */ } }
    this.voices = new Map();
    await this.buildPending();
  }

  /** How many takes a track is recorded with: 1 or 2 (double-tracked) */
  takes(t: { kind: TrackKind; tone: ToneData }) {
    return this.isDouble(t) ? 2 : 1;
  }
  isDouble(t: { kind: TrackKind; tone: ToneData }) {
    if (t.kind !== 'guitar') return false;
    return t.tone.double ?? AMPS[t.tone.amp]?.double ?? false;
  }

  get isPlaying() { return this.playing; }
}
