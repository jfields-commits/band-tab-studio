// Worker for the heavy, pure-JS parts of an HQ render: sampler takes (one per request) and the master bus.
import { renderSampleTake, bankFromPayload, type BankPayload, type SampleTakeOpts } from './sampler';
import type { NoteEvent } from './schedule';
import { masterBus } from './loudness';

export type WorkerRequest =
  | { type: 'take'; id: number; events: NoteEvent[]; bank: BankPayload; opts: SampleTakeOpts }
  | { type: 'master'; id: number; L: Float32Array; R: Float32Array; sr: number };
export type WorkerReply =
  | { type: 'done'; id: number; pcm: Float32Array }
  | { type: 'mastered'; id: number; L: Float32Array; R: Float32Array; report: ReturnType<typeof masterBus> }
  | { type: 'error'; id: number; message: string };

const ctx = self as unknown as { onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null; postMessage(m: WorkerReply, t?: Transferable[]): void };
ctx.onmessage = (e) => {
  const m = e.data;
  try {
    if (m.type === 'take') {
      const pcm = renderSampleTake(m.events, bankFromPayload(m.bank), m.opts);
      ctx.postMessage({ type: 'done', id: m.id, pcm }, [pcm.buffer]);
    } else {
      const report = masterBus(m.L, m.R, m.sr);
      ctx.postMessage({ type: 'mastered', id: m.id, L: m.L, R: m.R, report }, [m.L.buffer, m.R.buffer]);
    }
  } catch (err) {
    ctx.postMessage({ type: 'error', id: m.id, message: (err as Error)?.message ?? String(err) });
  }
};
