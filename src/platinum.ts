// "Platinum desktop": an experimental theme that turns the whole app into a late-90s platinum desktop.
// A menu bar across the top (with a guitar-pick menu), pinstriped windows with close, zoom and collapse
// boxes, a Finder-style song window with icons, and a smiling-monitor boot screen with an extension parade.
// All art is original (CSS + inline SVG). Everything here only exists while the theme is on.
import './platinum.css';
import { THEMES, applyTheme, currentTheme } from './themes';

const ID = 'macos9';
let mounted = false;
let ac: AbortController | null = null;
let observer: MutationObserver | null = null;
const listObservers = new Set<MutationObserver>();
const timers = new Set<number>();
let clockTimer = 0;
let menubar: HTMLElement | null = null;
let openMenu: HTMLElement | null = null;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const later = (fn: () => void, ms: number) => { const t = window.setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; };
const sig = () => ({ signal: ac!.signal });
const q = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);

// ---------- helpers that drive the normal app ----------
function onLibrary(fn: () => void) {
  if (q('.library')) { fn(); return; }
  q('.back-btn')?.click();
  if (!q('.back-btn')) location.hash = '';
  let n = 0;
  const t = window.setInterval(() => {
    if (!mounted || q('.library .lib-actions') || ++n > 40) { clearInterval(t); timers.delete(t); if (mounted && q('.library')) fn(); }
  }, 100);
  timers.add(t);
}
function clickText(sel: string, text: string) {
  const b = [...document.querySelectorAll<HTMLElement>(sel)].find((x) => x.textContent?.includes(text));
  b?.click();
  return !!b;
}
function corner(text: string) {
  const btn = q('.corner-btn');
  if (!btn) return;
  if (!q('.corner-panel')) btn.click();
  later(() => clickText('.corner-item', text), 30);
}
const back = () => q('.back-btn')?.click();
const feedback = () => onLibrary(() => q('.feedback-btn')?.click());
const inEditor = () => !!q('.editor');
const inLibrary = () => !!q('.library');

// ---------- original art ----------
const PICK_SVG = `<svg class="pt-pick" viewBox="0 0 20 22" width="16" height="18" aria-hidden="true"><path d="M10 21C6 17 1.5 11.5 1.5 6.5 1.5 3 5 1 10 1s8.5 2 8.5 5.5C18.5 11.5 14 17 10 21z" fill="#3a3a52"/><path d="M8.2 5.5h3.6v4.6a2.2 2.2 0 1 1-1.2-2V7H8.2z" fill="#e8e8f0"/></svg>`;
// a smiling CRT monitor on a desk with a little guitar leaning on it
const MONITOR_SVG = `<svg viewBox="0 0 120 104" width="120" height="104" aria-hidden="true">
<rect x="8" y="4" width="92" height="72" rx="8" fill="#e6e1d6" stroke="#000" stroke-width="2.5"/>
<rect x="18" y="12" width="72" height="50" rx="5" fill="#5c6f8c" stroke="#000" stroke-width="2"/>
<path d="M38 27v7M70 27v7" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
<path d="M40 44q14 11 28 0" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/>
<rect x="22" y="66" width="18" height="3" rx="1.5" fill="#8a857a"/><circle cx="88" cy="68" r="2.2" fill="#3fbf3f"/>
<path d="M36 76h36l6 12H30z" fill="#d4cfc3" stroke="#000" stroke-width="2"/>
<rect x="18" y="88" width="72" height="10" rx="3" fill="#e6e1d6" stroke="#000" stroke-width="2"/>
<g transform="rotate(-16 104 70)"><rect x="101.5" y="20" width="5" height="44" fill="#6b3a1e" stroke="#000" stroke-width="1.5"/><rect x="100.5" y="12" width="7" height="10" rx="1.5" fill="#222"/>
<path d="M104 60c-9 0-11 7-8 12-4 4-3 13 8 13s12-9 8-13c3-5 1-12-8-12z" fill="#c0392b" stroke="#000" stroke-width="2"/><circle cx="104" cy="71" r="3" fill="#222"/></g></svg>`;
const DISK_SVG = `<svg viewBox="0 0 40 30" width="40" height="30" aria-hidden="true"><path d="M3 10l5-7h24l5 7z" fill="#cfcfd8" stroke="#000"/><rect x="3" y="10" width="34" height="16" fill="#e4e4ea" stroke="#000"/><rect x="7" y="18" width="10" height="2" fill="#3fbf3f"/><path d="M22 19h12" stroke="#777" stroke-width="2" stroke-dasharray="1 1"/></svg>`;
const TRASH_SVG = `<svg viewBox="0 0 30 36" width="30" height="36" aria-hidden="true"><rect x="4" y="4" width="22" height="4" rx="1" fill="#d8d8e0" stroke="#000"/><rect x="11" y="1" width="8" height="3" fill="#d8d8e0" stroke="#000"/><path d="M6 8h18l-2 26H8z" fill="#e8e8ee" stroke="#000"/><path d="M11 12v18M15 12v18M19 12v18" stroke="#777"/></svg>`;

