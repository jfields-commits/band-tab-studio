// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { buildDock } from '../src/dock';
import { h } from '../src/ui';
import { applyTheme, currentTheme, THEMES } from '../src/themes';
import { renderReaderTracks, setScoreReaderLayout } from '../src/score-reader';

afterEach(() => {
  document.body.replaceChildren();
  localStorage.removeItem('bts-theme');
  delete document.documentElement.dataset.theme;
});

it('registers and persists Score Reader as an experimental theme, without replacing Night', () => {
  expect(THEMES[0].id).toBe('night');
  applyTheme('score-reader');
  expect(currentTheme().label).toBe('Experimental · Score Reader');
  expect(document.documentElement.dataset.theme).toBe('score-reader');
  expect(currentTheme().score.main).toBe('#222b2d');
  applyTheme('night');
  expect(document.documentElement.dataset.theme).toBeUndefined();
});

it('repositions the original transport and dock and restores their exact layout on exit', () => {
  const speed = h('input', { value: '90' });
  const dock = buildDock({ mixer: h('aside'), speed, controls: [] });
  const trackRow = h('nav', { class: 'reader-tracks', hidden: true });
  const transport = h('div', { class: 'transport' });
  const banner = h('div', { class: 'preview-banner' });
  const main = h('div', { class: 'main' }, dock);
  const keypad = h('div', { class: 'keypad' });
  const root = h('div', { class: 'editor' }, trackRow, transport, banner, main, keypad);
  document.body.replaceChildren(root);
  const originalChildren = [...root.children];
  const playback = dock.querySelectorAll<HTMLButtonElement>('.dock-toggle')[1];
  playback.click();
  setScoreReaderLayout(root, true);
  expect(root.classList.contains('score-reader-layout')).toBe(true);
  expect(trackRow.hidden).toBe(false);
  expect(transport.previousElementSibling).toBe(main);
  expect(dock.parentElement).toBe(transport);
  expect(playback.getAttribute('aria-expanded')).toBe('false');
  playback.click();
  expect(speed.closest('.hidden')).toBeNull();
  expect(speed.value).toBe('90');
  setScoreReaderLayout(root, false);
  expect([...root.children]).toEqual(originalChildren);
  expect(dock.parentElement).toBe(main);
  expect(trackRow.hidden).toBe(true);
  expect(playback.getAttribute('aria-expanded')).toBe('false');
  expect(root.classList.contains('score-reader-layout')).toBe(false);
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

