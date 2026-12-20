import { describe, it, expect } from 'vitest';
import { nameChord, detectKey, degree, roman, notePitch, barChord, Key } from '../src/theory';
import { blankSong } from '../src/seed';

const n = (...ps: number[]) => ps.map((p) => ({ p }));
const E = 40, A = 45, D = 50, G = 55, B = 59, C = 48;
const name = (...ps: number[]) => nameChord(n(...ps))?.name;

describe('chord names', () => {
  it('names triads, power chords and sevenths', () => {
    expect(name(E, E + 7, E + 12)).toBe('E5');
    expect(name(E, B - 12 + 12, E + 12, G, B, E + 24)).toBe('Em');
    expect(name(C, C + 4, C + 7)).toBe('C');
    expect(name(A, A + 3, A + 7)).toBe('Am');
    expect(name(G, G + 4, G + 7, G + 10)).toBe('G7');
    expect(name(C, C + 4, C + 7, C + 11)).toBe('Cmaj7');
    expect(name(A, A + 3, A + 7, A + 10)).toBe('Am7');
    expect(name(D, D + 2, D + 7)).toBe('Dsus2');
  });
  it('shows a slash chord when the bass is not the root', () => {
    expect(name(G - 12, C, C + 4, C + 7)).toBe('C/G');
  });
  it('two notes are only named when they are a power chord', () => {
    expect(name(D, B)).toBeUndefined(); // a sixth: just an interval
    expect(name(A, A + 7)).toBe('A5');
    expect(name(A + 7, A + 12)).toBe('A5/E');
  });
  it('a single note or an octave is just the note', () => {
    expect(name(E)).toBe('E');
    expect(name(E, E + 12)).toBe('E');
    expect(nameChord([])).toBeNull();
  });
});

describe('key, degrees and roman numerals', () => {
  it('finds E minor from an E minor riff', () => {
    const h = new Array(12).fill(0);
    for (const [pc, w] of [[4, 8], [7, 4], [11, 4], [2, 2], [9, 2], [6, 1], [0, 1]] as const) h[pc] = w;
    expect(detectKey(h)).toEqual({ tonic: 4, minor: true });
  });
  it('finds C major from a C major scale', () => {
    const h = new Array(12).fill(0);
    for (const pc of [0, 2, 4, 5, 7, 9, 11]) h[pc] = 1;
    h[0] = 3; h[7] = 2; h[4] = 2;
    expect(detectKey(h)).toEqual({ tonic: 0, minor: false });
  });
  it('degrees and numerals', () => {
    const em: Key = { tonic: 4, minor: true };
    expect(degree(11, em)).toBe('5');
    expect(degree(2, em)).toBe('7');
    expect(roman(nameChord(n(E, E + 3, E + 7))!, em)).toBe('i');
    expect(roman(nameChord(n(D, D + 4, D + 7))!, em)).toBe('VII');
    const c: Key = { tonic: 0, minor: false };
    expect(roman(nameChord(n(G, G + 4, G + 7, G + 10))!, c)).toBe('V7');
    expect(roman(nameChord(n(46, 50, 53))!, c)).toBe('bVII');
  });
});

describe('reading the tab', () => {
  it('works out pitches from tuning and capo', () => {
    const s = blankSong('x');
    const t = s.tracks[0];
    expect(notePitch({ ...t, tuning: [64, 59, 55, 50, 45, 40], capo: 0 }, 6, 0)).toBe(40);
    expect(notePitch({ ...t, tuning: [64, 59, 55, 50, 45, 40], capo: 2 }, 1, 3)).toBe(69);
  });
  it('names the chord of a bar from its notes', () => {
    const s = blankSong('x');
    s.tracks[0].tuning = [64, 59, 55, 50, 45, 40];
    s.tracks[0].capo = 0;
    s.tracks[0].bars[0] = [{ d: 1, notes: [{ s: 6, f: 0 }, { s: 5, f: 2 }, { s: 4, f: 2 }, { s: 3, f: 0 }, { s: 2, f: 0 }, { s: 1, f: 0 }] }];
    expect(barChord(s, 0)?.name).toBe('Em');
  });
});
