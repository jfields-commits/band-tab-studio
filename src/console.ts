// "Console dashboard": an experimental theme in the style of a 2000s game-console system menu.
// Drifting glowing orbs behind translucent panels, songs as memory-card blocks with a selection glow,
// a boot sequence with an original abstract logo, and a bottom bar of button hints that really work.
// It only decorates what the app shows (nothing here changes how the app works) and removes everything
// it added when another theme is picked.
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
const ORBS: [number, number, number, string, number, number, number][] = [
  // left %, top %, size px, color, seconds, drift x px, drift y px
  [12, 18, 340, '#3d5cff', 38, 70, 40], [78, 12, 260, '#8a4dff', 46, -60, 50], [62, 68, 420, '#1fb5ff', 52, -80, -40],
  [22, 78, 300, '#5b3dff', 44, 60, -50], [88, 52, 200, '#3fe0ff', 34, -40, 60], [44, 36, 180, '#b06bff', 40, 50, 40],
  [6, 48, 140, '#47c9ff', 30, 40, -30], [52, 92, 220, '#6a7dff', 48, -50, -40],
];
function buildBackground() {
  const bg = el('div', 'cn-bg');
  bg.setAttribute('aria-hidden', 'true');
  for (const [x, y, s, c, d, dx, dy] of ORBS) {
    const o = el('i', 'cn-orb');
    o.style.cssText = `left:${x}%;top:${y}%;width:${s}px;height:${s}px;--c:${c};--dx:${dx}px;--dy:${dy}px;animation-duration:${d}s,${Math.round(d / 3)}s;animation-delay:${-d / 2}s,${-d / 5}s`;
    bg.append(o);
  }
  bg.append(el('i', 'cn-ribbon'), el('i', 'cn-ribbon cn-ribbon-2'), el('i', 'cn-dust'), el('i', 'cn-dust cn-dust-2'));
  document.body.append(bg);
}

// ---------- the button-hint bar ----------
type Hint = [glyph: string, label: string, run: () => void, pill?: boolean];
function hintsFor(s: string): Hint[] {
  if (s === 'library') return [
    ['✕', 'Open', () => { (document.querySelector<HTMLElement>('.song.cn-sel .song-info') ?? document.querySelector<HTMLElement>('.song .song-info'))?.click(); }],
    ['△', 'New song', () => click('.lib-actions .primary')],
    ['□', 'Import', () => clickText('.lib-actions button', 'Import')],
    ['SELECT', 'Bug / idea', () => click('.feedback-btn'), true],
  ];
  if (s === 'editor') return [
    ['✕', 'Play / pause', () => click('.transport .play')],
    ['○', 'Back', () => click('.back-btn')],
    ['△', 'Edit', () => document.querySelector<HTMLButtonElement>('.edit-toggle')?.click()],
    ['□', 'Options', () => click('.corner-btn')],
  ];
  if (s === 'login') return [['✕', 'Enter', () => click('#app .card button.primary')]];
  return [];
}
function buildHints() {
  const bar = el('div', 'cn-hints');
  const mark = el('span', 'cn-mark');
  mark.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 4; i++) mark.append(el('i'));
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
  if (where) where.textContent = s === 'library' ? 'Memory card' : s === 'editor' ? 'Now editing' : s === 'login' ? 'Sign in' : 'System';
  const list = bar.querySelector('.cn-hint-list')!;
  list.innerHTML = '';
  for (const [g, label, run, pill] of hintsFor(s)) {
    const b = el('button', 'cn-hint');
    b.type = 'button';
    b.append(el('span', 'cn-g' + (pill ? ' cn-g-pill' : ''), g), el('span', 'cn-hint-label', label));
    b.addEventListener('click', () => { if (!modalOpen()) run(); });
    list.append(b);
  }
}

// ---------- memory-card blocks ----------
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
  if (slot) slot.textContent = songs.length ? `Slot 1 · ${songs.length} ${songs.length === 1 ? 'save' : 'saves'}` : 'Slot 1';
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
/** Arrow keys move between the blocks on the song list, like a console menu; Enter opens (it's a link) */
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
    head.append(el('span', 'cn-slot', 'Slot 1'));
  }
  watchList(lib?.querySelector<HTMLElement>('.song-list') ?? null);
  watchPlay(ed?.querySelector<HTMLElement>('.transport .play') ?? null);
  const s = lib ? 'library' : ed ? 'editor' : card?.querySelector('input[type=password]') ? 'login' : 'other';
  if (s !== screen) { screen = s; renderHints(s); }
}

/** The ✕ hint says Play or Pause, following the play button (▶ / ❚❚) */
function watchPlay(btn: HTMLElement | null) {
  if (btn === watchedPlay) return;
  playObserver?.disconnect(); playObserver = null;
  watchedPlay = btn;
  const sync = () => {
    const playing = !!watchedPlay?.isConnected && !!watchedPlay.textContent?.includes('❚❚');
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
  const logo = el('div', 'cn-logo');
  for (let i = 0; i < 4; i++) logo.append(el('i', 'cn-cube'));
  logo.append(el('i', 'cn-flare'));
  const word = el('div', 'cn-word', 'Band Tab Studio');
  const sub = el('div', 'cn-sub', 'system menu');
  b.append(logo, word, sub);
  document.body.append(b);
  const end = () => { b.classList.add('out'); bootTimers.push(window.setTimeout(() => b.remove(), 600)); };
  b.addEventListener('click', end);
  bootTimers.push(window.setTimeout(end, reducedMotion() ? 800 : 2700));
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
  document.querySelectorAll('.cn-bg, .cn-hints, .cn-boot, .cn-slot').forEach((e) => e.remove());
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
