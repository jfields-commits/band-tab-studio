// "Console dashboard": an experimental theme in the style of an early-2000s black-and-green console menu.
// A pulsing energy core with metal conduits (original art), the actions and songs as glowing capsules hanging
// off it, a short boot sequence and, with a keyboard or mouse, a bottom bar of hints that really work.
// It only decorates what the app shows (nothing here changes how the app works) and removes everything
// it added when another theme is picked.
import { DEMO } from './base';
import './console.css';
import { currentTheme } from './themes';

const ID = 'console';
let mounted = false;
let appObserver: MutationObserver | null = null;
let listObserver: MutationObserver | null = null;
let watchedList: HTMLElement | null = null;
let playObserver: MutationObserver | null = null;
let watchedPlay: HTMLElement | null = null;
let clockTimer = 0;
let bootTimers: number[] = [];
let screen = '';
const root = () => document.getElementById('app');

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const click = (sel: string) => { const b = document.querySelector<HTMLElement>(sel); b?.click(); return !!b; };
const clickText = (sel: string, text: string) => { const b = [...document.querySelectorAll<HTMLElement>(sel)].find((x) => x.textContent?.includes(text)); b?.click(); return !!b; };
const modalOpen = () => !!document.querySelector('.modal-back');

// ---------- ambient background ----------
// left %, top %, size px, seconds, drift x px, drift y px
const GLOWS: [number, number, number, number, number, number][] = [
  [8, 20, 420, 38, 60, 40], [92, 14, 300, 46, -50, 50], [70, 82, 520, 52, -70, -40], [18, 92, 340, 44, 60, -30],
];
function buildBackground() {
  const bg = el('div', 'cn-bg');
  bg.setAttribute('aria-hidden', 'true');
  for (const [x, y, s, d, dx, dy] of GLOWS) {
    const o = el('i', 'cn-glow');
    o.style.cssText = `left:${x}%;top:${y}%;width:${s}px;height:${s}px;--dx:${dx}px;--dy:${dy}px;animation-duration:${d}s;animation-delay:${-d / 2}s`;
    bg.append(o);
  }
  bg.append(el('i', 'cn-hud'), el('i', 'cn-scan'));
  document.body.append(bg);
}

// ---------- the energy core and its conduits ----------
/** Curved metal pipes from the core to the edges, deliberately uneven and lopsided */
const PIPES = [
  'M262 196C318 190 322 232 366 236S420 232 440 234', // out to the right, toward the menu
  'M170 270C150 310 186 330 162 356S122 374 112 394',  // down
  'M134 236C84 244 96 302 48 312S-6 340-30 344',       // lower left
  'M170 112C160 66 112 84 88 52S40 26 14 30',          // up to the left
];
function coreSvg(): string {
  const pipe = (d: string) => `<g fill="none" stroke-linecap="round"><path d="${d}" stroke="#020502" stroke-width="30"/><path d="${d}" stroke="url(#cn-metal)" stroke-width="24"/><path d="${d}" stroke="#e4f5dc" stroke-opacity=".35" stroke-width="3" transform="translate(-3 -5)"/><path d="${d}" stroke="#020502" stroke-width="24" stroke-dasharray="3 34" stroke-linecap="butt" opacity=".75"/><path d="${d}" stroke="#9cff1e" stroke-width="3" stroke-dasharray="26 12 5 12"/></g>`;
  return `<svg viewBox="0 0 400 400" aria-hidden="true" focusable="false"><defs><linearGradient id="cn-metal" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="130" y2="190" spreadMethod="reflect"><stop offset="0" stop-color="#121a10"/><stop offset=".5" stop-color="#76897a"/><stop offset="1" stop-color="#1d2819"/></linearGradient></defs>${PIPES.map(pipe).join('')}<circle cx="200" cy="190" r="100" fill="#050a04" stroke="url(#cn-metal)" stroke-width="16"/><circle cx="200" cy="190" r="111" fill="none" stroke="#9cff1e" stroke-opacity=".45" stroke-width="1.5"/></svg>`;
}
function buildCore(): HTMLElement {
  const scene = el('div', 'cn-scene');
  scene.setAttribute('aria-hidden', 'true');
  const art = el('div', 'cn-art');
  art.innerHTML = '<i class="cn-halo"></i>' + coreSvg() +
    '<i class="cn-core"><i class="cn-plasma"></i><i class="cn-plasma cn-plasma-2"></i><i class="cn-shine"></i></i>' +
    '<svg class="cn-ring" viewBox="0 0 400 400" focusable="false"><circle cx="200" cy="200" r="132" fill="none" stroke="#9cff1e" stroke-width="2" stroke-dasharray="90 40 6 14 6 160" opacity=".7"/><circle cx="200" cy="200" r="146" fill="none" stroke="#9cff1e" stroke-width="7" stroke-dasharray="1.5 9" opacity=".28"/></svg>';
  scene.append(art);
  return scene;
}