// ---------- windows ----------
function titleBar(title: string, o: { onClose?: () => void; onZoom?: () => void; onShade?: () => void; boxes?: boolean }) {
  const bar = el('div', 'pt-titlebar');
  const mk = (cls: string, label: string, fn?: () => void) => {
    const b = el('button', 'pt-box ' + cls);
    b.type = 'button'; b.title = label; b.setAttribute('aria-label', label);
    b.addEventListener('click', (e) => { e.stopPropagation(); fn?.(); });
    return b;
  };
  const left = el('div', 'pt-tl');
  left.append(mk('pt-close', 'Close window', o.onClose));
  const mid = el('div', 'pt-tmid');
  mid.append(el('span', 'pt-ttext', title));
  const right = el('div', 'pt-tr');
  if (o.boxes !== false) right.append(mk('pt-zoom', 'Zoom', o.onZoom), mk('pt-shade', 'Collapse', o.onShade));
  bar.append(left, mid, right);
  bar.addEventListener('dblclick', (e) => { if (!(e.target as HTMLElement).closest('button')) o.onShade?.(); });
  return bar;
}

function dialog(title: string, body: string | HTMLElement, buttons: [string, () => void | boolean][] = [['OK', () => {}]], icon = '') {
  const backEl = el('div', 'pt-dialog-back');
  const win = el('div', 'pt-dialog');
  win.setAttribute('role', 'dialog'); win.setAttribute('aria-label', title);
  const close = () => backEl.remove();
  const content = el('div', 'pt-dialog-body');
  if (typeof body === 'string') { if (icon) content.append(el('div', 'pt-dialog-icon', icon)); content.append(el('div', 'pt-dialog-msg', body)); }
  else content.append(body);
  const row = el('div', 'pt-dialog-buttons');
  buttons.forEach(([label, fn], i) => {
    const b = el('button', i === 0 ? 'pt-default' : '', label);
    b.type = 'button';
    b.addEventListener('click', () => { if (fn() !== false) close(); });
    row.prepend(b); // the default button sits at the right
  });
  win.append(titleBar(title, { onClose: close, boxes: false }), content, row);
  backEl.append(win);
  backEl.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  document.body.append(backEl);
  row.querySelector<HTMLButtonElement>('.pt-default')?.focus();
  return close;
}

function about() {
  const box = el('div', 'pt-about');
  const art = el('div', 'pt-about-art'); art.innerHTML = MONITOR_SVG;
  const tx = el('div', 'pt-dialog-msg', 'Band Tab Studio\nPlatinum Edition 9.0.4\n\nBuilt-in memory: 64 MB\nRiff memory: 640 MB (virtual)\nLargest unused block: room for one more solo');
  box.append(art, tx);
  dialog('About Band Tab Studio', box);
}

/** Appearance control panel: the theme picker in platinum style */
function appearance() {
  const box = el('div', 'pt-appearance');
  box.append(el('div', 'pt-group-label', 'Theme'));
  const group = el('div', 'pt-group');
  let pick = currentTheme().id;
  for (const t of THEMES) {
    const l = el('label', 'pt-radio');
    const i = el('input'); i.type = 'radio'; i.name = 'pt-theme'; i.value = t.id; i.checked = t.id === pick;
    i.addEventListener('change', () => { pick = t.id; });
    const sw = el('span', 'pt-swatch'); sw.style.background = `linear-gradient(135deg, ${t.score.bar} 0 50%, ${t.score.staff} 50%)`;
    l.append(i, sw, document.createTextNode(t.label.replace(/^(Y2K|Experimental) · /, '')));
    group.append(l);
  }
  box.append(group);
  dialog('Appearance', box, [['OK', () => { if (pick !== currentTheme().id) later(() => applyTheme(pick), 0); }], ['Cancel', () => {}]]);
  group.querySelector<HTMLInputElement>('input:checked')?.scrollIntoView({ block: 'nearest' });
}

