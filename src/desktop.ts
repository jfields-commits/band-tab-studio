// "Desktop 2001": an experimental theme that turns the whole app into an early-2000s PC desktop.
// Windows with blue title bars, a taskbar with a Start menu and clock, desktop icons, a boot screen,
// and Picky, a guitar-pick helper with tips. Everything here only exists while the theme is on.
import { DEMO } from './base';
import { THEMES, applyTheme, currentTheme } from './themes';

const ID = 'luna';
let mounted = false;
let observer: MutationObserver | null = null;
let clockTimer = 0;
let pickyTimer = 0;
const root = () => document.getElementById('app')!;
const narrow = () => matchMedia('(max-width: 640px)').matches;
const touch = () => matchMedia('(pointer: coarse)').matches;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

// an icon slot; the guitar stands for the app's own mark
const iconEl = (cls: string, icon: string) => {
  const e = el('span', cls, icon === '🎸' ? '' : icon);
  if (icon === '🎸') e.append(el('span', 'logo-mark'));
  return e;
};

// ---------- small helpers that drive the normal app ----------
function onLibrary(fn: () => void) {
  if (document.querySelector('.library')) { fn(); return; }
  (document.querySelector('.back-btn') as HTMLElement | null)?.click();
  if (!document.querySelector('.back-btn')) location.hash = '';
  let n = 0;
  const t = setInterval(() => { if (document.querySelector('.library .lib-actions') || ++n > 40) { clearInterval(t); if (document.querySelector('.library')) fn(); } }, 100);
}
function clickText(sel: string, text: string) {
  const b = [...document.querySelectorAll<HTMLElement>(sel)].find((x) => x.textContent?.includes(text));
  b?.click();
  return !!b;
}
function corner(text: string) {
  const btn = document.querySelector<HTMLElement>('.corner-btn');
  if (!btn) return;
  if (!document.querySelector('.corner-panel')) btn.click();
  setTimeout(() => clickText('.corner-item', text), 30);
}

// ---------- dialogs in the style of the era ----------
function xpDialog(title: string, icon: string, message: string, buttons: [string, () => void][] = [['OK', () => {}]]) {
  const back = el('div', 'xp-dialog-back');
  const win = el('div', 'xp-window xp-dialog');
  const bar = titleBar(title, icon, { onClose: () => back.remove(), min: false, max: false });
  const body = el('div', 'xp-dialog-body');
  body.append(iconEl('xp-dialog-icon', icon), el('div', 'xp-dialog-msg', message));
  const row = el('div', 'xp-dialog-buttons');
  for (const [label, fn] of buttons) {
    const b = el('button', '', label);
    b.addEventListener('click', () => { back.remove(); fn(); });
    row.append(b);
  }
  win.append(bar, body, row);
  back.append(win);
  document.body.append(back);
  (row.querySelector('button') as HTMLButtonElement)?.focus();
}

function titleBar(title: string, icon: string, o: { onClose?: () => void; onMin?: () => void; onMax?: () => void; min?: boolean; max?: boolean }) {
  const bar = el('div', 'xp-titlebar');
  const ic = iconEl('xp-ticon', icon);
  const t = el('span', 'xp-ttext', title);
  const btns = el('div', 'xp-tbtns');
  if (o.min !== false) { const b = el('button', 'xp-tb xp-min', ''); b.title = 'Minimize'; b.addEventListener('click', (e) => { e.stopPropagation(); o.onMin?.(); }); btns.append(b); }
  if (o.max !== false) { const b = el('button', 'xp-tb xp-max', ''); b.title = 'Maximize'; b.addEventListener('click', (e) => { e.stopPropagation(); o.onMax?.(); }); btns.append(b); }
  const c = el('button', 'xp-tb xp-close', ''); c.title = 'Close'; c.addEventListener('click', (e) => { e.stopPropagation(); o.onClose?.(); });
  btns.append(c);
  bar.append(ic, t, btns);
  bar.addEventListener('dblclick', () => o.onMax?.());
  return bar;
}

