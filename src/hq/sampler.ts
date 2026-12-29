// Sampler for "Render HQ audio": real recorded DI guitar and bass, played from the tab, then into the amp + cab chain.
//
// Distorted playback prefers real string-specific sustains and palm mutes from Guitar-TECHS.
// The softer body underneath is a FreePats FSBS direct guitar. See guitar-dist/{techs1,fsbs1}/CREDITS.txt.
// Fallback libraries (CC0, Karoryfer Lecolds), cut down by scripts/prepare-hq-samples.mjs into public/hq/samples/<set>/:
//   guitar-dist   "black" guitar (Hofner Club): sustain p/mf/f, staccato, release noise     -> distorted tones
//   guitar-clean  "green" guitar (Gretsch):     sustain p/mf/f, staccato, release noise, hammer-ons -> clean tones
//   bass          "darkblack" bass:             sustain p/mf/f, staccato, release noise
// A key every 3 semitones, 2 round robins; a note is pitch-shifted by playbackRate (smooth ramps for slides and bends).
//
// The player (renderSampleTake) is pure TypeScript, so it runs in a Worker and in Node tests:
//   - key: the nearest sample at or above the written pitch (pitch-down is small and keeps the body), else the nearest
//   - dynamics: velocity picks the p / mf / f layer, with an equal-power crossfade between two neighbours
//   - round robins: alternate, never the same sample twice in a row on the same key; double-tracked takes start on
//     different round robins so they do not sound like one take panned twice
//   - palm mutes: the staccato layer + a closing low-pass and a fast fade (Joe's rule: darker, fading; the +1.5 dB lift is in chain.ts)
//   - dead notes: staccato layer, heavily damped; written staccato: staccato layer
//   - legato (hammer-on, pull-off, legato slide): no new pick attack - the green hammer-on samples where there are some,
//     otherwise the sustain sample started after its pick transient - and the previous note on the string crossfades out
//   - slides, bends and vibrato: the technique curve drives the read rate every few samples
//   - one note per string: a new note on a string chokes the previous one (let-ring notes ring until the next one on their string)
//   - release noise (the real string noise recorded for each key) when a long note is lifted off
// Pick and string noise only come from the recordings; nothing is synthesised.
import { ROOT } from '../base';
import contacts from './legato.json';
import { scheduleTake, techniqueCurve, rng, midiHz, DI_RMS_REF, type NoteEvent, type TakeOpts, type Scheduled } from './schedule';

export type SampleSetId = 'guitar-dist' | 'guitar-clean' | 'bass';
export type Articulation = 'palm' | 'sustain' | 'stac' | 'release' | 'hammer';
export type Dynamic = 'p' | 'mf' | 'f';

export interface SampleEntry {
  note: string;
  keycenter: number;
  /** the fret really recorded, when it stands in for its neighbour (see evenMutes) */
  playedKey?: number;
  string?: number; // 1 = high E, 6 = low E
  /** measured tuning of the recording against its key, cents */
  tune?: number;
  articulation: Articulation;
  dynamic: Dynamic | null;
  rr: number;
  file: string;
  dur: number;
  peak: number;
  rms: number;
}
export interface Manifest {
  set: SampleSetId;
  kind: 'guitar' | 'bass';
  sampleRate: number;
  keyStep: number;
  /** mean level (RMS) of the mf layer over all keys */
  mfRms: number;
  source: string;
  samples: SampleEntry[];
}

/** Where a track's samples come from. Clean amps get the green guitar; everything else the black one. */
export function setFor(kind: 'guitar' | 'bass', amp: string): SampleSetId {
  if (kind === 'bass') return 'bass';
  return amp === 'clean' || amp === 'jcclean' ? 'guitar-clean' : 'guitar-dist';
}
export const manifestUrl = (set: SampleSetId, base = ROOT) => `${base}/hq/samples/${set}/manifest.json`;
export const sampleUrl = (set: SampleSetId, file: string, base = ROOT) => `${base}/hq/samples/${set}/${file}`;

/**
 * Level of the mf layer in the DI (RMS), set so that a loud riff lands on DI_RMS_REF (tests/hq-sampler-real.test.ts checks it
 * with the real files). The NAM gain staging was set against that level.
 */
export const MF_LEVEL: Record<SampleSetId, number> = { 'guitar-dist': 0.0531, 'guitar-clean': 0.0455, bass: 0.0728 };

/** velocity at the centre of each recorded dynamic layer */
const DYN_CENTER: Record<Dynamic, number> = { p: 0.5, mf: 0.74, f: 0.92 };
const DYN_ORDER: Dynamic[] = ['p', 'mf', 'f'];
/** a key at most this many semitones above the note is preferred (the sample is then pitched down a little) */
const MAX_DOWN = 3;

/** a decoded sample, or the entry alone when only planning */
export type SampleData = Map<string, Float32Array>;

