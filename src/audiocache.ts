// Keeps rendered track audio in the browser (IndexedDB) so songs play instantly next time.
const DB = 'bts-audio', STORE = 'renders', MAX_ITEMS = 60;
let dbp: Promise<IDBDatabase> | null = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
/** Open the database now, so the first lookup does not pay for it */
export function warmCache() { void db().catch(() => {}); }
export async function hashKey(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function getCached(key: string): Promise<{ blob: Blob; channels: number; seconds: number } | null> {
  try {
    const d = await db();
    return await new Promise((res) => {
      const r = d.transaction(STORE).objectStore(STORE).get(key);
      r.onsuccess = () => res(r.result ?? null);
      r.onerror = () => res(null);
    });
  } catch { return null; }
}
export async function putCached(key: string, v: { blob: Blob; channels: number; seconds: number }) {
  try {
    const d = await db();
    const tx = d.transaction(STORE, 'readwrite');
    const st = tx.objectStore(STORE);
    st.put({ ...v, at: Date.now() }, key);
    // keep the cache from growing forever
    const all = st.getAllKeys();
    all.onsuccess = () => { const keys = all.result; if (keys.length > MAX_ITEMS) for (const k of keys.slice(0, keys.length - MAX_ITEMS)) st.delete(k); };
  } catch { /* storage may be unavailable; rendering still works */ }
}
