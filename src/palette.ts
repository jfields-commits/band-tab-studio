import { h } from './ui';
import type { BeatData, NoteData, MasterBarData } from './model';

export interface ToolCtx {
  beat: BeatData | null;
  note: NoteData | null; // note on the cursor string
  master: MasterBarData | null;
  drums: boolean;
  /** note shown above the cursor's bar (text on its first beat) */
  barNote?: string;
}
export interface ToolHost {
  setDuration(d: number): void;
  toggleBeat(key: keyof BeatData, value?: unknown): void;
  toggleNote(key: keyof NoteData, value?: unknown): void;
  toggleRest(): void;
  setDynamic(dyn: string | undefined): void;
  setTremolo(v: number | undefined): void;
  barAction(a: 'ro' | 'rc' | 'alt' | 'dbl' | 'ts' | 'tempo' | 'section'): void;
  beatText(): void;
  barNote(): void;
  action(a: 'riff' | 'loop' | 'copy' | 'cut' | 'paste' | 'pasteBars' | 'duplicate' | 'insertBeat' | 'deleteNote' | 'deleteBeat' | 'insertBar' | 'appendBar' | 'deleteBar' | 'fillRests' | 'comment' | 'undo' | 'redo'): void;
}

interface Tool {
  id: string;
  group: string;
  icon: string; // small text/glyph label
  name: string;
  key?: string;
  drums?: boolean; // also shown for drum tracks
  only?: 'notes'; // hide for drum tracks
  active?: (c: ToolCtx) => boolean;
  run: (h: ToolHost) => void;
}

const nb = (k: keyof NoteData, v: unknown = true) => (c: ToolCtx) => !!c.note && (v === true ? !!c.note[k] : c.note[k] === v);
const bb = (k: keyof BeatData, v: unknown = true) => (c: ToolCtx) => !!c.beat && (v === true ? !!c.beat[k] : c.beat[k] === v);

const dur = (d: number, icon: string, name: string, key: string): Tool => ({
  id: 'd' + d, group: 'Rhythm', icon, name, key, drums: true,
  active: (c) => c.beat?.d === d, run: (x) => x.setDuration(d),
});

