// @vitest-environment happy-dom
import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { currentIcon, DEFAULT_ICON, ICONS, setIcon } from '../src/appicon';

const html = readFileSync('index.html', 'utf8');
beforeEach(() => { localStorage.clear(); document.head.innerHTML = ''; });

describe('Home Screen icon picker', () => {
  it('starts on the Console icon', () => { expect(currentIcon()).toBe('console'); expect(DEFAULT_ICON).toBe('console'); });
  it('has a file for every icon, and the page script knows the same ones', () => {
    for (const i of ICONS) expect(existsSync(`public/icons/${i.id}.png`), i.id).toBe(true);
    expect(JSON.parse(/all = (\[[^\]]+\])/.exec(html)![1].replace(/'/g, '"'))).toEqual(ICONS.map((i) => i.id));
    expect(/var id = '(\w+)'/.exec(html)![1]).toBe(DEFAULT_ICON);
  });
  it('remembers a choice and leaves exactly one icon link; ignores unknown ones', () => {
    setIcon('night'); setIcon('mac'); setIcon('nope');
    expect(currentIcon()).toBe('mac');
    expect([...document.querySelectorAll('link[rel="apple-touch-icon"]')].map((l) => l.getAttribute('href'))).toEqual(['/icons/mac.png']);
    localStorage.setItem('bts-icon', 'gone'); expect(currentIcon()).toBe('console');
  });
});