function shade(w: HTMLElement) { w.classList.toggle('pt-shaded'); }

function decorate() {
  const lib = q('.library');
  const ed = q('.editor');
  const card = q('#app .card');
  if (lib && !lib.querySelector(':scope > .pt-titlebar')) {
    lib.classList.add('pt-window');
    const list = lib.querySelector<HTMLElement>('.song-list');
    let view = 'icons';
    try { view = localStorage.getItem('bts-pt-view') || 'icons'; } catch { /* ignore */ }
    list?.classList.toggle('pt-listview', view === 'list');
    const head = el('div', 'pt-finder-head');
    const count = el('span', '', '');
    head.append(count, el('span', '', 'Band HD: room for every riff'));
    const upd = () => { const n = lib.querySelectorAll('.song').length; count.textContent = `${n} item${n === 1 ? '' : 's'}`; };
    upd();
    if (list) { const mo = new MutationObserver(upd); mo.observe(list, { childList: true }); listObservers.add(mo); }
    lib.prepend(titleBar('My Songs', {
      onClose: () => dialog('Band Tab Studio', 'The song window can\'t be closed while the band is still writing.\n\nTry the collapse box at the top right instead.', [['OK', () => {}]], '🎸'),
      onZoom: () => lib.classList.toggle('pt-zoomed'), onShade: () => shade(lib),
    }), head);
    lib.append(el('div', 'pt-grow'));
  }
  if (ed && !ed.querySelector(':scope > .pt-titlebar')) {
    ed.classList.add('pt-window');
    const name = () => q<HTMLInputElement>('.title-input')?.value || 'Untitled';
    const bar = titleBar(name(), { onClose: back, onZoom: () => ed.classList.toggle('pt-zoomed'), onShade: () => shade(ed) });
    ed.prepend(bar);
    const sync = () => { const t = bar.querySelector('.pt-ttext'); if (t) t.textContent = name(); };
    q('.title-input')?.addEventListener('change', sync, sig());
    later(sync, 300);
  }
  if (card && !card.querySelector('.pt-titlebar') && !lib && !ed) {
    card.classList.add('pt-window', 'pt-login');
    card.prepend(titleBar('Log In', { boxes: false, onClose: () => dialog('Log In', 'Type your name and the band passcode first.', [['OK', () => {}]], '🔑') }));
  }
}

