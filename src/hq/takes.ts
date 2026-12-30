// Sampler takes off the main thread, for live playback (studio.ts).
// One take = one pass of the tab through the real recorded DI guitar (sampler.ts), run in its own Worker.
import { loadInstrument, browserIO, bankPayload, renderSampleTake, setFor, type SampleBank, type SampleSetId, type SampleTakeOpts } from './sampler';
import type { NoteEvent } from './schedule';
import type { TakeBank, WorkerReply, WorkerRequest } from './synth.worker';

const mark = (label: string) => {
  try { if (location.hostname === 'localhost') ((globalThis as any).__btsMarks ??= []).push([label, Math.round(performance.now())]); } catch { /* ignore */ }
};
export const tick = () => new Promise<void>((r) => setTimeout(r, 0));

interface PoolWorker { w: Worker; sent: Set<string>; busy: boolean; job: PoolJob | null }
interface PoolJob { msg: WorkerRequest & { type: 'take' }; set: string; files: string[]; pcm: Float32Array[]; resolve: (p: Float32Array) => void; reject: (e: Error) => void; priority: number }
const pool: PoolWorker[] = [];
const queue: PoolJob[] = [];
let nextId = 1, idleTimer = 0;
/** Two cores shared with the page and the audio thread: keep one core's worth of takes in flight beyond the main thread */
const poolSize = () => Math.max(2, Math.min(3, (typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2) - 1));

function failWorker(pw: PoolWorker, err: Error) {
  pw.w.terminate();
  const i = pool.indexOf(pw);
  if (i >= 0) pool.splice(i, 1);
  const job = pw.job; pw.job = null;
  job?.reject(err);
}
function attach(mine: PoolWorker) {
  const w = mine.w;
  w.onmessage = (e: MessageEvent<WorkerReply>) => {
    const r = e.data, job = mine.job;
    if (r.type === 'warmed') { mine.busy = false; pump(); return; }
    if (!job) return;
    mine.job = null; mine.busy = false;
    if (r.type === 'done') job.resolve(r.pcm);
    else if (r.type === 'error') job.reject(new Error(r.message));
    pump();
  };
  w.onerror = (e) => failWorker(mine, new Error(e.message || 'The render worker failed'));
}
function pump() {
  clearTimeout(idleTimer);
  while (queue.length) {
    let pw = pool.find((x) => !x.busy);
    if (!pw && pool.length < poolSize()) {
      const w = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' });
      pw = { w, sent: new Set(), busy: false, job: null };
      attach(pw);
      pool.push(pw);
    }
    if (!pw) break;
    // most urgent first (a stage the player is waiting for goes before the background ones), then in order
    let best = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].priority < queue[best].priority) best = i;
    // Leave room for the audio thread and screen recorder on phones. Urgent
    // startup and seek jobs can still take an idle worker immediately.
    if (queue[best].priority > 0 && window.innerWidth < 640 && pool.some(w => w.job?.priority)) break;
    const job = queue.splice(best, 1)[0];
    const sendNow = job.files.map((f, i) => {
      const key = job.set + '/' + f;
      if (pw!.sent.has(key)) return null;
      pw!.sent.add(key);
      return job.pcm[i];
    });
    pw.busy = true; pw.job = job;
    pw.w.postMessage({ ...job.msg, bank: { ...(job.msg.bank as TakeBank), pcm: sendNow } });
  }
  // an idle pool lets go of its workers (and the sample files they hold) after a while
  if (!queue.length && pool.every((x) => !x.busy)) idleTimer = window.setTimeout(() => { for (const x of pool.splice(0)) x.w.terminate(); }, 45000);
}

/** Start the take workers now and let them run a tiny take, so the first real one does not wait for them to warm up */
export function warmWorkers() {
  if (typeof Worker === 'undefined') return;
  try {
    while (pool.length < poolSize()) {
      const w = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' });
      const pw: PoolWorker = { w, sent: new Set(), busy: true, job: null };
      attach(pw);
      pool.push(pw);
      w.postMessage({ type: 'warm', id: nextId++ });
    }
    clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => { if (pool.every((x) => !x.busy)) for (const x of pool.splice(0)) x.w.terminate(); }, 60000);
  } catch { /* the first take will start them */ }
}

/** One take from samples, off the main thread when workers are available (new sample files are copied to the worker once) */
export async function sampleTake(events: NoteEvent[], bank: SampleBank, opts: SampleTakeOpts, priority = 1): Promise<Float32Array> {
  if (typeof Worker === 'undefined') { await tick(); return renderSampleTake(events, bank, opts); }
  try {
    const payload = bankPayload(bank);
    return await new Promise<Float32Array>((resolve, reject) => {
      queue.push({
        msg: { type: 'take', id: nextId++, events, bank: { set: bank.manifest.set, manifest: payload.manifest, files: payload.files, pcm: [] }, opts },
        set: bank.manifest.set, files: payload.files, pcm: payload.pcm, resolve, reject, priority,
      });
      pump();
    });
  } catch (e) {
    console.warn('Take worker failed, rendering on the page instead', e);
    await tick();
    return renderSampleTake(events, bank, opts);
  }
}

