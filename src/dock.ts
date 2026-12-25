import { h } from './ui';
import './dock.css';

/** Keep mixer and playback controls mounted so that closing a panel preserves its state. */
export function buildDock({ mixer, speed, controls, extra }: {
  mixer: HTMLElement;
  speed: HTMLElement;
  controls: HTMLElement[];
  /** shown under the practice buttons */
  extra?: HTMLElement;
}) {
  const dock = h('section', { class: 'song-dock', 'aria-label': 'Song controls' });
  const settings = controls.find(c => c.classList.contains('corner-menu'));
  const actions = h('div', { class: 'dock-actions' }, ...controls.filter(c => c !== settings));
  const playback = h('div', { class: 'dock-playback' }, speed, actions, extra);
  let active: HTMLButtonElement | undefined;
  let close = () => {};

  function addPanel(name: string, content: HTMLElement) {
    const toggle = h('button', { class: 'dock-toggle', 'aria-expanded': 'false' }, name);
    const dismiss = h('button', { 'aria-label': 'Close ' + name, onclick: () => { close(); toggle.focus(); } }, '×');
    const panel = h('div', { class: 'dock-panel hidden' },
      h('div', { class: 'dock-heading' }, h('strong', null, name), dismiss), content);
    dock.append(toggle, panel);
    toggle.addEventListener('click', () => {
      const collapse = active === toggle;
      close();
      if (collapse) return;
      settings?.querySelector<HTMLButtonElement>('.corner-btn.on')?.click();
      active = toggle;
      toggle.setAttribute('aria-expanded', 'true');
      panel.classList.remove('hidden');
      const editor = dock.closest<HTMLElement>('.editor');
      const outside = (e: Event) => { if (!dock.contains(e.target as Node)) close(); };
      const escape = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        close();
        toggle.focus();
      };
      editor?.addEventListener('pointerdown', outside, true);
      editor?.addEventListener('keydown', escape, true);
      close = () => {
        editor?.removeEventListener('pointerdown', outside, true);
        editor?.removeEventListener('keydown', escape, true);
        toggle.setAttribute('aria-expanded', 'false');
        panel.classList.add('hidden');
        active = undefined;
        close = () => {};
      };
    });
  }

  addPanel('Mixer', mixer);
  addPanel('Practice', playback);
  mixer.addEventListener('click', e => {
    if ((e.target as Element).closest('.track-head button.mini')) close();
  }, true);
  actions.addEventListener('click', e => {
    if ((e.target as Element).closest('button:not(.toggle)')) close();
  });
  if (settings) {
    settings.addEventListener('click', () => close(), true);
    dock.append(settings);
  }
  return dock;
}
