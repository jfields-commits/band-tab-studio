// "Desktop 98": an experimental theme that turns the whole app into a late-90s grey, bevelled PC desktop.
// Teal desktop, navy title bars, a Start button and taskbar with a clock, classic dialogs and a short
// BIOS + splash boot. Everything here only exists while the theme is on, and is removed when it's switched off.
import './desktop98.css';
import { THEMES, applyTheme, currentTheme } from './themes';

const ID = 'win98';
let mounted = false;
let ac: AbortController | null = null;
let observer: MutationObserver | null = null;
const listObservers = new Set<MutationObserver>();
const timers = new Set<number>();
let clockTimer = 0;
let taskbar: HTMLElement | null = null;
let startMenu: HTMLElement | null = null;
let openMenu: HTMLElement | null = null;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const later = (fn: () => void, ms: number) => { const t = window.setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; };
const sig = () => ({ signal: ac!.signal });

// ---------- small helpers that drive the normal app ----------
const q = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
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

// ---------- title bars and dialogs ----------
function titleBar(title: string, icon: string, o: { onClose?: () => void; onMin?: () => void; onMax?: () => void; min?: boolean; max?: boolean; help?: () => void }) {
  const bar = el('div', 'w98-titlebar');
  const t = el('span', 'w98-ttext');
  t.append(el('span', 'w98-ticon', icon), el('span', 'w98-tname', title));
  const btns = el('div', 'w98-tbtns');
  const mk = (cls: string, label: string, fn?: () => void) => {
    const b = el('button', 'w98-tb ' + cls);
    b.type = 'button'; b.title = label; b.setAttribute('aria-label', label);
    b.addEventListener('click', (e) => { e.stopPropagation(); fn?.(); });
    btns.append(b);
  };
  if (o.help) mk('w98-help', 'Help', o.help);
  if (o.min !== false) mk('w98-min', 'Minimize', o.onMin);
  if (o.max !== false) mk('w98-max', 'Maximize', o.onMax);
  mk('w98-close', 'Close', o.onClose);
  bar.append(t, btns);
  bar.addEventListener('dblclick', (e) => { if (!(e.target as HTMLElement).closest('button')) o.onMax?.(); });
  return bar;
}

function dialog(title: string, icon: string, body: string | HTMLElement, buttons: [string, () => void | boolean][] = [['OK', () => {}]]) {
  const backEl = el('div', 'w98-dialog-back');
  const win = el('div', 'w98-dialog');
  win.setAttribute('role', 'dialog'); win.setAttribute('aria-label', title);
  const close = () => backEl.remove();
  const content = el('div', 'w98-dialog-body');
  if (typeof body === 'string') content.append(el('div', 'w98-dialog-icon', icon), el('div', 'w98-dialog-msg', body));
  else content.append(body);
  const row = el('div', 'w98-dialog-buttons');
  for (const [label, fn] of buttons) {
    const b = el('button', '', label);
    b.type = 'button';
    b.addEventListener('click', () => { if (fn() !== false) close(); });
    row.append(b);
  }
  win.append(titleBar(title, icon, { onClose: close, min: false, max: false }), content, row);
  backEl.append(win);
  backEl.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  document.body.append(backEl);
  row.querySelector('button')?.focus();
  return close;
}

function about() {
  dialog('About Band Tab Studio', '🎸', 'Band Tab Studio 98\nSecond Edition (4.10.1998)\n\nThis product is licensed to:\n   The Band\n\nPhysical memory available to riffs:  65,536 KB\nSystem resources:  98% free');
}