interface ArtIndex { keys: number[]; byKey: Map<number, Map<Dynamic | '', SampleEntry[]>> }

/**
 * Palm mutes from one player only. On the low strings the second player's mutes are nearly all fundamental: alternating the two
 * made every other chug dull and up to 5 dB louder. The second take is the same player's next fret, played a semitone down.
 */
export function evenMutes(samples: SampleEntry[]): SampleEntry[] {
  const mutes = samples.filter((e) => e.articulation === 'palm');
  const lead = new Map(mutes.filter((e) => e.rr === 1).map((e) => [e.keycenter, e]));
  if (!lead.size) return samples;
  const out = samples.filter((e) => e.articulation !== 'palm' || (e.rr !== 1 && !lead.has(e.keycenter)));
  for (const [key, e] of lead) {
    out.push(e);
    const near = lead.get(key + 1) ?? lead.get(key - 1);
    if (near) out.push({ ...near, rr: 2, playedKey: near.keycenter, keycenter: key });
  }
  return out;
}

/**
 * A pinch, artificial or tapped harmonic: touching the string at a node stops every partial that has to move there. Averaging the
 * recording with itself, shifted by 1/n of a period, does the same to the real string: only partials n, 2n, 3n... are left.
 * A little of the plain pick stays at the start of a pinch, like the thumb catching the string.
 */
export function harmonicOf(x: Float32Array, period: number, n: number, pinch: boolean, sr: number): Float32Array {
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    let v = 0;
    for (let k = 0; k < n; k++) { const p = i - (k * period) / n; if (p >= 0) v += read(x, p); }
    y[i] = v / n;
  }
  // the partials that are left are quieter than the whole string: bring them up to the level of the plain note, evenly through the note
  const env = (z: Float32Array) => { const e = new Float32Array(z.length), a = 1 - Math.exp(-1 / (sr * 0.03)); let p = 0; for (let i = 0; i < z.length; i++) { p += a * (z[i] * z[i] - p); e[i] = Math.sqrt(p); } return e; };
  const ex = env(x), ey = env(y);
  let g = 0;
  for (let i = 0; i < y.length; i++) {
    const want = Math.min(8, ex[i] / Math.max(1e-6, ey[i]));
    g += (want - g) * (i ? 1 / (sr * 0.02) : 1);
    y[i] = y[i] * g + (pinch ? 0.35 * x[i] * Math.exp(-i / (sr * 0.018)) : 0);
  }
  return y;
}

/**
 * How far into `layer` to start (0..one period) so that its string moves together with `x`. Two recordings of the same pitch that start
 * at random cancel some of each other's low end, differently for each fret: one chug thumps and the next is thin.
 */
export function alignLayer(x: Float32Array, rate: number, layer: Float32Array, layerRate: number, period: number, sr: number): number {
  const from = Math.round(sr * 0.015), n = 220, step = Math.max(1, Math.round((sr * 0.06) / n));
  const ref = Array.from({ length: n }, (_, i) => read(x, (from + i * step) * rate));
  let best = 0, top = -Infinity;
  for (let k = 0; k < 40; k++) {
    const off = (k / 40) * period;
    let c = 0;
    for (let i = 0; i < n; i++) c += ref[i] * read(layer, off + (from + i * step) * layerRate);
    if (c > top) { top = c; best = off; }
  }
  return best;
}

export class SampleBank {
  readonly manifest: Manifest;
  readonly data: SampleData;
  private strings = new Map<number, SampleBank>();
  private idx = new Map<Articulation, ArtIndex>();
  /** DI level factor: mf layer -> MF_LEVEL */
  readonly level: number;

  constructor(manifest: Manifest, data: SampleData = new Map(), split = true) {
    this.manifest = manifest;
    this.data = data;
    if (split && manifest.samples.some(e => e.string)) {
      for (let i = 1; i <= 6; i++) {
        const samples = evenMutes(manifest.samples.filter(e => e.string === i));
        if (samples.length) this.strings.set(i, new SampleBank({ ...manifest, samples }, data, false));
      }
    }
    for (const e of manifest.samples) {
      let a = this.idx.get(e.articulation);
      if (!a) this.idx.set(e.articulation, (a = { keys: [], byKey: new Map() }));
      let k = a.byKey.get(e.keycenter);
      if (!k) { a.byKey.set(e.keycenter, (k = new Map())); a.keys.push(e.keycenter); }
      const d = e.dynamic ?? '';
      const l = k.get(d) ?? [];
      l.push(e);
      k.set(d, l);
    }
    for (const a of this.idx.values()) {
      a.keys.sort((x, y) => x - y);
      for (const k of a.byKey.values()) for (const l of k.values()) l.sort((x, y) => x.rr - y.rr);
    }
    this.level = MF_LEVEL[manifest.set] / Math.max(1e-6, manifest.mfRms);
  }

