import { h } from './ui';
import { icon } from './icons';
import './dock.css';

export type DockPanel = 'Mixer' | 'Practice';

/** The gear and the panels it opens. Mixer and practice controls stay mounted, so closing a panel keeps its state. */
export function buildDock({ mixer, speed, controls, extra, onOpen }: {
  mixer: HTMLElement;
  speed: HTMLElement;
  controls: HTMLElement[];
  /** shown under the practice buttons */
  extra?: HTMLElement;
  /** a panel is about to open: close anything else that is in the way */
  onOpen?: () => void;
}) {
  const dock = h('section', { class: 'song-dock', 'aria-label': 'Song controls' });
  const settings = controls.find(c => c.classList.contains('corner-menu'));
  const gear = () => settings?.querySelector<HTMLButtonElement>('.corner-btn');
  const actions = h('div', { class: 'dock-actions' }, ...controls.filter(c => c !== settings));
  const playback = h('div', { class: 'dock-playback' }, speed, actions, extra);
  const panels = new Map<DockPanel, HTMLElement>();
  let close = () => {};

  function addPanel(name: DockPanel, content: HTMLElement) {
    const back = h('button', { class: 'dock-back', 'aria-label': 'Back to settings', onclick: () => { close(); gear()?.click(); } }, '‹ Back');
    const dismiss = h('button', { class: 'dock-close', 'aria-label': 'Close ' + name, onclick: () => { close(); gear()?.focus(); } }, '×');
    const panel = h('div', { class: 'dock-panel hidden', tabindex: '-1', role: 'dialog', 'aria-label': name },
      h('div', { class: 'dock-heading' }, back, h('strong', null, name), dismiss), content);
    dock.append(panel);
    panels.set(name, panel);
  }

  function open(name: DockPanel) {
    const panel = panels.get(name)!;
    close();
    if (gear()?.classList.contains('on')) gear()!.click();
    onOpen?.();
    panel.classList.remove('hidden');
    panel.focus({ preventScroll: true });
    const editor = dock.closest<HTMLElement>('.editor');
    const outside = (e: Event) => { if (!dock.contains(e.target as Node)) close(); };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
      gear()?.focus();
    };
    editor?.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape, true);
    close = () => {
      editor?.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape, true);
      panel.classList.add('hidden');
      close = () => {};
    };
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
  return Object.assign(dock, { open });
}

/** Beside Play: what is changing the playback (loop, speed). Shown only while it is; a tap turns it off. */
export function buildPlayChips({ loopOff, speedReset }: { loopOff: () => void; speedReset: () => void }) {
  const loop = h('button', { class: 'play-chip loop-chip', title: 'Looping. Tap to stop looping', 'aria-label': 'Turn loop off', onclick: loopOff },
    icon('loop'), h('span', { class: 'chip-text' }, 'Loop'));
  const speed = h('button', { class: 'play-chip speed-chip', title: 'Tap for full speed', onclick: speedReset });
  const el = h('span', { class: 'play-chips' }, loop, speed);
  const update = (looping: boolean, percent: number) => {
    loop.hidden = !looping;
    speed.hidden = percent === 100;
    speed.textContent = percent + '%';
    speed.setAttribute('aria-label', `Speed ${percent}%, tap for full speed`);
    el.hidden = loop.hidden && speed.hidden;
  };
  update(false, 100);
  return { el, update };
}

/** Phones: while the song plays, the header and the instrument strip slide away (css: .chrome-away). */
export function autoHide(root: HTMLElement, isPhone = () => window.matchMedia('(max-width: 640px)').matches) {
  let playing = false, editing = false, timer = 0;
  const show = () => { clearTimeout(timer); root.classList.remove('chrome-away'); };
  const hideIn = (ms: number) => {
    show();
    if (!playing || editing || !isPhone()) return;
    timer = window.setTimeout(() => {
      if (!isPhone()) return;
      const top = root.querySelector<HTMLElement>(':scope > .top');
      if (top) root.style.setProperty('--top-h', top.offsetHeight + 'px');
      root.classList.add('chrome-away');
    }, ms);
  };
  return {
    setPlaying(on: boolean) { if (on !== playing) { playing = on; hideIn(1500); } },
    setEditing(on: boolean) { editing = on; hideIn(1500); },
    /** a tap on the tab brings them back for a moment */
    tap() { if (playing) hideIn(4000); },
    destroy: show,
  };
}