// ---------- the menu bar ----------
type Item = [string, () => void, boolean?] | null; // [label, action, disabled]
function menus(): [string, string, () => Item[]][] {
  return [
    ['pick', PICK_SVG, () => [
      ['About Band Tab Studio…', about],
      null,
      ['Appearance…', appearance],
      ['My Songs', () => onLibrary(() => {})],
      ['Bug / idea…', feedback],
    ]],
    ['File', 'File', () => [
      ['New Song…', () => onLibrary(() => q('.lib-actions .primary')?.click())],
      ['Example Song', () => onLibrary(() => clickText('.lib-actions button', 'Example'))],
      ['Import Tab…', () => onLibrary(() => clickText('.lib-actions button', 'Import'))],
      null,
      ['Export…', () => corner('Export'), !inEditor()],
      ['Tempo and Notes…', () => corner('Tempo'), !inEditor()],
      ['Close Window', back, !inEditor()],
      null,
      ['Log Out…', logOut],
    ]],
    ['Edit', 'Edit', () => [
      ['Undo', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })), !inEditor()],
      ['Toggle edit mode', () => document.querySelector<HTMLButtonElement>('.edit-toggle')?.click(), !inEditor()],
      ['Instrument Settings…', () => q('.track.active .track-head .mini')?.click(), !inEditor()],
    ]],
    ['View', 'View', () => inLibrary() ? [
      [(isList() ? '   ' : '✓ ') + 'as Icons', () => setView('icons')],
      [(isList() ? '✓ ' : '   ') + 'as List', () => setView('list')],
    ] : [
      ['Audio → Tab', () => clickText('.drawer-tabs button', 'Audio'), !inEditor()],
      ['Versions', () => clickText('.dock-actions button', 'Versions'), !inEditor()],
      ['Keyboard Shortcuts', () => clickText('.drawer-tabs button', 'Shortcuts'), !inEditor()],
    ]],
    ['Special', 'Special', () => [
      ['Play / Pause', () => q('.transport .play')?.click(), !inEditor()],
      ['Metronome', () => corner('Metronome'), !inEditor()],
      ['Count In', () => corner('Count in'), !inEditor()],
      ['High-Quality Sound', () => corner('High-quality'), !inEditor()],
      null,
      ['Empty Trash…', () => dialog('Trash', 'The Trash is empty.\n\nNobody throws away a riff.', [['OK', () => {}]], '🗑️')],
      ['Restart', () => boot(true)],
      ['Shut Down', shutDown],
    ]],
    ['Help', 'Help', () => [
      ['Keyboard Shortcuts', () => clickText('.drawer-tabs button', 'Shortcuts'), !inEditor()],
      ['Report a Bug or Idea…', feedback],
      null,
      ['About Band Tab Studio…', about],
    ]],
  ];
}
const isList = () => !!q('.library .song-list.pt-listview');
function setView(v: 'icons' | 'list') {
  q('.library .song-list')?.classList.toggle('pt-listview', v === 'list');
  try { localStorage.setItem('bts-pt-view', v); } catch { /* ignore */ }
}
function closeMenus() {
  openMenu?.remove(); openMenu = null;
  menubar?.querySelectorAll('.pt-menu.on').forEach((m) => m.classList.remove('on'));
}
function showMenu(m: HTMLElement, items: Item[]) {
  closeMenus();
  m.classList.add('on');
  const dd = el('div', 'pt-dropdown');
  dd.setAttribute('role', 'menu');
  for (const it of items) {
    if (!it) { dd.append(el('div', 'pt-dd-sep')); continue; }
    const b = el('button', 'pt-dd-item', it[0]);
    b.type = 'button'; b.setAttribute('role', 'menuitem');
    if (it[2]) b.disabled = true;
    b.addEventListener('click', () => { closeMenus(); it[1](); });
    dd.append(b);
  }
  document.body.append(dd);
  const r = m.getBoundingClientRect();
  dd.style.left = Math.max(0, Math.min(window.innerWidth - dd.offsetWidth, r.left)) + 'px';
  dd.style.top = r.bottom + 'px';
  openMenu = dd;
}
function buildMenubar() {
  menubar = el('div', 'pt-menubar');
  menubar.setAttribute('role', 'menubar');
  for (const [id, label, items] of menus()) {
    const m = el('button', 'pt-menu' + (id === 'pick' ? ' pt-menu-pick' : ''));
    m.type = 'button';
    if (id === 'pick') { m.innerHTML = label; m.setAttribute('aria-label', 'Band menu'); } else m.textContent = label;
    m.addEventListener('click', (e) => { e.stopPropagation(); if (m.classList.contains('on')) closeMenus(); else showMenu(m, items()); });
    // like the real thing: once a menu is open, sliding across the bar opens the others
    m.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && openMenu && !m.classList.contains('on')) showMenu(m, items()); });
    menubar.append(m);
  }
  menubar.append(el('div', 'pt-mb-spacer'));
  const clock = el('span', 'pt-clock');
  const tick = () => {
    clock.textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    clock.title = new Date().toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  };
  tick(); clockTimer = window.setInterval(tick, 15000);
  const app = el('button', 'pt-menu pt-appmenu');
  app.type = 'button';
  app.append(el('span', 'pt-app-ic', '🎸'), el('span', 'pt-app-name', 'Band Tab Studio'));
  app.addEventListener('click', (e) => {
    e.stopPropagation();
    if (app.classList.contains('on')) { closeMenus(); return; }
    const wins = [...document.querySelectorAll<HTMLElement>('.pt-window:not(.pt-login)')];
    showMenu(app, [
      ['Hide Band Tab Studio', () => wins.forEach((w) => w.classList.add('pt-shaded')), !wins.length],
      ['Show All', () => wins.forEach((w) => w.classList.remove('pt-shaded')), !wins.length],
      null,
      ['✓ 🎸 Band Tab Studio', () => {}],
    ]);
    if (openMenu) { openMenu.style.left = ''; openMenu.style.right = '0px'; }
  });
  menubar.append(clock, app);
  document.body.append(menubar);
}
function logOut() {
  dialog('Log Out', 'Are you sure you want to log out?', [['Log Out', () => onLibrary(() => q('.signout')?.click())], ['Cancel', () => {}]], '🔑');
}
function shutDown() {
  const s = el('div', 'pt-off');
  const box = el('div', 'pt-off-box');
  box.append(el('div', 'pt-off-msg', 'It is now safe to switch off your band.'));
  const again = el('button', 'pt-default', 'Restart');
  again.type = 'button';
  again.addEventListener('click', () => { s.remove(); boot(true); });
  box.append(again);
  s.append(box);
  document.body.append(s);
  again.focus();
}

