// Song data model shared through Yjs.
// Strings are numbered like tab: 1 = highest (thinnest) string.

export type TrackKind = 'guitar' | 'bass' | 'drums';

export interface NoteData {
  s: number; // string (1 = highest). For drums: row index into DRUM_PIECES
  f: number; // fret (ignored for drums)
  tie?: boolean;
  h?: boolean; // hammer-on / pull-off to next note
  sl?: 'legato' | 'shift' | 'inBelow' | 'inAbove' | 'outDown' | 'outUp';
  bend?: 'half' | 'full' | 'fullRelease' | 'prebend';
  vib?: boolean;
  wvib?: boolean;
  pm?: boolean;
  lr?: boolean;
  dead?: boolean;
  ghost?: boolean;
  harm?: 'natural' | 'artificial' | 'pinch' | 'tap';
  acc?: boolean;
  hacc?: boolean;
  stacc?: boolean;
  lht?: boolean; // left hand tap
}

export interface BeatData {
  d: number; // 1,2,4,8,16,32,64
  dots?: number; // 0,1,2
  tup?: number; // 3,5,6,7
  rest?: boolean;
  notes: NoteData[];
  tap?: boolean; // right hand tapping
  dyn?: string; // ppp..fff
  txt?: string;
  trem?: number; // tremolo picking 8,16,32
  slap?: boolean;
  pop?: boolean;
  up?: boolean; // pick stroke up
  down?: boolean;
  cres?: boolean;
  dec?: boolean;
  fadeIn?: boolean;
}

export interface MasterBarData {
  num: number;
  den: number;
  tempo?: number;
  section?: string;
  ro?: boolean; // repeat open
  rc?: number; // repeat close count
  alt?: number; // alternate ending number
  dbl?: boolean; // double bar
}

export interface Fx {
  comp?: number; // 0 off .. 1 squashed
  boost?: number; // dB of overdrive boost before the amp (0 = off)
  chorus?: number; // wet 0..1
  delay?: number; // wet 0..1
  delayFb?: number; // repeats 0..0.85
  delayDiv?: '16' | '8' | '8d' | '4' | '4d';
  reverb?: number; // room send 0..1
  lowCut?: number; // Hz
  highCut?: number; // Hz
  mid?: number; // dB at 800 Hz
}

export interface ToneData {
  amp: 'clean' | 'jcclean' | 'crunch' | 'highgain' | 'acoustic' | 'bassclean' | 'bassdrive';
  gain?: number; // dB into the amp
  level?: number; // dB after the cab
  double?: boolean; // two takes panned left/right
  human?: number; // 0..1 timing/dynamics variation
  kit?: string; // drum kit id (drums.ts)
  fx?: Fx;
  /** palm mutes: 'tight' = Songsterr-style steady chunk (default), 'dark' = darkening chug that fades */
  pmStyle?: 'tight' | 'dark';
}

export const DRUM_PIECES: { name: string; art: string; key: string }[] = [
  { name: 'Crash', art: 'Crash high (hit)', key: 'c' },
  { name: 'Ride', art: 'Ride (middle)', key: 'r' },
  { name: 'Hi-hat open', art: 'Hi-Hat (open)', key: 'o' },
  { name: 'Hi-hat closed', art: 'Hi-Hat (closed)', key: 'h' },
  { name: 'High tom', art: 'High Tom (hit)', key: '1' },
  { name: 'Mid tom', art: 'Mid Tom (hit)', key: '2' },
  { name: 'Snare', art: 'Snare (hit)', key: 's' },
  { name: 'Floor tom', art: 'Very Low Tom (hit)', key: '3' },
  { name: 'Kick', art: 'Kick (hit)', key: 'k' },
  { name: 'Pedal hi-hat', art: 'Pedal Hi-Hat (hit)', key: 'p' },
];

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const midiToName = (m: number) => `${NOTE_NAMES[m % 12]}${Math.floor(m / 12) - 1}`;
export function nameToMidi(n: string): number | null {
  const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(n.trim());
  if (!m) return null;
  const base = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1].toLowerCase() as 'c'];
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return (parseInt(m[3], 10) + 1) * 12 + base + acc;
}

