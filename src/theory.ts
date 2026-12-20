// Music theory for the chord + scale overlay: chord names from notes, the song's key, scale degrees,
// roman numerals and a few common extensions/substitutions. Pure functions, no DOM.
import type { SongSnap, TrackSnap } from './store';
import { beatLength } from './model';

const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
/** Keys that are spelled with flats */
const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm']);

export interface Key { tonic: number; minor: boolean }
export const keyName = (k: Key) => `${pcName(k.tonic, k)} ${k.minor ? 'minor' : 'major'}`;
export function pcName(pc: number, k?: Key | null) {
  const flat = k ? FLAT_KEYS.has(FLAT[k.tonic] + (k.minor ? 'm' : '')) : false;
  return (flat ? FLAT : SHARP)[((pc % 12) + 12) % 12];
}

/** MIDI pitch of a note on a track (strings numbered 1 = highest; tuning listed high → low) */
export function notePitch(t: TrackSnap, s: number, f: number) {
  const open = t.tuning[s - 1];
  return open === undefined ? null : open + (t.capo || 0) + f;
}

// ---------- chords ----------
interface Shape { name: string; iv: number[]; w?: number }
const SHAPES: Shape[] = [
  { name: '', iv: [0, 4, 7] }, { name: 'm', iv: [0, 3, 7] }, { name: '5', iv: [0, 7], w: 0.9 },
  { name: 'dim', iv: [0, 3, 6] }, { name: 'aug', iv: [0, 4, 8] }, { name: 'sus2', iv: [0, 2, 7] }, { name: 'sus4', iv: [0, 5, 7] },
  { name: '7', iv: [0, 4, 7, 10] }, { name: 'maj7', iv: [0, 4, 7, 11] }, { name: 'm7', iv: [0, 3, 7, 10] }, { name: 'm7b5', iv: [0, 3, 6, 10] },
  { name: 'dim7', iv: [0, 3, 6, 9] }, { name: '6', iv: [0, 4, 7, 9] }, { name: 'm6', iv: [0, 3, 7, 9] }, { name: 'add9', iv: [0, 2, 4, 7] },
  { name: 'madd9', iv: [0, 2, 3, 7] }, { name: '9', iv: [0, 2, 4, 7, 10] }, { name: 'm9', iv: [0, 2, 3, 7, 10] }, { name: 'maj9', iv: [0, 2, 4, 7, 11] },
  { name: '7sus4', iv: [0, 5, 7, 10] }, { name: 'm(maj7)', iv: [0, 3, 7, 11] },
];

export interface Chord { root: number; shape: string; bass: number; name: string }

/**
 * Name the chord made by these pitches (MIDI numbers, optionally weighted by how long they sound).
 * A lone note or an octave returns just the note name; nothing returns null.
 */
export function nameChord(pitches: { p: number; w?: number }[], k?: Key | null): Chord | null {
  if (!pitches.length) return null;
  const weight = new Map<number, number>();
  for (const { p, w } of pitches) weight.set(((p % 12) + 12) % 12, (weight.get(((p % 12) + 12) % 12) ?? 0) + (w ?? 1));
  const pcs = [...weight.keys()];
  const bass = ((Math.min(...pitches.map((x) => x.p)) % 12) + 12) % 12;
  if (pcs.length === 1) return { root: pcs[0], shape: 'note', bass, name: pcName(pcs[0], k) };
  // two different notes are only a chord when they're a power chord (a fifth); anything else is just an interval
  if (pcs.length === 2) {
    const [a, b2] = pcs;
    const up = (b2 - a + 12) % 12;
    const root = up === 7 ? a : up === 5 ? b2 : -1;
    if (root < 0) return null;
    return { root, shape: '5', bass, name: pcName(root, k) + '5' + (bass !== root ? `/${pcName(bass, k)}` : '') };
  }
  let best: { root: number; s: Shape; score: number } | null = null;
  const total = [...weight.values()].reduce((a, b) => a + b, 0);
  for (const root of pcs) {
    for (const s of SHAPES) {
      const set = new Set(s.iv.map((i) => (root + i) % 12));
      let covered = 0, missing = 0;
      for (const pc of pcs) if (set.has(pc)) covered += weight.get(pc)!;
      for (const pc of set) if (!weight.has(pc)) missing++;
      const extra = pcs.filter((pc) => !set.has(pc)).length;
      // explain as much of the sound as possible with as few missing/extra notes; prefer the bass as root
      const score = (covered / total) * 10 - missing * 2.2 - extra * 2.5 + (root === bass ? 1.2 : 0) + (s.w ?? 1) - s.iv.length * 0.15;
      if (!best || score > best.score) best = { root, s, score };
    }
  }
  if (!best || best.score < 4) return null;
  const nm = pcName(best.root, k) + best.s.name;
  return { root: best.root, shape: best.s.name, bass, name: bass !== best.root ? `${nm}/${pcName(bass, k)}` : nm };
}

