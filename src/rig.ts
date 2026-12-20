// "Amp rig": an experimental theme that turns the app into a guitar rig. Black tolex and grille cloth,
// a brushed-metal control panel with chicken-head knobs, stompbox buttons with status LEDs, songs racked
// like gear, a pilot jewel and VU meters that come alive while the song plays, and a short tube warm-up.
// It only decorates what the app shows (nothing here changes how the app works) and removes everything
// it added when another theme is picked.
import './rig.css';
import { currentTheme } from './themes';

const ID = 'rig';
let mounted = false;
let appObserver: MutationObserver | null = null;
let playObserver: MutationObserver | null = null;
let watchedPlay: HTMLElement | null = null;
let bootTimers: number[] = [];
const root = () => document.getElementById('app');

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

// ---------- parts ----------
/** A chicken-head knob with a 1–10 scale. Clicking turns it a notch (it's decoration: it changes no sound). */
function knob(label: string, value: number) {
  const k = el('div', 'rig-knob');
  k.setAttribute('aria-hidden', 'true');
  let ticks = '';
  for (let i = 0; i <= 10; i++) {
    const a = (-135 + i * 27) * Math.PI / 180;
    const r1 = 19, r2 = i % 5 === 0 ? 23 : 21.5;
    ticks += `<line x1="${(24 + r1 * Math.sin(a)).toFixed(2)}" y1="${(24 - r1 * Math.cos(a)).toFixed(2)}" x2="${(24 + r2 * Math.sin(a)).toFixed(2)}" y2="${(24 - r2 * Math.cos(a)).toFixed(2)}"/>`;
  }
  k.innerHTML = `<svg viewBox="0 0 48 48" width="44" height="44"><g class="rig-ticks">${ticks}</g>
<circle cx="24" cy="24" r="13.5" class="rig-knob-skirt"/><circle cx="24" cy="24" r="11" class="rig-knob-ring"/>
<g class="rig-knob-head"><path d="M24 5.5 C26.6 5.5 28.4 13 29.6 19 C31 25 30.4 32 24 32 C17.6 32 17 25 18.4 19 C19.6 13 21.4 5.5 24 5.5 Z" class="rig-knob-beak"/>
<line x1="24" y1="8" x2="24" y2="20" class="rig-knob-line"/><circle cx="24" cy="24" r="4.2" class="rig-knob-cap"/></g></svg>`;
  k.append(el('span', 'rig-knob-label', label));
  const head = k.querySelector<SVGGElement>('.rig-knob-head')!;
  let v = value;
  const set = () => { head.style.transform = `rotate(${-135 + v * 27}deg)`; };
  set();
  k.addEventListener('click', () => { v = v >= 10 ? 0 : v + 1; set(); });
  k.title = label;
  return k;
}

function jewel() {
  const j = el('span', 'rig-jewel');
  j.title = 'Pilot light: glows while the song plays';
  j.setAttribute('aria-hidden', 'true');
  return j;
}

function vuMeter(side: string) {
  const m = el('div', 'rig-vu-meter rig-vu-' + side.toLowerCase());
  let ticks = '';
  for (let i = 0; i <= 10; i++) {
    const a = (-50 + i * 10) * Math.PI / 180;
    const r1 = 32, r2 = i % 2 === 0 ? 37 : 35;
    ticks += `<line class="${i >= 7 ? 'rig-vu-hot' : ''}" x1="${(40 + r1 * Math.sin(a)).toFixed(2)}" y1="${(48 - r1 * Math.cos(a)).toFixed(2)}" x2="${(40 + r2 * Math.sin(a)).toFixed(2)}" y2="${(48 - r2 * Math.cos(a)).toFixed(2)}"/>`;
  }
  m.innerHTML = `<svg viewBox="0 0 80 46" width="80" height="46"><rect x="1" y="1" width="78" height="44" rx="3" class="rig-vu-face"/>
<path d="M 15.49 27.43 A 32 32 0 0 1 64.51 27.43" class="rig-vu-arc"/><path d="M 50.94 17.93 A 32 32 0 0 1 64.51 27.43" class="rig-vu-red"/>
<g class="rig-vu-ticks">${ticks}</g><text x="40" y="37" class="rig-vu-label">VU</text><text x="9" y="13" class="rig-vu-side">${side}</text>
<line x1="40" y1="48" x2="40" y2="13" class="rig-vu-needle"/><rect x="1" y="39" width="78" height="6" class="rig-vu-base"/></svg>`;
  m.setAttribute('aria-hidden', 'true');
  return m;
}

function grille(small = false) {
  const g = el('div', 'rig-grille' + (small ? ' rig-grille-sm' : ''));
  const badge = el('div', 'rig-badge');
  badge.append(el('span', 'rig-badge-script', 'Band Tab Studio'));
  if (!small) badge.append(el('span', 'rig-badge-model', 'BTS-100 · all tube'));
  g.append(badge);
  g.setAttribute('aria-hidden', 'true');
  return g;
}