// Tunings listed high string -> low string (MIDI numbers)
export const TUNINGS: Record<string, { name: string; strings: number[] }[]> = {
  guitar6: [
    { name: 'E standard', strings: [64, 59, 55, 50, 45, 40] },
    { name: 'Drop D', strings: [64, 59, 55, 50, 45, 38] },
    { name: 'Eb standard', strings: [63, 58, 54, 49, 44, 39] },
    { name: 'D standard', strings: [62, 57, 53, 48, 43, 38] },
    { name: 'Drop C#', strings: [63, 58, 54, 49, 44, 37] },
    { name: 'Drop C', strings: [62, 57, 53, 48, 43, 36] },
    { name: 'C standard', strings: [60, 55, 51, 46, 41, 36] },
    { name: 'Drop B', strings: [61, 56, 52, 47, 42, 35] },
    { name: 'B standard', strings: [59, 54, 50, 45, 40, 35] },
    { name: 'Drop A', strings: [59, 54, 50, 45, 40, 33] },
    { name: 'DADGAD', strings: [62, 57, 55, 50, 45, 38] },
    { name: 'Open G', strings: [62, 59, 55, 50, 43, 38] },
    { name: 'Open D', strings: [62, 57, 54, 50, 45, 38] },
  ],
  guitar7: [
    { name: '7-string standard', strings: [64, 59, 55, 50, 45, 40, 35] },
    { name: '7-string drop A', strings: [64, 59, 55, 50, 45, 40, 33] },
  ],
  guitar8: [
    { name: '8-string standard', strings: [64, 59, 55, 50, 45, 40, 35, 30] },
    { name: '8-string drop E', strings: [64, 59, 55, 50, 45, 40, 35, 28] },
  ],
  bass4: [
    { name: 'Bass standard', strings: [43, 38, 33, 28] },
    { name: 'Bass drop D', strings: [43, 38, 33, 26] },
    { name: 'Bass Eb standard', strings: [42, 37, 32, 27] },
    { name: 'Bass D standard', strings: [41, 36, 31, 26] },
    { name: 'Bass drop C', strings: [41, 36, 31, 24] },
    { name: 'Bass drop B', strings: [40, 35, 30, 23] },
    { name: 'Bass B standard', strings: [38, 33, 28, 23] },
  ],
  bass5: [
    { name: '5-string standard', strings: [43, 38, 33, 28, 23] },
  ],
};

export function tuningGroup(kind: TrackKind, count: number) {
  if (kind === 'bass') return count === 5 ? 'bass5' : 'bass4';
  return count === 7 ? 'guitar7' : count === 8 ? 'guitar8' : 'guitar6';
}

export function tuningName(kind: TrackKind, strings: number[]): string {
  for (const t of TUNINGS[tuningGroup(kind, strings.length)] ?? []) {
    if (t.strings.join() === strings.join()) return t.name;
  }
  return 'Custom: ' + strings.slice().reverse().map(midiToName).join(' ');
}

export const AMP_PRESETS: Record<ToneData['amp'], { label: string; program: number; drive: number }> = {
  // the tab is rendered with a clean guitar/bass and the amp capture does the rest (see studio.ts)
  clean: { label: 'Clean', program: 27, drive: 0 },
  jcclean: { label: 'JC clean', program: 27, drive: 0 },
  crunch: { label: 'Crunch', program: 27, drive: 0.35 },
  highgain: { label: 'Distortion', program: 27, drive: 0.7 },
  acoustic: { label: 'Acoustic', program: 24, drive: 0 },
  bassclean: { label: 'Bass DI', program: 33, drive: 0 },
  bassdrive: { label: 'Bass driven', program: 34, drive: 0.4 },
};

export const DURATIONS = [1, 2, 4, 8, 16, 32, 64];

/** Length of a beat in quarter-note units */
export function beatLength(b: BeatData): number {
  let len = 4 / b.d;
  if (b.dots === 1) len *= 1.5;
  if (b.dots === 2) len *= 1.75;
  if (b.tup) len *= tupletRatio(b.tup);
  return len;
}
export function tupletRatio(t: number) {
  return ({ 3: 2 / 3, 5: 4 / 5, 6: 4 / 6, 7: 4 / 7, 9: 8 / 9 } as Record<number, number>)[t] ?? 1;
}

/** Fill a bar's duration with rests, largest values first */
export function restsFor(num: number, den: number): BeatData[] {
  let remaining = (num * 4) / den; // in quarters
  const out: BeatData[] = [];
  for (const d of DURATIONS) {
    const l = 4 / d;
    while (remaining >= l - 1e-9) {
      out.push({ d, rest: true, notes: [] });
      remaining -= l;
    }
    if (remaining < 1e-9) break;
  }
  return out;
}
/** Beats used when a new empty bar is made: one rest per beat, so it can be filled in place */
export function emptyBarBeats(num: number, den: number): BeatData[] {
  return Array.from({ length: num }, () => ({ d: den, rest: true, notes: [] }));
}
export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
