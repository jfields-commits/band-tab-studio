// Live playback of electric guitars: recorded DI samples through the heavy amp chain (playchain.ts, studio.ts).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { AMPS, GENRES, playSourceFor, preGainDb, sampledOrFallback, RENDER_CACHE_VERSION } from '../src/studio';
import { schedulePlayPm, PLAY_PM, PLAY_PM_CLEAN, dbToLin, isSampledAmp, softClipCurve, type PlayPmEvent } from '../src/playchain';
import { renderPlayTakes, PLAY_LOOSE, SAMPLE_DECODE_RATE, type PlayTakesDeps } from '../src/hq/takes';
import { SampleBank, renderSampleTake, PM_PUNCH, type Manifest, type SampleEntry, type Dynamic, type PlayedNote } from '../src/hq/sampler';
import { connectPicks, pmOnsets, type NoteEvent } from '../src/hq/schedule';

const HEAVY = ['highgain', 'tightRhythm', 'scoopedRhythm'] as const;
const CRUNCHY = ['crunch', 'midLead'] as const;

describe('heavy presets: gain staging', () => {
  it('every distorted preset has a voicing for the recorded DI with finite, sane numbers', () => {
    for (const id of [...HEAVY, ...CRUNCHY] as const) {
      const p = AMPS[id].play!;
      expect(p, id).toBeTruthy();
      expect(p.inHp).toBeGreaterThanOrEqual(70);
      expect(p.inHp).toBeLessThanOrEqual(130);
      expect(Math.abs(p.makeupDb)).toBeLessThan(10);
      expect(Math.abs(p.trimDb)).toBeLessThan(10);
      // tight lows after the cab without losing Drop D's low D (73 Hz): one high-pass of 65-100 Hz (80 at most on the
      // 5153 presets), and a low-pass of 8.5-11.5 kHz so the pick attack stays; no harsh 3-5 kHz peak
      const hps = p.post.filter(([t]) => t === 'highpass');
      expect(hps, id).toHaveLength(1);
      expect(hps[0][1]).toBeGreaterThanOrEqual(65); expect(hps[0][1]).toBeLessThanOrEqual((HEAVY as readonly string[]).includes(id) ? 80 : 100);
      const lp = p.post.find(([t]) => t === 'lowpass')!;
      expect(lp[1]).toBeGreaterThanOrEqual(8500); expect(lp[1]).toBeLessThanOrEqual(11500);
      for (const [t, f, g] of p.post) if (t === 'peaking' && f >= 3000 && f <= 5000 && id !== 'crunch' && id !== 'midLead') expect(g, `${id} ${f} Hz`).toBeLessThanOrEqual(0);
      expect(p.ts).toBeTruthy();
    }
  });
  it('the high-gain presets get a Tube-Screamer-style pedal: bass cut, 700-900 Hz hump, a real clipper, hot into the amp', () => {
    for (const id of HEAVY) {
      const ts = AMPS[id].play!.ts!;
      expect(ts.hp).toBeGreaterThanOrEqual(100);
      expect(ts.low[1]).toBeLessThan(0);
      expect(ts.hump[0]).toBeGreaterThanOrEqual(650); expect(ts.hump[0]).toBeLessThanOrEqual(900);
      expect(ts.hump[1]).toBeGreaterThanOrEqual(5);
      expect(ts.driveDb).toBeGreaterThan(0);
      expect(ts.outDb).toBeGreaterThan(0); // high level: the amp's input is driven harder than before
    }
  });
  it('the crunch presets get more push than before but no clipper (they stay crunchy)', () => {
    for (const id of CRUNCHY) {
      const p = AMPS[id].play!;
      expect(p.trimDb).toBeGreaterThan(0);
      expect(p.ts!.driveDb).toBe(0);
    }
  });
  it('the soft clipper curve is odd, monotonic and normalised', () => {
    const c = softClipCurve(2.2, 1025);
    expect(c[0]).toBeCloseTo(-1, 5); expect(c[1024]).toBeCloseTo(1, 5); expect(c[512]).toBeCloseTo(0, 5);
    for (let i = 1; i < c.length; i++) expect(c[i]).toBeGreaterThanOrEqual(c[i - 1]);
  });
  it('the pre-amp gain adds the calibration trim for recorded DI only', () => {
    const d = AMPS.crunch;
    expect(preGainDb({ amp: 'crunch', gain: 2 }, d, 'gm')).toBe(2 + d.gain);
    expect(preGainDb({ amp: 'crunch', gain: 2 }, d, 'samples')).toBe(2 + d.gain + d.play!.trimDb);
  });
  it('the old GM voicing is untouched (Songsterr-matched voice list and pre voicing stay)', () => {
    expect(AMPS.highgain.voice!.length).toBeGreaterThan(20);
    expect(AMPS.highgain.preVoice).toEqual([['peaking', 720, 4, 0.9]]);
    expect(AMPS.highgain.hp).toBe(110);
  });
  it('genre presets still point at known amps', () => {
    for (const g of GENRES) expect(AMPS[g.guitar.amp]).toBeTruthy();
  });
});

