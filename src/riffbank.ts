// The band's riff bank: a shared side panel of riffs, grooves and chord progressions saved from any song.
// Insert one at the cursor, paste it over bars, or drag it onto the tab.
import { h, toast, modal, confirmBox } from './ui';
import type { BeatData, MasterBarData, TrackKind } from './model';
import { clone } from './model';

export interface Riff {
  id: string; by: string; at: number; name: string; kind: 'riff' | 'groove' | 'progression'; note: string;
  trackKind: TrackKind; tuning?: number[]; tempo?: number; masters: { num: number; den: number }[]; bars: BeatData[][]; chords?: string[]; from?: string;
}
export interface RiffHost {
  drawerHead(title: string): HTMLElement;
  track(): { kind: TrackKind; tuning: number[]; name: string };
  cursorBar(): number;
  /** put the riff's bars in the current track: as new bars at index `at`, or over the bars starting at `at` */
  place(bars: BeatData[][], masters: MasterBarData[], at: number, mode: 'insert' | 'over'): void;
}

let cache: Riff[] | null = null;
let filter = '';
let kindFilter = '';
export async function loadRiffs(force = false): Promise<Riff[]> {
  if (cache && !force) return cache;
  const r = await fetch('/api/riffs');
  if (!r.ok) throw new Error('riffs');
  cache = (await r.json()).riffs;
  return cache!;
}
export const riffById = (id: string) => cache?.find((r) => r.id === id) ?? null;

/** Make a riff fit the current track: same instrument family, and moved to the right strings if the tuning differs */
export function fitRiff(r: Riff, kind: TrackKind, tuning: number[]): BeatData[][] | string {
  if ((r.trackKind === 'drums') !== (kind === 'drums')) return r.trackKind === 'drums' ? 'This is a drum groove: pick a drum track first.' : 'This riff is for guitar or bass: pick one of those tracks first.';
  if (kind === 'drums' || !r.tuning || (r.tuning.join() === tuning.join())) return clone(r.bars);
  // keep the pitches: find each note a string and fret in this tuning, close to the string it was on
  return r.bars.map((bar) => bar.map((b) => {
    const nb = clone(b);
    const used = new Set<number>();
    nb.notes = b.notes.map((n) => {
      const pitch = (r.tuning![n.s - 1] ?? r.tuning![r.tuning!.length - 1]) + n.f;
      let best: { s: number; f: number; d: number } | null = null;
      for (let s = 1; s <= tuning.length; s++) {
        const f = pitch - tuning[s - 1];
        if (f < 0 || f > 24 || used.has(s)) continue;
        const d = Math.abs(s - n.s) * 3 + f * 0.2;
        if (!best || d < best.d) best = { s, f, d };
      }
      if (!best) return null;
      used.add(best.s);
      return { ...n, s: best.s, f: best.f };
    }).filter((x): x is NonNullable<typeof x> => !!x);
    if (!nb.notes.length && !b.rest) nb.rest = true;
    return nb;
  }));
}

/** A little text tab of the first bars, for the card */
function preview(r: Riff): string {
  const bars = r.bars.slice(0, 2);
  if (r.trackKind === 'drums') {
    const hits = bars.flat().map((b) => (b.rest ? '-' : b.notes.length > 1 ? 'X' : 'x')).join('');
    return 'HH|' + hits.slice(0, 32);
  }
  const strings = r.tuning?.length ?? 6;
  const lines = Array.from({ length: strings }, () => '');
  for (const bar of bars) {
    for (const b of bar) {
      const w = Math.max(1, ...b.notes.map((n) => String(n.f).length));
      for (let s = 1; s <= strings; s++) {
        const n = b.rest ? null : b.notes.find((x) => x.s === s);
        const t = n ? (n.dead ? 'x' : String(n.f)) : '';
        lines[s - 1] += t.padEnd(w, '-') + '-';
      }
    }
    lines.forEach((_, i) => { lines[i] += '|'; });
  }
  return lines.map((l) => l.slice(0, 40)).join('\n');
}

