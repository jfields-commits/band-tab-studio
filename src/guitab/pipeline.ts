// The Guitab transcription steps with the model runs injected, so the same code runs in the worker (ONNX Runtime) and in
// tests / the fake session (made-up model outputs): features -> tab model windows -> notes -> shift back -> beats -> chords.
// Not tied to DOM or ORT.

import { cqtFeature, melSpectrogram, type DspConsts } from './vendor/dsp.js';
import { extractNotes, predict } from './vendor/notes.js';
import { beatLogits, detectBeats } from './vendor/beats.js';
import { BeatGrid } from './vendor/tab.js';
import { suggestChords } from './vendor/chords.js';
import { unshiftNotes, warpOnsets, type ShiftPlan } from './shift';
import type { ModelDef } from './models';

export type Stage = 'download' | 'load' | 'features' | 'model' | 'beats' | 'chords';

export interface GuitabNote {
  onset: number; // real time (s)
  offset: number;
  pitch: number; // real MIDI pitch
  score: number;
  /** the model's own string (6 = low E) and fret, in the shifted-audio frame (only meaningful when shift = 0) */
  stdString: number;
  stdFret: number;
}

export interface GuitabResult {
  notes: GuitabNote[];
  beats: number[];
  downbeats: number[];
  tempo: number;
  numBeats: number;
  chords: [number, number, string][] | null;
  backend: string;
  seconds: number;
}

export interface PipelineInput {
  /** 22 050 Hz mono, already pitch-shifted */
  audio: Float32Array;
  /** 22 050 Hz mono, unshifted (beat tracker); null = fixed tempo */
  beatAudio: Float32Array | null;
  fixedTempo?: number;
  plan: Pick<ShiftPlan, 'shift' | 'factor'>;
  model: ModelDef;
  beatModel: ModelDef;
  wantChords: boolean;
  onset?: number;
}

export interface PipelineIO {
  dsp: DspConsts;
  runTab(x: Float32Array, win: number, nBins: number): Promise<{ tab: Float32Array; onset: Float32Array }>;
  runBeat?(x: Float32Array): Promise<{ beat: Float32Array; downbeat: Float32Array }>;
  runChord?(f: { pcf: Float32Array; glob: Float32Array; n: number }): Promise<ArrayLike<number>>;
  progress(stage: Stage, frac: number, text: string): void;
  backend(): string;
}

const HOP = 256;

export async function runGuitabPipeline(inp: PipelineInput, io: PipelineIO): Promise<GuitabResult> {
  const t0 = Date.now();
  io.progress('features', 0, 'Computing the spectrogram…');
  const feat = cqtFeature(inp.audio, io.dsp, (f) => io.progress('features', f, 'Computing the spectrogram…'));
  const win = inp.model.window || 432;
  const probs = await predict(feat.data, feat.frames, io.dsp.n_bins, (x) => io.runTab(x, win, io.dsp.n_bins),
    (f) => io.progress('model', f, `Transcribing (${io.backend() === 'webgpu' ? 'WebGPU' : 'WebAssembly'})…`), win);

  const params = { ...(inp.model.decoding || {}), ...(inp.onset ? { onset: inp.onset } : {}) };
  const found = extractNotes(probs, params);
  const modelNotes: GuitabNote[] = found.map((n) => ({
    onset: n.onset, offset: n.offset, pitch: n.pitch, score: n.score, stdString: n.string, stdFret: n.fret,
  }));
  // back to real time and pitch BEFORE beats/chords (pitch classes must be real)
  const notes = unshiftNotes(modelNotes, inp.plan);

  let grid: InstanceType<typeof BeatGrid>;
  let downbeats: number[] = [];
  if (inp.beatAudio && io.runBeat) {
    io.progress('beats', 0, 'Finding the beats…');
    const mel = melSpectrogram(inp.beatAudio, io.dsp);
    const bm = inp.beatModel;
    const logits = await beatLogits(mel.data, mel.frames, io.runBeat, bm.chunk, bm.border);
    const realFrames = inp.plan.shift === 0 ? probs.frames : Math.floor(inp.beatAudio.length / HOP) + 1;
    const onsets = inp.plan.shift === 0 ? probs.onset : warpOnsets(probs.onset, probs.frames, realFrames, inp.plan.factor);
    const det = detectBeats(logits, onsets, realFrames);
    grid = new BeatGrid(det.beats, det.downbeats);
    downbeats = det.downbeats;
  } else {
    grid = new BeatGrid([], null, inp.fixedTempo || 120);
  }

  let chords: [number, number, string][] | null = null;
  if (inp.wantChords && io.runChord) {
    io.progress('chords', 0, 'Finding the chords…');
    try {
      chords = await suggestChords(notes.map((n) => ({ onset: n.onset, offset: n.offset, pitch: n.pitch, fret: n.stdFret })),
        grid.beats, downbeats, 0, io.runChord, io.dsp.chord_bigram);
    } catch (e) {
      console.warn('no chord names:', e);
      chords = null;
    }
  }
  const detected = !!(inp.beatAudio && io.runBeat);
  return {
    notes,
    beats: detected ? grid.beats : [],
    downbeats,
    tempo: grid.tempo,
    numBeats: grid.numBeats,
    chords,
    backend: io.backend(),
    seconds: Math.round((Date.now() - t0) / 100) / 10,
  };
}
