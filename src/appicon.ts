// Home Screen icon picker. A web app can't change its icon once it's installed: the phone copies the page's
// apple-touch-icon when the app is added. So the choice is made in the browser first, then the app is added.
// The small script in index.html applies the saved choice while the page loads (keep its default in step with DEFAULT_ICON).
import { asset, BASE } from './base';
import { h, modal, toast } from './ui';

export const ICONS = [
  { id: 'console', label: 'Console' }, { id: 'night', label: 'Night' }, { id: 'aero', label: 'Frutiger Aero' }, { id: 'evil', label: 'Frutiger Evil' },
  { id: 'metro', label: 'Frutiger Metro' }, { id: 'cottage', label: 'Cottagecore' }, { id: 'mac', label: 'Mac' }, { id: 'luna', label: 'Desktop 2001' },
];
export const DEFAULT_ICON = 'console';
const KEY = 'bts-icon', PICKED = 'bts-icon-picked';
export const iconUrl = (id: string) => asset(`/icons/${id}.png`);

export function currentIcon(): string {
  try { const id = localStorage.getItem(KEY); if (ICONS.some((i) => i.id === id)) return id!; } catch { /* ignore */ }
  return DEFAULT_ICON;
}
export function setIcon(id: string) {
  if (!ICONS.some((i) => i.id === id)) return;
  try { localStorage.setItem(KEY, id); } catch { /* ignore */ }
  document.querySelectorAll('link[rel="apple-touch-icon"]').forEach((l) => l.remove());
  document.head.append(h('link', { rel: 'apple-touch-icon', href: iconUrl(id) }));
}
/** Opened from the Home Screen, where the icon can no longer be changed */
export const installed = () => (navigator as any).standalone === true || Boolean(window.matchMedia?.('(display-mode: standalone)').matches);

export function openIconPicker() {
  const link = location.origin + BASE + '#icon';
  if (installed()) {
    modal('Change the app icon', h('div', { class: 'icon-pick' },
      h('p', null, 'Your phone only takes a new icon when the app is added. To change it:'),
      h('ol', null, h('li', null, 'Copy this link and open it in Safari: ', h('b', { class: 'ic-link' }, link)), h('li', null, 'Pick an icon and add Tabulous to your Home Screen'), h('li', null, 'Delete the old one')),
      h('p', { class: 'muted' }, 'Your songs are saved online, so nothing is lost.')), [
      { label: 'Close', onClick: () => {} },
      { label: 'Copy link', primary: true, onClick: async () => { try { await navigator.clipboard.writeText(link); toast('Link copied. Paste it in Safari.'); } catch { toast('Couldn’t copy. Type the link into Safari.'); return false; } } },
    ]);
    return;
  }
  // add it from the main page's address, so the app doesn't open on the picker or a song
  history.replaceState(null, '', BASE);
  const now = currentIcon();
  const grid = h('div', { class: 'ic-grid', role: 'group', 'aria-label': 'Icons' }, ...ICONS.map((i) => h('button', {
    type: 'button', class: 'ic-opt', 'aria-pressed': String(i.id === now),
    onclick: () => {
      if (i.id === currentIcon()) return;
      setIcon(i.id);
      // load the page again with the new icon in it: the surest way for the phone to pick it up
      try { sessionStorage.setItem(PICKED, '1'); location.reload(); } catch { /* the icon is already set on this page */ }
    },
  }, h('img', { src: iconUrl(i.id), alt: '', width: '64', height: '64' }), h('span', null, i.label))));
  modal('Choose your app icon', h('div', { class: 'icon-pick' }, grid,
    h('p', null, 'Then tap your browser’s ', h('b', null, 'Share'), ' button and choose ', h('b', null, 'Add to Home Screen'), '. If Tabulous is already there, delete the old one.')),
  [{ label: 'Done', primary: true, onClick: () => {} }]);
}

/** Call once at start: /#icon opens the picker, and so does the reload after a pick */
export function initIconPicker() {
  let picked = false;
  try { picked = sessionStorage.getItem(PICKED) === '1'; sessionStorage.removeItem(PICKED); } catch { /* ignore */ }
  if (picked || location.hash === '#icon') openIconPicker();
  window.addEventListener('hashchange', () => { if (location.hash === '#icon') openIconPicker(); });
}
