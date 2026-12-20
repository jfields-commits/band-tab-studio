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
  action(a: 'copy' | 'cut' | 'paste' | 'pasteBars' | 'duplicate' | 'insertBeat' | 'deleteNote' | 'deleteBeat' | 'insertBar' | 'appendBar' | 'deleteBar' | 'fillRests' | 'comment' | 'undo' | 'redo'): void;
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
  { id: 'cmt', group: 'Bars & structure', icon: '💬', name: 'Comment or react on this bar', drums: true, run: (x) => x.action('comment') },
  { id: 'txt', group: 'Bars & structure', icon: 'TXT', name: 'Text above beat', drums: true, active: bb('txt'), run: (x) => x.beatText() },

  { id: 'copy', group: 'Edit', icon: '⧉', name: 'Copy', key: 'Ctrl+C', drums: true, run: (x) => x.action('copy') },
  { id: 'cut', group: 'Edit', icon: '✂', name: 'Cut', key: 'Ctrl+X', drums: true, run: (x) => x.action('cut') },
  { id: 'paste', group: 'Edit', icon: '📋', name: 'Paste', key: 'Ctrl+V', drums: true, run: (x) => x.action('paste') },
  { id: 'pasteBars', group: 'Edit', icon: '📋+', name: 'Paste as new bars', key: 'Ctrl+Shift+V', drums: true, run: (x) => x.action('pasteBars') },
  { id: 'dup', group: 'Edit', icon: '⧉+', name: 'Duplicate selection', key: 'Ctrl+D', drums: true, run: (x) => x.action('duplicate') },
  { id: 'ib', group: 'Edit', icon: '+♩', name: 'Insert beat', key: 'Ins', drums: true, run: (x) => x.action('insertBeat') },
  { id: 'dn', group: 'Edit', icon: 'NOTE⌫', name: 'Delete note', key: 'Del', drums: true, run: (x) => x.action('deleteNote') },
  { id: 'db', group: 'Edit', icon: 'BEAT⌫', name: 'Delete beat', key: 'Shift+Del', drums: true, run: (x) => x.action('deleteBeat') },
  { id: 'ibar', group: 'Edit', icon: '+▯', name: 'Insert bar after', key: 'Ctrl+Enter', drums: true, run: (x) => x.action('insertBar') },
  { id: 'dbar', group: 'Edit', icon: 'BAR⌫', name: 'Delete bar', key: 'Ctrl+Del', drums: true, run: (x) => x.action('deleteBar') },
  { id: 'undo', group: 'Edit', icon: '↶', name: 'Undo', key: 'Ctrl+Z', drums: true, run: (x) => x.action('undo') },
  { id: 'redo', group: 'Edit', icon: '↷', name: 'Redo', key: 'Ctrl+Shift+Z', drums: true, run: (x) => x.action('redo') },
];

