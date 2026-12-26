// Web Worker: ONNX Runtime Web (lazy), models from Hugging Face with Cache Storage, then the pipeline.
// Guitab code is MIT (see LICENSE-guitab.txt); the model weights are CC BY-NC-SA 4.0.

import { asset } from '../base';
import { runGuitabPipeline, type GuitabResult, type PipelineInput, type Stage } from './pipeline';
import { MODEL_CACHE, type ModelDef } from './models';
import type { DspConsts } from './vendor/dsp.js';

export interface WorkerRequest {
  type: 'transcribe';
  id: number;
  input: PipelineInput;
  opts: { chordModel: ModelDef | null; backend?: 'webgpu' | 'wasm'; dspUrl: string; urls: Record<string, string> };
}
export type WorkerReply =
  | { type: 'progress'; id: number; stage: Stage; frac: number; text: string }
  | { type: 'done'; id: number; result: GuitabResult }
  | { type: 'error'; id: number; message: string };

type Ort = typeof import('onnxruntime-web');
let ort: Ort | null = null;
let backend: 'webgpu' | 'wasm' | '' = '';
const sessions = new Map<string, any>();
let dsp: DspConsts | null = null;

const post = (m: WorkerReply) => (self as unknown as Worker).postMessage(m);

async function loadOrt(): Promise<Ort> {
  if (ort) return ort;
  // lazy: only the first transcription pulls ORT in. Its wasm is served from our own build (/ort/), never a CDN.
  const m: Ort = await import('onnxruntime-web/webgpu');
  m.env.wasm.wasmPaths = { mjs: asset('/ort/ort-wasm-simd-threaded.jsep.mjs'), wasm: asset('/ort/ort-wasm-simd-threaded.jsep.wasm') };
  m.env.wasm.numThreads = 1; // no cross-origin isolation, so no threads
  m.env.logLevel = 'error';
  ort = m;
  return m;
}

async function modelBytes(url: string, label: string, id: number): Promise<Uint8Array> {
  let cache: Cache | null = null;
  try { cache = await caches.open(MODEL_CACHE); } catch { /* no Cache Storage (private mode) */ }
  const hit = cache && (await cache.match(url));
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  let res: Response;
  try { res = await fetch(url); } catch { throw new Error(`Could not download ${label}: the network request failed (offline, or ${new URL(url, self.location.href).host} is blocked)`); }
  if (!res.ok) throw new Error(`Could not download ${label} (${res.status} ${res.statusText}) from ${new URL(url, self.location.href).host}`);
  const total = Number(res.headers.get('Content-Length')) || 0;
  const reader = res.body!.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    post({ type: 'progress', id, stage: 'download', frac: total ? got / total : 0,
      text: `Downloading ${label}: ${(got / 2 ** 20).toFixed(0)}${total ? ` / ${(total / 2 ** 20).toFixed(0)}` : ''} MB` });
  }
  const bytes = new Uint8Array(got);
  let off = 0;
  for (const p of parts) { bytes.set(p, off); off += p.length; }
  if (cache) { try { await cache.put(url, new Response(bytes)); } catch { /* quota: just not cached */ } }
  return bytes;
}

// gpu: try WebGPU first (tab model). The beat tracker always runs on WebAssembly (its WebGPU output differs).
async function getSession(url: string, label: string, gpu: boolean, id: number, force?: 'webgpu' | 'wasm') {
  if (sessions.has(url)) return sessions.get(url);
  const o = await loadOrt();
  const bytes = await modelBytes(url, label, id);
  post({ type: 'progress', id, stage: 'load', frac: 0, text: `Loading ${label}…` });
  let session: any = null;
  if (gpu && 'gpu' in navigator && backend !== 'wasm' && force !== 'wasm') {
    try {
      session = await o.InferenceSession.create(bytes, { executionProviders: ['webgpu'] });
      backend = 'webgpu';
    } catch (e) { console.warn('WebGPU unavailable, using WebAssembly:', e); }
  }
  if (!session) {
    session = await o.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
    if (gpu) backend = 'wasm';
  }
  sessions.set(url, session);
  return session;
}

async function transcribe(id: number, req: WorkerRequest): Promise<GuitabResult> {
  const { input, opts } = req;
  if (!dsp) dsp = await (await fetch(opts.dspUrl)).json();
  const o = await loadOrt();
  const prog = (stage: Stage, frac: number, text: string) => post({ type: 'progress', id, stage, frac, text });
  const tabSession = await getSession(opts.urls[input.model.id], `model ${input.model.id} (${input.model.mb} MB)`, true, id, opts.backend);
  let beatSession: any = null, chordSession: any = null;
  if (input.beatAudio) beatSession = await getSession(opts.urls[input.beatModel.id], `beat tracker (${input.beatModel.mb} MB)`, false, id);
  if (input.wantChords && opts.chordModel) {
    try { chordSession = await getSession(opts.urls[opts.chordModel.id], `chord model (${opts.chordModel.mb} MB)`, false, id); } catch (e) { console.warn('no chord model', e); }
  }
  return runGuitabPipeline({ ...input, wantChords: input.wantChords && !!chordSession }, {
    dsp: dsp!,
    progress: prog,
    backend: () => backend,
    runTab: async (x, win, nBins) => {
      const out = await tabSession.run({ x: new o.Tensor('float32', x, [1, win, nBins]) });
      return { tab: (await out.tab.getData()) as Float32Array, onset: (await out.onset.getData()) as Float32Array };
    },
    runBeat: beatSession ? async (x) => {
      const out = await beatSession.run({ x: new o.Tensor('float32', x, [1, input.beatModel.chunk ?? 1500, 128]) });
      return { beat: (await out.beat.getData()) as Float32Array, downbeat: (await out.downbeat.getData()) as Float32Array };
    } : undefined,
    runChord: chordSession ? async (f) => {
      const out = await chordSession.run({
        pcf: new o.Tensor('float32', f.pcf, [1, f.n, 6, 12]),
        glob: new o.Tensor('float32', f.glob, [1, f.n, 6]),
      });
      return (await out.logits.getData()) as Float32Array;
    } : undefined,
  });
}

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  if (data.type !== 'transcribe') return;
  try {
    post({ type: 'done', id: data.id, result: await transcribe(data.id, data) });
  } catch (e) {
    post({ type: 'error', id: data.id, message: e instanceof Error ? e.message : String(e) });
  }
};
