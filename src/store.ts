import * as Y from 'yjs';
import {
  BeatData, MasterBarData, TrackKind, ToneData, TUNINGS, emptyBarBeats, clone,
} from './model';

export interface TrackSnap {
  id: string;
  name: string;
  kind: TrackKind;
  tuning: number[]; // high -> low
  capo: number;
  tone: ToneData;
  bars: BeatData[][];
}
export interface SongSnap {
  title: string;
  tempo: number;
  notes: string;
  master: MasterBarData[];
  tracks: TrackSnap[];
}

const uid = () => Math.random().toString(36).slice(2, 10);

/**
 * Concurrent edits: a beat or bar property is replaced by deleting the old entry and inserting a new one.
 * When two people replace the same entry at the same time, both inserts survive and the bar gains a beat
 * (or the song gains a master bar). To undo that, every replacement carries a hidden slot key `k` copied
 * from the entry it replaces. Entries sharing a slot key in one array are duplicates of one edit: every
 * client keeps the first one in document order (the same order everywhere) and deletes the rest.
 * Fresh entries (inserted beats, new bars, pasted bars) get new keys. Keys never leave the store: snap()
 * strips them, so the editor, clipboard, versions and exports never see them.
 */
type Slot = { k?: string };
/** Stable key for an entry: its own slot key, else the id of the Yjs item that holds it (same on every client) */
function slotKey(a: Y.Array<any>, idx: number): string | undefined {
  const v = a.get(idx) as Slot | undefined;
  if (v && typeof v === 'object' && typeof v.k === 'string') return v.k;
  let i = 0;
  for (let it: any = (a as any)._start; it; it = it.right) {
    if (it.deleted || !it.countable) continue;
    if (idx < i + it.length) return `y${it.id.client}.${it.id.clock + (idx - i)}`;
    i += it.length;
  }
  return undefined;
}
const withKey = <T extends object>(v: T, k: string | undefined): T => ({ ...v, k: k ?? uid() });
function stripKey<T>(v: T): T {
  if (v && typeof v === 'object' && 'k' in (v as any)) { const { k: _k, ...rest } = v as any; return rest; }
  return v;
}
/** Delete later entries that share a slot key with an earlier one. Returns how many were removed. */
function dedupe(a: Y.Array<any>): number {
  const seen = new Set<string>();
  const drop: number[] = [];
  a.toArray().forEach((v, i) => {
    const k = v && typeof v === 'object' ? (v as Slot).k : undefined;
    if (typeof k !== 'string') return;
    if (seen.has(k)) drop.push(i); else seen.add(k);
  });
  for (let j = drop.length - 1; j >= 0; j--) a.delete(drop[j], 1);
  return drop.length;
}

export class SongStore {
  doc = new Y.Doc();
  meta = this.doc.getMap<any>('meta');
  master = this.doc.getArray<MasterBarData>('master');
  tracks = this.doc.getArray<Y.Map<any>>('tracks');
  /** Talk about the music, outside undo, versions and restores: comments, emoji reactions, recent changes */
  comments = this.doc.getMap<any>('comments');
  reactions = this.doc.getMap<number>('reactions');
  activity = this.doc.getArray<any>('activity');
  undo: Y.UndoManager;
  private snapCache: SongSnap | null = null;
  listeners = new Set<(local: boolean) => void>();
  /** called when only comments, reactions or activity changed */
  talkListeners = new Set<(local: boolean) => void>();
  private musicChanged = true;

  constructor() {
    this.undo = new Y.UndoManager([this.meta, this.master, this.tracks], {
      trackedOrigins: new Set(['local']),
      captureTimeout: 400,
    });
    this.doc.on('afterTransaction', (tr: Y.Transaction) => {
      const touches = (t: Y.AbstractType<any>) => tr.changed.has(t) || tr.changedParentTypes.has(t);
      const talkOnly = (touches(this.comments) || touches(this.reactions) || touches(this.activity)) && !touches(this.meta) && !touches(this.master) && !touches(this.tracks);
      this.musicChanged = !talkOnly;
    });
    this.doc.on('update', (_u: Uint8Array, origin: unknown) => {
      const local = origin === 'local' || origin === 'talk' || origin instanceof Y.UndoManager;
      if (!this.musicChanged) { for (const l of this.talkListeners) l(local); return; }
      this.snapCache = null;
      if (origin === 'remote') this.scheduleRepair();
      for (const l of this.listeners) l(local);
      for (const l of this.talkListeners) l(local);
    });
  }

