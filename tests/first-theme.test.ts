// @vitest-environment happy-dom
import { beforeEach, expect, it } from 'vitest';
import { applyTheme, currentTheme } from '../src/themes';

beforeEach(() => localStorage.clear());
it('a first visit starts on Console dashboard and stays there after signing in', () => {
  applyTheme();
  expect(document.documentElement.dataset.theme).toBe('console');
  localStorage.setItem('bts-name', 'Sam');
  expect(currentTheme().id).toBe('console');
});
it('someone who used the app before keeps Night', () => {
  localStorage.setItem('bts-name', 'Sam');
  expect(currentTheme().id).toBe('night');
});
it('a chosen theme always wins', () => {
  localStorage.setItem('bts-theme', 'mac');
  expect(currentTheme().id).toBe('mac');
});