export const TOOLS: Tool[] = [
  dur(1, '𝅝', 'Whole note', 'Alt+1'), dur(2, '𝅗𝅥', 'Half note', 'Alt+2'), dur(4, '♩', 'Quarter note', 'Alt+4'),
  dur(8, '♪', 'Eighth note', 'Alt+8'), dur(16, '𝅘𝅥𝅯', '16th note', 'Alt+6'), dur(32, '32', '32nd note', 'Alt+3'), dur(64, '64', '64th note', 'Alt+5'),
  { id: 'dot', group: 'Rhythm', icon: '♩.', name: 'Dotted', key: '.', drums: true, active: (c) => c.beat?.dots === 1, run: (x) => x.toggleBeat('dots', 1) },
  { id: 'dd', group: 'Rhythm', icon: '♩..', name: 'Double dotted', drums: true, active: (c) => c.beat?.dots === 2, run: (x) => x.toggleBeat('dots', 2) },
  { id: 'tup3', group: 'Rhythm', icon: '-3-', name: 'Triplet', key: 'T', drums: true, active: bb('tup', 3), run: (x) => x.toggleBeat('tup', 3) },
  { id: 'tup5', group: 'Rhythm', icon: '-5-', name: 'Quintuplet', drums: true, active: bb('tup', 5), run: (x) => x.toggleBeat('tup', 5) },
  { id: 'tup6', group: 'Rhythm', icon: '-6-', name: 'Sextuplet', drums: true, active: bb('tup', 6), run: (x) => x.toggleBeat('tup', 6) },
  { id: 'rest', group: 'Rhythm', icon: '𝄽', name: 'Rest', key: 'R', drums: true, active: (c) => !!c.beat?.rest, run: (x) => x.toggleRest() },
  { id: 'tie', group: 'Rhythm', icon: '⌒', name: 'Tie to previous note', key: 'L', only: 'notes', active: nb('tie'), run: (x) => x.toggleNote('tie') },

  ...(['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff'].map((d): Tool => ({
    id: 'dy' + d, group: 'Dynamics', icon: d, name: `Dynamic ${d}`, drums: true, active: bb('dyn', d), run: (x) => x.setDynamic(d),
  }))),
  { id: 'cres', group: 'Dynamics', icon: '<', name: 'Crescendo', drums: true, active: bb('cres'), run: (x) => x.toggleBeat('cres') },
  { id: 'dec', group: 'Dynamics', icon: '>', name: 'Decrescendo', drums: true, active: bb('dec'), run: (x) => x.toggleBeat('dec') },
  { id: 'fade', group: 'Dynamics', icon: '⟋', name: 'Fade in (volume swell)', active: bb('fadeIn'), run: (x) => x.toggleBeat('fadeIn') },

  { id: 'acc', group: 'Articulation', icon: '>', name: 'Accent', key: 'A', drums: true, active: nb('acc'), run: (x) => x.toggleNote('acc') },
  { id: 'hacc', group: 'Articulation', icon: '^', name: 'Heavy accent', drums: true, active: nb('hacc'), run: (x) => x.toggleNote('hacc') },
  { id: 'st', group: 'Articulation', icon: '•', name: 'Staccato', key: 'K', active: nb('stacc'), run: (x) => x.toggleNote('stacc') },
  { id: 'g', group: 'Articulation', icon: '(0)', name: 'Ghost note', key: 'G', drums: true, active: nb('ghost'), run: (x) => x.toggleNote('ghost') },
  { id: 'x', group: 'Articulation', icon: 'X', name: 'Dead / muted note', key: 'X', only: 'notes', active: nb('dead'), run: (x) => x.toggleNote('dead') },
  { id: 'pm', group: 'Articulation', icon: 'P.M.', name: 'Palm mute', key: 'P', only: 'notes', active: nb('pm'), run: (x) => x.toggleNote('pm') },
  { id: 'lr', group: 'Articulation', icon: 'let ring', name: 'Let ring', key: 'I', only: 'notes', active: nb('lr'), run: (x) => x.toggleNote('lr') },

  { id: 'h', group: 'Legato & slides', icon: 'H/P', name: 'Hammer-on / pull-off to next note', key: 'H', only: 'notes', active: nb('h'), run: (x) => x.toggleNote('h') },
  { id: 'sl', group: 'Legato & slides', icon: '╱', name: 'Legato slide to next note', key: 'S', only: 'notes', active: nb('sl', 'legato'), run: (x) => x.toggleNote('sl', 'legato') },
  { id: 'ss', group: 'Legato & slides', icon: '╱S', name: 'Shift slide to next note', only: 'notes', active: nb('sl', 'shift'), run: (x) => x.toggleNote('sl', 'shift') },
  { id: 'sib', group: 'Legato & slides', icon: '↗•', name: 'Slide in from below', only: 'notes', active: nb('sl', 'inBelow'), run: (x) => x.toggleNote('sl', 'inBelow') },
  { id: 'sia', group: 'Legato & slides', icon: '↘•', name: 'Slide in from above', only: 'notes', active: nb('sl', 'inAbove'), run: (x) => x.toggleNote('sl', 'inAbove') },
  { id: 'sod', group: 'Legato & slides', icon: '•↘', name: 'Slide out downward', only: 'notes', active: nb('sl', 'outDown'), run: (x) => x.toggleNote('sl', 'outDown') },
  { id: 'sou', group: 'Legato & slides', icon: '•↗', name: 'Slide out upward', only: 'notes', active: nb('sl', 'outUp'), run: (x) => x.toggleNote('sl', 'outUp') },

  { id: 'bh', group: 'Bends & vibrato', icon: '⤴½', name: 'Half-step bend', only: 'notes', active: nb('bend', 'half'), run: (x) => x.toggleNote('bend', 'half') },
  { id: 'bf', group: 'Bends & vibrato', icon: '⤴1', name: 'Full bend', key: 'B', only: 'notes', active: nb('bend', 'full'), run: (x) => x.toggleNote('bend', 'full') },
  { id: 'br', group: 'Bends & vibrato', icon: '⤴⤵', name: 'Bend and release', only: 'notes', active: nb('bend', 'fullRelease'), run: (x) => x.toggleNote('bend', 'fullRelease') },
  { id: 'pb', group: 'Bends & vibrato', icon: '↑⤵', name: 'Pre-bend and release', only: 'notes', active: nb('bend', 'prebend'), run: (x) => x.toggleNote('bend', 'prebend') },
  { id: 'v', group: 'Bends & vibrato', icon: '∿', name: 'Vibrato', key: 'V', only: 'notes', active: nb('vib'), run: (x) => x.toggleNote('vib') },
  { id: 'vw', group: 'Bends & vibrato', icon: '≋', name: 'Wide vibrato', only: 'notes', active: nb('wvib'), run: (x) => x.toggleNote('wvib') },
  { id: 'tp8', group: 'Bends & vibrato', icon: '♪/', name: 'Tremolo picking (8th)', drums: true, active: bb('trem', 8), run: (x) => x.setTremolo(8) },
  { id: 'tp16', group: 'Bends & vibrato', icon: '♪//', name: 'Tremolo picking (16th)', drums: true, active: bb('trem', 16), run: (x) => x.setTremolo(16) },
  { id: 'tp32', group: 'Bends & vibrato', icon: '♪///', name: 'Tremolo picking (32nd)', drums: true, active: bb('trem', 32), run: (x) => x.setTremolo(32) },

  { id: 'nh', group: 'Harmonics & tapping', icon: '◇', name: 'Natural harmonic', key: 'N', only: 'notes', active: nb('harm', 'natural'), run: (x) => x.toggleNote('harm', 'natural') },
  { id: 'ah', group: 'Harmonics & tapping', icon: 'A.H.', name: 'Artificial harmonic', only: 'notes', active: nb('harm', 'artificial'), run: (x) => x.toggleNote('harm', 'artificial') },
  { id: 'ph', group: 'Harmonics & tapping', icon: 'P.H.', name: 'Pinch harmonic', key: 'Q', only: 'notes', active: nb('harm', 'pinch'), run: (x) => x.toggleNote('harm', 'pinch') },
  { id: 'th', group: 'Harmonics & tapping', icon: 'T.H.', name: 'Tapped harmonic', only: 'notes', active: nb('harm', 'tap'), run: (x) => x.toggleNote('harm', 'tap') },
  { id: 'tt', group: 'Harmonics & tapping', icon: 'T', name: 'Right-hand tap', key: 'Y', only: 'notes', active: bb('tap'), run: (x) => x.toggleBeat('tap') },
  { id: 'lht', group: 'Harmonics & tapping', icon: 'LH', name: 'Left-hand tap', only: 'notes', active: nb('lht'), run: (x) => x.toggleNote('lht') },
  { id: 'slap', group: 'Harmonics & tapping', icon: 'S', name: 'Slap', only: 'notes', active: bb('slap'), run: (x) => x.toggleBeat('slap') },
  { id: 'pop', group: 'Harmonics & tapping', icon: 'P', name: 'Pop', only: 'notes', active: bb('pop'), run: (x) => x.toggleBeat('pop') },
  { id: 'su', group: 'Harmonics & tapping', icon: '↑', name: 'Strum up', only: 'notes', active: bb('up'), run: (x) => x.toggleBeat('up') },
  { id: 'sd', group: 'Harmonics & tapping', icon: '↓', name: 'Strum down', only: 'notes', active: bb('down'), run: (x) => x.toggleBeat('down') },

  { id: 'ro', group: 'Bars & structure', icon: '𝄆', name: 'Repeat start', drums: true, active: (c) => !!c.master?.ro, run: (x) => x.barAction('ro') },
  { id: 'rc', group: 'Bars & structure', icon: '𝄇', name: 'Repeat end (play count)', drums: true, active: (c) => !!c.master?.rc, run: (x) => x.barAction('rc') },
  { id: 'alt', group: 'Bars & structure', icon: '⌐1', name: 'Alternate ending', drums: true, active: (c) => !!c.master?.alt, run: (x) => x.barAction('alt') },
  { id: 'dbl', group: 'Bars & structure', icon: '‖', name: 'Double bar line', drums: true, active: (c) => !!c.master?.dbl, run: (x) => x.barAction('dbl') },
  { id: 'ts', group: 'Bars & structure', icon: '4/4', name: 'Time signature', drums: true, run: (x) => x.barAction('ts') },
  { id: 'tempo', group: 'Bars & structure', icon: '♩=', name: 'Tempo change', drums: true, active: (c) => !!c.master?.tempo, run: (x) => x.barAction('tempo') },
  { id: 'sect', group: 'Bars & structure', icon: 'sect.', name: 'Section marker (Verse, Chorus…)', drums: true, active: (c) => !!c.master?.section, run: (x) => x.barAction('section') },
  { id: 'barnote', group: 'Bars & structure', icon: '✎ bar', name: 'Note above bar ("play this softly"…)', drums: true, active: (c) => !!c.barNote, run: (x) => x.barNote() },
  { id: 'fill', group: 'Rhythm', icon: '+𝄽', name: 'Fill bar with rests (tops up a short bar)', drums: true, run: (x) => x.action('fillRests') },
  { id: 'txt', group: 'Bars & structure', icon: 'TXT', name: 'Text above beat', drums: true, active: bb('txt'), run: (x) => x.beatText() },

  { id: 'copy', group: 'Edit', icon: '⧉', name: 'Copy', key: 'Ctrl+C', drums: true, run: (x) => x.action('copy') },
  { id: 'cut', group: 'Edit', icon: '✂', name: 'Cut', key: 'Ctrl+X', drums: true, run: (x) => x.action('cut') },
  { id: 'paste', group: 'Edit', icon: '📋', name: 'Paste', key: 'Ctrl+V', drums: true, run: (x) => x.action('paste') },
  { id: 'pasteBars', group: 'Edit', icon: '📋+', name: 'Paste as new bars', key: 'Ctrl+Shift+V', drums: true, run: (x) => x.action('pasteBars') },
  { id: 'dup', group: 'Edit', icon: '⧉+', name: 'Duplicate selection', key: 'Ctrl+D', drums: true, run: (x) => x.action('duplicate') },
  { id: 'riff', group: 'Edit', icon: '♬+', name: 'Save to riff bank', drums: true, run: (x) => x.action('riff') },
  { id: 'loop', group: 'Edit', icon: '↻', name: 'Loop selected bars', drums: true, run: (x) => x.action('loop') },
  { id: 'cmt', group: 'Edit', icon: '💬', name: 'Comment on selection', drums: true, run: (x) => x.action('comment') },
  { id: 'ib', group: 'Edit', icon: '+♩', name: 'Insert beat', key: 'Ins', drums: true, run: (x) => x.action('insertBeat') },
  { id: 'dn', group: 'Edit', icon: 'NOTE⌫', name: 'Delete note', key: 'Del', drums: true, run: (x) => x.action('deleteNote') },
  { id: 'db', group: 'Edit', icon: 'BEAT⌫', name: 'Delete beat', key: 'Shift+Del', drums: true, run: (x) => x.action('deleteBeat') },
  { id: 'ibar', group: 'Edit', icon: '+▯', name: 'Insert bar after', key: 'Ctrl+Enter', drums: true, run: (x) => x.action('insertBar') },
  { id: 'dbar', group: 'Edit', icon: 'BAR⌫', name: 'Delete selected bars on all tracks', key: 'Ctrl+Del', drums: true, run: (x) => x.action('deleteBar') },
  { id: 'undo', group: 'Edit', icon: '↶', name: 'Undo', key: 'Ctrl+Z', drums: true, run: (x) => x.action('undo') },
  { id: 'redo', group: 'Edit', icon: '↷', name: 'Redo', key: 'Ctrl+Shift+Z', drums: true, run: (x) => x.action('redo') },
];

