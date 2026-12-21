// Browser half of the transcription benchmark (loaded by dev-eval.html?bench): renders riffs through the app's own HQ engine
// (recorded DI samples -> NAM amp -> cab) and runs Basic Pitch exactly like the app does. Driven by scripts/bench/run.mts.
import { loadBank, browserIO, setFor } from '../../src/hq/sampler';
import { sampleTake } from '../../src/hq/takes';
import { renderStem, HQ_SR } from '../../src/hq/chain';
import { pmOnsets, type NoteEvent } from '../../src/hq/schedule';
import { connectPicks } from '../../src/hq/schedule';
import type { ToneData } from '../../src/model';

const b64 = (f: Float32Array) => { let s = ''; const u = new Uint8Array(f.buffer, f.byteOffset, f.byteLength); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Float32Array(u.buffer); };

let bpModel: any = null;
const api = {
  /** one riff -> mono 48 kHz DI through amp + cab (the HQ path) */
  async render(events: NoteEvent[], seconds: number, tuning: number[], amp: ToneData['amp'], seed: number): Promise<string> {
    const length = Math.ceil((seconds + 2.5) * HQ_SR);
    const set = setFor('guitar', amp);
    const ev = amp !== 'clean' && amp !== 'jcclean' ? connectPicks(events) : events;
    const bank = await loadBank(set, ev, browserIO(new OfflineAudioContext(1, 1, HQ_SR)));
    const take = await sampleTake(ev, bank, { sr: HQ_SR, tuning, length, takeIndex: 0, seed, loose: { base: 0, spread: 0.001 } });
    const stem = await renderStem({ kind: 'guitar', tone: { amp, double: false } as ToneData, takes: [take], pm: pmOnsets(ev), bpm: 120, seconds: seconds + 2.5 });
    const mono = new Float32Array(stem.L.length);
    for (let i = 0; i < mono.length; i++) mono[i] = (stem.L[i] + stem.R[i]) * 0.5;
    return b64(mono);
  },
  /** Basic Pitch on 22.05 kHz mono (what the app's decodeTo22k hands it): frames, onsets, contours */
  async basicPitch(pcm: string): Promise<{ frames: string; onsets: string; contours: string; n: number }> {
    const bp = await import('@spotify/basic-pitch');
    bpModel ??= new bp.BasicPitch('/basic-pitch/model.json');
    const F: number[][] = [], O: number[][] = [], C: number[][] = [];
    await bpModel.evaluateModel(unb64(pcm), (f: number[][], o: number[][], c: number[][]) => { F.push(...f); O.push(...o); C.push(...c); }, () => {});
    const flat = (m: number[][]) => Float32Array.from(m.flat());
    return { frames: b64(flat(F)), onsets: b64(flat(O)), contours: b64(flat(C)), n: F.length };
  },
};
(window as any).__bench = api;
document.title = 'bench ready';
