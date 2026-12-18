import * as Y from 'yjs';
import { vi } from 'vitest';
import { SongStore } from '../src/store';

/** Minimal browser globals SyncProvider touches */
export function stubBrowser() {
  const doc = { hidden: false, addEventListener() {}, removeEventListener() {} };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', {
    setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms),
    clearTimeout: (id: any) => clearTimeout(id),
    addEventListener() {}, removeEventListener() {},
  });
  vi.stubGlobal('navigator', { sendBeacon: () => true });
  return doc;
}

/** Several SongStores that only meet when sync() is called, like bandmates on separate devices */
export class Band {
  stores: SongStore[];
  private outbox: Uint8Array[][];
  constructor(n: number, seed?: (s: SongStore) => void) {
    this.stores = Array.from({ length: n }, () => new SongStore());
    this.outbox = this.stores.map(() => []);
    this.stores.forEach((s, i) => s.doc.on('update', (u: Uint8Array, origin: unknown) => { if (origin !== 'remote') this.outbox[i].push(u); }));
    if (seed) { seed(this.stores[0]); }
  }
  /** Deliver everything everyone sent, until nobody has anything new (repairs included) */
  async sync() {
    for (let round = 0; round < 20; round++) {
      const sent = this.outbox.map((o) => o.splice(0));
      if (sent.every((o) => !o.length)) return;
      this.stores.forEach((s, i) => sent.forEach((o, j) => { if (i !== j && o.length) Y.applyUpdate(s.doc, Y.mergeUpdates(o), 'remote'); }));
      await new Promise((r) => setTimeout(r, 0)); // let repairs run
    }
    throw new Error('did not settle');
  }
}

/** A fake /api/sync server shared by several clients */
export class FakeSyncServer {
  updates: { k: string; u: string }[] = [];
  delayMs = 0;
  fail = false;
  status = 200;
  posts = 0;
  postsStarted = 0;
  private n = 0;
  fetch = async (url: string, init?: { method?: string; body?: string }) => {
    if (this.fail) throw new Error('offline');
    if (init?.method === 'POST') this.postsStarted++;
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
    if (this.status !== 200) return { ok: false, status: this.status, json: async () => ({}) } as any;
    if (init?.method === 'POST') {
      this.posts++;
      const b = JSON.parse(init.body!);
      let key = null;
      if (b.update) { key = `doc/x/u/${String(++this.n).padStart(15, '0')}-a`; this.updates.push({ k: key.split('/').pop()!, u: b.update }); }
      return { ok: true, status: 200, json: async () => ({ ok: true, key }) } as any;
    }
    return { ok: true, status: 200, json: async () => ({ updates: this.updates.slice(), presence: [] }) } as any;
  };
}

/** In-memory stand-in for the IndexedDB copy of unsent edits */
export function memoryLocal() {
  const m = new Map<string, Uint8Array>();
  return {
    m,
    load: async (song: string) => m.get(song) ?? null,
    save: async (song: string, u: Uint8Array | null) => { if (u && u.length) m.set(song, u); else m.delete(song); },
  };
}