// ---------- key ----------
// Krumhansl–Kessler key profiles
const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
function corr(a: number[], b: number[]) {
  const ma = a.reduce((x, y) => x + y, 0) / 12, mb = b.reduce((x, y) => x + y, 0) / 12;
  let n = 0, da = 0, db = 0;
  for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return da && db ? n / Math.sqrt(da * db) : 0;
}
/** Best-fitting key for a pitch-class histogram (how long each pitch class sounds) */
export function detectKey(hist: number[]): Key | null {
  if (hist.every((x) => !x)) return null;
  let best: { k: Key; r: number } | null = null;
  for (let t = 0; t < 12; t++) {
    for (const minor of [false, true]) {
      const prof = (minor ? MIN : MAJ).map((_, i) => (minor ? MIN : MAJ)[(i - t + 12) % 12]);
      const r = corr(hist, prof);
      if (!best || r > best.r) best = { k: { tonic: t, minor }, r };
    }
  }
  return best!.k;
}

const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];
const MINOR_STEPS = [0, 2, 3, 5, 7, 8, 10];
/** Scale degree of a pitch class in a key: "1", "b3", "#4"… */
export function degree(pc: number, k: Key): string {
  const steps = k.minor ? MINOR_STEPS : MAJOR_STEPS;
  const iv = (((pc - k.tonic) % 12) + 12) % 12;
  const i = steps.indexOf(iv);
  if (i >= 0) return String(i + 1);
  // the usual names: flats (b2, b3, b6, b7), except #4, and the raised 6th and 7th of a minor key
  if (iv === 6) return '#4';
  if (k.minor && (iv === 9 || iv === 11)) return `#${steps.indexOf(iv - 1) + 1}`;
  const above = steps.indexOf(iv + 1);
  if (above >= 0) return `b${above + 1}`;
  const below = steps.indexOf(iv - 1);
  return below >= 0 ? `#${below + 1}` : '?';
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
/** Roman numeral of a chord in a key, e.g. "i", "bVII", "V7" */
export function roman(c: Chord, k: Key): string {
  if (c.shape === 'note') return '';
  const d = degree(c.root, k);
  const n = parseInt(d.replace(/[#b]/, ''), 10);
  const acc = d.startsWith('b') ? 'b' : d.startsWith('#') ? '#' : '';
  const minorish = /^m(?!aj)|dim|m7b5/.test(c.shape);
  let r = ROMAN[n - 1] ?? '?';
  if (minorish) r = r.toLowerCase();
  const tail = c.shape === 'dim' || c.shape === 'dim7' ? '°' + (c.shape === 'dim7' ? '7' : '') : c.shape === 'm7b5' ? 'ø7' : c.shape === 'aug' ? '+' : c.shape.replace(/^m(?!aj)/, '').replace('5', '5');
  return acc + r + tail;
}

/** What the chord does in the key, in plain words */
export function role(c: Chord, k: Key): string {
  const d = degree(c.root, k);
  const map: Record<string, string> = k.minor
    ? { '1': 'home (tonic)', '3': 'relative major', '4': 'subdominant, moves away from home', '5': 'tension, wants to go home', '6': 'lift, often before the bVII or V', '7': 'rock-style step back to home', '2': 'pre-dominant, leads to V' }
    : { '1': 'home (tonic)', '2': 'pre-dominant, leads to V', '3': 'soft substitute for I', '4': 'subdominant, moves away from home', '5': 'tension, wants to go home (dominant)', '6': 'relative minor', '7': 'strong pull to I' };
  if (d === 'b7') return 'borrowed bVII: classic rock move';
  if (d === 'b6') return 'borrowed bVI: dark, epic lift';
  if (d === 'b3') return 'borrowed bIII: heavy, bluesy';
  if (d === 'b2') return 'Neapolitan / Phrygian bII: very dark, metal favorite';
  return map[d] ?? 'outside the key: color or a key change';
}

/** A few musical ideas for a chord: extensions and substitutions */
export function ideas(c: Chord, k: Key | null): string[] {
  if (c.shape === 'note') return [];
  const n = (pc: number) => pcName(pc, k);
  const r = c.root;
  const out: string[] = [];
  const minor = /^m(?!aj)/.test(c.shape);
  if (c.shape === '5') out.push(`Make it major (${n(r)}) or minor (${n(r)}m) by adding the 3rd: ${n(r + 4)} or ${n(r + 3)}`);
  if (c.shape === '' ) out.push(`Extensions: ${n(r)}add9, ${n(r)}maj7, ${n(r)}6, or ${n(r)}sus4 → ${n(r)} for a little tension`);
  if (minor && c.shape === 'm') out.push(`Extensions: ${n(r)}m7, ${n(r)}madd9, ${n(r)}m9`);
  if (k) {
    const d = degree(r, k);
    if (!k.minor && d === '1') out.push(`Swap in the relative minor ${n(r + 9)}m (vi) for a sadder repeat`);
    if (k.minor && d === '1') out.push(`Swap in the relative major ${n(r + 3)} (III), or go Dorian with ${n(r + 5)} major (IV)`);
    if (d === '5') out.push(`Make it a ${n(r)}7 for more pull home, or use the tritone sub ${n(r + 6)}7`);
    if (d === '4' && !k.minor) out.push(`Borrow the minor iv (${n(r)}m) for a bittersweet turn back to I`);
    if (d === '4' && k.minor) out.push(`Try ${n(r)} major (Dorian IV) for a brighter lift`);
    if (d === '6' && !k.minor) out.push(`Try the borrowed bVI (${n(r - 1)}) instead for a darker, bigger sound`);
    if (k.minor && d === '5' && /^m/.test(c.shape)) out.push(`Make it major (${n(r)}) for the classic harmonic-minor pull home`);
    out.push(`Lead in with its own V: ${n(r + 7)}7 → ${c.name}`);
  }
  return out.slice(0, 4);
}

// ---------- reading the song ----------
/** All pitched notes of a bar across tracks, with their start time (in quarters) and length */
export function barNotes(song: SongSnap, bi: number) {
  const out: { p: number; at: number; len: number; track: number }[] = [];
  song.tracks.forEach((t, ti) => {
    if (t.kind === 'drums') return;
    let at = 0;
    for (const b of t.bars[bi] ?? []) {
      const len = beatLength(b);
      if (!b.rest) for (const n of b.notes) { if (n.dead) continue; const p = notePitch(t, n.s, n.f); if (p !== null) out.push({ p, at, len, track: ti }); }
      at += len;
    }
  });
  return out;
}

export function songHistogram(song: SongSnap) {
  const h = new Array(12).fill(0);
  song.master.forEach((_, bi) => { for (const n of barNotes(song, bi)) h[((n.p % 12) + 12) % 12] += n.len; });
  return h;
}

/**
 * The chord of a bar: name what rings together at each moment (all tracks), and take the chord that sounds
 * longest. A bar of single-note lines (a riff, octaves between guitar and bass) gets no chord name.
 */
export function barChord(song: SongSnap, bi: number, k?: Key | null) {
  const ns = barNotes(song, bi);
  if (!ns.length) return null;
  const times = [...new Set(ns.flatMap((n) => [n.at, n.at + n.len]))].sort((a, b) => a - b);
  const score = new Map<string, { c: Chord; w: number }>();
  for (let i = 0; i < times.length - 1; i++) {
    const t0 = times[i], t1 = times[i + 1];
    const ring = ns.filter((n) => n.at <= t0 + 1e-6 && n.at + n.len >= t1 - 1e-6);
    if (new Set(ring.map((n) => ((n.p % 12) + 12) % 12)).size < 2) continue;
    const c = nameChord(ring.map((n) => ({ p: n.p, w: n.len })), k);
    if (!c) continue;
    const cur = score.get(c.name);
    score.set(c.name, { c, w: (cur?.w ?? 0) + (t1 - t0) });
  }
  let best: { c: Chord; w: number } | null = null;
  for (const v of score.values()) if (!best || v.w > best.w) best = v;
  return best?.c ?? null;
}

/** The chord sounding at a moment of a bar (every track's notes that are ringing then) */
export function chordAt(song: SongSnap, bi: number, at: number, k?: Key | null) {
  const ns = barNotes(song, bi).filter((n) => n.at <= at + 1e-6 && n.at + n.len > at + 1e-6);
  return { chord: nameChord(ns.map((n) => ({ p: n.p, w: n.len })), k), pitches: ns.map((n) => n.p) };
}