// ---------- desktop icons ----------
function buildIcons() {
  const icons = el('div', 'pt-icons');
  const icon = (art: string, label: string, fn: () => void, cls = '') => {
    const b = el('button', 'pt-icon ' + cls);
    b.type = 'button';
    const img = el('span', 'pt-icon-img'); img.innerHTML = art;
    b.append(img, el('span', 'pt-icon-label', label));
    b.addEventListener('click', () => { icons.querySelectorAll('.pt-icon').forEach((x) => x.classList.remove('sel')); b.classList.add('sel'); });
    b.addEventListener('dblclick', fn);
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fn(); } });
    icons.append(b);
  };
  icon(DISK_SVG, 'Band HD', () => onLibrary(() => {}));
  icon('<span class="pt-emoji">📁</span>', 'My Songs', () => onLibrary(() => {}));
  icon('<span class="pt-emoji">💬</span>', 'Bug or idea', feedback);
  icon(TRASH_SVG, 'Trash', () => dialog('Trash', 'The Trash is empty.\n\nNobody throws away a riff.', [['OK', () => {}]], '🗑️'), 'pt-trash');
  document.body.append(icons);
}

// ---------- boot: smiling monitor, welcome box, extension parade ----------
function boot(force = false) {
  if (!force) {
    try { if (sessionStorage.getItem('bts-pt-booted')) return; sessionStorage.setItem('bts-pt-booted', '1'); } catch { /* ignore */ }
  }
  document.querySelectorAll('.pt-boot').forEach((b) => b.remove());
  const b = el('div', 'pt-boot');
  b.setAttribute('aria-hidden', 'true');
  const art = el('div', 'pt-boot-art'); art.innerHTML = MONITOR_SVG;
  b.append(art);
  document.body.append(b);
  const remove = () => { b.classList.add('out'); later(() => b.remove(), 350); };
  b.addEventListener('click', remove);
  later(() => {
    art.remove();
    const w = el('div', 'pt-welcome');
    w.innerHTML = '<div class="pt-welcome-title">Band Tab Studio</div><div class="pt-welcome-sub">Starting up…</div><div class="pt-welcome-bar"><i></i></div>';
    b.append(w);
    const parade = el('div', 'pt-parade');
    b.append(parade);
    ['🎸', '🥁', '🎹', '🎤', '🔊', '🎚️', '🎛️', '🎧', '🪕', '🎼'].forEach((ic, i) => later(() => parade.append(el('span', '', ic)), 110 * i));
  }, 900);
  later(remove, 2500);
}

// ---------- on / off ----------
function mount(fresh: boolean) {
  if (mounted) return;
  mounted = true;
  ac = new AbortController();
  buildMenubar();
  buildIcons();
  decorate();
  observer = new MutationObserver(() => decorate());
  observer.observe(document.getElementById('app')!, { childList: true });
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    if (openMenu && !openMenu.contains(t) && !t.closest?.('.pt-menu')) closeMenus();
  }, { capture: true, signal: ac.signal });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openMenu) closeMenus(); }, sig());
  window.addEventListener('resize', closeMenus, sig());
  boot(fresh);
}
function unmount() {
  if (!mounted) return;
  mounted = false;
  ac?.abort(); ac = null;
  observer?.disconnect(); observer = null;
  listObservers.forEach((o) => o.disconnect()); listObservers.clear();
  clearInterval(clockTimer);
  timers.forEach((t) => { clearTimeout(t); clearInterval(t); }); timers.clear();
  closeMenus();
  document.querySelectorAll('.pt-menubar, .pt-icons, .pt-dialog-back, .pt-dropdown, .pt-boot, .pt-off').forEach((e) => e.remove());
  menubar = null;
  for (const w of document.querySelectorAll('.pt-window')) {
    w.querySelectorAll(':scope > .pt-titlebar, :scope > .pt-finder-head, :scope > .pt-grow').forEach((e) => e.remove());
    w.classList.remove('pt-window', 'pt-zoomed', 'pt-shaded', 'pt-login');
  }
  document.querySelectorAll('.pt-listview').forEach((e) => e.classList.remove('pt-listview'));
}

export function initPlatinumTheme() {
  const check = (fresh: boolean) => { if (currentTheme().id === ID) mount(fresh); else unmount(); };
  window.addEventListener('bts-theme', () => check(true));
  const start = () => check(false);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else setTimeout(start, 0);
}
