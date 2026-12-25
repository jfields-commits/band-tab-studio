// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest';
import { applyTheme, THEMES } from '../src/themes';
import { initFrutigerTheme } from '../src/frutiger';

afterEach(() => { applyTheme('night'); localStorage.removeItem('bts-theme'); });

it('offers Frutiger Evil right after Frutiger Aero', () => {
  const ids = THEMES.map((t) => t.id);
  expect(ids.indexOf('evil')).toBe(ids.indexOf('aero') + 1);
});

it('shows one decorative scene for each Frutiger theme and cleans up for the others', () => {
  initFrutigerTheme();
  const scenes = () => document.querySelectorAll('.fr-scene');
  expect(scenes().length).toBe(0);
  applyTheme('aero');
  expect(scenes().length).toBe(1);
  expect(scenes()[0].classList.contains('fr-aero')).toBe(true);
  expect(scenes()[0].getAttribute('aria-hidden')).toBe('true');
  applyTheme('evil');
  expect(scenes().length).toBe(1);
  expect(scenes()[0].classList.contains('fr-evil')).toBe(true);
  applyTheme('metro');
  expect(scenes().length).toBe(0);
});