// ---------- decorate whatever #app shows ----------
function decorate() {
  const app = root();
  if (!app) return;
  const lib = app.querySelector<HTMLElement>('.library');
  const ed = app.querySelector<HTMLElement>('.editor');
  const card = app.querySelector<HTMLElement>('.card');

  if (lib && !lib.querySelector('.rig-panel-deco')) {
    const top = lib.querySelector('.lib-top');
    const deco = el('div', 'rig-panel-deco');
    deco.append(jewel());
    const knobs = el('div', 'rig-knobs');
    for (const [name, v] of [['Gain', 8], ['Bass', 6], ['Middle', 4], ['Treble', 7], ['Presence', 5], ['Master', 10]] as [string, number][]) knobs.append(knob(name, v));
    deco.append(knobs);
    // the knob row continues the control panel just under the header row
    deco.classList.add('rig-panel-row');
    top?.after(deco, grille());
  }
  if (ed && !ed.querySelector('.rig-panel-deco')) {
    const top = ed.querySelector('.top');
    const deco = el('div', 'rig-panel-deco');
    deco.append(jewel());
    const knobs = el('div', 'rig-knobs');
    for (const [name, v] of [['Gain', 8], ['Tone', 6], ['Volume', 7]] as [string, number][]) knobs.append(knob(name, v));
    deco.append(knobs);
    top?.querySelector('.spacer')?.before(deco);
    const vu = el('div', 'rig-vu');
    vu.append(vuMeter('L'), vuMeter('R'));
    const tr = ed.querySelector('.transport');
    const after = tr?.querySelector('.busy') ?? tr?.querySelector('.pos');
    if (after) after.after(vu); else tr?.append(vu);
  }
  if (card && !lib && !ed && !card.querySelector('.rig-grille')) {
    card.classList.add('rig-card');
    card.prepend(grille(true));
  }
  watchPlay(ed?.querySelector<HTMLElement>('.transport .play') ?? null);
}

/** The pilot jewel and VU meters follow the play button (▶ / ❚❚); the audio engine is never touched */
function watchPlay(btn: HTMLElement | null) {
  if (btn === watchedPlay) return;
  playObserver?.disconnect(); playObserver = null;
  watchedPlay = btn;
  const sync = () => document.body.classList.toggle('rig-playing', !!watchedPlay?.isConnected && !!watchedPlay.textContent?.includes('❚❚'));
  if (btn) {
    playObserver = new MutationObserver(sync);
    playObserver.observe(btn, { childList: true, characterData: true, subtree: true });
  }
  sync();
}

// ---------- tubes warming up ----------
function boot() {
  document.querySelector('.rig-boot')?.remove();
  for (const t of bootTimers) clearTimeout(t);
  bootTimers = [];
  const b = el('div', 'rig-boot');
  b.setAttribute('aria-hidden', 'true');
  const tubes = el('div', 'rig-tubes');
  for (let i = 0; i < 4; i++) {
    const t = el('div', 'rig-tube');
    t.style.setProperty('--d', `${i * 0.18}s`);
    t.innerHTML = `<svg viewBox="0 0 40 92" width="40" height="92"><path d="M8 78 L8 26 C8 10 14 4 20 4 C26 4 32 10 32 26 L32 78 Z" class="rig-tube-glass"/>
<rect x="12" y="30" width="16" height="34" rx="2" class="rig-tube-plate"/><line x1="20" y1="22" x2="20" y2="70" class="rig-tube-fil"/>
<rect x="5" y="78" width="30" height="12" rx="2" class="rig-tube-base"/><path d="M14 8 C12 14 11 20 11 28" class="rig-tube-shine"/></svg>`;
    tubes.append(t);
  }
  b.append(tubes, el('div', 'rig-boot-text', 'Standby · tubes warming up'));
  document.body.append(b);
  const end = () => { b.classList.add('out'); bootTimers.push(window.setTimeout(() => b.remove(), 450)); };
  b.addEventListener('click', end);
  bootTimers.push(window.setTimeout(() => b.classList.add('ready'), reducedMotion() ? 200 : 1300));
  bootTimers.push(window.setTimeout(end, reducedMotion() ? 700 : 2000));
}

// ---------- on / off ----------
function mount(withBoot: boolean) {
  if (mounted) return;
  const app = root();
  if (!app) return;
  mounted = true;
  decorate();
  appObserver = new MutationObserver(() => decorate());
  appObserver.observe(app, { childList: true });
  if (withBoot) boot();
}

function unmount() {
  if (!mounted) return;
  mounted = false;
  appObserver?.disconnect(); appObserver = null;
  watchPlay(null);
  for (const t of bootTimers) clearTimeout(t);
  bootTimers = [];
  document.body.classList.remove('rig-playing');
  document.querySelectorAll('.rig-panel-deco, .rig-grille, .rig-vu, .rig-boot').forEach((e) => e.remove());
  document.querySelectorAll('.rig-card').forEach((e) => e.classList.remove('rig-card'));
}

export function initRigTheme() {
  const check = (fresh: boolean) => { if (currentTheme().id === ID) mount(fresh); else unmount(); };
  window.addEventListener('bts-theme', () => check(true));
  // warm up once per visit when the page loads with the rig on; always when switching to it
  const start = () => {
    let first = true;
    try { first = sessionStorage.getItem('bts-rig-warm') !== '1'; sessionStorage.setItem('bts-rig-warm', '1'); } catch { /* ignore */ }
    check(first);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else setTimeout(start, 0);
}
