import * as Y from 'yjs';

/** The slice of a Netlify Blobs store that compaction needs (also implemented by the test fake) */
export interface CompactStore {
  getWithMetadata(key: string, opts: { type: 'json' }): Promise<{ data: any; etag?: string } | null>;
  get(key: string, opts: { type: 'text' }): Promise<string | null>;
  setJSON(key: string, value: unknown, opts: { onlyIfMatch: string } | { onlyIfNew: boolean }): Promise<{ modified: boolean } | void>;
  delete(key: string): Promise<void>;
}

const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64');
const unb64 = (s: string) => new Uint8Array(Buffer.from(s, 'base64'));

/**
 * Merge old edits into the song's snapshot, then delete them.
 * Two requests can compact the same song at once. Each one only writes the snapshot if it is still the
 * one it read (etag check). The loser writes nothing and deletes nothing, so an edit is only ever deleted
 * after a snapshot that contains it has been stored.
 * Returns true if this call compacted.
 */
export async function compact(s: CompactStore, song: string, keys: string[], cutoff: number, keyTs: (k: string) => number, minOld = 20): Promise<boolean> {
  const cur = await s.getWithMetadata(`doc/${song}/snap`, { type: 'json' });
  const parts: Uint8Array[] = [];
  if (cur?.data?.data) parts.push(unb64(cur.data.data));
  // only merge updates older than the skew window so late arrivals are never lost
  const old = keys.filter((k) => keyTs(k) < cutoff);
  if (old.length < minOld) return false;
  const datas = await Promise.all(old.map((k) => s.get(k, { type: 'text' })));
  // an edit that is already gone was merged by another compaction; ours can't include it, so give up
  if (datas.some((d) => !d)) return false;
  datas.forEach((d) => parts.push(unb64(d!)));
  const merged = Y.mergeUpdates(parts);
  const value = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, data: b64(merged) };
  const cond = cur ? (cur.etag ? { onlyIfMatch: cur.etag } : null) : { onlyIfNew: true };
  if (!cond) return false; // can't guard the write, so don't risk it
  const res = await s.setJSON(`doc/${song}/snap`, value, cond);
  if (!res || !res.modified) return false;
  await Promise.all(old.map((k) => s.delete(k)));
  return true;
}
