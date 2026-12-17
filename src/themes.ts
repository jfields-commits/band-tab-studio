// Interface themes. Each sets CSS variables (style.css) and the colors used to draw the tab.
export interface Theme { id: string; label: string; score: { main: string; secondary: string; staff: string; bar: string } }
export const THEMES: Theme[] = [
  { id: 'night', label: 'Night (default)', score: { main: '#e7e9ee', secondary: '#9aa3b2', staff: '#4a5160', bar: '#4a5160' } },
  { id: 'aero', label: 'Frutiger Aero', score: { main: '#0b2a4a', secondary: '#3d6585', staff: '#7fb6d8', bar: '#5c9cc4' } },
  { id: 'metro', label: 'Frutiger Metro', score: { main: '#ffffff', secondary: '#a6a6a6', staff: '#555555', bar: '#666666' } },
  { id: 'cottage', label: 'Cottagecore', score: { main: '#4a3a28', secondary: '#8a7558', staff: '#cdb98f', bar: '#b8a174' } },
  { id: 'arcade', label: 'Arcade rock', score: { main: '#fff4e0', secondary: '#ffb86b', staff: '#5b2f8a', bar: '#7a3fb8' } },
  { id: 'basement', label: 'Basement show', score: { main: '#2b2620', secondary: '#6e6552', staff: '#a89c7b', bar: '#8f8466' } },
  // Y2K pack
  { id: 'blades', label: 'Y2K · Blades dashboard', score: { main: '#16200f', secondary: '#4e6b3a', staff: '#a9c48f', bar: '#7cc32a' } },
  { id: 'aqua', label: 'Y2K · Aqua desktop', score: { main: '#111111', secondary: '#5d5d5d', staff: '#b3c7e0', bar: '#2a7fe0' } },
  { id: 'burn', label: 'Y2K · Burned mix CD', score: { main: '#1b1b2a', secondary: '#5a5d72', staff: '#c3b6ea', bar: '#7b3fe4' } },
  { id: 'warped', label: 'Y2K · Warped summer', score: { main: '#0b0b0b', secondary: '#555555', staff: '#9a9a9a', bar: '#ff2e88' } },
  { id: 'lan', label: 'Y2K · LAN party', score: { main: '#b6ffcf', secondary: '#5fae84', staff: '#1f5a4a', bar: '#a8ff00' } },
  { id: 'away', label: 'Y2K · Away message', score: { main: '#0a0a0a', secondary: '#4b5a73', staff: '#a9bbd6', bar: '#2457c8' } },
  { id: 'flip', label: 'Y2K · Flip phone', score: { main: '#1d2026', secondary: '#5d6370', staff: '#c3c7cf', bar: '#ff3e9a' } },
  { id: 'plastic', label: 'Y2K · Plastic guitar tour', score: { main: '#f2f4ff', secondary: '#9aa4d6', staff: '#3a3f7a', bar: '#ff9a1f' } },
  { id: 'skate', label: 'Y2K · Skate video', score: { main: '#1a1a1a', secondary: '#555048', staff: '#a39d90', bar: '#e23b2e' } },
  { id: 'top8', label: 'Y2K · Top 8 profile', score: { main: '#ffffff', secondary: '#ff9fd8', staff: '#5a3d6b', bar: '#ff3fbf' } },
  { id: 'scene', label: 'Y2K · Scene kid', score: { main: '#111111', secondary: '#4b4b4b', staff: '#bdbdbd', bar: '#00e0ff' } },
  { id: 'wheel', label: 'Y2K · Click wheel', score: { main: '#1c1c1e', secondary: '#6e6e73', staff: '#c7c7cc', bar: '#33c76a' } },
  { id: 'tuner', label: 'Y2K · Street tuner', score: { main: '#e9f3ff', secondary: '#8fa6c8', staff: '#2c3a66', bar: '#b04bff' } },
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
    let group = '';
    for (const t of THEMES) {
      const g = t.label.startsWith('Y2K') ? 'Y2K pack' : 'Classic';
      if (g !== group) { group = g; const h = document.createElement('div'); h.className = 'theme-menu-group'; h.textContent = g; panel.append(h); }
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'theme-item' + (t.id === currentTheme().id ? ' on' : '');
      const sw = document.createElement('span');
      sw.className = 'theme-swatch';
      sw.style.background = `linear-gradient(135deg, ${t.score.bar} 0 50%, ${t.score.staff} 50%)`;
      item.append(sw, document.createTextNode(t.label.replace(/^Y2K · /, '')));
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