/**
 * The notes of the first `end` seconds of a take, for a short render, and how far that render matches the whole one.
 * Every random draw of a take is keyed by the note's place in the list and the notes are played in start order, so the notes before the
 * first one left out sound exactly the same (a note is only changed by the one that follows it, and that one starts after `validEnd`).
 * `events` must be sorted by time, as trackEvents gives them.
 */
export function headEvents(events: NoteEvent[], end: number): { used: NoteEvent[]; validEnd: number } {
  const cut = end < Infinity ? events.findIndex((e) => e.t >= end) : -1;
  if (cut < 0) return { used: events, validEnd: Infinity };
  // 0.1 s: a note starts up to ~30 ms away from its written time (looseness, strum), and the next note can cut the one before it
  return { used: events.slice(0, cut), validEnd: events[cut].t - 0.1 };
}

/** Start downloading and decoding the recordings these notes need (the render that follows finds them ready) */
export function prefetchPlayBank(kind: 'guitar' | 'bass', amp: string, events: NoteEvent[]) {
  if (!events.length) return;
  void browserDeps(48000).load(setFor(kind, amp), events).catch(() => {});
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
  /** 1 = single take, 2 = double-tracked */
  takes: number;
  /** track index, so two tracks do not play the same dice */
  seedBase: number;
  /** Strength of picked dynamics and timing variation on distorted guitars. */
  human?: number;
  /** make audio only for notes starting at or after this second (a window of the song; the earlier notes still keep the dice in step) */
  skipBefore?: number;
  /** 0 = the player is waiting for it, 1 = background */
  priority?: number;
  onStatus?: (text: string) => void;
}

/** Test seam: where the recordings come from (the page loads them with fetch + decodeAudioData) */
export interface PlayTakesDeps {
  load: (set: SampleSetId, events: NoteEvent[]) => Promise<SampleBank>;
  take: (events: NoteEvent[], bank: SampleBank, opts: SampleTakeOpts, priority?: number) => Promise<Float32Array>;
}
/** The recordings are decoded at their own rate (48 kHz, the manifest's sampleRate); the sampler resamples to `sr` while it plays */
export const SAMPLE_DECODE_RATE = 48000;
export const browserDeps = (_sr: number): PlayTakesDeps => ({
  load: (set, events) => loadInstrument(set, events, browserIO(new OfflineAudioContext(1, 1, SAMPLE_DECODE_RATE))),
  take: sampleTake,
});

/**
 * Mono DI takes for live playback, from the real recordings: palm mutes in the
 * tight, punchy variant. Throws when the recordings cannot be loaded or play nothing, so the caller can fall back.
 */
export async function renderPlayTakes(req: PlayTakesRequest, deps: PlayTakesDeps = browserDeps(req.sr)): Promise<Float32Array[]> {
  if (!req.events.length) throw new Error('No notes to play');
  const set = setFor(req.kind, req.amp);
  req.onStatus?.('Loading the guitar recordings…');
  const bank = await deps.load(set, req.skipBefore ? req.events.filter((e) => e.t >= req.skipBefore!) : req.events);
  mark(`bank ${set} loaded (${bank.data.size} files)`);
  req.onStatus?.('Playing the recordings…');
  const length = Math.max(1, Math.ceil(req.seconds * req.sr));
  const n = Math.max(1, req.takes);
  const human = set === 'guitar-dist' ? Math.min(1, Math.max(0, req.human ?? 0.5)) : 0.5;
  const out = await Promise.all(Array.from({ length: n }, (_, k) => {
    const loose = n > 1 ? PLAY_LOOSE[k % PLAY_LOOSE.length] : SINGLE_LOOSE;
    return deps.take(req.events, bank, {
      sr: req.sr, tuning: req.tuning, length, takeIndex: k, seed: (req.seedBase + 1) * 1013 + k * 7919,
      // Keep the double's separation. Only its timing scatter follows the knob.
      loose: { base: loose.base, spread: loose.spread * Math.min(1.4, human * 2) },
      human, pm: 'punch', skipBefore: req.skipBefore,
    }, req.priority ?? 1);
  }));
  let sum = 0;
  for (const t of out) for (let i = 0; i < t.length; i += 97) sum += Math.abs(t[i]);
  if (!(sum > 0)) throw new Error('The recordings played silence');
  return out;
}

