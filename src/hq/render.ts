// Orchestration of an HQ render: song snapshot -> per-track stems -> mix -> master -> stereo PCM at 48 kHz.
//
// Sources per track:
//   distorted guitar          real DI recordings, "black" guitar (sampler.ts, in a Worker)  -> NAM amp + cab IR
//   clean guitar              real DI recordings, "green" guitar (sampler.ts)               -> NAM amp + cab IR
//   bass                      real DI recordings, "darkblack" bass (sampler.ts)             -> NAM amp + cab IR
//   drums                     the existing drum engine (drums.ts)
//   acoustic                  the GM soundfont through alphaTab (fallback)
// (The Karplus-Strong string model that played distorted guitar before engine hq2 is gone.)
// Tracks are rendered one after the other and added into one stereo accumulator, to keep memory down (a 4-minute song:
// mix 92 MB + one stem 92 MB + the takes).
import * as alphaTab from '@coderline/alphatab';
import type { SongSnap, TrackSnap } from '../store';
import { AMPS } from '../studio';
import { renderDrums } from '../drums';
import { exclusive } from '../renderlock';
import { renderStem, HQ_SR, type PmEvent } from './chain';
import { trackEvents, type NoteEvent } from './events';
import { loadBank, browserIO, bankPayload, renderSampleTake, setFor, type SampleBank, type SampleSetId, type SampleTakeOpts } from './sampler';
import { masterBus, type MasterReport } from './loudness';
import { presetById, dbToGain } from './presets';
import type { WorkerReply, WorkerRequest } from './synth.worker';

export type HqSource = 'samples' | 'sf';
export const HQ_SRC_KEY = 'bts-hq-src';
/** A/B switch for listening tests: localStorage['bts-hq-src'] = 'auto' | 'samples' | 'sf' ('ks' from older builds counts as samples) */
export function sourceOverride(): 'auto' | HqSource {
  try { const v = localStorage.getItem(HQ_SRC_KEY); if (v === 'sf') return 'sf'; if (v === 'samples' || v === 'ks') return 'samples'; } catch { /* ignore */ }
  return 'auto';
}

/** Which source plays a track */
export function sourceFor(kind: TrackSnap['kind'], amp: TrackSnap['tone']['amp'], force: 'auto' | HqSource = 'auto'): HqSource {
  if (kind === 'drums') return 'samples'; // unused: drums have their own engine
  if (force === 'sf') return 'sf';
  if (force === 'samples') return 'samples';
  return amp === 'acoustic' ? 'sf' : 'samples';
}

/** Listening/diagnostic hook: localStorage['bts-hq-debug'] = '{"only":["guitar"],"seconds":6,"log":true}' renders just those kinds of track and the first N seconds */
export function debugOptions(): { only?: TrackSnap['kind'][]; seconds?: number; log?: boolean } {
  try { const v = JSON.parse(localStorage.getItem('bts-hq-debug') || 'null'); if (v && typeof v === 'object') return v; } catch { /* ignore */ }
  return {};
}

export interface HqProgress { text: string; frac: number }
export interface HqRender {
  L: Float32Array; R: Float32Array; sr: number; seconds: number;
  report: MasterReport;
  /** which source played each track (for logs and the A/B switch) */
  sources: Record<string, HqSource | 'drums' | 'muted'>;
}

const TAIL_SECONDS = 3;
/** how loose each take plays: [base, spread] in seconds. Same feel as the live double-tracking (studio.ts `loose`). */
const LOOSE = { single: { base: 0, spread: 0.001 }, double: [{ base: 0.003, spread: 0.003 }, { base: 0.012, spread: 0.008 }] };

const aborted = (signal?: AbortSignal) => { if (signal?.aborted) throw new DOMException('Render cancelled', 'AbortError'); };
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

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
async function sampleTake(events: NoteEvent[], bank: SampleBank, opts: SampleTakeOpts): Promise<Float32Array> {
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

/** The master bus runs in a Worker (the buffers are handed over, not copied) and comes back as new arrays */
async function masterInWorker(L: Float32Array, R: Float32Array, sr: number): Promise<{ L: Float32Array; R: Float32Array; report: MasterReport }> {
  let w: Worker | null = null;
  try { if (typeof Worker !== 'undefined') w = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' }); } catch { w = null; }
  if (!w) { await tick(); return { L, R, report: masterBus(L, R, sr) }; }
  const worker = w;
  return new Promise((resolve, reject) => {
    worker.onmessage = (e: MessageEvent<WorkerReply>) => {
      const r = e.data;
      worker.terminate();
      if (r.type === 'mastered') resolve({ L: r.L, R: r.R, report: r.report });
      else reject(new Error(r.type === 'error' ? r.message : 'Unexpected worker reply'));
    };
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || 'The render worker failed')); };
    worker.postMessage({ type: 'master', id: 2, L, R, sr } satisfies WorkerRequest, [L.buffer, R.buffer]);
  });
}

