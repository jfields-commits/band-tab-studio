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

export class SongStore {
  doc = new Y.Doc();
  meta = this.doc.getMap<any>('meta');
  master = this.doc.getArray<MasterBarData>('master');
  tracks = this.doc.getArray<Y.Map<any>>('tracks');
  undo: Y.UndoManager;
  private snapCache: SongSnap | null = null;
  listeners = new Set<(local: boolean) => void>();

  constructor() {
    this.undo = new Y.UndoManager([this.meta, this.master, this.tracks], {
      trackedOrigins: new Set(['local']),
      captureTimeout: 400,
    });
    this.doc.on('update', (_u: Uint8Array, origin: unknown) => {
      this.snapCache = null;
      const local = origin === 'local' || origin instanceof Y.UndoManager;
      for (const l of this.listeners) l(local);
    });
  }

  onChange(fn: (local: boolean) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  isEmpty() {
    return this.master.length === 0 && this.tracks.length === 0;
  }

  t(fn: () => void) {
    this.doc.transact(fn, 'local');
  }

  // ---------- reading ----------
  snap(): SongSnap {
    if (this.snapCache) return this.snapCache;
    const master = this.master.toArray().map(clone);
    const tracks: TrackSnap[] = this.tracks.toArray().map((tm) => {
      const bars = (tm.get('bars') as Y.Array<Y.Array<BeatData>>).toArray().map((b) => b.toArray());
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
      if (idx < a.length) a.delete(idx, 1);
      a.insert(Math.min(idx, a.length), [clone(beat)]);
    });
  }
  insertBeat(ti: number, bi: number, idx: number, beat: BeatData) {
    this.t(() => {
      const a = this.barArr(ti, bi);
      a.insert(Math.min(idx, a.length), [clone(beat)]);
    });
  }
  deleteBeat(ti: number, bi: number, idx: number) {
    this.t(() => {
      const a = this.barArr(ti, bi);
      if (idx < a.length) a.delete(idx, 1);
      if (a.length === 0) {
        const mb = this.master.get(bi);
        a.push(emptyBarBeats(mb.num, mb.den));
      }
    });
  }
  /** Copy one bar's content onto several bars in a single undo step */
  setBars(ti: number, bis: number[], beats: BeatData[]) {
    this.t(() => {
      for (const bi of bis) {
        const a = this.barArr(ti, bi);
        a.delete(0, a.length);
        a.push(beats.map(clone));
      }
    });
  }

  setBar(ti: number, bi: number, beats: BeatData[]) {
    this.t(() => {
      const a = this.barArr(ti, bi);
      a.delete(0, a.length);
      a.push(beats.map(clone));
    });
  }

  setMaster(bi: number, patch: Partial<MasterBarData>) {
    this.t(() => {
      const cur = { ...this.master.get(bi), ...patch } as MasterBarData;
      for (const k of Object.keys(cur) as (keyof MasterBarData)[]) {
        if (cur[k] === undefined || cur[k] === null || (cur[k] as unknown) === '') delete cur[k];
      }
      this.master.delete(bi, 1);
      this.master.insert(bi, [cur]);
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
      this.master.insert(at, masters.map(clone));
      for (let ti = 0; ti < n; ti++) {
        const bars = this.trackBars(ti);
        const newBars = masters.map((mb, i) => {
          const a = new Y.Array<BeatData>();
          const c = contents?.[ti]?.[i];
          a.push(c && c.length ? c.map(clone) : emptyBarBeats(mb.num, mb.den));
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
      this.master.push(song.master.map(clone));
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