// ---------- the button-hint bar ----------
// [key, label, what a click does]; the key is shown only where the keyboard really does the same
type Hint = [key: string, label: string, run: () => void];
function hintsFor(s: string): Hint[] {
  if (s === 'library') return [
    ['Enter', 'Open', () => { (document.querySelector<HTMLElement>('.song.cn-sel .song-info') ?? document.querySelector<HTMLElement>('.song .song-info'))?.click(); }],
    ['', 'New song', () => click('.lib-actions .primary')],
    ['', 'Import', () => clickText('.lib-actions button', 'Import')],
    ...(DEMO ? [] : [['', 'Bug / idea', () => click('.feedback-btn')] as [string, string, () => void]]),
  ];
  if (s === 'editor') return [
    ['Space', 'Play', () => click('.transport .play')],
    ['', 'Back', () => click('.back-btn')],
    ['', 'Edit', () => document.querySelector<HTMLButtonElement>('.edit-toggle')?.click()],
    ['', 'Options', () => click('.corner-btn')],
  ];
  if (s === 'login') return [['Enter', 'Sign in', () => click('#app .card button.primary')]];
  return [];
}
function buildHints() {
  const bar = el('div', 'cn-hints');
  const mark = el('span', 'cn-mark');
  mark.setAttribute('aria-hidden', 'true');
  const where = el('span', 'cn-where');
  const list = el('div', 'cn-hint-list');
  const clock = el('span', 'cn-clock');
  const tick = () => { clock.textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
  tick();
  clockTimer = window.setInterval(tick, 15000);
  bar.append(mark, where, list, clock);
  document.body.append(bar);
}
function renderHints(s: string) {
  const bar = document.querySelector('.cn-hints');
  if (!bar) return;
  const where = bar.querySelector('.cn-where');
  if (where) where.textContent = s === 'library' ? 'Dashboard' : s === 'editor' ? 'Now editing' : s === 'login' ? 'Sign in' : 'System';
  const list = bar.querySelector('.cn-hint-list')!;
  list.innerHTML = '';
  for (const [key, label, run] of hintsFor(s)) {
    const b = el('button', 'cn-hint');
    b.type = 'button';
    b.append(el('span', key ? 'cn-key' : 'cn-node', key), el('span', 'cn-hint-label', label));
    b.addEventListener('click', () => { if (!modalOpen()) run(); });
    list.append(b);
  }
}

// ---------- the selected capsule ----------
function select(song: Element | null) {
  if (!song || song.classList.contains('cn-sel')) return;
  document.querySelectorAll('.song.cn-sel').forEach((s) => s.classList.remove('cn-sel'));
  song.classList.add('cn-sel');
}
function syncList() {
  const list = watchedList;
  if (!list) return;
  const songs = list.querySelectorAll('.song');
  if (songs.length && !list.querySelector('.song.cn-sel')) select(songs[0]);
  const slot = document.querySelector('.cn-slot');
  if (slot) slot.textContent = songs.length ? `${songs.length} ${songs.length === 1 ? 'song' : 'songs'}` : 'Library';
}
function watchList(list: HTMLElement | null) {
  if (list === watchedList) return;
  listObserver?.disconnect(); listObserver = null;
  watchedList = list;
  if (list) {
    listObserver = new MutationObserver(syncList);
    listObserver.observe(list, { childList: true });
    syncList();
  }
}
const onPointerOver = (e: Event) => select((e.target as Element | null)?.closest?.('.library .song') ?? null);
const onFocusIn = (e: Event) => select((e.target as Element | null)?.closest?.('.library .song') ?? null);
/** Arrow keys move between the capsules on the song list, like a console menu; Enter opens (it's a link) */
const onKey = (e: KeyboardEvent) => {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey || modalOpen()) return;
  if (!document.querySelector('.library') || document.querySelector('.theme-menu')) return;
  const t = e.target as HTMLElement | null;
  if (t && (t.matches('input, textarea, select, [contenteditable]') || (t !== document.body && !t.closest('.song')))) return;
  const songs = [...document.querySelectorAll<HTMLElement>('.library .song')];
  if (!songs.length) return;
  const cur = Math.max(0, songs.findIndex((s) => s.classList.contains('cn-sel')));
  const top0 = songs[0].offsetTop;
  const cols = Math.max(1, songs.filter((s) => s.offsetTop === top0).length);
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key]!;
  const next = songs[Math.min(songs.length - 1, Math.max(0, cur + step))];
  e.preventDefault();
  select(next);
  next.querySelector<HTMLElement>('.song-info')?.focus();
  next.scrollIntoView({ block: 'nearest' });
};

