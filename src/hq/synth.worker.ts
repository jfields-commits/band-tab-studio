// Worker for the heavy, pure-JS parts of an HQ render: sampler takes (one per request) and the master bus.
// A take worker lives on between takes and keeps the sample files it has been sent (`pcm: null` = "you have it already"),
// so the second take of a double-tracked part, and every later stage of a render, only ship what is new.
import { renderSampleTake, bankFromPayload, SampleBank, type Manifest, type SampleTakeOpts } from './sampler';
import type { NoteEvent } from './schedule';
import { masterBus } from './loudness';

/** The sample bank of a take: pcm entries may be null when this worker was sent that file before */
export interface TakeBank { set: string; manifest: Manifest; files: string[]; pcm: (Float32Array | null)[] }
export type WorkerRequest =
  | { type: 'take'; id: number; events: NoteEvent[]; bank: TakeBank; opts: SampleTakeOpts }
  | { type: 'master'; id: number; L: Float32Array; R: Float32Array; sr: number }
  | { type: 'warm'; id: number };
export type WorkerReply =
  | { type: 'warmed'; id: number }
  | { type: 'done'; id: number; pcm: Float32Array }
  | { type: 'mastered'; id: number; L: Float32Array; R: Float32Array; report: ReturnType<typeof masterBus> }
  | { type: 'error'; id: number; message: string };

const files = new Map<string, Float32Array>();
const ctx = self as unknown as { onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null; postMessage(m: WorkerReply, t?: Transferable[]): void };
ctx.onmessage = (e) => {
  const m = e.data;
  try {
    if (m.type === 'warm') {
      // play one tiny made-up note, so the real first take does not pay for starting up the code
      try {
        const entry = (articulation: 'sustain' | 'stac' | 'release', dynamic: 'p' | 'mf' | 'f' | null) => ({ note: 'E2', keycenter: 40, articulation, dynamic, rr: 1, file: `${articulation}${dynamic ?? ''}`, dur: 0.1, peak: 1, rms: 0.05 });
        const samples = [entry('sustain', 'p'), entry('sustain', 'mf'), entry('sustain', 'f'), entry('stac', 'mf'), entry('release', null)];
        const data = new Map(samples.map((e) => [e.file, Float32Array.from({ length: 30000 }, (_, i) => Math.sin(i / 7) * (1 - i / 30000))]));
        const bank = new SampleBank({ set: 'guitar-dist', kind: 'guitar', sampleRate: 48000, keyStep: 3, mfRms: 0.05, source: '', samples }, data);
        // enough notes of each kind (plain, palm-muted, vibrato) for the sample loops to be compiled to fast code
        const notes: NoteEvent[] = Array.from({ length: 10 }, (_, i): NoteEvent => ({ t: i * 0.45, dur: 0.4, pitch: 40, string: 6, fret: 0, vel: 0.8, chord: i, pm: i % 3 === 1 || undefined, vib: i % 3 === 2 ? 1 : undefined }));
        renderSampleTake(notes, bank, { sr: 44100, seed: 1, tuning: [64, 59, 55, 50, 45, 40], length: 44100 * 5, pm: 'punch' });
      } catch { /* warming only */ }
      ctx.postMessage({ type: 'warmed', id: m.id });
    } else if (m.type === 'take') {
      const t0 = performance.now();
      const pcm = m.bank.files.map((f, i) => {
        const key = m.bank.set + '/' + f;
        const sent = m.bank.pcm[i];
        if (sent) { files.set(key, sent); return sent; }
        const have = files.get(key);
        if (!have) throw new Error(`sample ${key} missing in the worker`);
        return have;
      });
      const t1 = performance.now();
      const out = renderSampleTake(m.events, bankFromPayload({ manifest: m.bank.manifest, files: m.bank.files, pcm }), m.opts);
      console.debug(`[worker] take ${m.events.length} notes: ${(t1 - t0).toFixed(0)} ms unpack, ${(performance.now() - t1).toFixed(0)} ms render`);
      ctx.postMessage({ type: 'done', id: m.id, pcm: out }, [out.buffer]);
    } else {
      const report = masterBus(m.L, m.R, m.sr);
      ctx.postMessage({ type: 'mastered', id: m.id, L: m.L, R: m.R, report }, [m.L.buffer, m.R.buffer]);
    }
  } catch (err) {
    ctx.postMessage({ type: 'error', id: m.id, message: (err as Error)?.message ?? String(err) });
  }
};