  forString(string: number) {
    // Extra low strings use the lowest recorded string, then transpose to the tab pitch.
    return this.strings.get(Math.min(6, string)) ?? this;
  }

  has(art: Articulation) { return this.idx.has(art); }

  /** the key to play a pitch from: the lowest key at or above it (at most MAX_DOWN away), otherwise the nearest */
  keyFor(art: Articulation, pitch: number): number | null {
    const a = this.idx.get(art);
    if (!a || !a.keys.length) return null;
    const up = a.keys.find((k) => k >= pitch - 1e-9);
    if (up !== undefined && up - pitch <= MAX_DOWN) return up;
    let best = a.keys[0];
    for (const k of a.keys) if (Math.abs(k - pitch) < Math.abs(best - pitch)) best = k;
    return best;
  }

  dynamicsOf(art: Articulation, key: number): Dynamic[] {
    const k = this.idx.get(art)?.byKey.get(key);
    return k ? DYN_ORDER.filter((d) => k.has(d)) : [];
  }
  rrList(art: Articulation, key: number, dyn: Dynamic | null): SampleEntry[] {
    return this.idx.get(art)?.byKey.get(key)?.get(dyn ?? '') ?? [];
  }
  /** measured tuning (cents) of a key */
  tuneOf(art: Articulation, key: number): number {
    const l = this.rrList(art, key, null)[0] ?? this.idx.get(art)?.byKey.get(key)?.values().next().value?.[0];
    return l?.tune ?? 0;
  }
  pcm(e: SampleEntry): Float32Array | undefined { return this.data.get(e.file); }
}

// ---------- planning: what a note plays ----------
export interface Layer { dyn: Dynamic | null; w: number }
export interface NotePlan {
  art: Articulation;
  key: number;
  layers: Layer[];
  /** gain from the velocity beyond the recorded layers (and the level of the articulation) */
  trim: number;
  /** key of the release-noise sample, or null */
  releaseKey: number | null;
}
export interface PlanCtx {
  /** pitch of the previous note on the same string, if it sounds right before this one (for hammer-on vs pull-off) */
  prevPitch?: number;
}

/** velocity -> the layers to play with equal-power weights, plus a gain outside the recorded range */
export function layersFor(vel: number, dyns: Dynamic[]): { layers: Layer[]; trim: number } {
  if (!dyns.length) return { layers: [{ dyn: null, w: 1 }], trim: Math.min(1.4, Math.max(0.25, Math.pow(vel / 0.9, 1.1))) };
  const c = dyns.map((d) => DYN_CENTER[d]);
  if (vel <= c[0]) return { layers: [{ dyn: dyns[0], w: 1 }], trim: Math.min(1.5, Math.max(0.2, Math.pow(vel / c[0], 0.9))) };
  const last = dyns.length - 1;
  if (vel >= c[last]) return { layers: [{ dyn: dyns[last], w: 1 }], trim: Math.min(1.3, Math.pow(vel / c[last], 0.8)) };
  let i = 0;
  while (vel > c[i + 1]) i++;
  const t = (vel - c[i]) / (c[i + 1] - c[i]);
  const wa = Math.cos((t * Math.PI) / 2), wb = Math.sin((t * Math.PI) / 2);
  const layers: Layer[] = [];
  if (wa > 0.06) layers.push({ dyn: dyns[i], w: wa });
  if (wb > 0.06) layers.push({ dyn: dyns[i + 1], w: wb });
  return { layers, trim: 1 };
}

/** velocity of a note as played: ghost notes soft, accents hard */
export const playedVel = (ev: NoteEvent, humanize = 1) => Math.max(0.05, Math.min(1, ev.vel * (ev.ghost ? 0.5 : 1) * (ev.acc ? 1.22 : 1) * humanize));

// Two players at each of three positions. Borrow only the first few
// milliseconds of nearby picks to keep the timbre and decay of the
// correct fret. Resolve the same key before and after worker transfer.
function alternateAttack(bank: SampleBank, ev: NoteEvent, art: Articulation, key: number) {
  if (!bank.manifest.samples[0]?.string || ev.partial || !ev.pickIndex || ev.pickIndex % 3 === 0 ||
      (art !== 'palm' && art !== 'sustain')) return [];
  // Guitar-TECHS covers frets 0..22, with string 6 also covering extended ranges.
  const open = [0, 64, 59, 55, 50, 45, 40][Math.min(6, ev.string)];
  if (art === 'palm') {
    // six different picks for a run on one fret: the note's own two takes, and the first moments of four frets around it
    const recorded = (k: number, rr: number) => bank.rrList(art, k, 'mf').filter((e) => !e.playedKey).slice(0, 1).map((e) => ({ ...e, rr }));
    const [a, b] = ev.pickIndex % 3 === 1 ? (key > open + 19 ? [-3, -4] : [3, 2]) : (key < open + 2 ? [4, 5] : [-1, -2]);
    return [...recorded(key + a, 1), ...recorded(key + b, 2)];
  }
  const near = key === open + 22 ? -1 : 1;
  const other = key === open ? 2 : key === open + 22 ? -2 : -1;
  return bank.rrList(art, key + (ev.pickIndex % 3 === 1 ? near : other), 'mf');
}