// The GM soundfont fallback (same files as StudioEngine.SOUND_FILES; keep in sync)
const SOUND_FILES = ['p024', 'p026', 'p027', 'p028', 'p029', 'p030', 'p033', 'p034', 'p035'];
let soundFonts: Promise<Uint8Array[]> | null = null;
const loadSoundFonts = () => (soundFonts ??= Promise.all(SOUND_FILES.map(async (f) => new Uint8Array(await (await fetch(`/sounds/${f}.sf3`)).arrayBuffer()))));

async function soundfontTrack(api: alphaTab.AlphaTabApi, score: alphaTab.model.Score, ti: number): Promise<Float32Array> {
  const soundFonts = await loadSoundFonts();
  return exclusive(async () => {
    if (api.score !== score) throw new Error('The song changed while rendering. Try again.');
    const o = new alphaTab.synth.AudioExportOptions();
    o.sampleRate = HQ_SR; o.soundFonts = soundFonts; o.metronomeVolume = 0; o.masterVolume = 1;
    score.tracks.forEach((_, i) => o.trackVolume.set(i, i === ti ? 1 : 0));
    const chunks: Float32Array[] = [];
    let n = 0;
    const ex = await api.exportAudio(o);
    try {
      for (;;) { const c = await ex.render(10000); if (!c) break; chunks.push(c.samples); n += c.samples.length; if (n > HQ_SR * 2 * 60 * 20) break; }
    } finally { ex.destroy(); }
    const mono = new Float32Array(n / 2);
    let k = 0;
    for (const c of chunks) for (let i = 0; i < c.length; i += 2) { const v = (c[i] + c[i + 1]) * 0.5; mono[k++] = Number.isFinite(v) ? v : 0; }
    return mono;
  });
}

/** onsets with palm-mute flags, for the palm-mute filter automation after the cab */
export function pmEventsOf(events: NoteEvent[]): PmEvent[] {
  const groups = new Map<number, { t: number; all: boolean; n: number }>();
  for (const e of events) {
    const g = groups.get(e.chord);
    if (!g) groups.set(e.chord, { t: e.t, all: !!e.pm, n: 1 });
    else { g.t = Math.min(g.t, e.t); g.all = g.all && !!e.pm; g.n++; }
  }
  return [...groups.values()].sort((a, b) => a.t - b.t).map((g) => ({ t: g.t, pm: g.all, n: g.n }));
}

export const isDoubleTracked = (t: Pick<TrackSnap, 'kind' | 'tone'>) => t.kind === 'guitar' && (t.tone.double ?? AMPS[t.tone.amp]?.double ?? false);

/** trim the silence before the song to 10 ms and after the tail to 300 ms, with a short fade-out */
export function trimEnds(L: Float32Array, R: Float32Array, sr: number): { L: Float32Array; R: Float32Array } {
  const thr = 0.0005; // about -66 dBFS
  let a = 0, b = L.length - 1;
  while (a < L.length && Math.abs(L[a]) < thr && Math.abs(R[a]) < thr) a++;
  while (b > a && Math.abs(L[b]) < thr && Math.abs(R[b]) < thr) b--;
  if (a >= b) return { L, R };
  const from = Math.max(0, a - Math.round(0.01 * sr));
  const to = Math.min(L.length, b + 1 + Math.round(0.3 * sr));
  const oL = L.slice(from, to), oR = R.slice(from, to);
  const fade = Math.min(oL.length, Math.round(0.25 * sr));
  for (let i = 0; i < fade; i++) { const g = i / fade; oL[oL.length - 1 - i] *= g; oR[oR.length - 1 - i] *= g; }
  return { L: oL, R: oR };
}

/**
 * Render the song as the band would hear it. `snap` is the song (never a version preview); `api` must be showing it.
 * Throws an AbortError when `signal` aborts.
 */
