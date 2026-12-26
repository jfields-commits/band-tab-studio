// The demo's storage: one IndexedDB store in the visitor's own browser. Where that is blocked, songs last until the tab closes.
export interface KV { get(k: string): Promise<any>; set(k: string, v: unknown): Promise<void>; del(k: string): Promise<void>; list(prefix: string): Promise<string[]> }

const memory = (): KV => {
  const m = new Map<string, unknown>();
  return {
    get: async (k) => m.get(k), set: async (k, v) => { m.set(k, v); }, del: async (k) => { m.delete(k); },
    list: async (p) => [...m.keys()].filter((k) => k.startsWith(p)),
  };
};
const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export const DB = 'tabulous-demo';
export async function openKV(): Promise<KV> {
  try {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    const db = await done(req);
    const s = (mode: IDBTransactionMode) => db.transaction('kv', mode).objectStore('kv');
    return {
      get: (k) => done(s('readonly').get(k)),
      set: async (k, v) => { await done(s('readwrite').put(v, k)); },
      del: async (k) => { await done(s('readwrite').delete(k)); },
      list: async (p) => (await done(s('readonly').getAllKeys(IDBKeyRange.bound(p, p + '\uffff')))) as string[],
    };
  } catch { return memory(); }
}