/** Display Properties: the theme picker, era style */
function displayProperties() {
  const wrap = el('div', 'w98-props');
  const monitor = el('div', 'w98-monitor');
  const screen = el('div', 'w98-monitor-screen');
  monitor.append(screen, el('div', 'w98-monitor-base'));
  const list = el('div', 'w98-listbox');
  list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Themes'); list.tabIndex = 0;
  let pick = currentTheme().id;
  const paint = () => {
    const t = THEMES.find((x) => x.id === pick)!;
    screen.style.background = `linear-gradient(135deg, ${t.score.bar} 0 50%, ${t.score.staff} 50%)`;
    list.querySelectorAll('.w98-lb-item').forEach((x) => x.classList.toggle('on', (x as HTMLElement).dataset.id === pick));
  };
  for (const t of THEMES) {
    const it = el('div', 'w98-lb-item', t.label.replace(/^(Y2K|Experimental) · /, ''));
    it.dataset.id = t.id; it.setAttribute('role', 'option');
    it.addEventListener('click', () => { pick = t.id; paint(); });
    it.addEventListener('dblclick', () => { closeIt(); applyTheme(t.id); });
    list.append(it);
  }
  list.addEventListener('keydown', (e) => {
    const i = THEMES.findIndex((x) => x.id === pick);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); pick = THEMES[Math.max(0, Math.min(THEMES.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))].id; paint(); }
    if (e.key === 'Enter') { closeIt(); applyTheme(pick); }
  });
  wrap.append(monitor, el('div', 'w98-props-label', 'Theme:'), list);
  paint();
  const closeIt = dialog('Display Properties', '🖥️', wrap, [['OK', () => { if (pick !== currentTheme().id) later(() => applyTheme(pick), 0); }], ['Cancel', () => {}]]);
  list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}

// ---------- menu bars ----------
type Item = [string, () => void] | null;
function menuBar(menus: [string, () => Item[]][]) {
  const bar = el('div', 'w98-menubar');
  for (const [name, items] of menus) {
    const m = el('button', 'w98-menu');
    m.type = 'button';
    m.innerHTML = `<u>${name[0]}</u>${name.slice(1)}`;
    m.addEventListener('click', (e) => {
      e.stopPropagation();
      const was = m.classList.contains('on');
      closeMenus();
      if (was) return;
      m.classList.add('on');
      const dd = el('div', 'w98-dropdown');
      dd.setAttribute('role', 'menu');
      for (const it of items()) {
        if (!it) { dd.append(el('div', 'w98-dd-sep')); continue; }
        const b = el('button', 'w98-dd-item', it[0]);
        b.type = 'button'; b.setAttribute('role', 'menuitem');
        b.addEventListener('click', () => { closeMenus(); it[1](); });
        dd.append(b);
      }
      document.body.append(dd);
      const r = m.getBoundingClientRect();
      dd.style.left = Math.max(2, Math.min(window.innerWidth - dd.offsetWidth - 2, r.left)) + 'px';
      dd.style.top = r.bottom + 'px';
      openMenu = dd;
      (dd.querySelector('button') as HTMLButtonElement | null)?.focus();
    });
    bar.append(m);
  }
  return bar;
}
function closeMenus() {
  openMenu?.remove(); openMenu = null;
  document.querySelectorAll('.w98-menu.on').forEach((m) => m.classList.remove('on'));
}

function libraryMenus() {
  return menuBar([
    ['File', () => [
      ['New song…', () => q('.lib-actions .primary')?.click()],
      ['Example song', () => clickText('.lib-actions button', 'Example')],
      ['Import tab…', () => clickText('.lib-actions button', 'Import')],
      null,
      ['Log Off…', logOff],
    ]],
    ['View', () => [
      [(isIcons() ? '  ' : '• ') + 'Details', () => setView('details')],
      [(isIcons() ? '• ' : '  ') + 'Large Icons', () => setView('icons')],
      null,
      ['Display Properties…', displayProperties],
    ]],
    ['Help', () => [
      ['Report a bug or idea…', feedback],
      null,
      ['About Band Tab Studio', about],
    ]],
  ]);
}
function editorMenus() {
  return menuBar([
    ['File', () => [['Export…', () => corner('Export')], ['Song tempo and notes…', () => corner('Tempo')], null, ['Close', back]]],
    ['Edit', () => [
      ['Undo', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))],
      ['Toggle edit mode', () => document.querySelector<HTMLButtonElement>('.edit-toggle')?.click()],
    ]],
    ['Play', () => [['Play / pause', () => q('.transport .play')?.click()], null, ['Metronome', () => corner('Metronome')], ['Count in', () => corner('Count in')], ['High-quality sound', () => corner('High-quality')]]],
    ['Tools', () => [['Audio → tab', () => clickText('.drawer-tabs button', 'Audio')], ['Versions', () => clickText('.dock-actions button', 'Versions')], ['Instrument settings', () => { const b = q('.track.active .track-head .mini'); if (b) b.click(); }]]],
    ['Help', () => [['Keyboard shortcuts', () => clickText('.drawer-tabs button', 'Shortcuts')], null, ['About Band Tab Studio', about]]],
  ]);
}

