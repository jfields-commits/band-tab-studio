// Picky: the band's guitar-pick helper in the desktop themes. It can pop up with a useful
// prompt ("Want help making this breakdown heavier?") and an action button, and answers questions with
// Claude (through /api/picky). Every musical suggestion is checked here, can be previewed and played, and
// is applied as one undoable step. Without an AI key Picky still gives built-in tips.
import { h, toast } from './ui';
import { BeatData, DURATIONS, barTiming, restsToFill } from './model';
import { currentTheme } from './themes';

function pickyTheme() {
  const id = currentTheme().id;
  return id === 'luna' || id === 'win98';
}

export interface PickyAction {
  type: 'replaceBars' | 'insertBars' | 'setTempo' | 'setSection';
  label: string; why?: string;
  track?: number; from?: number; after?: number; num?: number; den?: number; bars?: BeatData[][];
  bpm?: number; bar?: number; name?: string;
}
export interface PickyHost {
  /** the song this host edits: suggestions only apply to the song they were made for */
  songId: string;
  /** the song and the bars in focus, for the AI */
  context(withStyle: boolean): Promise<any>;
  /** a short description of what's in focus, like "bars 9–12 (Breakdown) on Guitar" */
  focusLabel(): string;
  /** quick questions that fit where the cursor is */
  quick(): { label: string; ask: string }[];
  /** check an action against the song; returns a cleaned action or an error message */
  check(a: PickyAction): PickyAction | string;
  preview(a: PickyAction): void;
  endPreview(): void;
  apply(a: PickyAction): void;
}

const TIPS = [
  'Select a few bars, then ask me for a heavier version, a bass line or a drum fill.',
  'Space plays and pauses. Arrow keys move the cursor; type numbers for frets.',
  'Changed a bar that repeats? Look for "Apply to matching bars" in the corner.',
  'The ☰ menu has the metronome, count-in, export, the riff bank and branches.',
  'Trying a different chorus? Make a branch, then compare it with the main song while it plays.',
  'Save a riff you love to the riff bank and drag it into any song later.',
  'Theory mode (☰ menu) shows roman numerals so everyone talks about the same chords.',
  'Leave a comment on a bar, or react with 🔥 to a bandmate\'s change.',
  'Deleted a song by mistake? It\'s in the Trash on the main menu.',
  'Building a set? Setlists on the main menu put songs in order with a Next button.',
];

