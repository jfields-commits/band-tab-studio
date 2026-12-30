// First Play: the first seconds of every track are rendered before the rest, and the real tone starts without a stand-in sound.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { nextRenderEnd, stageLadder, soundFileNames } from '../src/studio';
import { headEvents } from '../src/hq/takes';
import { SampleBank, renderSampleTake, type Manifest, type SampleEntry, type Dynamic } from '../src/hq/sampler';
import type { NoteEvent } from '../src/hq/schedule';

describe('stages of a render', () => {
  it('renders a stretch from the playhead first, then a longer one, then the whole song', () => {
    expect(stageLadder(0, 180)).toEqual([8, 38, Infinity]);
    expect(stageLadder(60, 180)).toEqual([68, 98, Infinity]);
  });
  it('advances even when the last safe sample falls just before the requested cut', () => {
    const ladder = stageLadder(0, 180);
    expect(nextRenderEnd(ladder, 0, 0, 0)).toBe(8);
    expect(nextRenderEnd(ladder, 7.95, 8, 0)).toBe(38);
    expect(nextRenderEnd(ladder, 37.95, 38, 0)).toBe(Infinity);
    expect(nextRenderEnd(ladder, 7.95, 8, 121)).toBe(Infinity);
  });
  it('does not split a short song', () => {
    expect(stageLadder(0, 12)).toEqual([Infinity]);
    expect(stageLadder(0, 25)).toEqual([8, Infinity]);
    expect(stageLadder(0, 0)).toEqual([Infinity]);
  });
  it('a playhead near the end goes straight to the whole song', () => {
    expect(stageLadder(170, 180)).toEqual([Infinity]);
  });
  it('stages grow and end with the whole song', () => {
    for (const [from, total] of [[0, 60], [0, 300], [90, 200], [250, 260]]) {
      const l = stageLadder(from, total);
      expect(l[l.length - 1]).toBe(Infinity);
      for (let i = 1; i < l.length; i++) expect(l[i]).toBeGreaterThan(l[i - 1]);
    }
  });
});

describe('no stand-in sound', () => {
  it('the oscillator preview is gone from the player and the editor', () => {
    expect(readFileSync('src/guide.ts', 'utf8')).not.toMatch(/PlaybackGuide|createOscillator/);
    const studio = readFileSync('src/studio.ts', 'utf8');
    expect(studio).not.toMatch(/PlaybackGuide|previewWhileLoading|Preview audio/);
    expect(readFileSync('src/editor.ts', 'utf8')).not.toMatch(/previewWhileLoading|Preview audio/);
  });
  it('the cursor only runs when audio does: a failed start stops the transport', () => {
    const studio = readFileSync('src/studio.ts', 'utf8');
    expect(studio).toContain('this.onStartFailed()');
    expect(readFileSync('src/editor.ts', 'utf8')).toContain('this.studio.onStartFailed');
  });
});

describe('sound banks of a General MIDI program', () => {
  it('a bass loads its own bank, a guitar the guitar family, anything else everything', () => {
    expect(soundFileNames(34)).toEqual(['p034']);
    expect(soundFileNames(33)).toEqual(['p033']);
    expect(soundFileNames(27)).toEqual(['p024', 'p026', 'p027', 'p028', 'p029', 'p030']);
    expect(soundFileNames(0)).toBeNull();
    expect(soundFileNames(36)).toBeNull(); // slap bass has no bank of its own here
  });
  it('every file it names is shipped', () => {
    for (const p of [24, 26, 27, 29, 30, 33, 34, 35]) for (const f of soundFileNames(p)!) expect(statSync(`public/sounds/${f}.sf3`).size).toBeGreaterThan(1000);
  });
});

