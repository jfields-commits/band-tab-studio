// Song branches: "Verse Idea A", "Darker Chorus"… A branch is its own song (so everyone can edit it live),
// linked to the main song by branchOf. Compare a branch with the main song A/B while playing, then merge
// the whole branch or only the bars you pick back into the main song.
import { h, toast, modal } from './ui';
import type { SongSnap } from './store';

export interface Base { bars: string[]; tracks: string[]; tempo: string; notes: string; tones: string[] }
export interface SongMeta { id: string; title: string; branchOf?: string; branchName?: string; updated?: number; by?: string; deleted?: unknown; base?: Base }

/** Short fingerprint of a value */
const fp = (v: unknown) => { const t = JSON.stringify(v ?? null); let x = 2166136261; for (let i = 0; i < t.length; i++) { x ^= t.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0).toString(36); };
const trackIds = (s: SongSnap) => s.tracks.map((t) => t.id);
/** Fingerprints of every bar (all tracks), so we can later tell who changed what */
export function baseOf(s: SongSnap): Base {
  const ids = trackIds(s);
  return {
    bars: s.master.map((m, i) => fp([m, ids.map((id) => s.tracks.find((t) => t.id === id)!.bars[i])])),
    tracks: ids, tempo: fp(s.tempo), notes: fp(s.notes), tones: ids.map((id) => fp(s.tracks.find((t) => t.id === id)!.tone)),
  };
}
const barFp = (s: SongSnap, ids: string[], i: number) => fp([s.master[i], ids.map((id) => s.tracks.find((t) => t.id === id)?.bars[i])]);

export interface MergePlan {
  aligned: boolean;
  /** bars the branch changed since it was made */
  branchChanged: number[];
  /** of those, bars someone also changed in the main song since then */
  conflicts: number[];
  tempo: boolean; notes: boolean; tones: string[];
}
/** What a merge would take. Not aligned when bars or tracks were added or removed on either side. */
export function mergePlan(base: Base | undefined, branch: SongSnap, main: SongSnap): MergePlan {
  const none: MergePlan = { aligned: false, branchChanged: [], conflicts: [], tempo: false, notes: false, tones: [] };
  if (!base) return none;
  const ids = base.tracks;
  const same = (s: SongSnap) => s.master.length === base.bars.length && trackIds(s).slice().sort().join() === ids.slice().sort().join();
  if (!same(branch) || !same(main)) return none;
  const branchChanged: number[] = [], conflicts: number[] = [];
  base.bars.forEach((b, i) => {
    if (barFp(branch, ids, i) === b) return;
    branchChanged.push(i);
    if (barFp(main, ids, i) !== b && barFp(main, ids, i) !== barFp(branch, ids, i)) conflicts.push(i);
  });
  const tones = ids.filter((id, k) => fp(branch.tracks.find((t) => t.id === id)!.tone) !== base.tones[k]);
  return { aligned: true, branchChanged, conflicts, tempo: fp(branch.tempo) !== base.tempo, notes: fp(branch.notes) !== base.notes, tones };
}
/** The request a branch leaves for the main song's editor */
export interface MergeRequest { into: string; from: string; name: string; at: number; mode: 'bars' | 'replace'; bars: number[]; tempo: boolean; notes: boolean; tones: string[]; base?: Base }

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
  /** go to the main song and merge this branch */
  merge(req: Omit<MergeRequest, 'into' | 'from' | 'name' | 'at'>): void;
  /** wait until this device's edits have reached the server; false if they haven't */
  settle(): Promise<boolean>;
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
        if (!(await x.settle())) { toast("This branch has edits that haven't reached the server yet. Check the connection and try again."); return; }
        let other: SongSnap;
        try { other = await x.loadSnapshot(rootId); } catch { toast("Couldn't load the main song"); return; }
        mergeDialog(x, mergePlan(x.meta.base, x.snap(), other), x.snap(), other);
      } }, `Merge "${x.meta.branchName}" into the main song…`));
  }
}

function mergeDialog(x: BranchHost, plan: MergePlan, mine: SongSnap, main: SongSnap) {
  const body = h('div', { class: 'form' });
  const sec = (s: SongSnap, i: number) => { for (let j = i; j >= 0; j--) if (s.master[j]?.section) return s.master[j].section; return ''; };
  if (!plan.aligned) {
    body.append(h('p', null, x.meta.base
      ? `Bars or tracks were added or removed since this branch was made (the branch has ${mine.master.length} bars, the main song ${main.master.length}), so bars can't be matched up.`
      : 'This branch was made before merging could tell which bars changed, so bars can\'t be matched up.'),
    h('p', null, h('b', null, 'The only option is to replace the main song with this branch.'), ' Anything changed in the main song since the branch was made would be replaced too. The main song is saved as a version first, so it can be got back from Versions.'));
    modal(`Merge "${x.meta.branchName}"`, body, [
      { label: 'Cancel', onClick: () => {} },
      { label: 'Replace the main song', danger: true, onClick: () => x.merge({ mode: 'replace', bars: [], tempo: true, notes: true, tones: [] }) },
    ]);
    return;
  }
  if (!plan.branchChanged.length && !plan.tempo && !plan.notes && !plan.tones.length) {
    body.append(h('p', null, 'Nothing in this branch has changed since it was made, so there is nothing to merge.'));
    modal('Merge', body, [{ label: 'OK', primary: true, onClick: () => {} }]);
    return;
  }
  const conflict = new Set(plan.conflicts);
  const chosen = new Set(plan.branchChanged.filter((i) => !conflict.has(i)));
  body.append(h('p', { class: 'hint' }, `Bars this branch changed since it was made. Untick any you don't want.${conflict.size ? ' Bars marked ⚠ were also changed in the main song since then: they stay as the main song has them unless you tick them.' : ''}`));
  const bars = h('div', { class: 'br-bars' });
  for (const i of plan.branchChanged) {
    const c = conflict.has(i);
    bars.append(h('label', { class: 'check' + (c ? ' br-conflict' : '') }, h('input', { type: 'checkbox', checked: !c, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) chosen.add(i); else chosen.delete(i); } }),
      ` ${c ? '⚠ ' : ''}Bar ${i + 1}${sec(mine, i) ? ` · ${sec(mine, i)}` : ''}${c ? ' (also changed in the main song)' : ''}`));
  }
  body.append(bars);
  const extra = { tempo: plan.tempo, notes: plan.notes, tones: plan.tones.length > 0 };
  const extras = [plan.tempo ? 'tempo' : '', plan.notes ? 'song notes' : '', plan.tones.length ? `tone on ${plan.tones.length} track${plan.tones.length > 1 ? 's' : ''}` : ''].filter(Boolean);
  if (extras.length) body.append(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: true, onchange: (e: Event) => { const v = (e.target as HTMLInputElement).checked; extra.tempo = v && plan.tempo; extra.notes = v && plan.notes; extra.tones = v && plan.tones.length > 0; } }), ` Also take the branch's ${extras.join(', ')}`));
  body.append(h('p', { class: 'hint' }, 'Everyone in the main song sees the change. It can be undone, and the main song is saved as a version first.'));
  modal(`Merge "${x.meta.branchName}"`, body, [
    { label: 'Cancel', onClick: () => {} },
    { label: 'Merge', primary: true, onClick: () => {
      if (!chosen.size && !extra.tempo && !extra.notes && !extra.tones) { toast('Pick at least one bar'); return false; }
      x.merge({ mode: 'bars', bars: [...chosen].sort((a, b) => a - b), tempo: extra.tempo, notes: extra.notes, tones: extra.tones ? plan.tones : [], base: x.meta.base });
    } },
  ]);
}