// ---------- how the palette is laid out (issue #10) ----------
type Section = 'Rhythm' | 'Technique' | 'Song structure' | 'Edit';
const SECTIONS: Section[] = ['Rhythm', 'Technique', 'Song structure', 'Edit'];
const SUB: Record<string, string> = {
  Articulation: 'Muting & accents', 'Legato & slides': 'Slides, bends & vibrato', 'Bends & vibrato': 'Slides, bends & vibrato',
  'Harmonics & tapping': 'Harmonics & tapping', Dynamics: 'Dynamics',
};
const SUB_ORDER = ['Muting & accents', 'Slides, bends & vibrato', 'Harmonics & tapping', 'Dynamics'];
function sectionOf(t: Tool): Section {
  if (t.group === 'Rhythm') return 'Rhythm';
  if (t.group === 'Bars & structure') return 'Song structure';
  if (t.group === 'Edit') return 'Edit';
  return 'Technique';
}
/** Short names shown under each button */
const SHORT: Record<string, string> = {
  d1: 'Whole', d2: 'Half', d4: 'Quarter', d8: 'Eighth', d16: '16th', d32: '32nd', d64: '64th', dot: 'Dotted', dd: 'Dbl dot',
  tup3: 'Triplet', tup5: 'Quint.', tup6: 'Sext.', rest: 'Rest', tie: 'Tie', fill: 'Fill rests',
  dyppp: 'ppp', dypp: 'pp', dyp: 'Soft', dymp: 'mp', dymf: 'Medium', dyf: 'Loud', dyff: 'ff', dyfff: 'fff', cres: 'Cresc.', dec: 'Decresc.', fade: 'Swell',
  acc: 'Accent', hacc: 'Heavy acc.', st: 'Staccato', g: 'Ghost', x: 'Dead note', pm: 'Palm mute', lr: 'Let ring',
  h: 'Hammer/pull', sl: 'Slide', ss: 'Shift slide', sib: 'In below', sia: 'In above', sod: 'Out down', sou: 'Out up',
  bh: '½ bend', bf: 'Full bend', br: 'Bend+rel.', pb: 'Pre-bend', v: 'Vibrato', vw: 'Wide vib.', tp8: 'Trem. 8th', tp16: 'Trem. 16th', tp32: 'Trem. 32nd',
  nh: 'Natural h.', ah: 'Artif. h.', ph: 'Pinch h.', th: 'Tapped h.', tt: 'Tap', lht: 'LH tap', slap: 'Slap', pop: 'Pop', su: 'Strum up', sd: 'Strum down',
  cmt: 'Comment', ro: 'Repeat start', rc: 'Repeat end', alt: 'Ending 1, 2…', dbl: 'Double bar', ts: 'Time sig.', tempo: 'Tempo', sect: 'Verse/Chorus', barnote: 'Bar note', txt: 'Beat text',
};
/** Shown without opening "More" */
const CORE = new Set(['d1', 'd2', 'd4', 'd8', 'd16', 'dot', 'tup3', 'rest', 'tie', 'fill',
  'pm', 'x', 'lr', 'acc', 'g', 'h', 'sl', 'bf', 'v', 'vw', 'nh', 'ph', 'tt', 'dyp', 'dymf', 'dyf', 'cres', 'dec',
  'ro', 'rc', 'alt', 'sect', 'ts', 'cmt', 'copy', 'cut', 'paste', 'undo', 'redo']);
const kbd = (k?: string) => (k ? k.replace('Ctrl+Shift+', 'Ctrl⇧').replace('Ctrl+', 'Ctrl ').replace('Alt+', 'Alt').replace('Shift+', '⇧') : '');

const store = {
  get(k: string, d: string[]): string[] { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } },
  set(k: string, v: string[]) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } },
  flag(k: string) { try { return localStorage.getItem(k) === '1'; } catch { return false; } },
  setFlag(k: string, v: boolean) { try { if (v) localStorage.setItem(k, '1'); else localStorage.removeItem(k); } catch { /* ignore */ } },
};

/** Builds the floating notation palette: Rhythm, Technique and Song structure, names and shortcuts on every
 *  button, what's applied to the note on top, every section foldable and the whole palette collapsible */
export class Palette {
  el: HTMLDivElement;
  private search: HTMLInputElement;
  private buttons = new Map<string, HTMLButtonElement>();
  private sections = new Map<Section, HTMLElement>();
  private chips: HTMLDivElement;
  private strip: HTMLDivElement;
  private closed = new Set<string>(store.get('bts-pal-closed', ['Edit-more']));
  private open = new Set<string>(store.get('bts-pal-more', []));
  private ctx: ToolCtx | null = null;
  pinned = false;