const PICK_SVG = `<svg viewBox="0 0 64 72" width="44" height="50" aria-hidden="true"><defs><linearGradient id="pkg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb347"/><stop offset="1" stop-color="#e2621b"/></linearGradient></defs>
<path d="M32 70 C20 58 4 40 4 22 C4 9 16 2 32 2 C48 2 60 9 60 22 C60 40 44 58 32 70 Z" fill="url(#pkg)" stroke="#9c3d0b" stroke-width="2"/>
<ellipse cx="22" cy="24" rx="7" ry="8" fill="#fff" stroke="#9c3d0b" stroke-width="1.5"/><ellipse cx="42" cy="24" rx="7" ry="8" fill="#fff" stroke="#9c3d0b" stroke-width="1.5"/>
<circle cx="24" cy="26" r="3.2" fill="#222"/><circle cx="44" cy="26" r="3.2" fill="#222"/>
<path d="M20 12 Q24 8 29 12" stroke="#9c3d0b" stroke-width="2" fill="none"/><path d="M35 12 Q40 8 44 12" stroke="#9c3d0b" stroke-width="2" fill="none"/>
<path d="M22 40 Q32 50 42 40" stroke="#5a1f00" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M14 8 Q22 4 28 6" stroke="#fff" stroke-opacity=".6" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;

const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* ignore */ } },
};

class PickyUI {
  private root = h('div', { class: 'picky' });
  private bubble = h('div', { class: 'picky-bubble', role: 'status', 'aria-live': 'polite' });
  private panel = h('div', { class: 'picky-panel hidden', role: 'dialog', 'aria-label': 'Picky' });
  private log = h('div', { class: 'picky-log' });
  private input = h('textarea', { rows: '2', placeholder: 'Ask Picky… e.g. "make this breakdown heavier"', 'aria-label': 'Ask Picky' });
  private quickRow = h('div', { class: 'picky-quick' });
  private focusEl = h('div', { class: 'picky-focus' });
  private host: PickyHost | null = null;
  private lastNudge = 0;
  private nudged = new Set<string>();
  private tip = Math.floor(Math.random() * TIPS.length);
  private busy = false;
  private previewing: HTMLElement | null = null;

  constructor() {
    const body = h('button', { class: 'picky-body', title: 'Picky', 'aria-label': 'Open Picky, the helper', onclick: () => this.toggle() });
    body.innerHTML = PICK_SVG;
    this.input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void this.ask(this.input.value); } if (e.key === 'Escape') this.close(); });
    const quiet = h('label', { class: 'check picky-quiet' }, h('input', { type: 'checkbox', checked: store.get('bts-picky-quiet') !== '1', onchange: (e: Event) => store.set('bts-picky-quiet', (e.target as HTMLInputElement).checked ? null : '1') }), ' Pop-up tips');
    this.panel.append(
      h('div', { class: 'picky-head' }, h('b', null, '🎸 Picky'), h('div', { class: 'spacer' }), quiet, h('button', { class: 'mini', 'aria-label': 'Close Picky', onclick: () => this.close() }, '✕')),
      this.focusEl, this.quickRow, this.log,
      h('div', { class: 'picky-ask' }, this.input, h('button', { class: 'primary', onclick: () => void this.ask(this.input.value) }, 'Ask')),
      h('div', { class: 'picky-tip' }, h('span', { class: 'picky-tiptext' }, '💡 ' + TIPS[this.tip]), h('button', { class: 'mini ghost', onclick: () => this.nextTip() }, 'Next tip')));
    this.root.append(this.panel, this.bubble, body);
    this.bubble.classList.add('hidden');
    this.updateTheme();
    window.addEventListener('bts-theme', () => this.updateTheme());
    window.addEventListener('bts-picky-open', () => this.open());
  }

  private updateTheme() {
    if (pickyTheme()) {
      if (!this.root.isConnected) document.body.append(this.root);
    } else {
      this.close();
      this.bubble.classList.add('hidden');
      this.root.remove();
    }
  }

  setHost(hst: PickyHost | null) {
    if (this.previewing) this.host?.endPreview();
    this.previewing = null;
    // suggestions belong to the song they were made for: retire them when the song changes
    if (this.host?.songId !== hst?.songId) {
      this.log.querySelectorAll('.picky-card:not(.done)').forEach((c) => { c.classList.add('stale'); c.querySelectorAll('button').forEach((b) => ((b as HTMLButtonElement).disabled = true)); });
      if (this.log.childElementCount) this.log.append(h('div', { class: 'picky-sep' }, hst ? 'Another song is open now: earlier suggestions are for the other song.' : ''));
    }
    this.host = hst;
    this.root.classList.toggle('in-song', !!hst);
    if (!this.panel.classList.contains('hidden')) this.refresh();
  }

  private nextTip() { this.tip = (this.tip + 1) % TIPS.length; (this.panel.querySelector('.picky-tiptext') as HTMLElement).textContent = '💡 ' + TIPS[this.tip]; }

  private refresh() {
    this.focusEl.textContent = this.host ? `Looking at ${this.host.focusLabel()}` : 'Open a song and I can help with the music itself.';
    this.quickRow.innerHTML = '';
    for (const q of this.host?.quick() ?? []) this.quickRow.append(h('button', { class: 'picky-chip', onclick: () => void this.ask(q.ask, q.label) }, q.label));
  }
  open() { if (!pickyTheme()) return; this.panel.classList.remove('hidden'); this.bubble.classList.add('hidden'); this.refresh(); setTimeout(() => this.input.focus(), 30); }
  close() { this.panel.classList.add('hidden'); if (this.previewing) { this.host?.endPreview(); this.previewing = null; } }
  toggle() { if (this.panel.classList.contains('hidden')) this.open(); else this.close(); }

  /** Pop up with a suggestion now and then: at most once per topic per visit, and not too often */
  nudge(topic: string, text: string, yes?: { label: string; ask: string }) {
    if (!pickyTheme()) return;
    if (store.get('bts-picky-quiet') === '1' || this.nudged.has(topic) || !this.panel.classList.contains('hidden')) return;
    if (Date.now() - this.lastNudge < 3 * 60_000) return;
    this.nudged.add(topic);
    this.lastNudge = Date.now();
    this.bubble.innerHTML = '';
    this.bubble.append(h('div', null, text), h('div', { class: 'picky-bubble-actions' },
      yes ? h('button', { class: 'primary', onclick: () => { this.open(); void this.ask(yes.ask, yes.label); } }, yes.label) : null,
      h('button', { onclick: () => this.bubble.classList.add('hidden') }, yes ? 'Not now' : 'OK')));
    this.bubble.classList.remove('hidden');
    this.root.classList.remove('hop'); void this.root.offsetWidth; this.root.classList.add('hop');
    window.setTimeout(() => this.bubble.classList.add('hidden'), 20_000);
  }

  private say(who: 'me' | 'picky', text: string, extra?: HTMLElement) {
    const m = h('div', { class: 'picky-msg from-' + who }, h('div', null, text), extra ?? null);
    this.log.append(m);
    this.log.scrollTop = this.log.scrollHeight;
    return m;
  }

  async ask(q: string, shown?: string) {
    q = q.trim();
    if (!pickyTheme() || !q || this.busy) return;
    this.input.value = '';
    this.say('me', shown ?? q);
    const thinking = this.say('picky', 'Thinking… 🎸');
    this.busy = true;
    try {
      const style = /\b(style|us|our)\b/i.test(q);
      const asked = this.host;
      const context = asked ? await asked.context(style) : { where: 'song list' };
      const r = await fetch('/api/picky', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: q, context }) });
      const d = await r.json().catch(() => ({}));
      thinking.remove();
      if (!r.ok) { this.say('picky', d.message ?? "I couldn't answer that just now. Try again in a moment."); return; }
      const cards = h('div', { class: 'picky-actions' });
      if (asked !== this.host) { this.say('picky', 'You switched songs while I was thinking, so I left those ideas out. Ask me again here.'); return; }
      for (const raw of (d.actions ?? []) as PickyAction[]) {
        const a = this.host?.check(raw);
        if (!a) continue;
        if (typeof a === 'string') { cards.append(h('div', { class: 'picky-card bad' }, h('b', null, raw.label ?? 'Suggestion'), h('small', null, `Skipped: ${a}`))); continue; }
        cards.append(this.card(a, q, this.host!.songId));
      }
      this.say('picky', d.reply || 'Here you go.', cards.childElementCount ? cards : undefined);
    } catch {
      thinking.remove();
      this.say('picky', "I couldn't reach the server. Check the connection and try again.");
    } finally { this.busy = false; }
  }

  private card(a0: PickyAction, q: string, songId: string): HTMLElement {
    const c = h('div', { class: 'picky-card' });
    let a = a0;
    /** check again against the song as it is right now (tracks or bars may have changed since) */
    const fresh = (): boolean => {
      if (!this.host || this.host.songId !== songId) { toast('That suggestion was for another song.'); return false; }
      const again = this.host.check(a0);
      if (typeof again === 'string') { toast(`Can't use that suggestion any more: ${again}`); return false; }
      a = again;
      return true;
    };
    const prev = h('button', { onclick: () => {
      if (this.previewing === c) { this.host?.endPreview(); this.previewing = null; prev.textContent = '▶ Preview'; c.classList.remove('on'); return; }
      this.panel.querySelectorAll('.picky-card.on').forEach((x) => { x.classList.remove('on'); (x.querySelector('.pv') as HTMLElement).textContent = '▶ Preview'; });
      if (!fresh()) return;
      this.host?.preview(a); this.previewing = c; c.classList.add('on'); prev.textContent = '■ End preview';
    } }, '▶ Preview');
    prev.classList.add('pv');
    c.append(h('b', null, a.label));
    if (a.why) c.append(h('small', null, a.why));
    c.append(h('div', { class: 'cm-actions' },
      a.type === 'replaceBars' || a.type === 'insertBars' ? prev : null,
      h('button', { class: 'primary', onclick: () => {
        if (this.previewing) { this.host?.endPreview(); this.previewing = null; }
        if (!fresh()) return;
        this.host?.apply(a); c.classList.add('done'); c.classList.remove('on'); prev.textContent = '▶ Preview'; toast(`Picky: ${a.label}. Ctrl+Z undoes it.`);
      } }, '✓ Apply'),
      h('button', { onclick: () => void this.ask(`${q} (give me a different take than "${a.label}")`, 'Try another') }, '↻ Try another')));
    return c;
  }
}