export function renderRiffBank(el: HTMLElement, x: RiffHost, opts: { onSaveHint?: string } = {}) {
  el.innerHTML = '';
  el.append(x.drawerHead('Riff bank'));
  const search = h('input', { type: 'search', placeholder: 'Search riffs…', value: filter, 'aria-label': 'Search riffs' });
  const kinds = h('div', { class: 'cm-kinds' }, ...[['', 'All'], ['riff', 'Riffs'], ['groove', 'Grooves'], ['progression', 'Progressions']].map(([k, l]) =>
    h('button', { class: 'cm-kind' + (kindFilter === k ? ' on' : ''), 'aria-pressed': String(kindFilter === k), onclick: () => { kindFilter = k; renderRiffBank(el, x, opts); } }, l)));
  const list = h('div', { class: 'rb-list' }, h('p', { class: 'hint' }, 'Loading…'));
  el.append(h('p', { class: 'hint' }, opts.onSaveHint ?? 'Select bars and choose "Save to riff bank" to add one. Drag a riff onto the tab, or use the buttons.'), search, kinds, list);
  search.addEventListener('input', () => { filter = search.value; draw(); });
  search.addEventListener('keydown', (e) => e.stopPropagation());
  const draw = () => {
    list.innerHTML = '';
    const q = filter.trim().toLowerCase();
    const tr = x.track();
    const items = (cache ?? []).filter((r) => (!kindFilter || r.kind === kindFilter) && (!q || `${r.name} ${r.note} ${r.by} ${r.from ?? ''} ${(r.chords ?? []).join(' ')}`.toLowerCase().includes(q)));
    if (!items.length) { list.append(h('p', { class: 'hint' }, cache?.length ? 'No riffs match.' : 'The riff bank is empty. Save some bars from any song to start it.')); return; }
    for (const r of items) {
      const fits = (r.trackKind === 'drums') === (tr.kind === 'drums');
      const card = h('div', { class: 'rb-card' + (fits ? '' : ' off'), draggable: fits ? 'true' : 'false' },
        h('div', { class: 'rb-head' }, h('b', null, r.name), h('span', { class: 'cm-tag' }, r.kind), h('small', { class: 'muted' }, `${r.bars.length} bar${r.bars.length > 1 ? 's' : ''} · ${r.by}`)),
        r.chords?.some(Boolean) ? h('div', { class: 'rb-chords' }, r.chords.filter(Boolean).join(' – ')) : null,
        h('pre', { class: 'rb-tab' }, preview(r)),
        r.note || r.from ? h('small', { class: 'muted' }, [r.note, r.from ? `from "${r.from}"` : ''].filter(Boolean).join(' · ')) : null,
        h('div', { class: 'cm-actions' },
          h('button', { class: 'mini', disabled: !fits, onclick: () => use(r, 'before') }, '+ Insert before cursor bar'),
          h('button', { class: 'mini', disabled: !fits, onclick: () => use(r, 'after') }, '+ Insert after cursor bar'),
          h('button', { class: 'mini', disabled: !fits, onclick: () => use(r, 'over') }, 'Paste over from cursor bar'),
          h('div', { class: 'spacer' }),
          h('button', { class: 'mini', 'aria-label': `Rename ${r.name}`, onclick: async () => {
            const name = h('input', { value: r.name }); const note = h('input', { value: r.note, placeholder: 'Note (optional)' });
            modal('Edit riff', h('div', { class: 'form' }, h('label', null, 'Name', name), h('label', null, 'Note', note)), [
              { label: 'Cancel', onClick: () => {} },
              { label: 'Save', primary: true, onClick: async () => { await fetch('/api/riffs', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: r.id, name: name.value.trim(), note: note.value.trim() }) }); await loadRiffs(true); draw(); } }]);
          } }, '✎'),
          h('button', { class: 'mini danger', 'aria-label': `Delete ${r.name}`, onclick: async () => {
            if (!(await confirmBox('Delete riff?', `"${r.name}" will be removed from the riff bank for the band. Songs that already use it keep their bars.`))) return;
            await fetch('/api/riffs?id=' + r.id, { method: 'DELETE' }); await loadRiffs(true); draw();
          } }, '🗑')));
      if (!fits) card.title = r.trackKind === 'drums' ? 'Drum groove: pick a drum track to use it' : 'For guitar or bass tracks';
      card.addEventListener('dragstart', (e) => { e.dataTransfer?.setData('application/x-bts-riff', r.id); e.dataTransfer?.setData('text/plain', r.name); card.classList.add('dragging'); });
      card.addEventListener('dragend', () => card.classList.remove('dragging'));
      list.append(card);
    }
  };
  const use = (r: Riff, position: 'before' | 'after' | 'over') => {
    const tr = x.track();
    const bars = fitRiff(r, tr.kind, tr.tuning);
    if (typeof bars === 'string') { toast(bars); return; }
    const at = x.cursorBar() + (position === 'after' ? 1 : 0);
    const mode = position === 'over' ? 'over' : 'insert';
    x.place(bars, r.masters.map((m) => ({ num: m.num, den: m.den })), at, mode);
    const moved = r.tuning && tr.kind !== 'drums' && r.tuning.join() !== tr.tuning.join();
    toast(`"${r.name}" ${mode === 'insert' ? 'inserted' : 'pasted'} at bar ${at + 1}${moved ? ' (moved to this tuning, same notes)' : ''}. Ctrl+Z undoes it.`);
  };
  loadRiffs(true).then(draw).catch(() => { list.innerHTML = ''; list.append(h('p', { class: 'hint' }, 'Could not load the riff bank.')); });
}

/** Save bars to the riff bank */
export function saveRiffDialog(o: { bars: BeatData[][]; masters: MasterBarData[]; trackKind: TrackKind; tuning: number[]; tempo: number; chords: string[]; from: string; label: string }) {
  const name = h('input', { placeholder: 'Like "Chorus chug" or "Darker verse idea"', maxlength: '80' });
  const kind = h('select', null, ...(o.trackKind === 'drums' ? [['groove', 'Groove']] : [['riff', 'Riff'], ['progression', 'Chord progression']]).map(([v, l]) => h('option', { value: v }, l)));
  const note = h('input', { placeholder: 'Optional: feel, tempo, where it could go…', maxlength: '300' });
  modal(`Save ${o.label} to the riff bank`, h('div', { class: 'form' }, h('label', null, 'Name', name), h('label', null, 'Type', kind), h('label', null, 'Note', note),
    o.chords.some(Boolean) ? h('p', { class: 'hint' }, 'Chords: ' + o.chords.filter(Boolean).join(' – ')) : null), [
    { label: 'Cancel', onClick: () => {} },
    { label: 'Save', primary: true, onClick: async () => {
      const r = await fetch('/api/riffs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
        name: name.value.trim() || o.from + ' riff', kind: kind.value, note: note.value.trim(), trackKind: o.trackKind, tuning: o.trackKind === 'drums' ? undefined : o.tuning,
        tempo: o.tempo, masters: o.masters.map((m) => ({ num: m.num, den: m.den })), bars: o.bars, chords: o.chords, from: o.from,
      }) });
      if (!r.ok) { toast("Couldn't save the riff"); return false; }
      await loadRiffs(true);
      toast('Saved to the riff bank');
    } },
  ]);
}
