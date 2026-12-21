// Sampler takes off the main thread, shared by "Render HQ audio" (render.ts) and live playback (studio.ts).
// One take = one pass of the tab through the real recorded DI guitar (sampler.ts), run in its own Worker.
import { loadBank, browserIO, bankPayload, renderSampleTake, setFor, type SampleBank, type SampleSetId, type SampleTakeOpts } from './sampler';
import type { NoteEvent } from './schedule';
import type { WorkerReply, WorkerRequest } from './synth.worker';

export const tick = () => new Promise<void>((r) => setTimeout(r, 0));

function runWorker<T extends WorkerReply>(msg: WorkerRequest, transfer: Transferable[], pick: (r: WorkerReply) => T | null): Promise<T> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      const r = e.data;
      if (r.type === 'error') { w.terminate(); reject(new Error(r.message)); return; }
      const got = pick(r);
      if (got) { w.terminate(); resolve(got); }
    };
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message || 'The render worker failed')); };
    w.postMessage(msg, transfer);
  });
}

/** One take from samples, off the main thread when workers are available (the loaded PCM is copied to the worker) */
export async function sampleTake(events: NoteEvent[], bank: SampleBank, opts: SampleTakeOpts): Promise<Float32Array> {
  if (typeof Worker === 'undefined') { await tick(); return renderSampleTake(events, bank, opts); }
  try {
    const r = await runWorker({ type: 'take', id: 1, events, bank: bankPayload(bank), opts }, [], (x) => (x.type === 'done' ? x : null));
    return r.pcm;
  } catch (e) {
    console.warn('HQ worker failed, rendering on the page instead', e);
    await tick();
    return renderSampleTake(events, bank, opts);
  }
}

/** How loose each take plays, [base, spread] in seconds: take 1 a few ms, take 2 later and looser, quad-track takes 3-4 in between */
export const PLAY_LOOSE: { base: number; spread: number }[] = [
  { base: 0.003, spread: 0.003 }, { base: 0.012, spread: 0.008 }, { base: 0.007, spread: 0.006 }, { base: 0.009, spread: 0.007 },
];
export const SINGLE_LOOSE = { base: 0, spread: 0.001 };

export interface PlayTakesRequest {
  events: NoteEvent[];
  kind: 'guitar' | 'bass';
  amp: string;
  tuning: number[];
  sr: number;
  /** seconds of audio to produce (the tab plus a short tail) */
  seconds: number;
  /** 1 = single take, 2 = double-tracked, 4 = quad-tracked */
  takes: number;
  /** track index, so two tracks do not play the same dice */
  seedBase: number;
  onStatus?: (text: string) => void;
}

/** Test seam: where the recordings come from (the page loads them with fetch + decodeAudioData) */
export interface PlayTakesDeps {
  load: (set: SampleSetId, events: NoteEvent[]) => Promise<SampleBank>;
  take: (events: NoteEvent[], bank: SampleBank, opts: SampleTakeOpts) => Promise<Float32Array>;
}
/** The recordings are decoded at their own rate (48 kHz, the manifest's sampleRate); the sampler resamples to `sr` while it plays */
export const SAMPLE_DECODE_RATE = 48000;
export const browserDeps = (_sr: number): PlayTakesDeps => ({
  load: (set, events) => loadBank(set, events, browserIO(new OfflineAudioContext(1, 1, SAMPLE_DECODE_RATE))),
  take: sampleTake,
});

/**
 * Mono DI takes for live playback, from the real recordings: the same sampler as the HQ render, palm mutes in the
 * tight, punchy variant. Throws when the recordings cannot be loaded or play nothing, so the caller can fall back.
 */
export async function renderPlayTakes(req: PlayTakesRequest, deps: PlayTakesDeps = browserDeps(req.sr)): Promise<Float32Array[]> {
  if (!req.events.length) throw new Error('No notes to play');
  const set = setFor(req.kind, req.amp);
  req.onStatus?.('Loading the guitar recordings…');
  const bank = await deps.load(set, req.events);
  req.onStatus?.('Playing the recordings…');
  const length = Math.max(1, Math.ceil(req.seconds * req.sr));
  const n = Math.max(1, req.takes);
  const out = await Promise.all(Array.from({ length: n }, (_, k) => deps.take(req.events, bank, {
    sr: req.sr, tuning: req.tuning, length, takeIndex: k, seed: (req.seedBase + 1) * 1013 + k * 7919,
    loose: n > 1 ? PLAY_LOOSE[k % PLAY_LOOSE.length] : SINGLE_LOOSE, pm: 'punch',
  })));
  let sum = 0;
  for (const t of out) for (let i = 0; i < t.length; i += 97) sum += Math.abs(t[i]);
  if (!(sum > 0)) throw new Error('The recordings played silence');
  return out;
}

