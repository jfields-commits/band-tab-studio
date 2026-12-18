/**
 * Unsent edits kept on this device (IndexedDB), one merged Yjs update per song, so a reload, a dropped
 * connection or an expired sign-in never loses work. The entry is only cleared once the server has
 * acknowledged every edit in it. Sending an edit twice is harmless: Yjs ignores updates it already has.
 */
const DB = 'bts-pending';
const STORE = 'songs';

let dbp: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
      r.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbp;
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return db().then((d) => new Promise<T | undefined>((resolve) => {
    if (!d) return resolve(undefined);
    try {
      const tx = d.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => resolve(undefined);
      tx.onabort = () => resolve(undefined);
    } catch { resolve(undefined); }
  }));
}

export const pendingStore = {
  async load(song: string): Promise<Uint8Array | null> {
    const v = await run<unknown>('readonly', (s) => s.get(song));
    return v instanceof Uint8Array ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : null;
  },
  async save(song: string, update: Uint8Array | null): Promise<void> {
    await run<unknown>('readwrite', (s) => { if (update && update.length) s.put(update, song); else s.delete(song); });
  },
};