describe('a short render is the start of the whole one (sampled guitars)', () => {
  const SR = 44100, RATE = 48000;
  function bank() {
    const samples: SampleEntry[] = [];
    const data = new Map<string, Float32Array>();
    const add = (art: SampleEntry['articulation'], key: number, dynamic: Dynamic | null, rr: number, amp: number, dur: number, tau: number) => {
      const file = `${art}_${key}_${dynamic ?? 'x'}_rr${rr}.mp3`;
      const x = new Float32Array(Math.round(dur * RATE));
      for (let i = 0; i < x.length; i++) x[i] = amp * Math.sin((2 * Math.PI * 110 * 2 ** ((key - 45) / 12) * i) / RATE + rr) * Math.exp(-i / RATE / tau) * Math.min(1, i / 48);
      data.set(file, x);
      samples.push({ note: String(key), keycenter: key, tune: 0, articulation: art, dynamic, rr, file, dur, peak: amp, rms: amp * 0.7 });
    };
    for (const k of [36, 39, 42, 45, 48, 51, 54, 57, 60, 63, 66]) {
      for (const d of ['p', 'mf', 'f'] as Dynamic[]) for (const rr of [1, 2]) add('sustain', k, d, rr, { p: 0.1, mf: 0.3, f: 0.6 }[d], 3, 1.5);
      for (const rr of [1, 2]) { add('stac', k, null, rr, 0.5, 0.6, 0.4); add('release', k, null, rr, 0.1, 0.3, 0.08); }
    }
    const manifest: Manifest = { set: 'guitar-dist', kind: 'guitar', sampleRate: RATE, keyStep: 3, mfRms: 0.21, source: 'test', samples };
    return new SampleBank(manifest, data);
  }
  // 16 s of a riff: single notes, power chords, palm mutes, a hammer-on and long ringing notes on the same string
  const events: NoteEvent[] = [];
  let chord = 0;
  for (let i = 0; i < 64; i++) {
    const t = i * 0.25, string = 6 - (i % 3);
    events.push({ t, dur: i % 5 === 0 ? 0.7 : 0.2, pitch: 38 + (i % 7) * 2, string, fret: 0, vel: 0.6 + 0.3 * ((i * 7) % 5) / 5, chord: chord++, pm: i % 3 === 0 || undefined, legato: i % 11 === 10 || undefined });
    if (i % 4 === 2) events.push({ ...events[events.length - 1], pitch: events[events.length - 1].pitch + 7, string: string - 1 });
  }
  const opts = { sr: SR, seed: 5, tuning: [64, 59, 55, 50, 45, 38], loose: { base: 0.012, spread: 0.008 }, takeIndex: 1, pm: 'punch' as const };

  it('is exactly the whole render up to validEnd, for a double-tracked take too', () => {
    const full = renderSampleTake(events, bank(), { ...opts, length: SR * 20 });
    for (const end of [3, 8.1]) {
      const { used, validEnd } = headEvents(events, end);
      expect(used.length).toBeLessThan(events.length);
      expect(validEnd).toBeGreaterThan(end - 0.5);
      const head = renderSampleTake(used, bank(), { ...opts, length: SR * 12 });
      const n = Math.floor(validEnd * SR);
      let diff = 0;
      for (let i = 0; i < n; i++) diff = Math.max(diff, Math.abs(head[i] - full[i]));
      expect(diff).toBe(0);
      let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(full[i]));
      expect(peak).toBeGreaterThan(0.01); // it is not just two silences
    }
  });
  it('a window of the song (a seek) sounds like the whole render from just before it to validEnd', () => {
    const full = renderSampleTake(events, bank(), { ...opts, length: SR * 20 });
    const from = 9, skipBefore = from - 6;
    const { used, validEnd } = headEvents(events, 12);
    expect(used.length).toBeLessThan(events.length);
    const win = renderSampleTake(used, bank(), { ...opts, length: SR * 14, skipBefore });
    let diff = 0, peak = 0;
    for (let i = Math.floor((from - 1) * SR); i < Math.floor(validEnd * SR); i++) { diff = Math.max(diff, Math.abs(win[i] - full[i])); peak = Math.max(peak, Math.abs(full[i])); }
    expect(diff).toBe(0);
    expect(peak).toBeGreaterThan(0.01);
    // and nothing is made for the notes before the window
    let early = 0; for (let i = 0; i < Math.floor((skipBefore - 0.5) * SR); i++) early = Math.max(early, Math.abs(win[i]));
    expect(early).toBe(0);
  });
  it('leaves everything in when the stretch reaches the end of the song', () => {
    const r = headEvents(events, Infinity);
    expect(r.used).toBe(events);
    expect(r.validEnd).toBe(Infinity);
    expect(headEvents(events, 1000).validEnd).toBe(Infinity);
  });
  it('a long rest at the start gives an empty stretch that stays valid until the first note', () => {
    const late = events.map((e) => ({ ...e, t: e.t + 20 }));
    const r = headEvents(late, 8);
    expect(r.used).toHaveLength(0);
    expect(r.validEnd).toBeCloseTo(19.9, 5);
  });
});