// ---------- windows ----------
function decorate() {
  const lib = document.querySelector<HTMLElement>('.library');
  const ed = document.querySelector<HTMLElement>('.editor');
  const login = document.querySelector<HTMLElement>('#app .card');
  if (lib && !lib.querySelector(':scope > .xp-titlebar')) {
    lib.classList.add('xp-window');
    lib.prepend(titleBar('My Songs - Tabulous', '📁', {
      onMin: () => minimize(lib), onMax: () => lib.classList.toggle('xp-maxed'),
      onClose: () => xpDialog('Tabulous', '🎸', 'You can\'t close the riffs. The riffs close you.', [['OK', () => {}], ['Rock harder', () => picky('That\'s the spirit. 🤘')]]),
    }));
    lib.insertBefore(addressBar(), lib.children[1]);
  }
  if (ed && !ed.querySelector(':scope > .xp-titlebar')) {
    ed.classList.add('xp-window');
    const name = () => (document.querySelector('.title-input') as HTMLInputElement | null)?.value || 'Untitled';
    const bar = titleBar(name() + ' - Tabulous', '🎸', {
      onMin: () => minimize(ed), onMax: () => ed.classList.toggle('xp-maxed'),
      onClose: () => (document.querySelector('.back-btn') as HTMLElement | null)?.click(),
    });
    ed.prepend(bar, menuBar());
    const sync = () => { const t = bar.querySelector('.xp-ttext'); if (t) t.textContent = name() + ' - Tabulous'; renderTasks(); };
    document.querySelector('.title-input')?.addEventListener('change', sync);
    setTimeout(sync, 300);
  }
  if (login && !login.closest('.xp-window') && !login.querySelector('.xp-titlebar') && !lib && !ed) {
    login.classList.add('xp-window', 'xp-login');
    login.prepend(titleBar('Log On to Tabulous', '🔑', { min: false, max: false, onClose: () => xpDialog('Log On', '🔑', 'Nice try. Type the band passcode.') }));
  }
  renderTasks();
}

function addressBar() {
  const bar = el('div', 'xp-address');
  const lab = el('span', 'xp-address-label', 'Address');
  const box = el('div', 'xp-address-box');
  box.append(el('span', '', '📁'), el('span', '', ' C:\\Band\\My Songs'));
  const go = el('button', 'xp-go', '➜ Go');
  go.addEventListener('click', () => picky('You\'re already here. Pick a song!'));
  bar.append(lab, box, go);
  return bar;
}