let ui: PickyUI | null = null;
export function initPicky() { if (!ui) ui = new PickyUI(); return ui; }
export const picky = () => initPicky();

// ---------- checking what the AI sends back ----------
const NOTE_FLAGS = ['tie', 'h', 'vib', 'wvib', 'pm', 'lr', 'dead', 'ghost', 'acc', 'hacc', 'stacc', 'lht'] as const;
const BEAT_FLAGS = ['tap', 'slap', 'pop', 'up', 'down', 'cres', 'dec', 'fadeIn'] as const;
/** Keep only what a beat can hold; make each bar add up (top up with rests). Returns an error for nonsense. */
export function cleanBars(bars: unknown, strings: number, drums: boolean, sigs: { num: number; den: number }[]): BeatData[][] | string {
  if (!Array.isArray(bars) || !bars.length || bars.length > 32) return 'no bars';
  const out: BeatData[][] = [];
  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];
    if (!Array.isArray(bar) || !bar.length || bar.length > 64) return `bar ${i + 1} is empty`;
    const beats: BeatData[] = [];
    for (const b of bar as any[]) {
      if (!b || !DURATIONS.includes(Number(b.d))) return 'a beat has an unknown length';
      const beat: BeatData = { d: Number(b.d), notes: [] };
      if (b.dots === 1 || b.dots === 2) beat.dots = b.dots;
      if ([3, 5, 6].includes(b.tup)) beat.tup = b.tup;
      if (typeof b.dyn === 'string' && /^(ppp|pp|p|mp|mf|f|ff|fff)$/.test(b.dyn)) beat.dyn = b.dyn;
      for (const f of BEAT_FLAGS) if (b[f] === true) (beat as any)[f] = true;
      const seen = new Set<number>();
      for (const n of Array.isArray(b.notes) ? b.notes : []) {
        const s = Number(n?.s), fr = Number(n?.f ?? 0);
        const ok = drums ? Number.isInteger(s) && s >= 0 && s <= 9 : Number.isInteger(s) && s >= 1 && s <= strings && Number.isInteger(fr) && fr >= 0 && fr <= 24;
        if (!ok || seen.has(s)) continue;
        seen.add(s);
        const note: any = { s, f: drums ? 0 : fr };
        for (const f of NOTE_FLAGS) if (n[f] === true) note[f] = true;
        if (['legato', 'shift', 'inBelow', 'inAbove', 'outDown', 'outUp'].includes(n.sl)) note.sl = n.sl;
        if (['half', 'full', 'fullRelease', 'prebend'].includes(n.bend)) note.bend = n.bend;
        if (['natural', 'artificial', 'pinch', 'tap'].includes(n.harm)) note.harm = n.harm;
        beat.notes.push(note);
      }
      if (b.rest === true || !beat.notes.length) { beat.rest = true; beat.notes = []; }
      beats.push(beat);
    }
    const sig = sigs[i] ?? sigs[sigs.length - 1] ?? { num: 4, den: 4 };
    const t = barTiming(beats, sig.num, sig.den);
    if (t.status === 'over') return `bar ${i + 1} is too long for ${sig.num}/${sig.den}`;
    if (t.status === 'under') beats.push(...restsToFill(t.remaining));
    out.push(beats);
  }
  return out;
}