describe('which source plays', () => {
  it('electric guitars play from the recordings, everything else from the soundfont', () => {
    for (const a of ['clean', 'crunch', 'highgain', 'tightRhythm', 'scoopedRhythm', 'midLead'] as const) expect(playSourceFor('guitar', a), a).toBe('samples');
    expect(playSourceFor('guitar', 'acoustic')).toBe('gm');
    expect(playSourceFor('guitar', 'jcclean')).toBe('gm'); // the glassy JC-120 keeps the soundfont
    expect(playSourceFor('bass', 'bassdrive')).toBe('gm');
    expect(playSourceFor('drums', 'clean')).toBe('gm');
    expect(isSampledAmp('acoustic')).toBe(false);
  });
  it('the A/B override forces the soundfont', () => {
    expect(playSourceFor('guitar', 'highgain', 'gm')).toBe('gm');
  });
  it('falls back to the alphaTab soundfont when the samples fail to load', async () => {
    const heard: unknown[] = [];
    const r = await sampledOrFallback(async () => { throw new Error('HTTP 404'); }, async () => 'soundfont', (e) => heard.push(e));
    expect(r).toEqual({ value: 'soundfont', src: 'gm' });
    expect(heard).toHaveLength(1);
    const ok = await sampledOrFallback(async () => 'samples', async () => 'soundfont');
    expect(ok).toEqual({ value: 'samples', src: 'samples' });
  });
});

describe('audio cache key', () => {
  it('refreshes cached takes for the new bend curves and mute timing', () => {
    expect(RENDER_CACHE_VERSION).toBe('v23');
    const src = readFileSync('src/studio.ts', 'utf8');
    expect(src).not.toContain("'v13|'");
    expect(src).toContain("RENDER_CACHE_VERSION + '|'");
    // the sampled and the soundfont render of the same track never share a key
    expect(src).toContain("'|smp'");
  });
});