const isIcons = () => !!q('.library .song-list.w98-iconview');
function setView(v: 'details' | 'icons') {
  q('.library .song-list')?.classList.toggle('w98-iconview', v === 'icons');
  try { localStorage.setItem('bts-w98-view', v); } catch { /* ignore */ }
}

// ---------- windows ----------
const minimized = new Set<HTMLElement>();
function minimize(w: HTMLElement) { w.classList.add('w98-minimized'); minimized.add(w); renderTasks(); }
function restore(w: HTMLElement) { w.classList.remove('w98-minimized'); minimized.delete(w); renderTasks(); }

function decorate() {
  const lib = q('.library');
  const ed = q('.editor');
  const card = q('#app .card');
  if (lib && !lib.querySelector(':scope > .w98-titlebar')) {
    lib.classList.add('w98-window');
    const list = lib.querySelector<HTMLElement>('.song-list');
    let view = 'details';
    try { view = localStorage.getItem('bts-w98-view') || 'details'; } catch { /* ignore */ }
    list?.classList.toggle('w98-iconview', view === 'icons');
    const address = el('div', 'w98-address');
    const box = el('div', 'w98-address-box');
    box.append(el('span', 'w98-ad-ic', '📁'), el('span', '', 'C:\\BAND\\SONGS'));
    address.append(el('span', 'w98-address-label', 'Address'), box);
    const status = el('div', 'w98-statusbar');
    const count = el('span', 'w98-sb-cell w98-sb-grow');
    const where = el('span', 'w98-sb-cell', '🖥️ Band drive');
    status.append(count, where);
    const upd = () => { const n = lib.querySelectorAll('.song').length; count.textContent = `${n} object(s)`; };
    upd();
    if (list) { const mo = new MutationObserver(upd); mo.observe(list, { childList: true }); listObservers.add(mo); }
    lib.prepend(
      titleBar('My Songs', '📁', {
        onMin: () => minimize(lib), onMax: () => lib.classList.toggle('w98-maxed'),
        onClose: () => dialog('Band Tab Studio', '⚠️', 'This program has performed an illegal riff and will be shut down.\n\nJust kidding. The riffs stay open.', [['OK', () => {}], ['Details >>', () => { dialog('Details', 'ℹ️', 'BANDTAB caused a power chord fault in module AMP.VXD at 0028:C0DE4A11.\nRegisters: E=82 A=110 D=146 G=196 B=246 E=329'); }]]),
      }),
      libraryMenus(), address,
    );
    lib.append(status);
  }
  if (ed && !ed.querySelector(':scope > .w98-titlebar')) {
    ed.classList.add('w98-window');
    const name = () => q<HTMLInputElement>('.title-input')?.value || 'Untitled';
    const bar = titleBar(name() + ' - Band Tab Studio', '🎸', {
      onMin: () => minimize(ed), onMax: () => ed.classList.toggle('w98-maxed'), onClose: back,
    });
    ed.prepend(bar, editorMenus());
    const sync = () => { const t = bar.querySelector('.w98-tname'); if (t) t.textContent = name() + ' - Band Tab Studio'; renderTasks(); };
    q('.title-input')?.addEventListener('change', sync, sig());
    later(sync, 300);
  }
  if (card && !card.querySelector('.w98-titlebar') && !lib && !ed) {
    card.classList.add('w98-window', 'w98-login');
    card.prepend(titleBar('Welcome to Band Tab Studio', '🔑', { min: false, max: false, help: () => dialog('Help', '❓', 'Type your name and the band passcode, then press Enter.'), onClose: () => dialog('Band Tab Studio', 'ℹ️', 'You must log on to rock.') }));
  }
  renderTasks();
}

