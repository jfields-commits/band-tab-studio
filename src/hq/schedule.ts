// Note events and their timing for the HQ renderer: what is played (NoteEvent), how the pitch moves because of the tab
// (bends, vibrato, slides) and when every note really starts and stops in one "take" (loose timing, strums, chokes per string).
// Pure TypeScript (no browser APIs), so it runs in a Worker and in Node tests.

export interface NoteEvent {
  /** start time, seconds from the top of the song (repeats played out) */
  t: number;
  /** sounding length in seconds (ties merged) */
  dur: number;
  /** sounding MIDI pitch (tuning + capo + fret, harmonics included) */
  pitch: number;
  /** 1 = highest string */
  string: number;
  fret: number;
  /** 0..1 */
  vel: number;
  pm?: boolean;
  /** Playback only: a picked note or muted chord that leads directly into the next pick. */
  connectedPick?: boolean;
  /** Performance metadata computed from the score, before splitting playback into windows. */
  onBeat?: boolean;
  pickIndex?: number;
  pickUp?: boolean;
  restAfter?: number;
  dead?: boolean;
  ghost?: boolean;
  acc?: boolean;
  letRing?: boolean;
  stacc?: boolean;
  /** hammer-on, pull-off or legato slide arrival: no pick */
  legato?: boolean;
  /** A fretting-hand transition, distinct from an unpicked slide. */
  finger?: 'hammer-on' | 'pull-off';
  slideIn?: 'below' | 'above';
  /** 'shift' and 'legato' glide to the next note (slideTo semitones away); 'down' / 'up' fall off the end */
  slideOut?: 'down' | 'up' | 'shift' | 'legato';
  slideTo?: number;
  /** bend curve: [fraction of the note 0..1, semitones] */
  bend?: [number, number][];
  /** 1 = slight, 2 = wide */
  vib?: 0 | 1 | 2;
  harm?: 'natural' | 'artificial' | 'pinch' | 'tap';
  /** artificial, pinch and tapped harmonics: which partial of the fretted note rings (2 = an octave up). `pitch` is then the fretted note */
  partial?: number;
  /** events with the same chord id were struck together */
  chord: number;
  up?: boolean;
}

export interface TakeOpts {
  sr: number;
  seed: number;
  /** MIDI pitch of each string, high to low (its length also tells wound from plain strings) */
  tuning: number[];
  kind: 'guitar' | 'bass';
  /** how late and how loose this take plays, in seconds: chord onsets move by base +- spread */
  loose?: { base: number; spread: number };
  /** output length in samples */
  length: number;
}