const symbols: Record<string, string> = {
  d1: '\uE1D2', d2: '\uE1D3', d4: '\uE1D5', d8: '\uE1D7', d16: '\uE1D9', d32: '\uE1DB', d64: '\uE1DD',
  rest: '\uE4E5', ro: '\uE040', rc: '\uE041', lr: 'let\nring', barnote: '\u270e',
  paste: '\u25a3', pasteBars: '\u25a3+', cmt: '\u25ad', dn: '\u2669\u00d7', db: 'B\u00d7', dbar: '|\u00d7|',
  cut: '\u2702\ufe0e', sect: '\u00a7', h: 'H\u2040P', cres: '\u226a', dec: '\u226b',
};
const groups = ['Rhythm', 'Dynamics', 'Technique', 'Bars & structure', 'Edit'];
const group = (t: Tool) => groups.includes(t.group) ? t.group : 'Technique';

export class Palette {
  el = h('div', { class: 'palette compact-tools hidden', role: 'toolbar', 'aria-label': 'Notation tools' });
  private search = h('input', { type: 'search', placeholder: 'Search notation', 'aria-label': 'Search notation', oninput: () => this.filter() });
  private buttons = new Map<Tool, HTMLButtonElement>();
  private anchor?: { x: number; y: number; w: number; height: number; area: HTMLElement };
  private events?: AbortController;
  private observer?: ResizeObserver;