// ---------- taskbar + Start menu ----------
function buildTaskbar() {
  taskbar = el('div', 'w98-taskbar');
  const start = el('button', 'w98-start');
  start.type = 'button';
  start.setAttribute('aria-label', 'Start menu');
  start.innerHTML = `${FLAG_SVG}<b>Start</b>`;
  start.addEventListener('click', (e) => { e.stopPropagation(); toggleStart(); });
  const quick = el('div', 'w98-quick');
  for (const [ic, tip, fn] of [['📁', 'My Songs', () => onLibrary(() => {})], ['💬', 'Bug / idea', feedback]] as [string, string, () => void][]) {
    const b = el('button', 'w98-quick-btn', ic); b.type = 'button'; b.title = tip; b.setAttribute('aria-label', tip); b.addEventListener('click', fn); quick.append(b);
  }
  const tasks = el('div', 'w98-tasks');
  const tray = el('div', 'w98-tray');
  const modem = el('button', 'w98-tray-ic w98-modem', '📞');
  modem.type = 'button';
  modem.title = 'Band Online: connected at 56,000 bps';
  modem.setAttribute('aria-label', 'Connection status');
  modem.addEventListener('click', dialUp);
  const vol = el('button', 'w98-tray-ic', '🔊'); vol.type = 'button'; vol.title = 'Volume'; vol.setAttribute('aria-label', 'Volume');
  vol.addEventListener('click', () => dialog('Volume Control', '🔊', 'Master volume: 11\n\nThis one goes to eleven.'));
  const clock = el('span', 'w98-clock');
  const tick = () => {
    clock.textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    clock.title = new Date().toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const off = !!q('.top .status.offline');
    modem.classList.toggle('off', off);
    modem.title = off ? 'Band Online: not connected (edits wait on this computer)' : 'Band Online: connected at 56,000 bps';
  };
  tick(); clockTimer = window.setInterval(tick, 5000);
  tray.append(modem, vol, clock);
  taskbar.append(start, quick, tasks, tray);
  document.body.append(taskbar);
}
function dialUp() {
  const off = !!q('.top .status.offline');
  dialog('Connected to Band Online', '📞', off
    ? 'Not connected.\n\nYour edits are kept on this computer and will be sent when the connection is back.'
    : 'Connected at 56,000 bps\nDuration: ' + new Date(performance.now()).toISOString().slice(11, 19) + '\n\nEveryone in the band sees your edits live.', [['OK', () => {}], ['Disconnect', () => dialog('Band Online', '📞', 'Nice try. Your mom needs the phone line, but the riffs need it more.')]]);
}
function renderTasks() {
  const tasks = taskbar?.querySelector('.w98-tasks');
  if (!tasks) return;
  tasks.innerHTML = '';
  for (const w of document.querySelectorAll<HTMLElement>('.library.w98-window, .editor.w98-window')) {
    const name = w.querySelector('.w98-tname')?.textContent ?? 'Band Tab Studio';
    const b = el('button', 'w98-task' + (w.classList.contains('w98-minimized') ? '' : ' on'));
    b.type = 'button';
    b.append(el('span', 'w98-task-ic', w.classList.contains('editor') ? '🎸' : '📁'), el('span', 'w98-task-name', name));
    b.addEventListener('click', () => (w.classList.contains('w98-minimized') ? restore(w) : minimize(w)));
    tasks.append(b);
  }
}
function closeStart() { startMenu?.remove(); startMenu = null; taskbar?.querySelector('.w98-start')?.classList.remove('on'); }
function toggleStart() {
  if (startMenu) { closeStart(); return; }
  closeMenus();
  taskbar?.querySelector('.w98-start')?.classList.add('on');
  const who = q('.who')?.textContent?.replace('Signed in as ', '').trim() || 'Band member';
  const m = el('div', 'w98-startmenu');
  m.setAttribute('role', 'menu');
  const banner = el('div', 'w98-sm-banner');
  banner.innerHTML = '<span><b>BandTab</b>98</span>';
  const items = el('div', 'w98-sm-items');
  const item = (icon: string, label: string, fn: () => void) => {
    const b = el('button', 'w98-sm-item');
    b.type = 'button'; b.setAttribute('role', 'menuitem');
    b.append(el('span', 'w98-sm-ic', icon), el('span', 'w98-sm-label', label));
    b.addEventListener('click', () => { closeStart(); fn(); });
    items.append(b);
  };
  item('📁', 'My Songs', () => onLibrary(() => {}));
  item('📝', 'New song…', () => onLibrary(() => q('.lib-actions .primary')?.click()));
  item('📂', 'Import tab…', () => onLibrary(() => clickText('.lib-actions button', 'Import')));
  item('💬', 'Bug / idea…', feedback);
  items.append(el('div', 'w98-sm-sep'));
  item('🖥️', 'Display themes…', displayProperties);
  item('❓', 'About', about);
  items.append(el('div', 'w98-sm-sep'));
  item('🔑', `Log Off ${who}…`, logOff);
  item('⏻', 'Shut Down…', shutDownDialog);
  m.append(banner, items);
  document.body.append(m);
  startMenu = m;
  (items.querySelector('button') as HTMLButtonElement | null)?.focus();
}
function logOff() {
  dialog('Log Off Band Tab Studio', '🔑', 'Are you sure you want to log off?', [['Yes', () => onLibrary(() => q('.signout')?.click())], ['No', () => {}]]);
}
function shutDownDialog() {
  const box = el('div', 'w98-shutdown');
  box.append(el('div', 'w98-dialog-icon', '🖥️'));
  const opts = el('div', 'w98-radios');
  opts.append(el('div', '', 'What do you want the computer to do?'));
  const radio = (v: string, label: string, on = false) => {
    const l = el('label', 'w98-radio');
    const i = el('input'); i.type = 'radio'; i.name = 'w98-sd'; i.value = v; i.checked = on;
    l.append(i, document.createTextNode(' ' + label));
    opts.append(l);
  };
  radio('off', 'Shut down', true); radio('restart', 'Restart'); radio('practice', 'Restart in practice mode');
  box.append(opts);
  dialog('Shut Down Band Tab Studio', '⏻', box, [['OK', () => {
    const v = (box.querySelector('input:checked') as HTMLInputElement | null)?.value;
    if (v === 'off') powerOff();
    else if (v === 'restart') boot(true);
    else dialog('Practice mode', '🥁', 'Starting in practice mode…\n\nJust kidding. Grab the metronome in the ☰ menu and play it 20 times.');
  }], ['Cancel', () => {}]]);
}
function powerOff() {
  const s = el('div', 'w98-crt-off');
  s.append(el('div', 'w98-crt-line'), el('div', 'w98-crt-msg', 'It\'s now safe to turn off\nyour band.'), el('div', 'w98-crt-hint', '(click anywhere to power on)'));
  s.addEventListener('click', () => { s.remove(); boot(true); });
  document.body.append(s);
}