  private repairQueued = false;
  private scheduleRepair() {
    if (this.repairQueued) return;
    this.repairQueued = true;
    queueMicrotask(() => { this.repairQueued = false; this.repair(); });
  }
  /** Remove duplicates left by simultaneous edits from two people (see Slot above). Safe to run any time. */
  repair(): number {
    let n = 0;
    this.doc.transact(() => {
      // the same track twice (two people moved it at once): keep the first copy
      const ids = new Set<string>();
      const tr = this.tracks.toArray();
      const dropT: number[] = [];
      tr.forEach((tm, i) => { const id = tm.get('id'); if (ids.has(id)) dropT.push(i); else ids.add(id); });
      for (let j = dropT.length - 1; j >= 0; j--) { this.tracks.delete(dropT[j], 1); n++; }
      // a doubled master bar only comes from a simultaneous property change, never from inserting bars
      // (that adds track bars too), so only repair it while the master is longer than every track
      const longest = Math.max(0, ...this.tracks.toArray().map((tm) => (tm.get('bars') as Y.Array<any>).length));
      if (this.master.length > longest) n += dedupe(this.master);
      for (const tm of this.tracks.toArray()) {
        for (const bar of (tm.get('bars') as Y.Array<Y.Array<BeatData>>).toArray()) n += dedupe(bar);
      }
    }, 'repair');
    return n;
  }

