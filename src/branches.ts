// Song branches: "Verse Idea A", "Darker Chorus"… A branch is its own song (so everyone can edit it live),
// linked to the main song by branchOf. Compare a branch with the main song A/B while playing, then merge
// the whole branch or only the bars you pick back into the main song.
import { h, toast, modal } from './ui';
import type { SongSnap } from './store';

export interface SongMeta { id: string; title: string; branchOf?: string; branchName?: string; updated?: number; by?: string; deleted?: unknown }

/** Bars that differ between two versions of a song (any track, or the bar's settings). null if they don't line up. */
export function changedBars(a: SongSnap, b: SongSnap): number[] | null {
  if (a.master.length !== b.master.length) return null;
  const ids = (s: SongSnap) => s.tracks.map((t) => t.id).sort().join();
  if (ids(a) !== ids(b)) return null;
  const out: number[] = [];
  for (let i = 0; i < a.master.length; i++) {
    const same = JSON.stringify(a.master[i]) === JSON.stringify(b.master[i]) &&
      a.tracks.every((t) => JSON.stringify(t.bars[i]) === JSON.stringify(b.tracks.find((x) => x.id === t.id)!.bars[i]));
    if (!same) out.push(i);
  }
  return out;
}

/** Bars of one track that differ (for highlighting while comparing) */
export function changedOnTrack(a: SongSnap, b: SongSnap, trackId: string): Set<number> {
  const ta = a.tracks.find((t) => t.id === trackId), tb = b.tracks.find((t) => t.id === trackId);
  const out = new Set<number>();
  const n = Math.max(a.master.length, b.master.length);
  for (let i = 0; i < n; i++) {
    if (JSON.stringify(ta?.bars[i] ?? null) !== JSON.stringify(tb?.bars[i] ?? null) || JSON.stringify(a.master[i] ?? null) !== JSON.stringify(b.master[i] ?? null)) out.add(i);
  }
  return out;
}

export interface BranchHost {
  songId: string;
  meta: SongMeta;
  drawerHead(title: string): HTMLElement;
  snap(): SongSnap;
  create(name: string): Promise<void>;
  open(id: string): void;
  compare(id: string, label: string): Promise<void>;
  loadSnapshot(id: string): Promise<SongSnap>;
  /** go to the main song and merge this branch (all, or the listed bars) */
  merge(bars: number[] | 'all'): void;
}

export async function renderBranches(el: HTMLElement, x: BranchHost) {
  el.innerHTML = '';
  el.append(x.drawerHead('Branches'));
  const rootId = x.meta.branchOf ?? x.songId;
  const isBranch = !!x.meta.branchOf;
  const name = h('input', { placeholder: 'Like "Verse Idea B" or "Darker chorus"', maxlength: '60', 'aria-label': 'Branch name' });
  name.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') void make(); });
  const make = async () => { const n = name.value.trim(); if (!n) { name.focus(); return; } await x.create(n); };
  el.append(
    h('p', { class: 'hint' }, 'Try an idea without touching the main song: make a branch, change it freely, compare it with the main song while it plays, then merge the winner.'),
    h('div', { class: 'row' }, name, h('button', { class: 'primary', onclick: make }, '🌿 New branch')),
    h('p', { class: 'hint' }, isBranch ? 'The new branch starts as a copy of this branch.' : 'The new branch starts as a copy of the song as it is now.'));
  const list = h('div', { class: 'br-list' }, h('p', { class: 'hint' }, 'Loading…'));
  el.append(h('div', { class: 'section-label' }, 'This song and its branches'), list);
  let songs: SongMeta[] = [];
  try { songs = (await (await fetch('/api/songs')).json()).songs; } catch { list.textContent = 'Could not load branches.'; return; }
  const main = songs.find((s) => s.id === rootId);
  const branches = songs.filter((s) => s.branchOf === rootId).sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0));
  list.innerHTML = '';
  const row = (s: SongMeta, label: string, isMain: boolean) => {
    const here = s.id === x.songId;
    return h('div', { class: 'br-row' + (here ? ' here' : '') },
      h('div', { class: 'br-name' }, h('b', null, (isMain ? '🎵 ' : '🌿 ') + label), h('small', { class: 'muted' }, here ? 'You are here' : `Edited by ${s.by ?? '?'}`)),
      h('div', { class: 'cm-actions' },
        here ? null : h('button', { class: 'mini', onclick: () => x.compare(s.id, label) }, '⇄ Compare'),
        here ? null : h('button', { class: 'mini', onclick: () => x.open(s.id) }, 'Open')));
  };
  if (main) list.append(row(main, 'Main song', true));
  for (const b of branches) list.append(row(b, b.branchName ?? b.title, false));
  if (!branches.length) list.append(h('p', { class: 'hint' }, 'No branches yet.'));

  if (isBranch && main) {
    el.append(h('div', { class: 'section-label' }, 'Merge'),
      h('p', { class: 'hint' }, `Happy with "${x.meta.branchName}"? Merge it into the main song. A safety copy of the main song is saved as a version first.`),
      h('button', { class: 'primary', onclick: async () => {
        let other: SongSnap;
        try { other = await x.loadSnapshot(rootId); } catch { toast("Couldn't load the main song"); return; }
        const mine = x.snap();
        const diff = changedBars(other, mine);
        mergeDialog(x, diff, mine, other);
      } }, `Merge "${x.meta.branchName}" into the main song…`));
  }
}

function mergeDialog(x: BranchHost, diff: number[] | null, mine: SongSnap, main: SongSnap) {
  const body = h('div', { class: 'form' });
  let pick: 'all' | 'bars' = 'all';
  const chosen = new Set(diff ?? []);
  const sec = (s: SongSnap, i: number) => { for (let j = i; j >= 0; j--) if (s.master[j]?.section) return s.master[j].section; return ''; };
  if (diff && !diff.length) { body.append(h('p', null, 'This branch is the same as the main song. Nothing to merge.')); modal('Merge', body, [{ label: 'OK', primary: true, onClick: () => {} }]); return; }
  const allBtn = h('label', { class: 'check' }, h('input', { type: 'radio', name: 'mg', checked: true, onchange: () => { pick = 'all'; bars.classList.add('hidden'); } }),
    diff ? ` The whole branch (${diff.length} changed bar${diff.length > 1 ? 's' : ''})` : ` The whole branch (it has ${mine.master.length} bars, the main song has ${main.master.length})`);
  body.append(allBtn);
  const bars = h('div', { class: 'br-bars hidden' });
  if (diff) {
    body.append(h('label', { class: 'check' }, h('input', { type: 'radio', name: 'mg', onchange: () => { pick = 'bars'; bars.classList.remove('hidden'); } }), ' Only the bars I pick'));
    for (const i of diff) bars.append(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: true, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) chosen.add(i); else chosen.delete(i); } }), ` Bar ${i + 1}${sec(mine, i) ? ` · ${sec(mine, i)}` : ''}`));
    body.append(bars);
  } else {
    body.append(h('p', { class: 'hint' }, 'The bars don\'t line up with the main song any more (bars were added or removed), so only the whole branch can be merged.'));
  }
  body.append(h('p', { class: 'hint' }, 'Everyone in the main song sees the change. It can be undone, and the main song is saved as a version first.'));
  modal(`Merge "${x.meta.branchName}"`, body, [
    { label: 'Cancel', onClick: () => {} },
    { label: 'Merge', primary: true, onClick: () => { if (pick === 'bars' && !chosen.size) { toast('Pick at least one bar'); return false; } x.merge(pick === 'all' ? 'all' : [...chosen].sort((a, b) => a - b)); } },
  ]);
}