// ---------- small helpers ----------
export function rng(seed: number) {
  let a = (seed ^ 0x9e3779b9) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** repeatable 0..1 random from (seed, index, salt) */
const hashRand = (seed: number, i: number, salt: number) => {
  let x = (Math.imul(i + 1, 374761393) + Math.imul(seed + 1, 668265263) + Math.imul(salt + 1, 2246822519)) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
export const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const smooth = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };

/** how the pitch moves during a note because of the tab (bends, vibrato, slides), in semitones; no randomness */
export function techniqueCurve(ev: NoteEvent): (t: number) => number {
  const dur = Math.max(0.02, ev.dur);
  const bend = ev.bend && ev.bend.length ? ev.bend : null;
  const vibDepth = ev.vib === 2 ? 0.45 : ev.vib === 1 ? 0.2 : 0;
  const slideInFrom = ev.slideIn === 'below' ? -3 : ev.slideIn === 'above' ? 3 : 0;
  const so = ev.slideOut;
  const glide = so ? Math.max(0.04, Math.min(0.2, dur * 0.35)) : 0;
  const slideOutTo = so === 'down' ? -6 : so === 'up' ? 6 : (ev.slideTo ?? 0);
  return (t: number) => {
    let s = 0;
    if (bend) {
      const f = t / dur;
      if (f <= bend[0][0]) s += bend[0][1];
      else if (f >= bend[bend.length - 1][0]) s += bend[bend.length - 1][1];
      else for (let k = 1; k < bend.length; k++) if (f <= bend[k][0]) {
        const [f0, v0] = bend[k - 1], [f1, v1] = bend[k];
        s += f1 > f0 ? v0 + ((v1 - v0) * (f - f0)) / (f1 - f0) : v1;
        break;
      }
    }
    if (vibDepth) {
      const ramp = smooth((t - 0.12) / 0.25);
      s += vibDepth * ramp * Math.sin(2 * Math.PI * (ev.vib === 2 ? 5.2 : 5.8) * t);
    }
    if (slideInFrom) s += slideInFrom * (1 - smooth(t / 0.07));
    if (so) s += slideOutTo * smooth((t - (dur - glide)) / glide);
    return s;
  };
}

// ---------- scheduling: loose timing, strums, when each string is stopped ----------
export interface Scheduled { ev: NoteEvent; index: number; start: number; stop: number; damp: number }

/**
 * Decide when every note of one take really starts and stops. Chord onsets are moved together by this take's
 * looseness, then spread low to high (or high to low on an upstroke) by a few ms like a strum; a note ends when
 * its written length is over or the next note on the same string starts, whichever is first (let-ring notes
 * only stop for the next note).
 */
export function scheduleTake(events: NoteEvent[], o: Pick<TakeOpts, 'seed' | 'loose' | 'tuning'>): Scheduled[] {
  const loose = o.loose ?? { base: 0, spread: 0.001 };
  const byChord = new Map<number, number[]>();
  events.forEach((e, i) => { const a = byChord.get(e.chord); if (a) a.push(i); else byChord.set(e.chord, [i]); });
  const start = new Float64Array(events.length);
  for (const [cid, idx] of byChord) {
    const shift = loose.base + (hashRand(o.seed, cid, 11) * 2 - 1) * loose.spread;
    const members = idx.map((i) => events[i]);
    const n = idx.length;
    // power chords (root, fifth, octave) are struck a little tighter than full chords
    const lowest = Math.min(...members.map((e) => e.pitch));
    const power = n <= 3 && members.every((e) => [0, 7, 12, 19, 24].includes(Math.round(e.pitch - lowest)));
    const total = n < 2 ? 0 : power ? 0.002 + 0.002 * hashRand(o.seed, cid, 12) : n >= 3 ? 0.003 + 0.005 * hashRand(o.seed, cid, 12) : 0.0015 + 0.002 * hashRand(o.seed, cid, 12);
    const upstroke = members.some((e) => e.up) && !members.some((e) => e.up === false);
    // order by string: low string (high number) first on a downstroke
    const order = [...idx].sort((a, b) => (upstroke ? events[a].string - events[b].string : events[b].string - events[a].string));
    order.forEach((i, k) => { start[i] = Math.max(0, events[i].t + shift + (n > 1 ? (k / (n - 1)) * total : 0)); });
  }
  // stop times per string
  const perString = new Map<number, number[]>();
  events.forEach((e, i) => { const a = perString.get(e.string); if (a) a.push(i); else perString.set(e.string, [i]); });
  const out: Scheduled[] = new Array(events.length);
  for (const idx of perString.values()) {
    idx.sort((a, b) => start[a] - start[b]);
    for (let k = 0; k < idx.length; k++) {
      const i = idx[k], e = events[i];
      const end = start[i] + (e.stacc ? Math.min(e.dur, 0.09) : e.dur);
      const nextStart = k + 1 < idx.length ? start[idx[k + 1]] : Infinity;
      const natural = e.letRing ? Infinity : end;
      const stop = Math.min(natural, nextStart);
      // a quick damp (15-30 ms), longer when a note rings out over the next one
      const damp = 0.015 + 0.015 * hashRand(o.seed, i, 13);
      out[i] = { ev: e, index: i, start: start[i], stop: Math.max(stop, start[i] + 0.012), damp };
    }
  }
  return out;
}

/** Level of the DI: root-mean-square of a loud reference riff, matched to the soundfont DI that the NAM gain staging was set against */
export const DI_RMS_REF = 0.085;

interface MuteOnset {
  t: number;
  pm: boolean;
  n: number;
  dur: number;
  connectedPick?: boolean;
  shortStop?: boolean;
  fret?: number;
}

/** One gate per stroke, including any explicit short stop in the chord. */
export function pmOnsets(events: NoteEvent[]): MuteOnset[] {
  const groups = new Map<number, MuteOnset>();
  for (const e of events) {
    let g = groups.get(e.chord);
    if (!g) {
      g = { t: e.t, pm: !!e.pm, n: 1, dur: e.dur };
      groups.set(e.chord, g);
    } else {
      g.t = Math.min(g.t, e.t);
      g.pm = g.pm && !!e.pm;
      g.n++;
      g.dur = Math.max(g.dur, e.dur);
    }
    if (e.connectedPick) {
      g.connectedPick = true;
      if (e.pm) g.fret = Math.min(g.fret ?? e.fret, e.fret);
    }
    if (e.dead || e.stacc) g.shortStop = true;
  }
  return [...groups.values()].sort((a, b) => a.t - b.t);
}

const canConnect = (note: NoteEvent) => !note.dead && !note.stacc && !note.letRing && !note.legato && !note.acc && !note.ghost;

const meetsNextPick = (note: NoteEvent, nextTime: number) => {
  const gap = nextTime - note.t;
  return gap <= 0.320001 && Math.abs(gap - note.dur) <= 0.003;
};

function connectsMutedChord(ordered: NoteEvent[], start: number, nextStart: number) {
  const first = ordered[start], next = ordered[nextStart];
  if (nextStart - start < 2 || !next || ordered[nextStart + 1]?.t !== next.t) return false;
  for (let i = start; i < nextStart; i++) {
    const note = ordered[i];
    if (note.chord !== first.chord || !note.pm || !canConnect(note) || !meetsNextPick(note, next.t)) return false;
  }
  for (let i = nextStart; ordered[i]?.t === next.t; i++) {
    const note = ordered[i];
    if (note.chord !== next.chord || !note.pm || !canConnect(note)) return false;
  }
  return true;
}

/** Keep the body of successive picked notes. Compare score times, before
 * humanization, so the two takes agree about rests and articulations. */
export function connectPicks(events: NoteEvent[]): NoteEvent[] {
  const ordered = [...events].sort((a, b) => a.t - b.t);
  const counts = new Map<string, number>();
  let lastTime = -Infinity, lastEnd = -Infinity, pickUp = false;
  let nextIndex = 0, chordConnects = false;
  return ordered.map((note, i) => {
    // One motion across the strings. Restart on a downstroke after a rest,
    // and respect explicit pick directions in the score.
    if (note.t !== lastTime) {
      pickUp = note.up ?? (!note.legato && note.t - lastEnd < 0.012 && note.t - lastTime < 0.32 && !pickUp);
      lastTime = note.t;
      lastEnd = note.t + note.dur;
      nextIndex = i + 1;
      while (ordered[nextIndex]?.t === note.t) nextIndex++;
      chordConnects = connectsMutedChord(ordered, i, nextIndex);
    }
    lastEnd = Math.max(lastEnd, note.t + note.dur);
    const e = { ...note };
    if (!e.legato && !e.dead && !e.stacc) {
      const id = e.string + '/' + e.pitch + '/' + !!e.pm;
      e.pickIndex = counts.get(id) ?? 0;
      counts.set(id, e.pickIndex + 1);
      e.pickUp = e.up ?? pickUp;
      if (e.pm) e.restAfter = Math.max(0, (ordered[nextIndex]?.t ?? Infinity) - e.t - e.dur);
    }
    if (chordConnects) return { ...e, connectedPick: true };
    const next = ordered[i + 1];
    if (!next || !canConnect(e) ||
        ordered[i - 1]?.chord === e.chord || next.chord === e.chord ||
        ordered[i - 1]?.t === e.t || next.t === e.t) return e;
    if (!meetsNextPick(e, next.t)) return e;
    return { ...e, connectedPick: true };
  });
}
