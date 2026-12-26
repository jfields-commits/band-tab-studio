// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { autoHide, buildDock, buildPlayChips } from '../src/dock';
import { h } from '../src/ui';

afterEach(() => vi.useRealTimers());

it('opens one dock panel at a time from the gear, preserving controls; Escape, outside press and Back close it', () => {
  const speed = h('input', { value: '90' });
  const mixer = h('aside');
  const gear = h('button', { class: 'corner-btn' });
  const listed = vi.fn();
  gear.addEventListener('click', listed);
  const dock = buildDock({ mixer, speed, controls: [h('div', { class: 'corner-menu' }, gear)] });
  const editor = h('div', { class: 'editor' }, dock);
  document.body.replaceChildren(editor);
  expect(dock.querySelector('.dock-toggle')).toBeNull();
  dock.open('Mixer');
  expect(mixer.closest('.hidden')).toBeNull();
  dock.open('Practice');
  expect(mixer.closest('.hidden')).toBeTruthy();
  expect(speed.closest('.hidden')).toBeNull();
  speed.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(speed.closest('.hidden')).toBeTruthy();
  dock.open('Practice');
  expect(speed.value).toBe('90');
  editor.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  expect(speed.closest('.hidden')).toBeTruthy();
  dock.open('Mixer');
  listed.mockClear();
  mixer.closest('.dock-panel')!.querySelector<HTMLButtonElement>('.dock-back')!.click();
  expect(mixer.closest('.hidden')).toBeTruthy();
  expect(listed).toHaveBeenCalledOnce();
});

it('shows loop and speed chips only while active', () => {
  const loopOff = vi.fn(), speedReset = vi.fn();
  const chips = buildPlayChips({ loopOff, speedReset });
  const [loop, speed] = chips.el.querySelectorAll('button');
  expect(chips.el.hidden).toBe(true);
  chips.update(true, 100);
  expect([chips.el.hidden, loop.hidden, speed.hidden]).toEqual([false, false, true]);
  chips.update(false, 75);
  expect([loop.hidden, speed.hidden, speed.textContent]).toEqual([true, false, '75%']);
  loop.click(); speed.click();
  expect(loopOff).toHaveBeenCalledOnce();
  expect(speedReset).toHaveBeenCalledOnce();
});

it('hides the header while playing on a phone, brings it back on tap and pause, never while editing', () => {
  vi.useFakeTimers();
  const root = h('div', { class: 'editor' }, h('header', { class: 'top' }));
  const away = () => root.classList.contains('chrome-away');
  let phone = true;
  const chrome = autoHide(root, () => phone);
  chrome.setPlaying(true);
  vi.advanceTimersByTime(1400);
  expect(away()).toBe(false);
  vi.advanceTimersByTime(200);
  expect(away()).toBe(true);
  chrome.tap();
  expect(away()).toBe(false);
  vi.advanceTimersByTime(3900);
  expect(away()).toBe(false);
  vi.advanceTimersByTime(200);
  expect(away()).toBe(true);
  chrome.setPlaying(false);
  expect(away()).toBe(false);
  chrome.setEditing(true);
  chrome.setPlaying(true);
  vi.advanceTimersByTime(5000);
  expect(away()).toBe(false);
  chrome.setPlaying(false); chrome.setEditing(false);
  phone = false;
  chrome.setPlaying(true);
  vi.advanceTimersByTime(5000);
  expect(away()).toBe(false);
});
