// Interface themes. Each sets CSS variables (style.css) and the colors used to draw the tab.
export interface Theme { id: string; label: string; score: { main: string; secondary: string; staff: string; bar: string }; swatch?: string }
export const THEMES: Theme[] = [
  { id: 'night', label: 'Night', score: { main: '#e7e9ee', secondary: '#9aa3b2', staff: '#4a5160', bar: '#4a5160' } },
  { id: 'aero', label: 'Frutiger Aero', score: { main: '#06284a', secondary: '#2b5674', staff: '#7fb6d8', bar: '#5c9cc4' } },
  { id: 'evil', label: 'Frutiger Evil', score: { main: '#ffe4df', secondary: '#e09a94', staff: '#7a2c2c', bar: '#c8342a' } },
  { id: 'mac', label: 'Mac', score: { main: '#1d1d1f', secondary: '#6e6e73', staff: '#c7c7cc', bar: '#6c9bd8' } },
  { id: 'metro', label: 'Frutiger Metro', score: { main: '#fff1d6', secondary: '#dcb98c', staff: '#7a5228', bar: '#b9853f' },
    swatch: 'radial-gradient(circle, #ff8a00 0 22%, #0c0602 0 44%, #ff8a00 0 64%, #0c0602 0 74%, #ffab2e 0)' },
  { id: 'cottage', label: 'Cottagecore', score: { main: '#4a3a28', secondary: '#8a7558', staff: '#cdb98f', bar: '#b8a174' } },
  { id: 'luna', label: 'Desktop 2001', score: { main: '#000000', secondary: '#555555', staff: '#a0a0a0', bar: '#316ac5' } },
  { id: 'console', label: 'Console dashboard', score: { main: '#e8ffd9', secondary: '#9fc98a', staff: '#3d5a32', bar: '#66ac22' } },
];
const KEY = 'bts-theme';
/**
 * The theme for someone who never picked one: Console dashboard on a first visit. People who used the app before
 * that became the default keep Night, which they were seeing (signing in leaves a name or token on the device).
 * Saved right away, because a new person has a name too once they have signed in.
 */
function firstTheme(): string {
  const id = localStorage.getItem('bts-name') || localStorage.getItem('bts-token') ? 'night' : 'console';
  localStorage.setItem(KEY, id);
  return id;
}
export function currentTheme(): Theme {
  let id = 'console';
  try { id = localStorage.getItem(KEY) || firstTheme(); } catch { /* ignore */ }
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}
export function applyTheme(id?: string) {
  if (id) try { localStorage.setItem(KEY, id); } catch { /* ignore */ }
  const t = currentTheme();
  if (t.id === 'night') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t.id;
  window.dispatchEvent(new CustomEvent('bts-theme', { detail: t }));
  return t;
}
/** The themes as a list of menu buttons with colour swatches; picking one applies it, then calls onPick */
export function themeList(onPick: (t: Theme) => void): HTMLElement {
  const list = document.createElement('div');
  list.className = 'theme-list';
  for (const t of THEMES) {
    const item = document.createElement('button');
    item.type = 'button';
    const on = t.id === currentTheme().id;
    item.setAttribute('role', 'menuitemradio');
    item.setAttribute('aria-checked', String(on));
    item.className = 'theme-item' + (on ? ' on' : '');
    const sw = document.createElement('span');
    sw.className = 'theme-swatch';
    sw.style.background = t.swatch ?? `linear-gradient(135deg, ${t.score.bar} 0 50%, ${t.score.staff} 50%)`;
    item.append(sw, document.createTextNode(t.label));
    item.addEventListener('click', () => onPick(applyTheme(t.id)));
    list.append(item);
  }
  return list;
}
