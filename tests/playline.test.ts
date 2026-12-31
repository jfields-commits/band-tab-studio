import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import { generateMidi } from '../src/hq/events';
import { lineX, PlayLine, SmoothClock } from '../src/playline';

describe('play line', () => {
  it('sits between two notes by song position and never runs past the next one', () => {
    expect(lineX(100, 200, 960, 480, 1200)).toBe(150);
    expect(lineX(100, 200, 960, 480, 5000)).toBe(200);
    expect(lineX(100, 200, 960, 480, 0)).toBe(100);
  });
  it('glides over an audio clock that moves in coarse steps', () => {
    const c = new SmoothClock();
    const steps: number[] = [];
    let last = 0;
    for (let i = 0; i < 300; i++) {
      const t = i / 60, p = c.at(Math.floor(t / 0.023) * 0.023, t * 1000); // audio moves every 23 ms
      if (i > 60) { steps.push(p - last); expect(Math.abs(p - t)).toBeLessThan(0.03); }
      last = p;
    }
    expect(Math.min(...steps)).toBeGreaterThan(0.013);
    expect(Math.max(...steps)).toBeLessThan(0.02);
  });
  it('never steps backwards when the audio clock is held up for a moment', () => {
    const c = new SmoothClock();
    let last = 0;
    for (let i = 0; i < 200; i++) {
      const t = i / 60, p = c.at(i > 100 ? t - 0.12 : t, t * 1000);
      expect(p).toBeGreaterThanOrEqual(last);
      last = p;
    }
    expect(last).toBeCloseTo(199 / 60 - 0.12, 2);
  });
  it('follows a seek or loop at once, and half speed', () => {
    const c = new SmoothClock();
    c.at(10, 0); c.at(10.016, 16);
    expect(c.at(2, 32)).toBe(2);
    expect(c.at(2.008, 48, 0.5)).toBeCloseTo(2.008, 3);
  });
});

describe('playback interruptions', () => {
  it('holds at a stalled clock without backing up after dropped frames', () => {
    const c = new SmoothClock();
    c.at(2, 0);
    const position = c.at(2, 16);
    const held = c.at(2, 750);
    expect(held).toBeGreaterThanOrEqual(position);
    expect(held).toBeLessThanOrEqual(2.04);
    expect(c.at(2, 1450)).toBe(held);
    expect(c.at(2.4, 1850)).toBeCloseTo(2.4, 1);
  });
  it('distinguishes a short intentional backward seek from timing jitter', () => {
    const c = new SmoothClock();
    c.at(1, 0);
    expect(c.at(0.8, 12)).toBeGreaterThanOrEqual(1);
    c.reset();
    expect(c.at(0.8, 20)).toBe(0.8);
  });
});

it('positions the line and bar from the same tick through full-bar rests, late callbacks and loops', () => {
  const settings = new alphaTab.Settings();
  const score = alphaTab.importer.ScoreLoader.loadAlphaTex('r.1 | r.1 | 2.5.1', settings);
  const cache = generateMidi(score, settings).gen.tickLookup;
  const bars = score.tracks[0].staves[0].bars.map((bar, i) => ({
    beat: bar.voices[0].beats[0], onNotesX: 50 + i * 100,
    barBounds: { masterBarBounds: { visualBounds: { x: i * 100, y: 20, w: 100, h: 60 } } },
  }));
  const api = {
    tracks: score.tracks, playerState: alphaTab.synth.PlayerState.Playing, tickCache: cache,
    boundsLookup: { findBeat: (b: alphaTab.model.Beat) => bars[b.voice.bar.index] },
  } as unknown as alphaTab.AlphaTabApi;
  const host = { offsetTop: 0, querySelector: () => null, getElementsByClassName: () => [] } as unknown as HTMLElement;
  const play = new PlayLine(api, host, { scrollTop: 0, clientHeight: 500 } as HTMLElement);
  let lineX = -1, barX = -1;
  const barCursor = { setBounds(x: number) { barX = x; } } as unknown as alphaTab.platform.IContainer;
  const beatCursor = { setBounds(x: number) { lineX = x; }, stopAnimation() {} } as unknown as alphaTab.platform.IContainer;
  play.onAttach({ barCursor, beatCursor });
  play.follow(2880, 1, false);
  expect([barX, lineX]).toEqual([0, 75]);
  play.follow(4800, 1, false);
  play.placeBarCursor(barCursor, bars[0] as unknown as alphaTab.rendering.BeatBounds);
  expect([barX, lineX]).toEqual([100, 125]);
  play.follow(960, 0.75, true);
  expect([barX, lineX]).toEqual([0, 25]);
});

it('leaves cursor scaling and centering to alphaTab while animating across a row', () => {
  const settings = new alphaTab.Settings();
  const score = alphaTab.importer.ScoreLoader.loadAlphaTex('r.1', settings);
  const beat = score.tracks[0].staves[0].bars[0].voices[0].beats[0];
  const visualBounds = { x: 35, y: 80, w: 320, h: 124.8 };
  const api = {
    tracks: score.tracks, playerState: alphaTab.synth.PlayerState.Playing,
    tickCache: generateMidi(score, settings).gen.tickLookup,
    boundsLookup: { findBeat: () => ({ beat, barBounds: { masterBarBounds: { visualBounds } } }) },
  } as unknown as alphaTab.AlphaTabApi;
  let frames: Keyframe[] = [], bounds: number[] = [];
  const element = {
    style: { translate: '' },
    animate(keys: Keyframe[]) { frames = keys; return { playbackRate: 1, currentTime: 0, cancel() {} }; },
  };
  const host = { offsetTop: 0, querySelector: () => element, getElementsByClassName: () => [] } as unknown as HTMLElement;
  const play = new PlayLine(api, host, { scrollTop: 0, clientHeight: 500 } as HTMLElement);
  const beatCursor = { setBounds(...args: number[]) { bounds = args; }, stopAnimation() {} } as unknown as alphaTab.platform.IContainer;
  play.onAttach({ beatCursor, barCursor: { setBounds() {} } as unknown as alphaTab.platform.IContainer });
  play.follow(1920, 1, false);
  expect(bounds).toEqual([0, 80, 1, 124.8]);
  expect(frames).toEqual([{ translate: '35px', offset: 0 }, { translate: '355px', offset: 1 }]);
  play.hold();
  expect(bounds).toEqual([195, 80, 1, 124.8]);
});