/** Which articulation, key and layers play a note */
export function planNote(bank: SampleBank, ev: NoteEvent, vel: number, ctx: PlanCtx = {}): NotePlan | null {
  let art: Articulation = 'sustain';
  bank = bank.forString(ev.string);
  if ((ev.pm || ev.dead) && bank.has('palm')) art = 'palm';
  else if (ev.dead || (ev.pm && !ev.connectedPick) || ev.stacc) art = 'stac';
  else if (ev.legato && bank.has('hammer') && ctx.prevPitch !== undefined && ev.pitch > ctx.prevPitch) art = 'hammer';
  if (!bank.has(art)) art = 'sustain';
  const key = bank.keyFor(art, ev.pitch);
  if (key === null) return null;
  const { layers, trim } = layersFor(vel, bank.dynamicsOf(art, key));
  const rel = art === 'sustain' && bank.has('release') ? bank.keyFor('release', ev.pitch) : null;
  return { art, key, layers, trim, releaseKey: rel };
}

/** every sample entry that rendering these events can touch (all round robins of the chosen layers), to load only those */
export function requiredEntries(source: SampleBank, events: NoteEvent[]): SampleEntry[] {
  const need = new Map<string, SampleEntry>();
  const prevOnString = new Map<number, number>();
  for (const ev of [...events].sort((a, b) => a.t - b.t)) {
    const bank = source.forString(ev.string);
    const add = (art: Articulation, key: number, dyn: Dynamic | null) => {
      for (const e of bank.rrList(art, key, dyn)) need.set(e.file, e);
    };
    const prev = prevOnString.get(ev.string);
    prevOnString.set(ev.string, ev.pitch);
    // all velocities that could occur: the note's own, with the humanize range
    for (const h of [0.94, 1.06]) {
      const p = planNote(bank, ev, playedVel(ev, h), { prevPitch: prev });
      if (!p) continue;
      for (const l of p.layers) add(p.art, p.key, l.dyn);
      for (const alternate of alternateAttack(bank, ev, p.art, p.key)) need.set(alternate.file, alternate);
      if (p.releaseKey !== null && ev.dur >= RELEASE_MIN_DUR) add('release', p.releaseKey, null);
    }
    if (ev.legato) {
      const k = bank.keyFor('sustain', ev.pitch);
      if (k !== null) for (const d of bank.dynamicsOf('sustain', k)) add('sustain', k, d);
    }
  }
  return [...need.values()];
}

// ---------- loading ----------
export interface SampleIO {
  json(url: string): Promise<unknown>;
  /** decoded mono PCM at the manifest rate */
  pcm(url: string): Promise<Float32Array>;
}
const manifests = new Map<string, Promise<Manifest>>();
const decoded = new Map<string, Promise<Float32Array>>();

export const loadManifest = (set: SampleSetId, io: SampleIO, base = ROOT): Promise<Manifest> => {
  const url = manifestUrl(set, base);
  let p = manifests.get(url);
  if (!p) { p = io.json(url) as Promise<Manifest>; p.catch(() => manifests.delete(url)); manifests.set(url, p); }
  return p;
};

// Each pack holds nearby frets. Share concurrent downloads between prefetched
// and foreground notes, then decode only the individual MP3s used by the tab.
const packs = new Map<string, Promise<ArrayBuffer>>();
async function fetchBytes(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ': HTTP ' + r.status);
  return r.arrayBuffer();
}
export async function sampleBytes(url: string) {
  const [path, range] = url.split('#');
  if (!range) return fetchBytes(path);
  const [offset, size] = range.split(':').map(Number);
  let pending = packs.get(path);
  if (!pending) {
    pending = fetchBytes(path);
    packs.set(path, pending);
    pending.catch(() => packs.delete(path));
  }
  const data = await pending;
  if (!(offset >= 0 && size > 0 && offset + size <= data.byteLength)) {
    packs.delete(path);
    throw new Error('Incomplete guitar sample pack: ' + path);
  }
  return data.slice(offset, offset + size);
}

/** Browser IO: fetch + decodeAudioData (MP3 decodes in every browser), first channel kept */
export function browserIO(ctx: BaseAudioContext): SampleIO {
  return {
    async json(url) { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r.json(); },
    async pcm(url) {
      const buf = await ctx.decodeAudioData(await sampleBytes(url));
      return trimLead(buf.getChannelData(0).slice());
    },
  };
}

// FreePats bridge DI, MIDI key and measured tuning offset in cents. Only fetch
// the nearest pitches in this window. The worker carries extra PCM in bank.data
// alongside the string-specific takes without changing their round robins.
const FSBS = [[36, 3], [40, 0], [45, 15], [50, 0], [55, -1], [59, 2], [64, -1],
  [67, 1], [71, 1], [74, 4], [77, 2], [80, 0], [85, -1]] as const;
