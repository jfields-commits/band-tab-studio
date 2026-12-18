import { describe, it, expect } from 'vitest';
import * as Y from 'yjs';
import { compact, CompactStore } from '../netlify/lib/compact';

/** Blob store fake with etags and conditional writes, like Netlify Blobs */
class FakeBlobs implements CompactStore {
  m = new Map<string, { v: string; etag: string }>();
  private n = 0;
  hook: (() => Promise<void>) | null = null;
  async getWithMetadata(key: string) { const e = this.m.get(key); return e ? { data: JSON.parse(e.v), etag: e.etag } : null; }
  async get(key: string) { if (this.hook) await this.hook(); return this.m.get(key)?.v ?? null; }
  async setJSON(key: string, value: unknown, cond: any) {
    const e = this.m.get(key);
    if ('onlyIfNew' in cond && e) return { modified: false };
    if ('onlyIfMatch' in cond && (!e || e.etag !== cond.onlyIfMatch)) return { modified: false };
    this.m.set(key, { v: JSON.stringify(value), etag: 'e' + ++this.n });
    return { modified: true };
  }
  async delete(key: string) { this.m.delete(key); }
}

const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64');
const keyTs = (k: string) => parseInt(k.split('/').pop()!.split('-')[0], 10);

/** Song with N edits, each its own blob, each adding one item to a list */
function seed(s: FakeBlobs, n: number) {
  const doc = new Y.Doc();
  const keys: string[] = [];
  doc.on('update', (u: Uint8Array) => { const k = `doc/x/u/${String(keys.length + 1).padStart(15, '0')}-a`; keys.push(k); s.m.set(k, { v: b64(u), etag: 'u' }); });
  for (let i = 0; i < n; i++) doc.getArray('a').push([i]);
  return keys;
}
function load(s: FakeBlobs) {
  const doc = new Y.Doc();
  const snap = s.m.get('doc/x/snap');
  if (snap) Y.applyUpdate(doc, new Uint8Array(Buffer.from(JSON.parse(snap.v).data, 'base64')));
  for (const [k, e] of s.m) if (k.includes('/u/')) Y.applyUpdate(doc, new Uint8Array(Buffer.from(e.v, 'base64')));
  return doc.getArray('a').toArray();
}

describe('server cleanup of old edits (#7)', () => {
  it('merges old edits into the snapshot and keeps every edit', async () => {
    const s = new FakeBlobs();
    const keys = seed(s, 50);
    expect(await compact(s, 'x', keys, 41, keyTs)).toBe(true);
    expect([...s.m.keys()].filter((k) => k.includes('/u/'))).toHaveLength(10);
    expect(load(s)).toEqual([...Array(50).keys()]);
  });

  it('two cleanups at the same time never lose an acknowledged edit', async () => {
    for (let trial = 0; trial < 20; trial++) {
      const s = new FakeBlobs();
      const keys = seed(s, 60);
      s.hook = () => new Promise((r) => setTimeout(r, Math.random() * 5));
      // the second request saw more edits as old (later clock), like two servers running a few ms apart
      await Promise.all([compact(s, 'x', keys, 31, keyTs), compact(s, 'x', keys, 51, keyTs)]);
      s.hook = null;
      expect(load(s)).toEqual([...Array(60).keys()]);
    }
  });

  it('a later cleanup builds on an earlier snapshot', async () => {
    const s = new FakeBlobs();
    const keys = seed(s, 80);
    await compact(s, 'x', keys, 31, keyTs);
    await compact(s, 'x', keys.slice(30), 71, keyTs);
    expect(load(s)).toEqual([...Array(80).keys()]);
  });
});
