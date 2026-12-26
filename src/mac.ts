// "Mac": a modern desktop-computer look. The menu, sign-in and song views become rounded windows over a calm
// wallpaper with traffic-light dots. All drawing is in mac.css; this only adds the dots and removes them again.
import './mac.css';
import { currentTheme } from './themes';

let observer: MutationObserver | null = null;

const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
function animate(w: Element, frames: Keyframe[], ms: number) {
  if (!calm()) (w as HTMLElement).animate?.(frames, { duration: ms, easing: 'ease-in-out' });
}
const wiggle = (w: Element) => animate(w, [0, -7, 6, -4, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })), 360);
const dip = (w: Element) => animate(w, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(45%) scale(.2)', opacity: 0, offset: .5 }, { transform: 'none', opacity: 1 }], 620);
function fullScreen() {
  if (document.fullscreenElement) void document.exitFullscreen?.()?.catch(() => {});
  else void document.documentElement.requestFullscreen?.()?.catch(() => {});
}

function dots(win: Element) {
  const box = document.createElement('div');
  box.className = 'mac-dots';
  const back = () => win.querySelector<HTMLElement>('.back-btn');
  const dot = (cls: string, label: string, onClick: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mac-dot ' + cls;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    box.append(b);
  };
  dot('mac-close', win.matches('.editor') ? 'Close song' : 'Close window', () => { const b = back(); if (b) b.click(); else wiggle(win); });
  dot('mac-min', 'Minimize', () => dip(win));
  dot('mac-full', 'Toggle full screen', fullScreen);
  return box;
}

function decorate() {
  // the toolbar each view already has; the sign-in cards get the dots at their top
  for (const [win, bar] of [['.library', '.lib-top'], ['.editor', '.top'], ['.card', '']]) {
    const w = document.querySelector('#app ' + win);
    const host = w && (bar ? w.querySelector(bar) : w);
    if (host && !host.querySelector('.mac-dots')) host.prepend(dots(w!));
  }
}

function mount() {
  if (observer) return;
  decorate();
  observer = new MutationObserver(decorate);
  const app = document.getElementById('app')!;
  // views are swapped into #app; the sign-in card sits one level down
  observer.observe(app, { childList: true });
}
function unmount() {
  if (!observer) return;
  observer.disconnect(); observer = null;
  document.querySelectorAll('.mac-dots').forEach((e) => e.remove());
}

export function initMacTheme() {
  const check = () => { if (currentTheme().id === 'mac') mount(); else unmount(); };
  window.addEventListener('bts-theme', check);
  check();
}