export async function renderSongHq(
  api: alphaTab.AlphaTabApi, snap: SongSnap, presetId: string,
  onProgress: (p: HqProgress) => void, signal?: AbortSignal,
): Promise<HqRender> {
  const preset = presetById(presetId);
  if (!preset) throw new Error('Unknown mix preset');
  const score = api.score;
  if (!score || score.tracks.length !== snap.tracks.length) throw new Error('The tab is still loading. Try again in a moment.');
  const force = sourceOverride();
  const sources: HqRender['sources'] = {};

  const dbg = debugOptions();
  const included = snap.tracks.map((t, ti) => ({ t, ti, gainDb: dbg.only && !dbg.only.includes(t.kind) ? null : preset.gain[t.kind] })).filter((x) => x.gainDb !== null) as { t: TrackSnap; ti: number; gainDb: number }[];
  if (!included.length) throw new Error('Nothing to render: this preset leaves out every track.');
  snap.tracks.forEach((t) => { sources[t.id] = !included.some((x) => x.t === t) ? 'muted' : t.kind === 'drums' ? 'drums' : sourceFor(t.kind, t.tone.amp, force); });

  // 1. everything that reads the live score happens first: the notes of each track and the drum audio
  onProgress({ text: 'Reading the notes…', frac: 0 });
  const parts = new Map<number, { events: NoteEvent[]; seconds: number }>();
  let songSeconds = 0;
  for (const { t, ti } of included) {
    if (t.kind === 'drums') continue;
    const p = trackEvents(score, api.settings, ti);
    parts.set(ti, p);
    songSeconds = Math.max(songSeconds, p.seconds);
  }
  const drums = new Map<number, AudioBuffer>();
  for (const { t, ti } of included) {
    if (t.kind !== 'drums') continue;
    aborted(signal);
    onProgress({ text: `Playing the drums (${t.name})…`, frac: 0.02 });
    if (api.score !== score) throw new Error('The song changed while rendering. Try again.');
    const buf = await renderDrums(api, ti, t.tone.kit ?? 'punchy', t.tone.human ?? 0.5, 0);
    drums.set(ti, buf);
    songSeconds = Math.max(songSeconds, buf.duration - 2.5);
  }
  if (dbg.seconds) songSeconds = Math.min(songSeconds, dbg.seconds);
  songSeconds = Math.max(songSeconds, 0.5);
  const seconds = songSeconds + TAIL_SECONDS;
  const length = Math.ceil(seconds * HQ_SR);
  if (seconds > 1200) throw new Error('This song is longer than 20 minutes, which is the limit for an HQ render.');
  const mixL = new Float32Array(length), mixR = new Float32Array(length);

  // 2. track by track
  const weight = 0.9 / included.length;
  let doneFrac = 0.05;
  for (const { t, ti, gainDb } of included) {
    aborted(signal);
    const stepText = (what: string) => onProgress({ text: `${t.name}: ${what}`, frac: doneFrac });
    const gain = dbToGain(gainDb);
    let stemL: Float32Array, stemR: Float32Array;
    if (t.kind === 'drums') {
      stepText('mixing the drums');
      const buf = drums.get(ti)!;
      const stem = await renderStem({ kind: 'drums', tone: t.tone, stereo: { L: buf.getChannelData(0), R: buf.getChannelData(1), sr: buf.sampleRate }, bpm: snap.tempo, seconds },
        (f) => onProgress({ text: `${t.name}: mixing the drums`, frac: doneFrac + weight * f }), signal);
      drums.delete(ti);
      stemL = stem.L; stemR = stem.R;
    } else {
      const { events } = parts.get(ti)!;
      const src = sources[t.id] as HqSource;
      const double = isDoubleTracked(t);
      const nTakes = double ? 2 : 1;
      const base = { sr: HQ_SR, tuning: t.tuning, length };
      stepText(src === 'samples' ? 'loading the recordings' : 'playing the soundfont');
      let takes: Float32Array[];
      if (src === 'samples') {
        const set: SampleSetId = setFor(t.kind === 'bass' ? 'bass' : 'guitar', t.tone.amp);
        const bank = await loadBank(set, events, browserIO(new OfflineAudioContext(1, 1, HQ_SR)));
        stepText('playing the recordings');
        takes = [];
        for (let k = 0; k < nTakes; k++) {
          aborted(signal);
          takes.push(await sampleTake(events, bank, { ...base, takeIndex: k, seed: (ti + 1) * 1013 + k * 7919, loose: double ? LOOSE.double[k] : LOOSE.single }));
        }
      } else {
        takes = [await soundfontTrack(api, score, ti)];
        if (takes[0].length < length) { const x = new Float32Array(length); x.set(takes[0]); takes[0] = x; }
      }
      aborted(signal);
      const stem = await renderStem({ kind: t.kind, tone: t.tone, takes, pm: t.kind === 'guitar' ? pmEventsOf(events) : undefined, bpm: snap.tempo, seconds },
        (f) => onProgress({ text: `${t.name}: running through the amp`, frac: doneFrac + weight * (0.3 + 0.7 * f) }), signal);
      stemL = stem.L; stemR = stem.R;
    }
    if (debugOptions().log) {
      let e = 0; for (let i = 0; i < stemL.length; i += 4) e += stemL[i] * stemL[i] + stemR[i] * stemR[i];
      console.info(`[hq] stem ${t.name} (${t.kind}): ${(10 * Math.log10(e / (stemL.length / 4) / 2 + 1e-12)).toFixed(1)} dB RMS, preset gain ${gainDb} dB`);
    }
    const n = Math.min(length, stemL.length);
    for (let i = 0; i < n; i++) { mixL[i] += stemL[i] * gain; mixR[i] += stemR[i] * gain; }
    doneFrac += weight;
    onProgress({ text: `${t.name} done`, frac: doneFrac });
    await tick();
  }

  // 3. master bus
  aborted(signal);
  onProgress({ text: 'Mastering (compressor, -14 LUFS, limiter)…', frac: 0.95 });
  const mastered = await masterInWorker(mixL, mixR, HQ_SR);
  const report = mastered.report;
  const trimmed = trimEnds(mastered.L, mastered.R, HQ_SR);
  onProgress({ text: 'Mixed', frac: 1 });
  return { L: trimmed.L, R: trimmed.R, sr: HQ_SR, seconds: trimmed.L.length / HQ_SR, report, sources };
}
