// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { badgeWidth } from '../src/desktop';

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} }) as DOMRect;
const bar = rect(0, 766, 390, 78);
function frame(r: DOMRect) {
  const f = document.createElement('iframe');
  f.getBoundingClientRect = () => r;
  document.body.append(f);
  return f;
}
afterEach(() => { document.body.innerHTML = ''; });

describe('Desktop 2001 taskbar and the Netlify badge', () => {
  it('leaves no gap when there is no badge, so the clock is at the right edge', () => { expect(badgeWidth(bar, 390)).toBe(0); });
  it('makes room while the badge covers the right end', () => { frame(rect(197, 788, 175, 38)); expect(badgeWidth(bar, 390)).toBe(193); });
  it('ignores a hidden badge and frames elsewhere on the page', () => {
    frame(rect(197, 788, 175, 38)).style.display = 'none';
    frame(rect(20, 100, 300, 200));
    frame(rect(0, 0, 0, 0));
    expect(badgeWidth(bar, 390)).toBe(0);
  });
});
