import { describe, it, expect } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import { trackEvents } from '../src/hq/events';
import { techniqueCurve } from '../src/hq/schedule';
import { scoreToSnap } from '../src/importers';
import { songToTex } from '../src/tex';
import { exampleSong, blankSong } from '../src/seed';

function load(song = exampleSong()) {
  const settings = new alphaTab.Settings();
  const score = alphaTab.importer.ScoreLoader.loadAlphaTex(songToTex(song), settings);
  return { score, settings, song };
}

describe('hq events from the example song', () => {
  it('reads every track with timing, strings and techniques', () => {
    const { score, settings, song } = load();
    expect(score.tracks.length).toBe(song.tracks.length);
    song.tracks.forEach((t, ti) => {
      if (t.kind === 'drums') return;
      const { events, seconds } = trackEvents(score, settings, ti);
      expect(events.length).toBeGreaterThan(0);
      expect(seconds).toBeGreaterThan(1);
      let last = -1;
      for (const e of events) {
        expect(e.t).toBeGreaterThanOrEqual(last); last = e.t;
        expect(e.string).toBeGreaterThanOrEqual(1);
        expect(e.string).toBeLessThanOrEqual(t.tuning.length);
        expect(e.dur).toBeGreaterThan(0);
        expect(Number.isFinite(e.pitch)).toBe(true);
      }
    });
  });
  it('the pitch of an event is tuning + fret on its string', () => {
    const { score, settings, song } = load();
    const ti = song.tracks.findIndex((t) => t.kind === 'guitar');
    const { events } = trackEvents(score, settings, ti);
    const tr = song.tracks[ti];
    const plain = events.filter((e) => !e.harm && !e.dead);
    expect(plain.length).toBeGreaterThan(0);
    for (const e of plain.slice(0, 40)) expect(e.pitch).toBe(tr.tuning[e.string - 1] + tr.capo + e.fret);
  });
  it('palm mutes carry through', () => {
    const { score, settings, song } = load();
    const any = song.tracks.some((t, ti) => t.kind === 'guitar' && trackEvents(score, settings, ti).events.some((e) => e.pm));
    expect(any).toBe(true);
  });
});

describe('hq events: playback order and tempo', () => {
  const song = () => {
    const s = blankSong('t');
    s.tempo = 120;
    s.master = [{ num: 4, den: 4, ro: true }, { num: 4, den: 4, rc: 2 }];
    const n = (f: number, o: any = {}) => ({ d: 4, notes: [{ s: 6, f, ...o }] });
    s.tracks[0].bars = [[n(0), n(0), n(0), n(0, { pm: true })], [n(3), n(3), n(3), n(3)]];
    return s;
  };
  it('plays repeats out and lines up with the tempo', () => {
    const { score, settings } = load(song());
    const { events, seconds } = trackEvents(score, settings, 0);
    expect(events.length).toBe(16); // 2 bars x 4 notes, played twice
    expect(events[0].t).toBeCloseTo(0, 3);
    expect(events[1].t).toBeCloseTo(0.5, 2); // quarter at 120 bpm
    expect(events[8].t).toBeCloseTo(4, 2); // second pass starts after 2 bars of 2 s
    expect(seconds).toBeGreaterThan(7.9);
    expect(events[3].pm).toBe(true);
    expect(events[4].pitch - events[0].pitch).toBe(3);
  });
  it('merges ties and expands tremolo picking', () => {
    const s = song();
    s.master = [{ num: 4, den: 4 }, { num: 4, den: 4 }];
    s.tracks[0].bars = [[{ d: 2, notes: [{ s: 6, f: 0 }] }, { d: 2, notes: [{ s: 6, f: 0, tie: true }] }], [{ d: 1, trem: 16, notes: [{ s: 6, f: 3 }] }]];
    const { score, settings } = load(s);
    const { events } = trackEvents(score, settings, 0);
    expect(events[0].dur).toBeCloseTo(2, 1);
    const trem = events.filter((e) => e.fret === 3);
    expect(trem.length).toBeGreaterThan(8);
  });
});

