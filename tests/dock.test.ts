// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { buildDock } from '../src/dock';
import { h } from '../src/ui';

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