// ---------- decorate whatever #app shows ----------
function decorate() {
  const app = root();
  if (!app) return;
  const lib = app.querySelector<HTMLElement>('.library');
  const ed = app.querySelector<HTMLElement>('.editor');
  const card = app.querySelector<HTMLElement>('.card');
  if (lib && !lib.querySelector('.cn-slot')) {
    const h2 = lib.querySelector('.lib-actions h2');
    const head = el('div', 'cn-title');
    h2?.before(head);
    if (h2) head.append(h2);
    head.append(el('span', 'cn-slot', 'Library'));
  }
  if (lib && !lib.querySelector('.cn-scene')) lib.querySelector('.lib-actions')?.before(buildCore());
  watchList(lib?.querySelector<HTMLElement>('.song-list') ?? null);
  watchPlay(ed?.querySelector<HTMLElement>('.transport .play') ?? null);
  const s = lib ? 'library' : ed ? 'editor' : card?.querySelector('input[type=password]') ? 'login' : 'other';
  if (s !== screen) { screen = s; renderHints(s); }
}

/** The first hint says Play or Pause, following the play button */
function watchPlay(btn: HTMLElement | null) {
  if (btn === watchedPlay) return;
  playObserver?.disconnect(); playObserver = null;
  watchedPlay = btn;
  const sync = () => {
    const playing = !!watchedPlay?.isConnected && watchedPlay.classList.contains('playing');
    document.body.classList.toggle('cn-playing', playing);
    const first = document.querySelector('.cn-hints .cn-hint .cn-hint-label');
    if (screen === 'editor' && first) first.textContent = playing ? 'Pause' : 'Play';
  };
  if (btn) {
    playObserver = new MutationObserver(sync);
    playObserver.observe(btn, { childList: true, characterData: true, subtree: true });
  }
  sync();
}

// ---------- boot sequence ----------
function boot() {
  document.querySelector('.cn-boot')?.remove();
  for (const t of bootTimers) clearTimeout(t);
  bootTimers = [];
  const b = el('div', 'cn-boot');
  b.setAttribute('aria-hidden', 'true');
  const logo = el('div', 'cn-ignite');
  logo.append(el('i', 'cn-wave'), el('i', 'cn-seed'));
  b.append(logo, el('div', 'cn-word', 'Tabulous'), el('div', 'cn-sub', 'system menu'));
  document.body.append(b);
  const end = () => { b.classList.add('out'); bootTimers.push(window.setTimeout(() => b.remove(), 300)); };
  b.addEventListener('click', end);
  bootTimers.push(window.setTimeout(end, reducedMotion() ? 600 : 1500));
}

// ---------- on / off ----------
function mount(withBoot: boolean) {
  if (mounted) return;
  const app = root();
  if (!app) return;
  mounted = true;
  screen = '';
  buildBackground();
  buildHints();
  decorate();
  appObserver = new MutationObserver(() => decorate());
  appObserver.observe(app, { childList: true });
  document.addEventListener('pointerover', onPointerOver, true);
  document.addEventListener('focusin', onFocusIn, true);
  document.addEventListener('keydown', onKey);
  if (withBoot) boot();
}

function unmount() {
  if (!mounted) return;
  mounted = false;
  appObserver?.disconnect(); appObserver = null;
  watchList(null);
  watchPlay(null);
  clearInterval(clockTimer); clockTimer = 0;
  for (const t of bootTimers) clearTimeout(t);
  bootTimers = [];
  document.removeEventListener('pointerover', onPointerOver, true);
  document.removeEventListener('focusin', onFocusIn, true);
  document.removeEventListener('keydown', onKey);
  document.body.classList.remove('cn-playing');
  // put the song list heading back where it was before removing the wrapper
  document.querySelectorAll('.cn-title').forEach((t) => { const h2 = t.querySelector('h2'); if (h2) t.before(h2); t.remove(); });
  document.querySelectorAll('.cn-bg, .cn-hints, .cn-boot, .cn-slot, .cn-scene').forEach((e) => e.remove());
  document.querySelectorAll('.cn-sel').forEach((e) => e.classList.remove('cn-sel'));
  screen = '';
}

export function initConsoleTheme() {
  const check = (fresh: boolean) => { if (currentTheme().id === ID) mount(fresh); else unmount(); };
  window.addEventListener('bts-theme', () => check(true));
  // the boot sequence plays once per visit when the page loads with this theme on; always when switching to it
  const start = () => {
    let first = true;
    try { first = sessionStorage.getItem('bts-console-boot') !== '1'; sessionStorage.setItem('bts-console-boot', '1'); } catch { /* ignore */ }
    check(first);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else setTimeout(start, 0);
}
