// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { LoopPasses, ScreenAwake, nextSpeed, sectionList } from '../src/practice';
import { h, popupMenu } from '../src/ui';

afterEach(() => { document.body.replaceChildren(); });

it('splits the song into sections up to the bar before the next one', () => {
  expect(sectionList([{}, { section: 'Intro' }, {}, { section: 'Verse' }, {}, {}])).toEqual([{ name: 'Intro', from: 1, to: 2 }, { name: 'Verse', from: 3, to: 5 }]);
  expect(sectionList([{}, {}])).toEqual([]);
});

it('counts a pass only when the loop runs off its end, not on a jump back by hand', () => {
  const p = new LoopPasses();
  expect([1000, 3000, 4700, 1010].map((t) => p.tick(t, 1000, 4840))).toEqual([false, false, false, true]);
  expect(p.tick(2500, 1000, 4840)).toBe(false);
  expect(p.tick(1000, 1000, 4840)).toBe(false); // clicked back to the start
});

it('speeds up to 100% and no further', () => {
  expect(nextSpeed(70, 5)).toBe(75);
  expect(nextSpeed(95, 10)).toBe(100);
  expect(nextSpeed(100, 5)).toBe(100);
});

it('holds the screen on only while playing, and asks again after the page was hidden', async () => {
  const locks: any[] = [];
  const request = vi.fn(async () => { const l = { released: false, release: vi.fn(async () => { l.released = true; }) }; locks.push(l); return l; });
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
  const a = new ScreenAwake();
  a.set(true); await Promise.resolve(); await Promise.resolve();
  expect(request).toHaveBeenCalledTimes(1);
  locks[0].released = true; // the browser drops it when hidden
  document.dispatchEvent(new Event('visibilitychange')); await Promise.resolve(); await Promise.resolve();
  expect(request).toHaveBeenCalledTimes(2);
  a.set(false); await Promise.resolve();
  expect(locks[1].release).toHaveBeenCalled();
  a.destroy();
});

it('opens a small menu that runs one choice and closes, also on Escape', () => {
  const pick = vi.fn();
  const b = h('button', null, '⋯'); document.body.append(b);
  popupMenu(b, [{ label: 'Rename', onClick: pick }]);
  document.querySelector<HTMLElement>('[role=menuitem]')!.click();
  expect(pick).toHaveBeenCalledOnce();
  expect(document.querySelector('[role=menu]')).toBeNull();
  popupMenu(b, [{ label: 'Rename', onClick: pick }]);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(document.querySelector('[role=menu]')).toBeNull();
  expect(pick).toHaveBeenCalledOnce();
});
