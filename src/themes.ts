// Interface themes. Each sets CSS variables (style.css) and the colors used to draw the tab.
export interface Theme { id: string; label: string; score: { main: string; secondary: string; staff: string; bar: string } }
export const THEMES: Theme[] = [
  { id: 'night', label: 'Night (default)', score: { main: '#e7e9ee', secondary: '#9aa3b2', staff: '#4a5160', bar: '#4a5160' } },
  { id: 'aero', label: 'Frutiger Aero', score: { main: '#06284a', secondary: '#2b5674', staff: '#7fb6d8', bar: '#5c9cc4' } },
  { id: 'evil', label: 'Frutiger Evil', score: { main: '#ffe4df', secondary: '#e09a94', staff: '#7a2c2c', bar: '#c8342a' } },
  { id: 'mac', label: 'Mac', score: { main: '#1d1d1f', secondary: '#6e6e73', staff: '#c7c7cc', bar: '#6c9bd8' } },
  { id: 'metro', label: 'Frutiger Metro', score: { main: '#ffffff', secondary: '#a6a6a6', staff: '#555555', bar: '#666666' } },
  { id: 'cottage', label: 'Cottagecore', score: { main: '#4a3a28', secondary: '#8a7558', staff: '#cdb98f', bar: '#b8a174' } },
  { id: 'luna', label: 'Desktop 2001', score: { main: '#000000', secondary: '#555555', staff: '#a0a0a0', bar: '#316ac5' } },
  { id: 'console', label: 'Console dashboard', score: { main: '#0d1020', secondary: '#4a5070', staff: '#a3a9c6', bar: '#3a5cff' } },
];
const KEY = 'bts-theme';
export function currentTheme(): Theme {
  let id = 'night';
  try { id = localStorage.getItem(KEY) || 'night'; } catch { /* ignore */ }
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}
export function applyTheme(id?: string) {
  if (id) try { localStorage.setItem(KEY, id); } catch { /* ignore */ }
  const t = currentTheme();
  if (t.id === 'night') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t.id;
  window.dispatchEvent(new CustomEvent('bts-theme', { detail: t }));
  return t;
}
/** Theme menu: a button that opens a panel above everything else (the tab cursor can't show through it) */
export function themePicker(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'theme-pick';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.title = 'Theme';
  btn.setAttribute('aria-label', 'Theme');
  const label = () => {
    btn.textContent = '🎨';
    const n = document.createElement('span'); n.className = 'theme-name'; n.textContent = ' ' + currentTheme().label + ' ▾';
    btn.append(n);
  };
  label();
  let panel: HTMLDivElement | null = null;
  const close = () => {
    panel?.remove(); panel = null;
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', esc, true);
  };
  const outside = (e: Event) => { if (panel && !panel.contains(e.target as Node) && e.target !== btn) close(); };
  const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  btn.addEventListener('click', () => {
    if (panel) { close(); return; }
    panel = document.createElement('div');
    panel.className = 'theme-menu';
    for (const t of THEMES) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'theme-item' + (t.id === currentTheme().id ? ' on' : '');
      const sw = document.createElement('span');
      sw.className = 'theme-swatch';
      sw.style.background = `linear-gradient(135deg, ${t.score.bar} 0 50%, ${t.score.staff} 50%)`;
      item.append(sw, document.createTextNode(t.label));
      item.addEventListener('click', () => { applyTheme(t.id); label(); close(); });
      panel.append(item);
    }
    const r = btn.getBoundingClientRect();
    panel.style.top = Math.round(r.bottom + 6) + 'px';
    const width = 250;
    panel.style.left = Math.round(Math.max(8, Math.min(window.innerWidth - width - 8, r.right - width))) + 'px';
    document.body.append(panel);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', esc, true);
  });
  window.addEventListener('bts-theme', label);
  wrap.append(btn);
  return wrap;
}
