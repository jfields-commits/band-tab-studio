// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { buildDock } from '../src/dock';
import { h } from '../src/ui';
import { Recording } from '../src/recording';

it('opens one dock panel at a time, preserving controls and closing on Escape or outside press', () => {
  const speed = h('input', { value: '90' });
  const mixer = h('aside');
  const dock = buildDock({ mixer, speed, controls: [] });
  const editor = h('div', { class: 'editor' }, dock);
  document.body.replaceChildren(editor);
  const [mix, play] = dock.querySelectorAll<HTMLButtonElement>('.dock-toggle');
  mix.click();
  expect(mixer.closest('.hidden')).toBeNull();
  play.click();
  expect(mixer.closest('.hidden')).toBeTruthy();
  expect(speed.closest('.hidden')).toBeNull();
  speed.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(play.getAttribute('aria-expanded')).toBe('false');
  play.click();
  expect(speed.value).toBe('90');
  editor.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  expect(speed.closest('.hidden')).toBeTruthy();
});

it('keeps the finished mix aligned to the external player in milliseconds', () => {
  const audio = { duration: 15, pause: vi.fn() } as unknown as HTMLAudioElement;
  const output = { updatePosition: vi.fn() };
  const mix = new Recording(audio, output as any, vi.fn());
  mix.seekTo(3450);
  expect(audio.currentTime).toBe(3.45);
  expect(output.updatePosition).toHaveBeenCalledWith(3450);
  expect(mix.backingTrackDuration).toBe(15000);
  mix.playbackRate = 0.75;
  mix.masterVolume = 0.4;
  expect(audio.volume).toBe(0.4);
  expect(audio.playbackRate).toBe(0.75);
});