function bodyNote(pitch: number) {
  const [key, cents] = FSBS.reduce((a, b) => Math.abs(b[0] - pitch) < Math.abs(a[0] - pitch) ? b : a);
  return { file: `fsbs1/${key}.mp3`, pitch: key + cents / 100 };
}

// Only the finger contact is borrowed. Sustain, tuning and techniques still
// come from the original string. Slides never get a finger attack.
function contactFor(ev: NoteEvent) {
  if (!ev.legato || !ev.finger || ev.pm || ev.dead || ev.stacc) return undefined;
  return contacts[ev.finger].reduce((a, b) => Math.abs(a.pitch - ev.pitch) <= Math.abs(b.pitch - ev.pitch) ? a : b);
}

function decodeOnce(url: string, io: SampleIO) {
  let p = decoded.get(url);
  if (!p) { p = io.pcm(url); p.catch(() => decoded.delete(url)); decoded.set(url, p); }
  return p;
}

/** Load the manifest and just the files these events need (decoded files are kept for the next render). */
export async function loadBank(set: SampleSetId, events: NoteEvent[], io: SampleIO, base = ROOT, onFile?: (done: number, total: number) => void): Promise<SampleBank> {
  return decodeBank(set, events, io, base, await loadManifest(set, io, base), onFile);
}

export async function loadInstrument(set: SampleSetId, events: NoteEvent[], io: SampleIO) {
  if (set === 'guitar-dist') {
    try {
      const url = sampleUrl(set, 'techs1/manifest.json');
      let pending = manifests.get(url);
      if (!pending) {
        pending = io.json(url) as Promise<Manifest>;
        manifests.set(url, pending);
        pending.catch(() => manifests.delete(url));
      }
      const manifest = await pending;
      if (manifest.set !== set || !manifest.samples.length) throw new Error('Invalid DI bank');
      const bank = await decodeBank(set, events, io, ROOT, manifest);
      const layers = new Set(events.filter(e => !e.dead).map(e => bodyNote(e.pitch).file));
      for (const ev of events) {
        const contact = contactFor(ev);
        if (contact) layers.add(contact.file);
      }
      await Promise.all([...layers].map(async file => {
        try { bank.data.set(file, await decodeOnce(sampleUrl(set, file), io)); }
        catch (error) { console.warn('Optional guitar layer unavailable, keeping Guitar-TECHS', file, error); }
      }));
      return bank;
    } catch (error) {
      console.warn('Guitar-TECHS unavailable, using the original guitar', error);
    }
  }
  return loadBank(set, events, io);
}

async function decodeBank(set: SampleSetId, events: NoteEvent[], io: SampleIO, base: string, manifest: Manifest,
  onFile?: (done: number, total: number) => void) {
  const bank = new SampleBank(manifest);
  const need = requiredEntries(bank, events);
  let done = 0;
  await Promise.all(need.map(async (e) => {
    const url = sampleUrl(set, e.file, base);
    bank.data.set(e.file, await decodeOnce(url, io));
    onFile?.(++done, need.length);
  }));
  return bank;
}

/** drop the silence before the pick, keeping 1 ms (the files are cut at 3 ms already; this removes encoder delay) */
export function trimLead(x: Float32Array): Float32Array {
  let peak = 0;
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  const thr = peak * 0.02;
  let a = 0;
  while (a < x.length && Math.abs(x[a]) < thr) a++;
  return x.subarray(Math.max(0, a - 48), x.length);
}

/** what travels to a Worker: the manifest entries that have data, and their PCM */
export interface BankPayload { manifest: Manifest; files: string[]; pcm: Float32Array[] }
export function bankPayload(bank: SampleBank): BankPayload {
  const files = [...bank.data.keys()];
  const have = new Set(files);
  return { manifest: { ...bank.manifest, samples: bank.manifest.samples.filter((e) => have.has(e.file)) }, files, pcm: files.map((f) => bank.data.get(f)!) };
}
export function bankFromPayload(p: BankPayload): SampleBank {
  // keep the level of the whole library, not just of the subset that travelled
  const b = new SampleBank(p.manifest, new Map(p.files.map((f, i) => [f, p.pcm[i]])));
  return b;
}

// ---------- the player ----------
export interface SampleTakeOpts extends Pick<TakeOpts, 'sr' | 'seed' | 'tuning' | 'loose' | 'length'> {
  /** 0 for the first take, 1 for the second of a double-tracked part: they start on different round robins */
  takeIndex?: number;
  /** 0 = even picking, 1 = strongest variation. */
  human?: number;
  /**
   * Palm-mute treatment. default: the HQ render (a closing low-pass and a fast fade). 'punch': live playback into the heavy
   * amp chain: a brighter pick that closes faster, a quicker fade and a hard stop after ~150 ms, so chugs stop dead
   */
  pm?: 'default' | 'punch';
  /** only the audio of notes that start at or after this second is made (the others still take their turn in the round robin, so the rest sounds the same) */
  skipBefore?: number;
}