  constructor(private host: ToolHost, private onClose: () => void) {
    this.search = h('input', { class: 'pal-search', placeholder: 'Search tools… (try "triplet", "mute")', 'aria-label': 'Search tools', oninput: () => this.filter() });
    this.search.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { this.search.value = ''; this.filter(); this.search.blur(); } });
    const fold = h('button', { class: 'pal-icon pal-fold', title: 'Collapse the palette to a strip', 'aria-label': 'Collapse palette', onclick: () => this.setCollapsed(!this.el.classList.contains('collapsed')) }, '▾');
    const pin = h('button', { class: 'pal-icon', title: 'Pin to the side', 'aria-label': 'Pin palette', onclick: () => { this.pinned = !this.pinned; this.el.classList.toggle('pinned', this.pinned); pin.classList.toggle('on', this.pinned); } }, '📌');
    const close = h('button', { class: 'pal-icon', title: 'Close (Esc)', 'aria-label': 'Close palette', onclick: () => this.onClose() }, '✕');
    this.chips = h('div', { class: 'pal-active', 'aria-live': 'polite' });
    this.strip = h('div', { class: 'pal-strip' });
    this.el = h('div', { class: 'palette hidden', role: 'toolbar', 'aria-label': 'Notation tools' },
      h('div', { class: 'pal-head' }, this.search, fold, pin, close), this.chips, this.strip);
    const body = h('div', { class: 'pal-body' });
    for (const sec of SECTIONS) {
      const tools = TOOLS.filter((t) => sectionOf(t) === sec);
      const head = h('button', { class: 'pal-gtitle pal-sec-h', 'aria-expanded': 'true', onclick: () => this.toggle(sec) },
        h('span', null, sec), h('span', { class: 'pal-n' }, sec === 'Edit' ? '' : ` · ${tools.length} tools`), h('span', { class: 'pal-chev' }, '▾'));
      const wrap = h('div', { class: 'pal-group pal-sec' + (sec === 'Edit' ? ' pal-edit' : '') }, head);
      const subs = sec === 'Technique' ? SUB_ORDER : [''];
      for (const sub of subs) {
        const list = tools.filter((t) => !sub || SUB[t.group] === sub);
        if (!list.length) continue;
        if (sub) wrap.append(h('div', { class: 'pal-sub' }, sub));
        const grid = h('div', { class: 'pal-grid' });
        for (const t of list) grid.append(this.button(t, sec));
        wrap.append(grid);
      }
      const moreKey = sec + '-more';
      const more = h('button', { class: 'pal-more', onclick: () => this.toggleMore(moreKey) });
      wrap.append(more);
      this.sections.set(sec, wrap);
      body.append(wrap);
    }
    this.el.append(body, h('div', { class: 'pal-foot' }, 'Names and shortcuts on every tool · ▾ folds a section · Press ? for all shortcuts'));
    this.el.addEventListener('mousedown', (e) => e.stopPropagation());
    this.setCollapsed(store.flag('bts-pal-collapsed'), false);
    this.filter();
  }

  private button(t: Tool, sec: Section) {
    const short = SHORT[t.id] ?? t.name;
    const b = h('button', {
      class: 'pal-btn' + (sec === 'Edit' ? ' pal-ebtn' : ''), title: t.name + (t.key ? `  (${t.key})` : ''), 'aria-label': t.name + (t.key ? `, shortcut ${t.key}` : ''),
      onmousedown: (e: Event) => e.preventDefault(),
      onclick: () => t.run(this.host),
    }, h('span', { class: 'pal-g' }, t.icon), sec === 'Edit' ? null : h('span', { class: 'pal-nm' }, short), t.key && sec !== 'Edit' ? h('kbd', null, kbd(t.key)) : null);
    b.dataset.name = (t.name + ' ' + t.group + ' ' + short + ' ' + t.icon).toLowerCase();
    b.dataset.core = CORE.has(t.id) ? '1' : '';
    this.buttons.set(t.id, b);
    return b;
  }

  private toggle(sec: Section) {
    if (this.closed.has(sec)) this.closed.delete(sec); else this.closed.add(sec);
    store.set('bts-pal-closed', [...this.closed]);
    this.filter();
  }
  private toggleMore(k: string) {
    if (this.open.has(k)) this.open.delete(k); else this.open.add(k);
    store.set('bts-pal-more', [...this.open]);
    this.filter();
  }
  setCollapsed(v: boolean, save = true) {
    this.el.classList.toggle('collapsed', v);
    const f = this.el.querySelector('.pal-fold') as HTMLElement;
    f.textContent = v ? '▸' : '▾';
    f.setAttribute('aria-label', v ? 'Open palette' : 'Collapse palette');
    f.title = v ? 'Open the palette' : 'Collapse the palette to a strip';
    if (save) store.setFlag('bts-pal-collapsed', v);
  }

  private na(t: Tool) {
    return !!this.ctx?.drums && (t.only === 'notes' || (!t.drums && t.group !== 'Edit'));
  }

  private filter() {
    const q = this.search.value.trim().toLowerCase();
    for (const sec of SECTIONS) {
      const wrap = this.sections.get(sec)!;
      const shut = this.closed.has(sec) && !q;
      const showMore = !!q || this.open.has(sec + '-more');
      let shown = 0;
      for (const t of TOOLS) {
        if (sectionOf(t) !== sec) continue;
        const b = this.buttons.get(t.id)!;
        const match = !q || b.dataset.name!.includes(q);
        const ok = match && !this.na(t) && (b.dataset.core || showMore);
        b.style.display = ok ? '' : 'none';
        if (ok) shown++;
      }
      wrap.classList.toggle('shut', shut);
      (wrap.querySelector('.pal-sec-h') as HTMLElement).setAttribute('aria-expanded', String(!shut));
      (wrap.querySelector('.pal-chev') as HTMLElement).textContent = shut ? '▸' : '▾';
      wrap.querySelectorAll<HTMLElement>('.pal-grid').forEach((g) => {
        const any = [...g.children].some((c) => (c as HTMLElement).style.display !== 'none');
        g.style.display = any ? '' : 'none';
        const sub = g.previousElementSibling as HTMLElement | null;
        if (sub?.classList.contains('pal-sub')) sub.style.display = any ? '' : 'none';
      });
      const more = wrap.querySelector('.pal-more') as HTMLButtonElement;
      const names = TOOLS.filter((t) => sectionOf(t) === sec && !CORE.has(t.id) && !this.na(t)).map((t) => SHORT[t.id] ?? t.name);
      more.style.display = q || !names.length ? 'none' : '';
      more.textContent = showMore ? 'Fewer tools ▴' : sec === 'Edit' ? '⋯ More edit tools' : `More: ${names.slice(0, 6).join(' · ')}${names.length > 6 ? ' …' : ''}`;
      wrap.style.display = q && !shown ? 'none' : '';
    }
  }

  /** "On this note": everything applied to the beat or note under the cursor; ✕ takes it off */
  private renderChips(c: ToolCtx) {
    const on = TOOLS.filter((t) => sectionOf(t) !== 'Edit' && !this.na(t) && t.active?.(c));
    const chip = (t: Tool, removable: boolean) => {
      const b = h('button', { class: 'pal-chip', title: removable ? `Remove ${t.name}` : t.name, 'aria-label': removable ? `${t.name} is on. Remove it` : `${t.name}`, onmousedown: (e: Event) => e.preventDefault(), onclick: removable ? () => t.run(this.host) : undefined },
        h('span', null, `${t.icon} ${SHORT[t.id] ?? t.name}`), removable ? h('i', null, '✕') : null);
      return b;
    };
    const items = on.map((t) => chip(t, !t.id.match(/^d\d+$/)));
    this.chips.innerHTML = '';
    this.strip.innerHTML = '';
    if (items.length) this.chips.append(h('span', { class: 'pal-lbl' }, 'On this note'), ...items);
    else this.chips.append(h('span', { class: 'pal-lbl' }, 'Nothing applied to this note yet'));
    this.strip.append(h('button', { class: 'pal-chip pal-open', onclick: () => this.setCollapsed(false) }, '✎ Tools ▸'), ...on.slice(0, 5).map((t) => chip(t, false)));
  }

  update(c: ToolCtx) {
    this.ctx = c;
    for (const t of TOOLS) {
      const b = this.buttons.get(t.id)!;
      const na = this.na(t);
      b.classList.toggle('na', na);
      b.disabled = na;
      b.classList.toggle('on', !!t.active?.(c));
      b.setAttribute('aria-pressed', String(!!t.active?.(c)));
    }
    this.renderChips(c);
    this.filter();
  }

  show() { this.el.classList.remove('hidden'); }
  hide() { this.el.classList.add('hidden'); }
  get visible() { return !this.el.classList.contains('hidden'); }

  /** Position next to a rectangle (page coordinates inside the scroll area) */
  place(x: number, y: number, w: number, hgt: number, area: HTMLElement) {
    if (this.pinned) { this.el.style.left = ''; this.el.style.top = ''; return; }
    // sit just below the selected staff line so it never covers the notes being edited
    const pw = this.el.offsetWidth || 420;
    const ph = this.el.offsetHeight || 420;
    const ar = area.getBoundingClientRect();
    let left = Math.min(Math.max(8, x - 40), area.scrollLeft + ar.width - pw - 12);
    let top = y + hgt + 14;
    if (top + ph > area.scrollTop + ar.height - 8 && y - ph - 14 > area.scrollTop) top = y - ph - 14;
    this.el.style.left = left + 'px';
    this.el.style.top = top + 'px';
  }
}