// ---------- a small synthetic library, as in hq-sampler.test.ts ----------
const SR = 48000;
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
function fakeBank() {
  const samples: SampleEntry[] = [];
  const data = new Map<string, Float32Array>();
  const add = (art: SampleEntry['articulation'], key: number, dynamic: Dynamic | null, rr: number, amp: number, dur: number, tau: number) => {
    const file = `${art}_${key}_${dynamic ?? 'x'}_rr${rr}.mp3`;
    const x = new Float32Array(Math.round(dur * SR));
    for (let i = 0; i < x.length; i++) x[i] = amp * (1 + 0.05 * rr) * Math.sin((2 * Math.PI * hz(key) * i) / SR + rr) * Math.exp(-i / SR / tau) * Math.min(1, i / 48);
    data.set(file, x);
    samples.push({ note: String(key), keycenter: key, tune: 0, articulation: art, dynamic, rr, file, dur, peak: amp, rms: amp * 0.7 });
  };
  for (const k of [36, 39, 42, 45, 48, 51, 54, 57, 60]) {
    for (const d of ['p', 'mf', 'f'] as Dynamic[]) for (const rr of [1, 2]) add('sustain', k, d, rr, { p: 0.1, mf: 0.3, f: 0.6 }[d], 4, 2);
    for (const rr of [1, 2]) { add('stac', k, null, rr, 0.5, 0.8, 0.5); add('release', k, null, rr, 0.1, 0.3, 0.08); }
  }
  const manifest: Manifest = { set: 'guitar-dist', kind: 'guitar', sampleRate: SR, keyStep: 3, mfRms: 0.21, source: 'test', samples };
  return new SampleBank(manifest, data);
}
let chord = 0;
const note = (pitch: number, t: number, extra: Partial<NoteEvent> = {}): NoteEvent => ({ t, dur: 0.2, pitch, string: 6, fret: 0, vel: 0.8, chord: chord++, ...extra });
const rms = (x: Float32Array, a: number, b: number) => { let s = 0; for (let i = Math.round(a * SR); i < Math.round(b * SR); i++) s += x[i] * x[i]; return Math.sqrt(s / ((b - a) * SR)); };
const base = { sr: SR, seed: 1, tuning: [64, 59, 55, 50, 45, 38], loose: { base: 0, spread: 0 }, length: SR * 2 };

describe('palm mutes in the playback sampler', () => {
  it('keeps the muted body up to the next pick and leaves the rest silent', () => {
    const notes = connectPicks([note(38, 0.1, { pm: true }), note(40, 0.3, { pm: true })]);
    const log: PlayedNote[] = [];
    const out = renderSampleTake(notes, fakeBank(), { ...base, pm: 'punch' }, log);
    expect(log.map(n => n.art)).toEqual(['sustain', 'stac']);
    expect(rms(out, 0.28, 0.298)).toBeGreaterThan(0.001);
    expect(rms(out, 0.52, 0.7)).toBeLessThan(1e-4);
  });
  it('respects written gaps, chords, dead notes and staccato', () => {
    const a = note(38, 0), b = note(40, 0.2);
    for (const change of [{ dur: 0.15 }, { stacc: true }, { dead: true }]) {
      expect(connectPicks([{ ...a, ...change }, b])[0].connectedPick).toBeFalsy();
    }
    expect(connectPicks([a, { ...a, string: 5 }, b]).some(e => e.connectedPick)).toBe(false);
  });
  it('use the staccato layer, then stop dead: nothing rings on after ~150 ms', () => {
    const log: PlayedNote[] = [];
    const out = renderSampleTake([note(38, 0.1, { pm: true, dur: 0.5 })], fakeBank(), { ...base, pm: 'punch' }, log);
    expect(log[0].art).toBe('stac');
    expect(rms(out, 0.1, 0.15)).toBeGreaterThan(0.01);
    expect(rms(out, 0.1 + PM_PUNCH.hold + 0.06, 0.6)).toBeLessThan(1e-4);
    expect(out.every(Number.isFinite)).toBe(true);
  });
  it('the punchy mute dies faster than the HQ-render mute and keeps the pick attack', () => {
    const ev = [note(38, 0.1, { pm: true, dur: 0.5 })];
    const punch = renderSampleTake(ev, fakeBank(), { ...base, pm: 'punch' });
    const hq = renderSampleTake(ev, fakeBank(), base);
    expect(rms(punch, 0.14, 0.2) / rms(punch, 0.1, 0.12)).toBeLessThan(rms(hq, 0.14, 0.2) / rms(hq, 0.1, 0.12));
    expect(rms(punch, 0.1, 0.103)).toBeGreaterThan(0.4 * rms(hq, 0.1, 0.103)); // attack intact
  });
  it('the hard stop after the hold is a smooth fade: no click at the end of a chug', () => {
    const out = renderSampleTake([note(38, 0.1, { pm: true, dur: 0.5 })], fakeBank(), { ...base, pm: 'punch' });
    let pk = 0; for (let i = 0; i < out.length; i++) pk = Math.max(pk, Math.abs(out[i]));
    let step = 0;
    for (let i = Math.round((0.1 + PM_PUNCH.hold - 0.01) * SR); i < Math.round((0.1 + PM_PUNCH.hold + 0.06) * SR); i++) step = Math.max(step, Math.abs(out[i] - out[i - 1]));
    expect(step).toBeLessThan(0.05 * pk);
  });
  it('low-string chugs in Drop D, Drop C and Drop B render finite audio on the staccato layer', () => {
    for (const low of [38, 36, 35]) {
      const log: PlayedNote[] = [];
      const ev = Array.from({ length: 6 }, (_, i) => note(low, i * 0.25, { pm: true }));
      const out = renderSampleTake(ev, fakeBank(), { ...base, pm: 'punch' }, log);
      expect(log.every((l) => l.art === 'stac'), `pitch ${low}`).toBe(true);
      expect(out.every(Number.isFinite)).toBe(true);
      expect(rms(out, 0, 1.5)).toBeGreaterThan(0.005);
    }
  });
  it('power chords with P.M. (root, fifth, octave) are all played on the staccato layer', () => {
    const c = chord++;
    const pc = [38, 45, 50].map((p, i) => ({ ...note(p, 0.1, { pm: true }), string: 6 - i, chord: c }));
    const log: PlayedNote[] = [];
    renderSampleTake(pc, fakeBank(), { ...base, pm: 'punch' }, log);
    expect(log).toHaveLength(3);
    expect(log.every((l) => l.art === 'stac')).toBe(true);
  });
});