// ---------- desktop icons ----------
function buildIcons() {
  const icons = el('div', 'w98-icons');
  const icon = (ic: string, label: string, fn: () => void) => {
    const b = el('button', 'w98-icon');
    b.type = 'button';
    b.append(el('span', 'w98-icon-img', ic), el('span', 'w98-icon-label', label));
    b.addEventListener('click', () => { icons.querySelectorAll('.w98-icon').forEach((x) => x.classList.remove('sel')); b.classList.add('sel'); });
    b.addEventListener('dblclick', fn);
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fn(); } });
    icons.append(b);
  };
  icon('🖥️', 'Band PC', () => dialog('Band PC', '🖥️', 'Band drive (C:)\nFree space: plenty of room for riffs\n\nAmps: tube, solid state, and the one in the corner nobody plugs in.'));
  icon('📁', 'My Songs', () => onLibrary(() => {}));
  icon('💬', 'Bug or idea', feedback);
  icon('📞', 'Dial-Up Jam', dialUp);
  icon('🗑️', 'Recycle Bin', () => dialog('Recycle Bin', '🗑️', 'The Recycle Bin is empty.\n\nNobody throws away a riff.'));
  document.body.append(icons);
}

// ---------- boot: BIOS text, then splash ----------
function boot(force = false) {
  if (!force) {
    try { if (sessionStorage.getItem('bts-w98-booted')) return; sessionStorage.setItem('bts-w98-booted', '1'); } catch { /* ignore */ }
  }
  document.querySelectorAll('.w98-boot').forEach((b) => b.remove());
  const b = el('div', 'w98-boot');
  b.setAttribute('aria-hidden', 'true');
  const bios = el('pre', 'w98-bios');
  const lines = ['Band Tab BIOS v4.98', 'Copyright (C) 1998, The Band', '', 'Main Processor : Riff-II 400MHz', 'Memory Testing : 65536K OK', '', 'Detecting amps ........ 4 found', 'Detecting pedals ...... OK', 'Tuning strings ........ Drop D', '', 'Starting Band Tab Studio...'];
  b.append(bios);
  document.body.append(b);
  const remove = () => { b.classList.add('out'); later(() => b.remove(), 300); };
  b.addEventListener('click', remove);
  lines.forEach((ln, i) => later(() => { bios.textContent += ln + '\n'; }, 60 * i));
  later(() => {
    bios.remove();
    const splash = el('div', 'w98-splash');
    splash.innerHTML = `<div class="w98-splash-logo">${FLAG_SVG}<div><small>Band Tab</small><b>Studio<sup>98</sup></b></div></div><div class="w98-splash-bar"></div>`;
    b.append(splash);
  }, 60 * lines.length + 250);
  later(remove, 60 * lines.length + 1700);
}

