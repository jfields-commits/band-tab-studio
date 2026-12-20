// Comments, emoji reactions and "recent changes" for one song. They live in the song's Yjs document
// (store.comments / store.reactions / store.activity), so they sync live and work offline like edits,
// but they are outside undo, versions and restores: talking about the music never changes the music.
//
// A comment is anchored to a bar by the bar's stable key (store.barKey), so it stays with the bar when bars
// are inserted, moved or deleted around it. The bar number and section at the time are kept as a fallback
// (for example after a version restore, which gives bars new keys).
import type { SongStore } from './store';
import { h, toast, confirmBox } from './ui';
import { colorFor } from './sync';

export const KINDS = ['General', 'Technique', 'Arrangement', 'Lyrics', 'Feel'] as const;
export type Kind = (typeof KINDS)[number];
export const EMOJI = ['👍', '🔥', '🤘', '❤️', '😂', '👀', '🤔'];

export interface Anchor { bar: string; barNo: number; section?: string; track?: string; beat?: number; string?: number }
export interface Comment { id: string; by: string; at: number; text: string; kind: Kind; anchor: Anchor; parent?: string; resolved?: boolean; edited?: number }
export interface Change { id: string; by: string; at: number; bar: string; barNo: number; what: 'edited' | 'added' | 'removed'; count?: number; track?: string }

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);
const MAX_ACTIVITY = 150;

export class Talk {
  constructor(public store: SongStore, public me: string) {}

  // ---------- reading ----------
  all(): Comment[] { return [...this.store.comments.values()].filter((c) => c && c.id).sort((a, b) => a.at - b.at); }
  changes(): Change[] { return this.store.activity.toArray().filter(Boolean).slice().sort((a, b) => b.at - a.at); }
  /** Where an anchor is now: the bar index (or -1 if the bar was deleted) */
  barIndex(a: Anchor, keys = this.store.barKeys()): number {
    const i = keys.indexOf(a.bar);
    if (i >= 0) return i;
    return -1;
  }
  /** Reactions on a target ("c:<comment>", "a:<change>", "bar:<key>"): emoji → names */
  reactionsFor(target: string): Map<string, string[]> {
    const out = new Map<string, string[]>();
    for (const k of this.store.reactions.keys()) {
      const [t, e, name] = k.split('|');
      if (t !== target) continue;
      out.set(e, [...(out.get(e) ?? []), name]);
    }
    return out;
  }

  // ---------- writing ----------
  add(text: string, kind: Kind, anchor: Anchor, parent?: string): Comment {
    const c: Comment = { id: uid(), by: this.me, at: Date.now(), text: text.trim().slice(0, 1000), kind, anchor, parent };
    this.store.talk(() => this.store.comments.set(c.id, c));
    return c;
  }
  update(id: string, patch: Partial<Comment>) {
    const c = this.store.comments.get(id);
    if (!c) return;
    this.store.talk(() => this.store.comments.set(id, { ...c, ...patch }));
  }
  remove(id: string) {
    this.store.talk(() => {
      for (const c of this.all()) if (c.id === id || c.parent === id) this.store.comments.delete(c.id);
      for (const k of [...this.store.reactions.keys()]) if (k.startsWith(`c:${id}|`)) this.store.reactions.delete(k);
    });
  }
  /** Add or take back my reaction. Each person's reaction is its own entry, so two people reacting at once never clash. */
  react(target: string, emoji: string) {
    const k = `${target}|${emoji}|${this.me}`;
    this.store.talk(() => { if (this.store.reactions.has(k)) this.store.reactions.delete(k); else this.store.reactions.set(k, Date.now()); });
  }

  /** Record that I edited, added or removed bars (one entry per bar per person every few minutes) */
  record(what: Change['what'], bars: { key: string; no: number }[], track?: string) {
    if (!bars.length) return;
    const now = Date.now();
    this.store.talk(() => {
      const a = this.store.activity;
      if (what !== 'edited') {
        a.push([{ id: uid(), by: this.me, at: now, bar: bars[0].key, barNo: bars[0].no, what, count: bars.length, track }]);
      } else {
        for (const b of bars) {
          const arr = a.toArray();
          const i = arr.findIndex((x) => x && x.by === this.me && x.bar === b.key && x.what === 'edited' && now - x.at < 5 * 60_000);
          if (i >= 0) { const prev = arr[i]; a.delete(i, 1); a.push([{ ...prev, at: now, barNo: b.no, track }]); }
          else a.push([{ id: uid(), by: this.me, at: now, bar: b.key, barNo: b.no, what, track }]);
        }
      }
      if (a.length > MAX_ACTIVITY) a.delete(0, a.length - MAX_ACTIVITY);
    });
  }

