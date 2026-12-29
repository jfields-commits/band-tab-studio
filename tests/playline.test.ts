import { describe, expect, it } from 'vitest';
import { lineX, SmoothClock } from '../src/playline';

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
