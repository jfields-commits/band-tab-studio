// Main-thread side of Guitab: decode + pitch-shift (needs OfflineAudioContext), run the worker, hand back the result.

import { asset } from '../base';
import { BEAT_MODEL, CHORD_MODEL, modelUrl, type ModelDef } from './models';
import { decodeForGuitab, planShift, type ShiftPlan } from './shift';
import { runGuitabPipeline, type GuitabResult, type PipelineInput, type Stage } from './pipeline';
import type { WorkerReply, WorkerRequest } from './worker';

export interface TranscribeOpts {
  tuning: number[];
  capo: number;
  model: ModelDef;
  /** note sensitivity (onset threshold); omit for the model's default */
  onset?: number;
  /** 'auto' = Beat This!; a number = fixed BPM */
  tempo: 'auto' | number;
  chords: boolean;
  backend?: 'webgpu' | 'wasm';
  /** tests / smoke checks: run the pipeline in this thread with made-up model output (no ORT, no download) */
  fakeRun?: (x: Float32Array, win: number, nBins: number) => Promise<{ tab: Float32Array; onset: Float32Array }>;
}
export interface TranscribeProgress { stage: Stage; frac: number; text: string }
export const DSP_URL = asset('/guitab/dsp.json');

let worker: Worker | null = null;
let seq = 0;

function getWorker(): Worker {
  if (!worker) worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  return worker;
}
export function stopGuitab() { worker?.terminate(); worker = null; }

export async function transcribeGuitab(file: Blob, o: TranscribeOpts, onProgress: (p: TranscribeProgress) => void, signal?: AbortSignal): Promise<{ result: GuitabResult; plan: ShiftPlan }> {
  const plan = planShift(o.tuning, o.capo);
  onProgress({ stage: 'features', frac: 0, text: plan.shift ? `Decoding and pitching the audio up ${plan.shift} semitone${plan.shift > 1 ? 's' : ''}…` : 'Decoding the audio…' });
  const { shifted, plain } = await decodeForGuitab(file, plan);
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  const input: PipelineInput = {
    audio: shifted,
    beatAudio: o.tempo === 'auto' ? plain : null,
    fixedTempo: typeof o.tempo === 'number' ? o.tempo : undefined,
    plan: { shift: plan.shift, factor: plan.factor },
    model: o.model, beatModel: BEAT_MODEL, wantChords: o.chords, onset: o.onset,
  };

  if (o.fakeRun) {
    const dsp = await (await fetch(DSP_URL)).json();
    const result = await runGuitabPipeline(input, { dsp, runTab: o.fakeRun, progress: (stage, frac, text) => onProgress({ stage, frac, text }), backend: () => 'fake' });
    return { result, plan };
  }

  const w = getWorker();
  const id = ++seq;
  const urls: Record<string, string> = {};
  for (const m of [o.model, BEAT_MODEL, CHORD_MODEL]) urls[m.id] = modelUrl(m);
  const req: WorkerRequest = { type: 'transcribe', id, input, opts: { chordModel: o.chords ? CHORD_MODEL : null, backend: o.backend, dspUrl: DSP_URL, urls } };
  const transfer = [...new Set([shifted.buffer, plain.buffer])] as ArrayBuffer[];
  return new Promise((resolve, reject) => {
    const done = () => { w.removeEventListener('message', onMsg); w.removeEventListener('error', onErr); signal?.removeEventListener('abort', onAbort); };
    const onMsg = (e: MessageEvent<WorkerReply>) => {
      const m = e.data;
      if (m.id !== id) return;
      if (m.type === 'progress') onProgress({ stage: m.stage, frac: m.frac, text: m.text });
      else if (m.type === 'done') { done(); resolve({ result: m.result, plan }); }
      else { done(); reject(new Error(m.message)); }
    };
    const onErr = (e: ErrorEvent) => { done(); stopGuitab(); reject(new Error(e.message || 'The Guitab worker crashed')); };
    const onAbort = () => { done(); stopGuitab(); reject(new DOMException('Cancelled', 'AbortError')); };
    w.addEventListener('message', onMsg);
    w.addEventListener('error', onErr);
    signal?.addEventListener('abort', onAbort);
    w.postMessage(req, transfer);
  });
}