/** palm-mute low-pass (Hz): starts open and closes over a few tens of ms; the note also fades fast */
const PM = { lpStart: 2600, lpEnd: 420, lpTau: 0.06, ampTau: 0.17 };
/** palm mutes for live playback: pick attack intact, low-mid thump, no tail */
export const PM_PUNCH = { lpStart: 3600, lpEnd: 340, lpTau: 0.04, ampTau: 0.095, hold: 0.15 };
// The hand still darkens a muted run, but the sustained sample carries
// through to the next pick instead of hitting the isolated chug cutoff.
const PM_RUN = { lpStart: 2900, lpEnd: 650, lpTau: 0.063, ampTau: 0.215 };
/** how much of a chug's bottom end (below ~170 Hz) is held back before the amp: 0..1 */
const CHUG_TIGHT = 0.6;
const DEAD = { lpStart: 1100, lpEnd: 260, lpTau: 0.02, ampTau: 0.035, gain: 0.7 };
/** longest a note can be before release noise is added when it is lifted off */
export const RELEASE_MIN_DUR = 0.3;
/** a legato note starts this far into the sustain sample, after its pick transient */
const LEGATO_OFFSET = 0.045;

/** Cubic (Catmull-Rom) read at a fractional position */
function read(x: Float32Array, p: number) {
  const i = Math.floor(p), f = p - i;
  const a = x[i - 1] ?? x[i] ?? 0, b = x[i] ?? 0, c = x[i + 1] ?? 0, d = x[i + 2] ?? c;
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}

/** next round robin on this key, never the one just played; the second take of a double starts on the other one */
export function nextRr(list: SampleEntry[], last: number | undefined, takeIndex: number, r: () => number): SampleEntry {
  if (list.length === 1) return list[0];
  if (last === undefined) return list[(takeIndex ?? 0) % list.length];
  const cand = list.filter((e) => e.rr !== last);
  return cand[Math.floor(r() * cand.length) % cand.length] ?? list[0];
}

export interface PlayedNote { index: number; art: Articulation; key: number; file: string; rr: number; layers: string[] }