  constructor(host: ToolHost, onClose: () => void) {
    this.el.setAttribute('popover', 'manual');
    this.search.hidden = true;
    this.search.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'Escape') onClose();
    };
    this.el.append(this.search);
    for (const name of groups) {
      const grid = h('div', { class: 'symbol-grid', role: 'group', 'aria-label': name });
      for (const t of TOOLS.filter(t => group(t) === name)) {
        const title = t.name + (t.key ? ' (' + t.key + ')' : '');
        const icon = symbols[t.id] ?? t.icon;
        const b = h('button', {
          class: 'symbol', title, 'aria-label': title, 'data-tool': t.id,
          onmousedown: (e: Event) => e.preventDefault(), onclick: () => t.run(host),
        }, icon);
        if (/^[\uE000-\uF8FF]/.test(icon)) b.classList.add('music');
        else if (icon.length > 2) b.classList.add('small');
        if (name === 'Dynamics') b.classList.add('dynamic');
        this.buttons.set(t, b);
        grid.append(b);
      }
      if (name === 'Rhythm') {
        const find = h('button', { class: 'symbol find', title: 'Search tools', 'aria-label': 'Search tools', onclick: () => {
          this.search.hidden = !this.search.hidden;
          this.search.value = '';
          this.filter();
          if (!this.search.hidden) this.search.focus();
        } });
        grid.insertBefore(find, grid.children[9]);
        grid.insertBefore(h('button', { class: 'symbol', title: 'Close (Esc)', 'aria-label': 'Close notation tools', onclick: onClose }, '\u00d7'), find);
      }
      this.el.append(grid);
    }
    this.el.onmousedown = e => e.stopPropagation();
  }

  private filter() {
    const q = this.search.value.trim().toLowerCase();
    for (const [t, b] of this.buttons) {
      b.hidden = b.disabled || !(b.title + ' ' + t.group + ' ' + t.icon).toLowerCase().includes(q);
    }
    this.position();
  }

  update(c: ToolCtx) {
    for (const [t, b] of this.buttons) {
      b.disabled = c.drums && (t.only === 'notes' || (!t.drums && t.group !== 'Edit'));
      b.setAttribute('aria-pressed', String(!!t.active?.(c)));
    }
    this.filter();
  }

  show() {
    this.search.hidden = true;
    this.search.value = '';
    this.el.classList.remove('hidden');
    if (this.el.showPopover && !this.el.matches(':popover-open')) this.el.showPopover();
    this.el.scrollTop = 0;
    this.filter();
  }

  hide() {
    this.events?.abort();
    this.observer?.disconnect();
    this.anchor = undefined;
    this.el.hidePopover?.();
    this.el.classList.add('hidden');
  }
  get visible() { return !this.el.classList.contains('hidden'); }

  place(x: number, y: number, w: number, height: number, area: HTMLElement) {
    if (this.anchor?.area !== area) {
      this.events?.abort();
      this.observer?.disconnect();
      this.events = new AbortController();
      const opts = { signal: this.events.signal, passive: true };
      window.addEventListener('scroll', this.position, { ...opts, capture: true });
      window.addEventListener('resize', this.position, opts);
      window.visualViewport?.addEventListener('resize', this.position, opts);
      window.visualViewport?.addEventListener('scroll', this.position, opts);
      this.observer = new ResizeObserver(this.position);
      this.observer.observe(area);
      this.observer.observe(this.el);
    }
    this.anchor = { x, y, w, height, area };
    this.position();
  }

  private position = () => {
    if (!this.visible || !this.anchor) return;
    const { area, x, y, w, height } = this.anchor;
    const rect = area.getBoundingClientRect(), vv = window.visualViewport;
    const left = vv?.offsetLeft ?? 0, top = vv?.offsetTop ?? 0;
    const right = left + (vv?.width ?? document.documentElement.clientWidth);
    const bottom = top + (vv?.height ?? window.innerHeight);
    const keys = area.closest('.editor.keypad-on')?.querySelector('.keypad')?.getBoundingClientRect();
    const gap = 8;
    const minX = left + gap, maxX = right - gap;
    let minY = Math.max(top, rect.top) + gap;
    let maxY = Math.min(bottom, rect.bottom, keys?.height ? keys.top : Infinity) - gap;
    if (maxY - minY < 100) { minY = top + gap; maxY = bottom - gap; }
    const style = this.el.style;
    style.maxWidth = Math.max(1, maxX - minX) + 'px';
    style.maxHeight = Math.max(1, maxY - minY) + 'px';
    const pw = this.el.offsetWidth, ph = this.el.offsetHeight;
    const bx = rect.left + x - area.scrollLeft, by = rect.top + y - area.scrollTop;
    let px = bx + w + gap, py = by;
    if (px + pw > maxX) {
      px = bx - gap - pw;
      if (px < minX) {
        px = bx;
        py = maxY - by - height >= by - minY ? by + height + gap : by - ph - gap;
      }
    }
    style.setProperty('left', Math.max(minX, Math.min(px, maxX - pw)) + 'px', 'important');
    style.top = Math.max(minY, Math.min(py, maxY - ph)) + 'px';
  };
}
