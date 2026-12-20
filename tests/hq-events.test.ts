import { describe, it, expect } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import { trackEvents } from '../src/hq/events';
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
