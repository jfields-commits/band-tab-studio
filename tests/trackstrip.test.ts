// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { h } from '../src/ui';
import { applyTheme, THEMES } from '../src/themes';
import { renderReaderTracks } from '../src/trackstrip';

afterEach(() => {
  document.body.replaceChildren();
  localStorage.removeItem('bts-theme');
  delete document.documentElement.dataset.theme;
});

it('falls back to Night when the saved theme was removed', () => {
  localStorage.setItem('bts-theme', 'win98');
  expect(applyTheme().id).toBe('night');
  expect(document.documentElement.dataset.theme).toBeUndefined();
  expect(THEMES.map((t) => t.id)).not.toContain('score-reader');
});

it('quick switches through the existing selection callback and restores focus after a redraw', () => {
  const row = h('nav');
  document.body.replaceChildren(row);
  const tracks = [
    { id: 'g1', name: 'Guitar 1', kind: 'guitar' },
    { id: 'dr', name: 'Drums', kind: 'drums' },
  ];
  const select = vi.fn();
  renderReaderTracks(row, tracks, 0, select);
  const buttons = row.querySelectorAll('button');
  expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
  buttons[1].focus();
  buttons[1].click();
  expect(select).toHaveBeenCalledWith(1);
  renderReaderTracks(row, tracks, 1, select);
  expect(row.querySelector('[aria-pressed="true"]')?.textContent).toBe('Drums');
  expect(document.activeElement?.textContent).toBe('Drums');
});