function menuBar() {
  const bar = el('div', 'xp-menubar');
  const menus: [string, [string, () => void][]][] = [
    ['File', [['Export…', () => corner('Export')], ['Close', () => (document.querySelector('.back-btn') as HTMLElement | null)?.click()]]],
    ['Edit', [['Undo', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))], ['Toggle edit mode', () => document.querySelector<HTMLButtonElement>('.edit-toggle')?.click()]]],
    ['Play', [['Play / pause', () => (document.querySelector('.transport .play') as HTMLElement | null)?.click()], ['Metronome', () => clickText('.dock-actions button', 'Metronome')], ['Count in', () => clickText('.dock-actions button', 'Count in')]]],
    ['Tools', [...(DEMO ? [] : [['Audio → tab', () => clickText('.drawer-tabs button', 'Audio')] as [string, () => void]]), ['Versions', () => corner('Versions')], ['Instrument settings', () => (document.querySelector('.track.active .track-head .mini') as HTMLElement | null)?.click()]]],
    ['Help', [['Keyboard shortcuts', () => clickText('.drawer-tabs button', 'Shortcuts')], ['Ask Picky', () => picky(nextTip())], ['About Tabulous', about]]],
  ];
  let open: HTMLElement | null = null;
  const closeAll = () => { open?.remove(); open = null; bar.querySelectorAll('.xp-menu.on').forEach((m) => m.classList.remove('on')); };
  for (const [name, items] of menus) {
    const m = el('button', 'xp-menu', name);
    m.addEventListener('click', (e) => {
      e.stopPropagation();
      const was = m.classList.contains('on');
      closeAll();
      if (was) return;
      m.classList.add('on');
      const dd = el('div', 'xp-dropdown');
      for (const [label, fn] of items) { const it = el('button', 'xp-dd-item', label); it.addEventListener('click', () => { closeAll(); fn(); }); dd.append(it); }
      const r = m.getBoundingClientRect();
      dd.style.left = r.left + 'px'; dd.style.top = r.bottom + 'px';
      document.body.append(dd);
      dd.style.left = Math.max(0, Math.min(r.left, innerWidth - dd.offsetWidth - 4)) + 'px';
      open = dd;
    });
    bar.append(m);
  }
  document.addEventListener('pointerdown', (e) => { if (open && !open.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.xp-menu')) closeAll(); }, true);
  return bar;
}

function about() {
  xpDialog('About Tabulous', '🎸', 'Tabulous\nMillennium Riff Edition\nVersion 2001.12 (Build 0420)\n\nThis product is licensed to:\nThe Band\n\nPhysical memory available to riffs: 640K (should be enough for anybody)');
}

const minimized = new Set<HTMLElement>();
function minimize(w: HTMLElement) { w.classList.add('xp-minimized'); minimized.add(w); renderTasks(); }
function restore(w: HTMLElement) { w.classList.remove('xp-minimized'); minimized.delete(w); renderTasks(); }

// ---------- taskbar ----------
let taskbar: HTMLElement | null = null;
let startMenu: HTMLElement | null = null;
let badgeObserver: MutationObserver | null = null;
/** How much of the taskbar's right end Netlify's "Powered by Netlify" badge covers, in px (0 = no badge: it doesn't always show) */
export function badgeWidth(bar: DOMRect, screenWidth: number): number {
  const isBadge = (e: Element) => e.tagName === 'IFRAME' || /netlify/i.test(`${e.tagName} ${e.id} ${e.getAttribute('class') ?? ''}`);
  const found = [...document.querySelectorAll('iframe'), ...(document.elementsFromPoint?.(screenWidth - 100, bar.top + bar.height / 2) ?? []).filter(isBadge)];
  let room = 0;
  for (const e of found) {
    const r = e.getBoundingClientRect(), st = getComputedStyle(e);
    if (r.width < 20 || r.height < 10 || r.width > screenWidth * 0.8 || st.visibility === 'hidden' || st.display === 'none' || st.opacity === '0') continue;
    if (r.bottom > bar.top && r.top < bar.bottom && r.right > screenWidth / 2) room = Math.max(room, screenWidth - r.left);
  }
  return Math.ceil(room);
}
/** Phones: the clock sits at the right edge, and steps aside only while the badge is there */
function clearBadge() {
  taskbar?.style.setProperty('--xp-badge', (narrow() ? badgeWidth(taskbar.getBoundingClientRect(), innerWidth) : 0) + 'px');
}
const clearBadgeSoon = () => { clearBadge(); setTimeout(clearBadge, 700); };
function buildTaskbar() {
  taskbar = el('div', 'xp-taskbar');
  const start = el('button', 'xp-start');
  start.append(iconEl('xp-start-flag', '🎸'), el('span', 'xp-start-text', 'start'));
  start.addEventListener('click', (e) => { e.stopPropagation(); toggleStart(); });
  const quick = el('div', 'xp-quick');
  for (const [ic, tip, fn] of [['📁', 'My Songs', () => onLibrary(() => {})], ['💬', 'Bug / idea', () => onLibrary(() => (document.querySelector('.feedback-btn') as HTMLElement | null)?.click())]] as [string, string, () => void][]) {
    const b = el('button', 'xp-quick-btn', ic); b.title = tip; b.addEventListener('click', fn); quick.append(b);
  }
  const tasks = el('div', 'xp-tasks');
  const tray = el('div', 'xp-tray');
  const vol = el('span', 'xp-tray-ic', '🔊'); vol.title = 'Volume';
  vol.addEventListener('click', () => picky('Turn it up. Louder. No, louder.'));
  const shield = el('span', 'xp-tray-ic', '🛡️'); shield.title = 'Your riffs might be at risk';
  shield.addEventListener('click', () => xpDialog('Security Center', '🛡️', 'Your riffs may be at risk!\n\nRiff protection: ON\nPalm-mute firewall: ON\nAutomatic updates: Claude checks every evening'));
  const clock = el('span', 'xp-clock');
  const tick = () => {
    const now = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    clock.textContent = narrow() ? now.replace(/\s?[AP]\.?M\.?$/i, '') : now; // no room for AM/PM on phones
    clearBadge();
  };
  tick(); clockTimer = window.setInterval(tick, 15000);
  clock.title = new Date().toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  tray.append(vol, shield, clock);
  taskbar.append(start, quick, tasks, tray);
  document.body.append(taskbar);
  document.addEventListener('pointerdown', closeStartOutside, true);
  // the badge is added to the page after it loads, and can be taken away again
  badgeObserver = new MutationObserver(clearBadgeSoon);
  badgeObserver.observe(document.documentElement, { childList: true });
  badgeObserver.observe(document.body, { childList: true });
  window.addEventListener('resize', clearBadgeSoon);
  clearBadgeSoon();
}
function renderTasks() {
  const tasks = taskbar?.querySelector('.xp-tasks');
  if (!tasks) return;
  tasks.innerHTML = '';
  for (const w of document.querySelectorAll<HTMLElement>('.library.xp-window, .editor.xp-window')) {
    let name = w.querySelector('.xp-ttext')?.textContent ?? 'Tabulous';
    if (narrow()) name = name.replace(/ - Tabulous$/, '');
    const b = el('button', 'xp-task' + (w.classList.contains('xp-minimized') ? '' : ' on'));
    b.append(iconEl('', w.classList.contains('editor') ? '🎸' : '📁'), el('span', 'xp-task-name', name));
    b.addEventListener('click', () => (w.classList.contains('xp-minimized') ? restore(w) : minimize(w)));
    tasks.append(b);
  }
}

function closeStartOutside(e: Event) {
  if (startMenu && !startMenu.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.xp-start')) closeStart();
}
function closeStart() { startMenu?.remove(); startMenu = null; taskbar?.querySelector('.xp-start')?.classList.remove('on'); }
function toggleStart() {
  if (startMenu) { closeStart(); return; }
  taskbar?.querySelector('.xp-start')?.classList.add('on');
  const who = document.querySelector('.who')?.textContent?.replace('Signed in as ', '').trim() || 'Band member';
  const m = el('div', 'xp-startmenu');
  const head = el('div', 'xp-sm-head');
  head.append(iconEl('xp-sm-avatar', '🎸'), el('b', '', who));
  const left = el('div', 'xp-sm-left'), right = el('div', 'xp-sm-right');
  const item = (parent: HTMLElement, icon: string, label: string, sub: string, fn: () => void) => {
    const b = el('button', 'xp-sm-item');
    const tx = el('span', 'xp-sm-tx'); tx.append(el('b', '', label)); if (sub) tx.append(el('small', '', sub));
    b.append(el('span', 'xp-sm-ic', icon), tx);
    b.addEventListener('click', () => { closeStart(); fn(); });
    parent.append(b);
  };
  item(left, '📁', 'My Songs', DEMO ? 'All your tabs' : 'All the band\'s tabs', () => onLibrary(() => {}));
  item(left, '📝', 'New song', 'Start a blank tab', () => onLibrary(() => (document.querySelector('.lib-actions .primary') as HTMLElement | null)?.click()));
  item(left, '⇪', 'Import tab', 'Guitar Pro or MusicXML', () => onLibrary(() => clickText('.lib-actions button', 'Import')));
  if (!DEMO) item(left, '💬', 'Bug / idea', 'Claude fixes these every evening', () => onLibrary(() => (document.querySelector('.feedback-btn') as HTMLElement | null)?.click()));
  left.append(el('div', 'xp-sm-sep'));
  item(left, '📎', 'Picky', 'Tips from your guitar pick', () => picky(nextTip()));
  right.append(el('div', 'xp-sm-rhead', 'Display themes'));
  for (const t of THEMES) {
    const b = el('button', 'xp-sm-ritem' + (t.id === currentTheme().id ? ' on' : ''), t.label.replace(/^(Y2K|Experimental) · /, ''));
    b.addEventListener('click', () => { closeStart(); applyTheme(t.id); });
    right.append(b);
  }
  const foot = el('div', 'xp-sm-foot');
  const logoff = el('button', 'xp-sm-off', '🔑 Log Off');
  logoff.addEventListener('click', () => { closeStart(); xpDialog('Log Off Tabulous', '🔑', 'Are you sure you want to log off?', [['Log Off', () => onLibrary(() => (document.querySelector('.signout') as HTMLElement | null)?.click())], ['Cancel', () => {}]]); });
  const off = el('button', 'xp-sm-power', '⏻ Turn Off Computer');
  off.addEventListener('click', () => { closeStart(); shutdown(); });
  foot.append(logoff, off);
  const cols = el('div', 'xp-sm-cols'); cols.append(left, right);
  m.append(head, cols, foot);
  document.body.append(m);
  startMenu = m;
}

function shutdown() {
  const s = el('div', 'xp-safe');
  s.append(el('div', 'xp-safe-text', 'It is now safe to turn off\nyour band.'), el('div', 'xp-safe-hint', '(click anywhere to keep rocking)'));
  s.addEventListener('click', () => { s.remove(); boot(); });
  document.body.append(s);
}

// ---------- desktop icons ----------
let icons: HTMLElement | null = null;
function buildIcons() {
  icons = el('div', 'xp-icons');
  const icon = (ic: string, label: string, fn: () => void) => {
    const b = el('button', 'xp-icon');
    b.append(iconEl('xp-icon-img', ic), el('span', 'xp-icon-label', label));
    b.addEventListener('click', () => { icons!.querySelectorAll('.xp-icon').forEach((x) => x.classList.remove('sel')); b.classList.add('sel'); if (touch()) fn(); });
    b.addEventListener('dblclick', () => { if (!touch()) fn(); });
    icons!.append(b);
  };
  icon('📁', 'My Songs', () => onLibrary(() => {}));
  icon('🎸', 'Tabulous', () => onLibrary(() => {}));
  if (!DEMO) icon('💬', 'Bug or idea', () => onLibrary(() => (document.querySelector('.feedback-btn') as HTMLElement | null)?.click()));
  icon('🗑️', 'Recycle Bin', () => xpDialog('Recycle Bin', '🗑️', 'The Recycle Bin is empty.\n\nNobody throws away a riff.'));
  icon('📀', 'Burned mix CD', () => applyTheme('burn'));
  document.body.append(icons);
}

// ---------- Picky, the helpful guitar pick ----------
const TIPS = [
  'It looks like you\'re writing a breakdown. Would you like help making it heavier?',
  'Tip: Practice at the bottom left has the metronome, count-in and a speed trainer.',
  'Tip: click ⚙ next to a track to change its amp, pedals and tuning.',
  'Tip: changed a bar that repeats? Look for "Apply to matching bars" in the corner.',
  'Tip: drop a Guitar Pro file on Import tab to bring in a song from Songsterr.',
  'Found a bug? Start → Bug / idea. Claude reads them every evening.',
  ...(DEMO ? [] : ['Did you know? Everyone in the band sees your edits live.']),
  'Tip: Space plays and pauses. Arrow keys move the cursor.',
];
let tipIdx = 0;
const nextTip = () => TIPS[(tipIdx++) % TIPS.length];
let pickyEl: HTMLElement | null = null;
let quietTimer = 0;
const PICK_SVG = `<svg viewBox="0 0 64 72" width="56" height="63" aria-hidden="true"><defs><linearGradient id="pk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb347"/><stop offset="1" stop-color="#e2621b"/></linearGradient></defs>
<path d="M32 70 C20 58 4 40 4 22 C4 9 16 2 32 2 C48 2 60 9 60 22 C60 40 44 58 32 70 Z" fill="url(#pk)" stroke="#9c3d0b" stroke-width="2"/>
<ellipse cx="22" cy="24" rx="7" ry="8" fill="#fff" stroke="#9c3d0b" stroke-width="1.5"/><ellipse cx="42" cy="24" rx="7" ry="8" fill="#fff" stroke="#9c3d0b" stroke-width="1.5"/>
<circle class="pk-eye" cx="24" cy="26" r="3.2" fill="#222"/><circle class="pk-eye" cx="44" cy="26" r="3.2" fill="#222"/>
<path d="M20 12 Q24 8 29 12" stroke="#9c3d0b" stroke-width="2" fill="none"/><path d="M35 12 Q40 8 44 12" stroke="#9c3d0b" stroke-width="2" fill="none"/>
<path d="M22 40 Q32 50 42 40" stroke="#5a1f00" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M14 8 Q22 4 28 6" stroke="#fff" stroke-opacity=".6" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;
function picky(text: string, open = true) {
  if (!pickyEl) {
    pickyEl = el('div', 'xp-picky');
    const bubble = el('div', 'xp-balloon');
    const close = el('button', 'xp-balloon-x', '×'); close.title = 'Hide Picky';
    close.addEventListener('click', () => { pickyEl?.remove(); pickyEl = null; try { sessionStorage.setItem('bts-picky', 'off'); } catch { /* ignore */ } });
    const msg = el('div', 'xp-balloon-msg');
    const more = el('button', 'xp-balloon-more', 'Another tip');
    more.addEventListener('click', () => { msg.textContent = nextTip(); });
    const ask = el('button', 'xp-balloon-more', 'Ask Picky…');
    ask.addEventListener('click', () => window.dispatchEvent(new CustomEvent('bts-picky-open')));
    bubble.append(close, el('b', '', 'Picky says:'), msg, more, ...(DEMO ? [] : [ask]));
    const body = el('button', 'xp-picky-body');
    body.title = 'Picky';
    body.innerHTML = PICK_SVG;
    body.addEventListener('click', () => { pickyEl?.classList.toggle('quiet'); if (!pickyEl?.classList.contains('quiet')) msg.textContent = nextTip(); });
    pickyEl.append(bubble, body);
    document.body.append(pickyEl);
  }
  pickyEl.classList.toggle('quiet', !open);
  const m = pickyEl.querySelector('.xp-balloon-msg');
  if (m) m.textContent = text;
  pickyEl.classList.remove('hop'); void pickyEl.offsetWidth; pickyEl.classList.add('hop');
  // tuck the speech bubble away after a while so it never sits on the tab for long
  clearTimeout(quietTimer);
  quietTimer = window.setTimeout(() => pickyEl?.classList.add('quiet'), 12000);
}

// ---------- boot screen ----------
function boot(done?: () => void) {
  const b = el('div', 'xp-boot');
  const logo = el('div', 'xp-boot-logo');
  logo.append(iconEl('xp-boot-mark', '🎸'), el('span', 'xp-boot-name', 'Tabulous'), el('span', 'xp-boot-ed', 'Millennium Riff Edition'));
  const bar = el('div', 'xp-boot-bar'); bar.append(el('div', 'xp-boot-blocks'));
  b.append(logo, bar, el('div', 'xp-boot-copy', 'Copyright © 2001 The Band. No rights reserved.'));
  document.body.append(b);
  setTimeout(() => { b.classList.add('out'); setTimeout(() => { b.remove(); done?.(); }, 450); }, 1900);
}

// ---------- on / off ----------
function mount(withBoot: boolean) {
  if (mounted) return;
  mounted = true;
  buildTaskbar();
  buildIcons();
  decorate();
  observer = new MutationObserver(() => decorate());
  observer.observe(root(), { childList: true, subtree: false });
  const greet = () => { if (sessionStorage.getItem('bts-picky') !== 'off') pickyTimer = window.setTimeout(() => picky('Hi! I\'m Picky. It looks like you\'re making a riff. Click me any time for tips.', !narrow()), 900); }; // phones: the balloon waits for a tap
  if (withBoot) boot(greet); else greet();
}
function unmount() {
  if (!mounted) return;
  mounted = false;
  observer?.disconnect(); observer = null;
  badgeObserver?.disconnect(); badgeObserver = null;
  window.removeEventListener('resize', clearBadgeSoon);
  clearInterval(clockTimer); clearTimeout(pickyTimer);
  closeStart();
  document.removeEventListener('pointerdown', closeStartOutside, true);
  for (const s of ['.xp-taskbar', '.xp-icons', '.xp-picky', '.xp-dialog-back', '.xp-dropdown', '.xp-safe', '.xp-boot']) document.querySelectorAll(s).forEach((e) => e.remove());
  taskbar = null; icons = null; pickyEl = null;
  for (const w of document.querySelectorAll('.xp-window')) {
    w.querySelectorAll(':scope > .xp-titlebar, :scope > .xp-menubar, :scope > .xp-address').forEach((e) => e.remove());
    w.classList.remove('xp-window', 'xp-maxed', 'xp-minimized', 'xp-login');
  }
}

export function initDesktopTheme() {
  const check = (fresh: boolean) => { if (currentTheme().id === ID) mount(fresh); else unmount(); };
  window.addEventListener('bts-theme', () => check(true));
  // the login screen and song views are swapped into #app; decorate whatever is showing
  const start = () => check(true);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else setTimeout(start, 0);
}
