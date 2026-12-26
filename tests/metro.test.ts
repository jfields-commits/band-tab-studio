// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest';
import { applyTheme } from '../src/themes';
import { initMetroTheme, PALETTE } from '../src/metro';

afterEach(() => { applyTheme('night'); localStorage.removeItem('bts-theme'); });

it('shows one decorative scene while Frutiger Metro is on and removes it for other themes', () => {
  initMetroTheme();
  const scenes = () => document.querySelectorAll('.mt-scene');
  expect(scenes().length).toBe(0);
  applyTheme('metro');
  applyTheme('metro');
  expect(scenes().length).toBe(1);
  expect(scenes()[0].getAttribute('aria-hidden')).toBe('true');
  const main = () => document.documentElement.style.getPropertyValue('--mt-main');
  expect(main()).toBe(PALETTE.main);
  applyTheme('mac');
  expect(scenes().length).toBe(0);
  expect(main()).toBe('');
  applyTheme('metro');
  expect(scenes().length).toBe(1);
});