describe('pinch harmonic bends', () => {
  it('round-trips an imported curve with unequal offsets, fractional timing and its written pitch', () => {
    const settings = new alphaTab.Settings();
    const source = alphaTab.importer.ScoreLoader.loadAlphaTex('8.4 { ph 5 be (0 0 13.5 6 49.2 6 60 0) }.4 r.2 r.4', settings);
    const { song } = scoreToSnap(source, 'Imported');
    const written = song.tracks[0].bars[0][0].notes[0];
    expect(written.bendPoints).toEqual([[0, 0], [13.5, 6], [49.2, 6], [60, 0]]);
    expect(written.hv).toBe(5);
    const { score } = load(song);
    const [ev] = trackEvents(score, settings, 0).events;
    expect(ev.bend).toEqual([[0, 0], [13.5 / 60, 3], [49.2 / 60, 3], [1, 0]]);
    expect(ev.partial).toBe(4);
    expect(ev.pitch).toBe(song.tracks[0].tuning[3] + 8);
  });

  it('keeps an explicit rise while giving ordinary legacy pinch bends a late rise', () => {
    const song = blankSong('pinches');
    song.tracks[0].bars = [[
      { d: 4, notes: [{ s: 4, f: 8, harm: 'pinch', bend: 'full', bendPoints: [[0, 0], [21, 0], [60, 4]] }] },
      { d: 4, notes: [{ s: 4, f: 8, harm: 'pinch', bend: 'full' }] },
      { d: 4, notes: [{ s: 4, f: 8, harm: 'pinch' }] },
      { d: 4, notes: [{ s: 4, f: 8, bend: 'half' }] },
    ]];
    const { score, settings } = load(song);
    const [exact, legacy, unbent, plain] = trackEvents(score, settings, 0).events;
    expect(exact.bend).toEqual([[0, 0], [0.35, 0], [1, 2]]);
    expect(legacy.bend).toEqual([[0, 0], [0.75, 0], [1, 2]]);
    expect([exact.partial, legacy.partial, unbent.partial, plain.partial]).toEqual([5, 5, 4, undefined]);
    expect(plain.bend).toEqual([[0, 0], [1, 1]]);
  });

  it('places a legacy bend-release on the tied beat across a tempo change', () => {
    const song = blankSong('tied release');
    song.tempo = 120;
    song.master = [{ num: 1, den: 4 }, { num: 1, den: 4, tempo: 60 }];
    song.tracks[0].bars = [
      [{ d: 4, notes: [{ s: 4, f: 8, harm: 'pinch' }] }],
      [{ d: 4, notes: [{ s: 4, f: 8, tie: true, bend: 'fullRelease' }] }],
    ];
    const { score, settings } = load(song);
    const { events } = trackEvents(score, settings, 0);
    expect(events).toHaveLength(1);
    const [ev] = events;
    expect(ev.partial).toBe(6);
    expect(ev.dur).toBeCloseTo(1.5);
    const pitch = techniqueCurve(ev);
    expect(pitch(0.5)).toBeCloseTo(0);
    expect(pitch(1)).toBeCloseTo(2);
    expect(pitch(1.5)).toBeCloseTo(0);
  });

  it('sustains the written pitch over a tie with a bend only on the first beat', () => {
    const song = blankSong('held bend');
    song.tracks[0].bars = [[
      { d: 2, notes: [{ s: 4, f: 8, harm: 'pinch', bend: 'half' }] },
      { d: 2, notes: [{ s: 4, f: 8, tie: true }] },
    ]];
    const { score, settings } = load(song);
    const { events } = trackEvents(score, settings, 0);
    expect(events).toHaveLength(1);
    expect(events[0].bend).toEqual([[0, 0], [0.375, 0], [0.5, 1], [1, 1]]);
  });

  it('adds a post-repeat tied bend only on the pass that reaches it', () => {
    const song = blankSong('repeat into bend');
    song.tempo = 120;
    song.master = [{ num: 1, den: 4, ro: true, rc: 2 }, { num: 1, den: 4 }];
    song.tracks[0].bars = [
      [{ d: 4, notes: [{ s: 4, f: 8, harm: 'pinch' }] }],
      [{ d: 4, notes: [{ s: 4, f: 8, tie: true, bend: 'fullRelease' }] }],
    ];
    const { score, settings } = load(song);
    const { events } = trackEvents(score, settings, 0);
    expect(events.map(({ t, dur, partial }) => [t, dur, partial])).toEqual([[0, 0.5, 4], [0.5, 1, 6]]);
  });
});