  onChange(fn: (local: boolean) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onTalk(fn: (local: boolean) => void) {
    this.talkListeners.add(fn);
    return () => this.talkListeners.delete(fn);
  }
  /** Stable id of master bar i: survives edits to the bar, moves with it when bars are inserted or deleted */
  barKey(i: number): string | undefined { return i >= 0 && i < this.master.length ? slotKey(this.master, i) : undefined; }
  barKeys(): string[] { return this.master.toArray().map((_, i) => slotKey(this.master, i) ?? ''); }
  /** Changes to comments and reactions (origin 'local' so they sync, but not tracked by undo) */
  talk(fn: () => void) { this.doc.transact(fn, 'talk'); }

  isEmpty() {
    return this.master.length === 0 && this.tracks.length === 0;
  }

  t(fn: () => void) {
    this.doc.transact(fn, 'local');
  }

  // ---------- reading ----------
  snap(): SongSnap {
    if (this.snapCache) return this.snapCache;
    const master = this.master.toArray().map((m) => stripKey(clone(m)));
    const tracks: TrackSnap[] = this.tracks.toArray().map((tm) => {
      const bars = (tm.get('bars') as Y.Array<Y.Array<BeatData>>).toArray().map((b) => b.toArray().map(stripKey));
      return {
        id: tm.get('id'),
        name: tm.get('name'),
        kind: tm.get('kind'),
        tuning: tm.get('tuning') ?? [],
        capo: tm.get('capo') ?? 0,
        tone: tm.get('tone') ?? { amp: 'clean' },
        bars,
      };
    });
    // pad tracks so every track has a bar for every master bar
    for (const tr of tracks) {
      while (tr.bars.length < master.length) {
        const mb = master[tr.bars.length];
        tr.bars.push(emptyBarBeats(mb.num, mb.den));
      }
      if (tr.bars.length > master.length) tr.bars.length = master.length;
    }
    this.snapCache = {
      title: this.meta.get('title') ?? 'Untitled',
      tempo: this.meta.get('tempo') ?? 120,
      notes: this.meta.get('notes') ?? '',
      master,
      tracks,
    };
    return this.snapCache;
  }

  private trackBars(ti: number) {
    return this.tracks.get(ti).get('bars') as Y.Array<Y.Array<BeatData>>;
  }
  /** Ensure the Y bar exists (pads with empty bars) and return it */
  private barArr(ti: number, bi: number) {
    const bars = this.trackBars(ti);
    while (bars.length <= bi) {
      const mb = this.master.get(bars.length) ?? { num: 4, den: 4 };
      const a = new Y.Array<BeatData>();
      a.push(emptyBarBeats(mb.num, mb.den));
      bars.push([a]);
    }
    return bars.get(bi);
  }

  // ---------- writing ----------
  setMeta(key: string, value: unknown) {
    this.t(() => this.meta.set(key, value));
  }

  setBeat(ti: number, bi: number, idx: number, beat: BeatData) {
    this.t(() => {
      const a = this.barArr(ti, bi);
      const k = idx < a.length ? slotKey(a, idx) : undefined;
      if (idx < a.length) a.delete(idx, 1);
      a.insert(Math.min(idx, a.length), [withKey(stripKey(clone(beat)), k)]);
    });
  }
  insertBeat(ti: number, bi: number, idx: number, beat: BeatData) {
    this.t(() => {
      const a = this.barArr(ti, bi);
      a.insert(Math.min(idx, a.length), [withKey(stripKey(clone(beat)), undefined)]);
    });
  }
  deleteBeat(ti: number, bi: number, idx: number) {
    this.t(() => {
      const a = this.barArr(ti, bi);
      // text on the first beat is the bar's note: keep it on whatever becomes the first beat
      const note = idx === 0 && idx < a.length ? a.get(0)?.txt : undefined;
      if (idx < a.length) a.delete(idx, 1);
      if (a.length === 0) {
        const mb = this.master.get(bi);
        a.push(emptyBarBeats(mb.num, mb.den));
      }
      if (note && !a.get(0)?.txt) {
        const k = slotKey(a, 0);
        const first = { ...stripKey(a.get(0)), txt: note };
        a.delete(0, 1);
        a.insert(0, [withKey(first, k)]);
      }
    });
  }
  /** Copy one bar's content onto several bars in a single undo step */
  setBars(ti: number, bis: number[], beats: BeatData[]) {
    this.t(() => {
      for (const bi of bis) this.replaceBar(ti, bi, beats);
    });
  }

  setBar(ti: number, bi: number, beats: BeatData[]) {
    this.t(() => this.replaceBar(ti, bi, beats));
  }
  /** New beats take the slot keys of the beats they replace, position by position */
  private replaceBar(ti: number, bi: number, beats: BeatData[]) {
    const a = this.barArr(ti, bi);
    const keys = beats.map((_, j) => (j < a.length ? slotKey(a, j) : undefined));
    a.delete(0, a.length);
    a.push(beats.map((b, j) => withKey(stripKey(clone(b)), keys[j])));
  }

  setMaster(bi: number, patch: Partial<MasterBarData>) {
    this.t(() => {
      const slot = slotKey(this.master, bi);
      const cur = { ...stripKey(this.master.get(bi)), ...patch } as MasterBarData;
      for (const k of Object.keys(cur) as (keyof MasterBarData)[]) {
        if (cur[k] === undefined || cur[k] === null || (cur[k] as unknown) === '') delete cur[k];
      }
      this.master.delete(bi, 1);
      this.master.insert(bi, [withKey(cur, slot)]);
    });
  }

  /** Insert bars at index. contents[ti] gives per-track beats per new bar (optional). */
  insertBars(at: number, masters: MasterBarData[], contents?: (BeatData[][] | undefined)[]) {
    this.t(() => {
      const n = this.tracks.length;
      for (let ti = 0; ti < n; ti++) {
        const bars = this.trackBars(ti);
        while (bars.length < at) this.barArr(ti, bars.length);
      }
      this.master.insert(at, masters.map((m) => withKey(stripKey(clone(m)), undefined)));
      for (let ti = 0; ti < n; ti++) {
        const bars = this.trackBars(ti);
        const newBars = masters.map((mb, i) => {
          const a = new Y.Array<BeatData>();
          const c = contents?.[ti]?.[i];
          a.push(c && c.length ? c.map((b) => withKey(stripKey(clone(b)), undefined)) : emptyBarBeats(mb.num, mb.den));
          return a;
        });
        bars.insert(Math.min(at, bars.length), newBars);
      }
    });
  }

  deleteBars(from: number, count: number) {
    this.t(() => {
      const total = this.master.length;
      if (total - count < 1) {
        // keep at least one bar: clear instead
        for (let ti = 0; ti < this.tracks.length; ti++) {
          for (let b = from; b < from + count; b++) {
            const mb = this.master.get(b);
            this.setBar(ti, b, emptyBarBeats(mb.num, mb.den));
          }
        }
        return;
      }
      for (let ti = 0; ti < this.tracks.length; ti++) {
        const bars = this.trackBars(ti);
        const c = Math.max(0, Math.min(count, bars.length - from));
        if (c) bars.delete(from, c);
      }
      this.master.delete(from, count);
    });
  }

  addTrack(kind: TrackKind, name?: string, strings?: number[]) {
    this.t(() => {
      const tm = new Y.Map<any>();
      const tuning = kind === 'drums' ? [] : strings ?? (kind === 'bass' ? TUNINGS.bass4[0].strings : TUNINGS.guitar6[0].strings);
      tm.set('id', uid());
      tm.set('name', name ?? (kind === 'drums' ? 'Drums' : kind === 'bass' ? 'Bass' : 'Guitar'));
      tm.set('kind', kind);
      tm.set('tuning', tuning);
      tm.set('capo', 0);
      tm.set('tone', { amp: kind === 'bass' ? 'bassclean' : 'crunch' });
      const bars = new Y.Array<Y.Array<BeatData>>();
      tm.set('bars', bars);
      this.tracks.push([tm]);
      const masters = this.master.toArray();
      bars.push(masters.map((mb) => {
        const a = new Y.Array<BeatData>();
        a.push(emptyBarBeats(mb.num, mb.den));
        return a;
      }));
    });
  }
  removeTrack(ti: number) {
    if (this.tracks.length <= 1) return;
    this.t(() => this.tracks.delete(ti, 1));
  }
  setTrack(ti: number, key: 'name' | 'tuning' | 'capo' | 'tone', value: unknown) {
    this.t(() => this.tracks.get(ti).set(key, clone(value)));
  }
  moveTrack(ti: number, dir: -1 | 1) {
    const to = ti + dir;
    if (to < 0 || to >= this.tracks.length) return;
    // Y.Map can't be moved, so rebuild it
    const s = this.snap().tracks[ti];
    this.t(() => {
      this.tracks.delete(ti, 1);
      const tm = new Y.Map<any>();
      tm.set('id', s.id); tm.set('name', s.name); tm.set('kind', s.kind);
      tm.set('tuning', s.tuning); tm.set('capo', s.capo); tm.set('tone', s.tone);
      const bars = new Y.Array<Y.Array<BeatData>>();
      tm.set('bars', bars);
      this.tracks.insert(to, [tm]);
      bars.push(s.bars.map((b) => { const a = new Y.Array<BeatData>(); a.push(b.map(clone)); return a; }));
    });
  }

  /** Replace the whole song (used for templates and restoring versions) */
  replaceAll(song: SongSnap) {
    this.t(() => {
      this.meta.set('title', song.title);
      this.meta.set('tempo', song.tempo);
      this.meta.set('notes', song.notes ?? '');
      this.master.delete(0, this.master.length);
      this.tracks.delete(0, this.tracks.length);
      this.master.push(song.master.map((m) => stripKey(clone(m))));
      for (const s of song.tracks) {
        const tm = new Y.Map<any>();
        tm.set('id', s.id || uid()); tm.set('name', s.name); tm.set('kind', s.kind);
        tm.set('tuning', s.tuning); tm.set('capo', s.capo ?? 0); tm.set('tone', s.tone);
        const bars = new Y.Array<Y.Array<BeatData>>();
        tm.set('bars', bars);
        this.tracks.push([tm]);
        bars.push(s.bars.map((b) => { const a = new Y.Array<BeatData>(); a.push(b.map(clone)); return a; }));
      }
    });
  }
}

// ---------- base64 helpers ----------
export function toB64(u: Uint8Array): string {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(b: string): Uint8Array {
  const s = atob(b);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}