/** Render one take of a part from samples as mono PCM. `log` receives what played (for tests and diagnostics). */
export function renderSampleTake(events: NoteEvent[], source: SampleBank, o: SampleTakeOpts, log?: PlayedNote[]): Float32Array {
  const out = new Float32Array(Math.max(1, o.length));
  const sched = scheduleTake(events, o);
  const take = o.takeIndex ?? 0;
  const human = Math.min(1, Math.max(0, o.human ?? 0.5));
  const sr = o.sr;
  const lastRr = new Map<string, number>();

  // per string, in start order: what came before (hammer-on or pull-off) and whether the next note is legato (longer crossfade)
  const byString = new Map<number, Scheduled[]>();
  for (const sc of sched) { const a = byString.get(sc.ev.string); if (a) a.push(sc); else byString.set(sc.ev.string, [sc]); }
  const prevOf = new Map<Scheduled, Scheduled | undefined>();
  const nextLegato = new Set<Scheduled>();
  for (const list of byString.values()) {
    list.sort((a, b) => a.start - b.start);
    list.forEach((sc, i) => { prevOf.set(sc, list[i - 1]); if (list[i + 1]?.ev.legato) nextLegato.add(sc); });
  }

  const order = [...sched].sort((a, b) => a.start - b.start);
  for (const sc of order) {
    const ev = sc.ev;
    const bank = source.forString(ev.string);
    const r = rng(Math.imul(o.seed + 3, 2654435761) ^ Math.imul(sc.index + 1, 40503));
    const start = Math.round(sc.start * sr);
    if (start >= out.length) continue;
    const prev = prevOf.get(sc);
    const touching = prev && sc.start - prev.stop < 0.05; // the previous note is still ringing or was just stopped
    // On the single-dynamic DI bank vary both stroke weight and attack.
    // Preserve the explicit dynamics, including accents and ghost notes.
    const stroke = bank.manifest.samples[0]?.string && ev.pickUp !== undefined
      ? (ev.pickUp ? -0.095 : 0.055) + (ev.onBeat && !ev.acc && !ev.ghost ? 0.055 : 0) : 0;
    const variation = bank.manifest.samples[0]?.string ? human : 0.5;
    const vel = playedVel(ev, 1 + variation * ((r() - 0.5) * 0.24 + stroke));
    const plan = planNote(bank, ev, vel, { prevPitch: touching ? prev!.ev.pitch : undefined });
    if (!plan) continue;
    const art = plan.art;
    // round robin (one per note; every layer takes the same number so crossfaded layers stay in step)
    const rkey = `${art}|${plan.key}|${bank === source ? 0 : ev.string}`;
    const first = bank.rrList(art, plan.key, plan.layers[0].dyn);
    if (!first.length) continue;
    const pick = nextRr(first, lastRr.get(rkey), take, r);
    lastRr.set(rkey, pick.rr);
    // a note before the window makes no sound, but goes through everything else, so the dice (round robins, release noise) land the same
    const skip = o.skipBefore !== undefined && sc.start < o.skipBefore;
    const voices: { pcm: Float32Array; w: number }[] = [];
    const names: string[] = [];
    for (const l of plan.layers) {
      const list = bank.rrList(art, plan.key, l.dyn);
      const e = list.find((x) => x.rr === pick.rr) ?? list[pick.rr % Math.max(1, list.length)] ?? list[0];
      const pcm = e && bank.pcm(e);
      if (pcm) { voices.push({ pcm, w: l.w }); names.push(e.file); }
    }
    if (!voices.length && !skip) continue;
    if (ev.partial && !skip) {
      const played = (pick.playedKey ?? plan.key) + (pick.tune ?? bank.tuneOf(art, plan.key)) / 100;
      const period = bank.manifest.sampleRate / midiHz(played);
      for (const v of voices) v.pcm = harmonicOf(v.pcm, period, ev.partial, ev.harm === 'pinch', bank.manifest.sampleRate);
    }
    const body = pick.string && !ev.dead && !ev.partial ? bodyNote(ev.pitch) : undefined;
    const layer = body && bank.data.get(body.file);
    if (layer && body) names.push(body.file);
    const alternatives = alternateAttack(bank, ev, art, plan.key);
    const alternate = alternatives.find(e => e.rr === pick.rr) ?? alternatives[0];
    const pickPcm = alternate && bank.pcm(alternate);
    if (pickPcm) names.push(alternate.file);
    const contact = touching && pick.string ? contactFor(ev) : undefined;
    const finger = contact && bank.data.get(contact.file);
    if (finger && contact) names.push(contact.file);
    if (!skip) log?.push({ index: sc.index, art, key: plan.key, file: names[0], rr: pick.rr, layers: names });

    const legatoSoft = ev.legato && art === 'sustain'; // no pick: start after the pick transient
    const curve = techniqueCurve(ev);
    const moving = !!(ev.bend?.length || ev.vib || ev.slideIn || ev.slideOut);
    const detune = (r() * 2 - 1) * 0.024 * human;
    const baseSemis = ev.pitch - (pick.playedKey ?? plan.key) - (pick.tune ?? bank.tuneOf(art, plan.key)) / 100 + detune;
    const kRate = bank.manifest.sampleRate / sr;
    let rate = Math.pow(2, baseSemis / 12) * kRate;
    let gain = bank.level * plan.trim * (ev.dead ? DEAD.gain : 1) * (legatoSoft ? 1.1 : art === 'hammer' ? 0.9 : 1) * (ev.partial && ev.harm === 'pinch' ? 1.6 : 1);
    // Match the recorded DIs to the existing amp input, preserving the natural mute transient.
    if (pick.string) gain *= art === 'palm' ? 0.30 : 0.50;
    const pmx = art === 'palm' ? PM : ev.pm && ev.connectedPick ? PM_RUN : ev.pm && o.pm === 'punch' ? PM_PUNCH : PM;
    const pmTau = pmx.ampTau * (0.85 + 0.3 * r());
    // The pre-amp fade must leave some string for the post-cab gate to
    // release. Keep it inside the first third of a written rest.
    const tail = ev.pm && !ev.dead && !ev.stacc ? Math.min(0.03, Math.max(0, (ev.restAfter ?? 0) / 3 - sc.damp)) : 0;
    const dampSec = nextLegato.has(sc) ? Math.max(sc.damp, 0.04) : ev.connectedPick ? Math.max(sc.damp, 0.032) : sc.damp + tail;
    const total = skip ? 0 : Math.min(out.length - start, Math.round((Math.min(sc.stop - sc.start, 12) + dampSec) * sr));
    const dampStart = Math.min((sc.stop - sc.start) * sr, pmx === PM_PUNCH ? PM_PUNCH.hold * sr : Infinity), dampLen = Math.max(8, dampSec * sr);
    const attack = (ev.connectedPick ? 0.004 : 0.0015) * (1 - 2 * human * stroke);
    const fadeIn = Math.round((finger ? 0.002 : legatoSoft || art === 'hammer' ? 0.012 : attack) * sr);
    let pos = legatoSoft ? LEGATO_OFFSET * bank.manifest.sampleRate : 0;
    // A recorded mute already contains the pick, hand damping and natural decay.
    // Follow bends, vibrato and slides with the same rate ratio. Ease the second
    // pick in behind the real attack, then damp it under a palm or let it ring.
    const ratio = body ? 2 ** ((ev.pitch + detune - body.pitch - baseSemis) / 12) : 1;
    let layerPos = pos;
    if (layer && body && ev.pm && voices[0] && !skip) layerPos += alignLayer(voices[0].pcm, rate, layer, rate * ratio, bank.manifest.sampleRate / midiHz(body.pitch), sr);
    // Higher fretted mutes need less of the sustained second guitar.
    const pressure = Math.min(1, Math.max(0, ev.fret) / 8);
    const layerLevel = ev.pm ? 0.38 - 0.20 * pressure : 0.48;
    const layerDecay = ev.pm ? Math.exp(-1 / (sr * (ev.connectedPick ? 0.16 : 0.105) * (1 - 0.30 * pressure))) : 1;
    let layerGain = layerLevel;
    const transient = finger ?? pickPcm;
    const transientPitch = contact?.pitch ?? (alternate && (alternate.playedKey ?? alternate.keycenter) + (alternate.tune ?? 0) / 100);
    const transientRatio = transientPitch ? 2 ** ((ev.pitch + detune - transientPitch - baseSemis) / 12) : 1;
    let transientPos = 0;
    const blendEnd = sr * (finger ? 0.085 : 0.041);
    const blendFade = sr * (finger ? 0.065 : 0.024);
    const lpOn = ev.dead || (ev.pm && art !== 'palm');
    const lp = ev.dead ? DEAD : pmx;
    let y = 0, a = 1;
    // chugs go into the amp with less bottom, so the gain grinds on the string instead of booming on the fundamental
    const tight = art === 'palm' && !ev.connectedPick && !ev.dead ? CHUG_TIGHT : 0;
    const tightA = 1 - Math.exp((-2 * Math.PI * 170) / sr);
    let bottom = 0;

    for (let i = 0; i < total; i++) {
      if (moving && (i & 7) === 0) rate = Math.pow(2, (baseSemis + curve(i / sr)) / 12) * kRate;
      pos += rate;
      let v = 0, ended = true;
      for (const vc of voices) {
        if (pos < vc.pcm.length - 4) { v += vc.w * read(vc.pcm, pos); ended = false; }
      }
      if (layer) {
        layerPos += rate * ratio;
        if (layerPos < layer.length - 4) {
          v += read(layer, layerPos) * layerGain * Math.min(1, i / (sr * 0.024));
          layerGain *= layerDecay;
          ended = false;
        }
      }
      if (transient && i < blendEnd && transientPos < transient.length - 4) {
        // Crossfade the real pick or finger contact into the original string.
        const mix = Math.min(1, (blendEnd - i) / blendFade, (transient.length - 4 - transientPos) / 1200);
        v = v * (1 - 0.78 * mix) + read(transient, transientPos) * (0.84 * mix);
        transientPos += rate * transientRatio;
        ended = false;
      }
      if (ended) break;
      v *= gain;
      if (tight) { bottom += tightA * (v - bottom); v = (v - tight * bottom) * (1 + 0.6 * tight); }
      if (i < fadeIn) v *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeIn);
      if (lpOn) {
        const t = i / sr;
        if ((i & 15) === 0) { const fc = lp.lpEnd + (lp.lpStart - lp.lpEnd) * Math.exp(-t / lp.lpTau); a = 1 - Math.exp((-2 * Math.PI * fc) / sr); }
        y += a * (v - y);
        v = y * Math.exp(-t / (ev.dead ? DEAD.ampTau : pmTau));
      }
      if (i >= dampStart) {
        const k = (i - dampStart) / dampLen;
        if (k >= 1) break;
        v *= 0.5 + 0.5 * Math.cos(Math.PI * k);
      }
      out[start + i] += v;
    }

    // release noise: the recorded string noise when a long, open note is lifted off (not on palm mutes, dead notes or legato)
    if (plan.releaseKey !== null && !ev.connectedPick && !ev.pm && !ev.dead && !ev.ghost && ev.dur >= RELEASE_MIN_DUR && !nextLegato.has(sc) && Number.isFinite(sc.stop)) {
      const list = bank.rrList('release', plan.releaseKey, null);
      const rk = `release|${plan.releaseKey}`;
      const e = nextRr(list, lastRr.get(rk), take, r);
      lastRr.set(rk, e.rr);
      const pcm = skip ? null : bank.pcm(e);
      if (pcm) {
        const at = Math.round(sc.stop * sr);
        const g = bank.level * 0.5 * Math.min(1, vel + 0.1);
        const rr = Math.pow(2, (ev.pitch - plan.releaseKey) / 12) * kRate;
        for (let i = 0, p = 0; at + i < out.length && p < pcm.length - 4; i++, p += rr) out[at + i] += g * read(pcm, p);
      }
    }
  }
  for (let i = 0; i < out.length; i++) if (!Number.isFinite(out[i])) out[i] = 0;
  return out;
}

export { DI_RMS_REF };