// a little red electric guitar with a lightning bolt: original art, not anyone's logo
const FLAG_SVG = `<svg class="w98-flag" viewBox="0 0 24 20" width="22" height="18" aria-hidden="true">
<path d="M13.2 7.6l7.4-6.1 1.5 1.6-6.6 7z" fill="#7a4a1c" stroke="#000" stroke-width=".8"/><rect x="19.6" y=".4" width="3.6" height="2.6" rx=".6" transform="rotate(-40 21.4 1.7)" fill="#222"/>
<path d="M9.6 6.2c1.6-.9 3.6-.3 4.2 1.2.5 1.2 2 1.3 2.3 2.6.4 1.8-1.3 3.1-2.6 3.1-1 0-1.5.9-1.6 2-.2 2.2-2.6 3.9-5.4 3.3C3.5 17.8 1.8 15 2.4 12.6c.4-1.6 1.9-2.3 3.2-2.4 1.2-.1 1.7-.8 2-1.8.3-.9 1-1.7 2-2.2z" fill="#d42a1e" stroke="#000" stroke-width=".9"/>
<path d="M6.3 12.6l4.6-3.8M7.6 14l4.4-3.7" stroke="#eee" stroke-width=".9"/><circle cx="8.2" cy="15.6" r=".9" fill="#ffd400"/>
<path d="M2 3.2l2.6-.1-1.3 2.1 2-.1-3.2 3.6.9-2.6-1.7.1z" fill="#ffd400" stroke="#000" stroke-width=".5"/></svg>`;

// ---------- on / off ----------
function mount(fresh: boolean) {
  if (mounted) return;
  mounted = true;
  ac = new AbortController();
  document.documentElement.classList.add('w98-on');
  buildTaskbar();
  buildIcons();
  decorate();
  observer = new MutationObserver(() => decorate());
  observer.observe(document.getElementById('app')!, { childList: true });
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    if (startMenu && !startMenu.contains(t) && !t.closest?.('.w98-start')) closeStart();
    if (openMenu && !openMenu.contains(t) && !t.closest?.('.w98-menu')) closeMenus();
  }, { capture: true, signal: ac.signal });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && (startMenu || openMenu)) { closeStart(); closeMenus(); } }, sig());
  window.addEventListener('resize', () => { closeMenus(); closeStart(); }, sig());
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
  closeStart(); closeMenus();
  document.documentElement.classList.remove('w98-on');
  document.querySelectorAll('.w98-taskbar, .w98-icons, .w98-dialog-back, .w98-dropdown, .w98-startmenu, .w98-boot, .w98-crt-off').forEach((e) => e.remove());
  taskbar = null;
  minimized.clear();
  for (const w of document.querySelectorAll('.w98-window')) {
    w.querySelectorAll(':scope > .w98-titlebar, :scope > .w98-menubar, :scope > .w98-address, :scope > .w98-statusbar').forEach((e) => e.remove());
    w.classList.remove('w98-window', 'w98-maxed', 'w98-minimized', 'w98-login');
  }
  document.querySelectorAll('.w98-iconview').forEach((e) => e.classList.remove('w98-iconview'));
}

export function initDesktop98Theme() {
  const check = (fresh: boolean) => { if (currentTheme().id === ID) mount(fresh); else unmount(); };
  window.addEventListener('bts-theme', () => check(true));
  const start = () => check(false);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else setTimeout(start, 0);
}