describe('palm-mute gate and lift on the audio clock', () => {
  /** records the automation instead of playing it */
  const param = () => { const calls: [string, number, number, number?][] = []; return { calls, p: {
    cancelScheduledValues() {}, setValueAtTime: (v: number, t: number) => { calls.push(['set', v, t]); },
    setTargetAtTime: (v: number, t: number, tau: number) => { calls.push(['target', v, t, tau]); },
  } as unknown as AudioParam }; };
  const ev: PlayPmEvent[] = [{ t: 1, pm: true, n: 1, dur: 0.2 }, { t: 1.25, pm: true, n: 3, dur: 0.05 }, { t: 2, pm: false, n: 3, dur: 1 }];
  it('lifts palm mutes ~1.5 dB, closes the low-pass, and shuts the gate after the chug', () => {
    const f = param(), g = param();
    schedulePlayPm(f.p, g.p, ev, 0, 0);
    expect(dbToLin(PLAY_PM.liftDb)).toBeCloseTo(1.189, 2);
    const lift = dbToLin(PLAY_PM.chug!.liftDb); // separate hits
    const tops = g.calls.filter((c) => c[0] === 'target' && Math.abs(c[1] - lift) < 0.06 * lift && c[3] === 0.001);
    expect(tops.length).toBe(2);
    const gates = g.calls.filter((c) => c[0] === 'target' && c[1] === PLAY_PM.gateFloor);
    expect(gates).toHaveLength(2);
    // The first gap is tight enough to keep the usual release. The shorter chug still gates sooner.
    expect(gates[0][2]).toBeCloseTo(1 + Math.min(PLAY_PM.gateAfter, 0.2 * PLAY_PM.gateFrac), 3);
    expect(gates[0][3]).toBe(PLAY_PM.gateTau);
    expect(gates[1][2] - 1.25).toBeLessThan(gates[0][2] - 1);
    // the filter closes toward the dark end for each palm mute
    expect(f.calls.filter((c) => c[0] === 'target' && c[1] <= PLAY_PM.chug!.endHz * 1.1)).toHaveLength(2);
    // darker, but the crunch stays: the palm closes the tone to 1-2.5 kHz, not to a thud
    expect(PLAY_PM.endHz).toBeGreaterThanOrEqual(1000); expect(PLAY_PM.endHz).toBeLessThanOrEqual(2500);
    // the open note puts everything back: bright, full level, no gate
    expect(f.calls.some((c) => c[0] === 'set' && c[1] === 20000 && c[2] === 2)).toBe(true);
    expect(g.calls.some((c) => c[0] === 'target' && c[1] === 1 && c[2] === 2)).toBe(true);
  });
  it('chugs punch and then die away; single-note runs keep their body', () => {
    const chord = param(), run = param();
    schedulePlayPm(param().p, chord.p, [{ t: 0, pm: true, dur: 0.2, n: 2 }, { t: 0.2, pm: true, dur: 0.2, n: 2 }], 0, 0);
    schedulePlayPm(param().p, run.p, [{ t: 0, pm: true, dur: 0.2, connectedPick: true }, { t: 0.2, pm: true, dur: 0.2 }], 0, 0);
    const fade = (g: ReturnType<typeof param>) => g.calls.find((c) => c[0] === 'target' && c[2] > 0 && c[2] < 0.1 && c[1] > PLAY_PM.gateFloor)![1];
    expect(fade(chord)).toBeLessThan(0.5);
    expect(fade(run)).toBeGreaterThan(0.8);
  });
  it('keeps the body of an isolated chug without gating the next open note', () => {
    const g = param();
    schedulePlayPm(param().p, g.p, [
      { t: 0, pm: true, dur: 0.5 }, { t: 0.5, pm: true, dur: 0.5 }, { t: 0.6, pm: false },
    ], 0, 0);
    const gates = g.calls.filter(c => c[1] === PLAY_PM.gateFloor);
    expect(gates).toHaveLength(1);
    expect(gates[0][2]).toBeGreaterThan(0.2);
    expect(gates[0][2]).toBeLessThan(0.3);
  });
  it.each([false, true])('extends a chug into a rest and recovers before the next pick (pm = %s)', (pm) => {
    const relaxed = param(), short = param();
    const next = { t: 0.45, pm, dur: 0.2 };
    schedulePlayPm(param().p, relaxed.p, [{ t: 0, pm: true, dur: 0.2 }, next], 0, 0);
    schedulePlayPm(param().p, short.p, [{ t: 0, pm: true, dur: 0.2, shortStop: true }, next], 0, 0);
    const gate = relaxed.calls.find(c => c[1] === PLAY_PM.gateFloor)!;
    const shortGate = short.calls.find(c => c[1] === PLAY_PM.gateFloor)!;
    expect(shortGate[2]).toBeCloseTo(0.18, 3);
    expect(shortGate[3]).toBe(PLAY_PM.gateTau);
    expect(gate[2]).toBeGreaterThan(shortGate[2]);
    expect(gate[3]).toBeGreaterThan(shortGate[3]!);
    const tailEnd = gate[2] + 3 * gate[3]!;
    expect(tailEnd - (shortGate[2] + 3 * shortGate[3]!)).toBeCloseTo(0.03, 3);
    const attack = next.t - (pm ? PLAY_PM.lead : 0);
    const recovery = relaxed.calls.find(c => c[0] === 'target' && c[1] === 1 && c[2] < attack)!;
    expect(recovery[2]).toBeGreaterThan(tailEnd);
    expect(attack - recovery[2]).toBeGreaterThanOrEqual(5 * recovery[3]!);
  });
  it('skips a gate that would close immediately before the next open pick', () => {
    const g = param();
    schedulePlayPm(param().p, g.p, [{ t: 0, pm: true, dur: 0.1 }, { t: 0.094, pm: false }], 0, 0);
    expect(g.calls.some(c => c[1] === PLAY_PM.gateFloor)).toBe(false);
    expect(g.calls).toContainEqual(['target', 1, 0.094, 0.001]);
  });
  it('keeps the gate open between muted picks including at playback start', () => {
    const g = param(), f = param();
    const run = connectPicks([note(38, 0, { pm: true }), note(40, 0.2, { pm: true })]);
    schedulePlayPm(f.p, g.p, pmOnsets(run), 0, 0);
    expect(g.calls.filter(c => c[1] === PLAY_PM.gateFloor)).toHaveLength(1);
    expect(g.calls.some(c => c[2] === 0 && c[1] > 1)).toBe(true);
  });
  it('clean guitars get the same darkening but no gate', () => {
    const g = param();
    schedulePlayPm(param().p, g.p, ev, 0, 0, PLAY_PM_CLEAN);
    expect(g.calls.some((c) => c[0] === 'target' && c[1] === PLAY_PM.gateFloor)).toBe(false);
  });
  it('seeking into the song skips events before the start and never schedules in the past', () => {
    const g = param();
    schedulePlayPm(param().p, g.p, ev, 10, 1.2);
    expect(g.calls.filter((c) => c[2] < 10)).toHaveLength(0);
  });
  it('pmOnsets carries the chord length for the gate', () => {
    const c = chord++;
    const on = pmOnsets([{ ...note(38, 1, { pm: true, dur: 0.3 }), chord: c }, { ...note(45, 1, { pm: true, dur: 0.2 }), chord: c, string: 5 }, note(50, 2, { dur: 0.5 })]);
    expect(on).toEqual([{ t: 1, pm: true, n: 2, dur: 0.3 }, { t: 2, pm: false, n: 1, dur: 0.5 }]);
  });
});