describe('drum kit one-shots shipped as files', () => {
  const dir = 'public/kits/shots/gu-std-0';
  const index = JSON.parse(readFileSync(`${dir}/index.json`, 'utf8')) as { sampleRate: number; pieces: { key: number; layers: { vel: number; length: number; stored: number }[] }[] };
  it('has every piece the drum engine plays, at four strengths', () => {
    expect(index.sampleRate).toBe(44100);
    expect(index.pieces.map((p) => p.key).sort((a, b) => a - b)).toEqual([36, 38, 42, 43, 44, 46, 47, 48, 49, 51, 53]);
    for (const p of index.pieces) expect(p.layers.map((l) => l.vel)).toEqual([47, 79, 111, 127]);
  });
  it('each file holds exactly the frames its index says', () => {
    for (const p of index.pieces) {
      const frames = p.layers.reduce((n, l) => n + l.stored, 0);
      expect(statSync(`${dir}/${p.key}.bin`).size, String(p.key)).toBe(frames * 2 * 2);
      for (const l of p.layers) expect(l.stored).toBeLessThanOrEqual(l.length);
    }
    expect(readdirSync(dir).filter((f) => f.endsWith('.bin'))).toHaveLength(index.pieces.length);
  });
});

describe('seek, loop, rate and pause keep the position and never wait for the whole song', () => {
  const studio = readFileSync('src/studio.ts', 'utf8');
  it('a seek past the rendered audio asks for a window of its own, at the seek position', () => {
    expect(studio).toMatch(/private requestChunk\(t: number, margin: number\)/);
    expect(studio).toMatch(/wantCoverage\(t: number\) \{[^}]*requestChunk\(t, 0\.6\)/s);
    expect(studio).toMatch(/seekTo\(ms: number\)[\s\S]*?else this\.stall\(at\)/);
  });
  it('every voice must hold the second asked for: where its audio starts counts too', () => {
    expect(studio).toMatch(/v\.validStart > t \|\| v\.validEnd <= t \+ margin/);
  });
  it('the playhead position is kept in one place, so a resume starts exactly where the seek went', () => {
    expect(studio).toMatch(/const t = this\.pendingPos;/);
    expect(studio).toMatch(/this\.pendingPos = at;\s*\n\s*for \(const el of this\.elements\(\)\) \{ el\.pause\(\); el\.currentTime = at; \}/);
    // a render that was running when the seek came must not put the playhead back
    expect(studio).toMatch(/const pos = this\.clock \? this\.clockPos\(\) : this\.playing \? this\.pendingPos : undefined;/);
  });
  it('slowed-down playback asks for the whole song at once, not stretch by stretch', () => {
    expect(studio).toMatch(/this\.wantAll = true;/);
    expect(studio).toMatch(/const end = this\.wantAll \? Infinity/);
  });
  it('a stretch that arrives late never shrinks what a window already gave', () => {
    expect(studio).toMatch(/if \(r\.validEnd !== Infinity && v\.validEnd > r\.validEnd\) return;/);
  });
  it('playing towards the end of a window has the next one rendered ahead', () => {
    expect(studio).toMatch(/this\.coveredEnd\(\) - now < 5\) this\.requestChunk\(now, 5\)/);
  });
  it('a window is never stored as the whole song in the cache', () => {
    expect(studio).toMatch(/out\.validEnd === Infinity && !windowed\) void putCached/);
    expect(studio).toMatch(/!out\.value\.start\) void putCached/);
  });
});
