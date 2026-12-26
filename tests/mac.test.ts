// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { applyTheme, THEMES } from '../src/themes';
import { initMacTheme } from '../src/mac';

afterEach(() => { applyTheme('night'); localStorage.removeItem('bts-theme'); document.body.innerHTML = ''; });
const tick = () => new Promise((r) => setTimeout(r, 0));

it('adds traffic-light dots to each view and leaves the page as it was when switched off', async () => {
  expect(THEMES.find((t) => t.id === 'mac')?.label).toBe('Mac');
  document.body.innerHTML = '<div id="app"><div class="library"><header class="lib-top"></header></div></div>';
  const app = document.getElementById('app')!;
  const before = document.body.innerHTML;
  initMacTheme();
  expect(document.querySelector('.mac-dots')).toBeNull();
  applyTheme('mac');
  expect(app.querySelectorAll('.lib-top > .mac-dots > button[aria-label]').length).toBe(3);
  applyTheme('night');
  expect(document.body.innerHTML).toBe(before);

  applyTheme('mac');
  app.innerHTML = '<div class="editor"><header class="top"><button class="back-btn"></button></header></div>';
  await tick();
  expect(app.querySelectorAll('.top > .mac-dots').length).toBe(1);
  const back = vi.fn();
  app.querySelector('.back-btn')!.addEventListener('click', back);
  app.querySelector<HTMLButtonElement>('.mac-close')!.click();
  expect(back).toHaveBeenCalledOnce();
});