describe('takes for live playback', () => {
  it('decodes the recordings at the rate the sampler expects (the manifests say 48 kHz), whatever rate the engine plays at', () => {
    for (const set of ['guitar-dist', 'guitar-clean']) {
      const m = JSON.parse(readFileSync(`public/hq/samples/${set}/manifest.json`, 'utf8'));
      expect(m.sampleRate).toBe(SAMPLE_DECODE_RATE);
    }
  });
  const events = [note(38, 0, { pm: true }), note(38, 0.25, { pm: true }), note(43, 0.5, { dur: 0.4 })];
  const deps = (over: Partial<PlayTakesDeps> = {}): PlayTakesDeps => ({
    load: async () => fakeBank(),
    take: async (e, b, o) => renderSampleTake(e, b, o),
    ...over,
  });
  const req = (takes: number) => ({ events, kind: 'guitar' as const, amp: 'highgain', tuning: base.tuning, sr: SR, seconds: 1.5, takes, seedBase: 0 });
  it('a double-tracked guitar gets two takes with different round robins and looser timing', async () => {
    const seen: { takeIndex?: number; loose?: { base: number; spread: number }; pm?: string; seed: number }[] = [];
    const out = await renderPlayTakes(req(2), deps({ take: async (e, b, o) => { seen.push(o); return renderSampleTake(e, b, o); } }));
    expect(out).toHaveLength(2);
    expect(seen.map((s) => s.takeIndex)).toEqual([0, 1]);
    expect(seen[0].loose).toEqual(PLAY_LOOSE[0]); expect(seen[1].loose).toEqual(PLAY_LOOSE[1]);
    expect(seen[1].loose!.base).toBeGreaterThan(seen[0].loose!.base);
    expect(seen[0].seed).not.toBe(seen[1].seed);
    expect(seen.every((s) => s.pm === 'punch')).toBe(true);
    // the first note of each take starts on a different round robin, so they are not one take twice
    const logs: PlayedNote[][] = [[], []];
    [0, 1].forEach((k) => renderSampleTake(events, fakeBank(), { ...base, takeIndex: k, seed: 5 + k, pm: 'punch' }, logs[k]));
    expect(logs[0][0].rr).not.toBe(logs[1][0].rr);
    let diff = 0; for (let i = 0; i < out[0].length; i += 13) diff += Math.abs(out[0][i] - out[1][i]);
    expect(diff).toBeGreaterThan(1);
  });
  it('quad-tracking (high-quality sound) gets four takes', async () => {
    expect(await renderPlayTakes(req(4), deps())).toHaveLength(4);
  });
  it('a failed load rejects, so the engine can fall back to the soundfont', async () => {
    await expect(renderPlayTakes(req(1), deps({ load: async () => { throw new Error('HTTP 404'); } }))).rejects.toThrow('404');
  });
  it('a render that plays only silence rejects too', async () => {
    await expect(renderPlayTakes(req(1), deps({ take: async () => new Float32Array(SR) }))).rejects.toThrow(/silence/);
  });
  it('no notes: nothing to play, fall back', async () => {
    await expect(renderPlayTakes({ ...req(1), events: [] }, deps())).rejects.toThrow();
  });
});