  // ---------- unread ----------
  private seenKey(song: string) { return 'bts-seen-' + song; }
  lastSeen(song: string) { try { return Number(localStorage.getItem(this.seenKey(song)) || 0); } catch { return 0; } }
  markSeen(song: string) { try { localStorage.setItem(this.seenKey(song), String(Date.now())); } catch { /* ignore */ } }
  unread(song: string) {
    const t = this.lastSeen(song);
    return this.all().filter((c) => c.by !== this.me && c.at > t).length;
  }
}

// ======================= the Comments drawer =======================
export interface PanelHost {
  talk: Talk;
  songId: string;
  /** where the cursor is, as an anchor for a new comment */
  here(): { anchor: Anchor; label: string; noteLabel?: string; noteAnchor?: Anchor } | null;
  jump(barIndex: number, a?: Anchor): void;
  barLabel(i: number): string;
  trackName(id?: string): string;
  drawerHead(title: string): HTMLElement;
}

const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`; const hr = Math.round(m / 60); if (hr < 24) return `${hr} h ago`; return new Date(t).toLocaleDateString(); };

let filterBy = '';
let filterKind = '';
let showResolved = false;
let onlyBar: string | null = null;

export function showBar(key: string | null) { onlyBar = key; }

export function renderPanel(el: HTMLElement, x: PanelHost) {
  const t = x.talk;
  el.innerHTML = '';
  const all = t.all();
  const people = [...new Set(all.map((c) => c.by))].sort();
  el.append(x.drawerHead('Comments & changes'));

  // ---- new comment ----
  const here = x.here();
  if (here) {
    const text = h('textarea', { rows: '2', placeholder: `Comment on ${here.label}… e.g. "play this part harder"`, 'aria-label': 'New comment' });
    const kind = h('select', { 'aria-label': 'Comment type' }, ...KINDS.map((k) => h('option', { value: k }, k)));
    let onNote = false;
    const where = here.noteAnchor ? h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: (e: Event) => { onNote = (e.target as HTMLInputElement).checked; } }), ` On the note (${here.noteLabel})`) : null;
    const send = () => {
      if (!text.value.trim()) { text.focus(); return; }
      t.add(text.value, kind.value as Kind, onNote && here.noteAnchor ? here.noteAnchor : here.anchor);
      text.value = '';
      toast('Comment added');
    };
    text.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(); });
    el.append(h('div', { class: 'cm-new' },
      h('div', { class: 'cm-where' }, `💬 ${here.label}`),
      text,
      h('div', { class: 'row' }, kind, where, h('div', { class: 'spacer' }), h('button', { class: 'primary', onclick: send }, 'Comment')),
      h('div', { class: 'cm-quick' }, h('span', { class: 'hint' }, 'Or react to this bar:'), ...EMOJI.map((e) => reactBtn(t, 'bar:' + here.anchor.bar, e)))));
  }

  // ---- filters ----
  const by = h('select', { 'aria-label': 'Show comments by' }, h('option', { value: '' }, 'Everyone'), ...people.map((p) => h('option', { value: p, selected: p === filterBy }, p)));
  by.addEventListener('change', () => { filterBy = by.value; renderPanel(el, x); });
  const kinds = h('div', { class: 'cm-kinds', role: 'group', 'aria-label': 'Comment type' }, ...['', ...KINDS].map((k) => h('button', {
    class: 'cm-kind' + (filterKind === k ? ' on' : ''), 'aria-pressed': String(filterKind === k), onclick: () => { filterKind = k; renderPanel(el, x); },
  }, k || 'All')));
  const res = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: showResolved, onchange: (e: Event) => { showResolved = (e.target as HTMLInputElement).checked; renderPanel(el, x); } }), ' Show resolved');
  el.append(h('div', { class: 'cm-filters' }, h('div', { class: 'row' }, by, res), kinds));
  if (onlyBar) el.append(h('div', { class: 'cm-onlybar' }, `Showing ${x.barLabel(t.barIndex({ bar: onlyBar, barNo: 0 }))} only`, h('button', { class: 'mini', onclick: () => { onlyBar = null; renderPanel(el, x); } }, 'Show all')));

  // ---- comments, grouped by bar in song order ----
  const roots = all.filter((c) => !c.parent)
    .filter((c) => (!filterBy || c.by === filterBy || all.some((r) => r.parent === c.id && r.by === filterBy)) && (!filterKind || c.kind === filterKind) && (showResolved || !c.resolved) && (!onlyBar || c.anchor.bar === onlyBar));
  const barKeys = t.store.barKeys();
  const withIdx = roots.map((c) => ({ c, i: barKeys.indexOf(c.anchor.bar) })).sort((a, b) => (a.i < 0 ? 1e9 + a.c.anchor.barNo : a.i) - (b.i < 0 ? 1e9 + b.c.anchor.barNo : b.i) || a.c.at - b.c.at);
  const list = h('div', { class: 'cm-list' });
  let lastBar = '#';
  for (const { c, i } of withIdx) {
    if (c.anchor.bar !== lastBar) {
      lastBar = c.anchor.bar;
      list.append(h('div', { class: 'cm-bar' }, i >= 0 ? h('button', { class: 'cm-jump', onclick: () => x.jump(i, c.anchor) }, x.barLabel(i)) : h('span', { class: 'muted' }, `Bar ${c.anchor.barNo + 1}${c.anchor.section ? ` (${c.anchor.section})` : ''}, since deleted`)));
    }
    list.append(card(c, all.filter((r) => r.parent === c.id), x));
  }
  el.append(h('div', { class: 'section-label' }, `Comments${roots.length ? ` (${roots.length})` : ''}`), roots.length ? list : h('p', { class: 'hint' }, all.length ? 'No comments match the filters.' : 'No comments yet. Put the cursor on a bar and write one above.'));

  // ---- recent changes by bandmates, to react to ----
  const changes = t.changes().filter((c) => c.by !== t.me).slice(0, 25);
  el.append(h('div', { class: 'section-label' }, 'Recent changes by bandmates'));
  if (!changes.length) el.append(h('p', { class: 'hint' }, 'When a bandmate changes or adds bars, it shows up here so you can react.'));
  for (const ch of changes) {
    const i = barKeys.indexOf(ch.bar);
    const what = ch.what === 'added' ? `added ${ch.count ?? 1} bar${(ch.count ?? 1) > 1 ? 's' : ''} at` : ch.what === 'removed' ? `removed ${ch.count ?? 1} bar${(ch.count ?? 1) > 1 ? 's' : ''} at` : 'changed';
    el.append(h('div', { class: 'cm-change' },
      h('span', { class: 'cm-dot', style: { background: colorFor(ch.by) } }),
      h('div', { class: 'cm-ch-text' },
        h('b', null, ch.by), ` ${what} `,
        i >= 0 && ch.what !== 'removed' ? h('button', { class: 'cm-jump', onclick: () => x.jump(i) }, x.barLabel(i)) : h('span', null, `bar ${ch.barNo + 1}`),
        ch.track ? h('span', { class: 'muted' }, ` · ${x.trackName(ch.track)}`) : null,
        h('small', { class: 'muted' }, ` · ${ago(ch.at)}`)),
      h('div', { class: 'cm-reacts' }, ...reactionRow(t, 'a:' + ch.id))));
  }
  t.markSeen(x.songId);
}

function card(c: Comment, replies: Comment[], x: PanelHost): HTMLElement {
  const t = x.talk;
  const mine = c.by === t.me;
  const body = h('div', { class: 'cm-text' }, c.text);
  const where = c.anchor.track ? `${x.trackName(c.anchor.track)}${c.anchor.string ? `, string ${c.anchor.string}` : ''}${c.anchor.beat !== undefined ? `, beat ${c.anchor.beat + 1}` : ''}` : '';
  const replyBox = h('div', { class: 'cm-reply hidden' });
  const openReply = () => {
    replyBox.classList.remove('hidden');
    replyBox.innerHTML = '';
    const ta = h('textarea', { rows: '2', placeholder: 'Reply…', 'aria-label': `Reply to ${c.by}` });
    const go = () => { if (!ta.value.trim()) return; t.add(ta.value, c.kind, c.anchor, c.id); };
    ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) go(); if (e.key === 'Escape') replyBox.classList.add('hidden'); });
    replyBox.append(ta, h('div', { class: 'row' }, h('div', { class: 'spacer' }), h('button', { onclick: () => replyBox.classList.add('hidden') }, 'Cancel'), h('button', { class: 'primary', onclick: go }, 'Reply')));
    ta.focus();
  };
  return h('div', { class: 'cm-card' + (c.resolved ? ' resolved' : ''), style: { borderLeftColor: colorFor(c.by) } },
    h('div', { class: 'cm-head' }, h('b', null, c.by), h('span', { class: 'cm-tag' }, c.kind), h('small', { class: 'muted' }, ago(c.at) + (c.edited ? ' · edited' : '')), where ? h('small', { class: 'muted' }, ' · ' + where) : null),
    body,
    h('div', { class: 'cm-reacts' }, ...reactionRow(t, 'c:' + c.id)),
    ...replies.map((r) => h('div', { class: 'cm-replyitem', style: { borderLeftColor: colorFor(r.by) } },
      h('div', { class: 'cm-head' }, h('b', null, r.by), h('small', { class: 'muted' }, ago(r.at))), h('div', { class: 'cm-text' }, r.text),
      h('div', { class: 'cm-reacts' }, ...reactionRow(t, 'c:' + r.id), r.by === t.me ? h('button', { class: 'mini ghost', onclick: () => t.remove(r.id) }, 'Delete') : null))),
    h('div', { class: 'cm-actions' },
      h('button', { class: 'mini', onclick: openReply }, '↩ Reply'),
      h('button', { class: 'mini', onclick: () => t.update(c.id, { resolved: !c.resolved }) }, c.resolved ? 'Reopen' : '✓ Resolve'),
      mine ? h('button', { class: 'mini', onclick: () => {
        body.innerHTML = '';
        const ta = h('textarea', { rows: '2' }, c.text);
        ta.addEventListener('keydown', (e) => e.stopPropagation());
        body.append(ta, h('div', { class: 'row' }, h('div', { class: 'spacer' }), h('button', { class: 'primary', onclick: () => { if (ta.value.trim()) t.update(c.id, { text: ta.value.trim().slice(0, 1000), edited: Date.now() }); } }, 'Save')));
        ta.focus();
      } }, '✎ Edit') : null,
      mine ? h('button', { class: 'mini danger', onclick: async () => { if (await confirmBox('Delete comment?', 'The comment and its replies will be removed for everyone.')) t.remove(c.id); } }, 'Delete') : null),
    replyBox);
}

function reactBtn(t: Talk, target: string, e: string) {
  const names = t.reactionsFor(target).get(e) ?? [];
  const mine = names.includes(t.me);
  return h('button', { class: 'cm-react' + (mine ? ' on' : ''), title: names.length ? names.join(', ') : 'React', 'aria-pressed': String(mine), 'aria-label': `${e} ${names.length ? names.join(', ') : ''}`.trim(), onclick: () => t.react(target, e) }, e, names.length ? h('span', null, String(names.length)) : null);
}

/** Existing reactions, then a + button that offers the rest */
function reactionRow(t: Talk, target: string): HTMLElement[] {
  const have = t.reactionsFor(target);
  const out: HTMLElement[] = EMOJI.filter((e) => have.has(e)).map((e) => reactBtn(t, target, e));
  const more = h('button', { class: 'cm-react cm-add', 'aria-label': 'Add a reaction', title: 'React' }, '☺+');
  more.addEventListener('click', () => {
    const pick = h('span', { class: 'cm-pick' }, ...EMOJI.filter((e) => !have.has(e)).map((e) => reactBtn(t, target, e)));
    more.replaceWith(pick);
    (pick.querySelector('button') as HTMLElement | null)?.focus();
  });
  out.push(more);
  return out;
}
