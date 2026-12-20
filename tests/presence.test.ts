import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { stubBrowser, FakeSyncServer, memoryLocal } from './helpers';
import { SongStore } from '../src/store';
import { SyncProvider } from '../src/sync';
import { livePresence, PRESENCE_TTL, PresRec } from '../netlify/lib/presence';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rec = (o: Partial<PresRec>): PresRec => ({ client: 'a', name: 'Sam', color: '#f00', track: 0, bar: 3, beat: 0, string: 1, idle: 0, ts: 1000, seq: 1, ...o });

describe('who is here: server rules', () => {
  it('drops a copy that stopped sending heartbeats', () => {
    expect(livePresence([rec({ ts: 1000 })], [], 1000 + PRESENCE_TTL - 1)).toHaveLength(1);
    expect(livePresence([rec({ ts: 1000 })], [], 1000 + PRESENCE_TTL)).toHaveLength(0);
  });

  it('a heartbeat that arrives after the goodbye does not bring the person back', () => {
    // Sam closes the song: heartbeat 7 was already on its way and lands after the goodbye (seq 7)
    const late = rec({ seq: 7, ts: 5000 });
    expect(livePresence([late], [{ client: 'a', seq: 7, ts: 4900 }], 5100)).toHaveLength(0);
  });

  it('coming back (a newer heartbeat) shows them again', () => {
    expect(livePresence([rec({ seq: 8, ts: 9000 })], [{ client: 'a', seq: 7, ts: 4900 }], 9100)).toHaveLength(1);
  });

  it('older app versions without a counter fall back to times', () => {
    expect(livePresence([rec({ seq: undefined, ts: 4000 })], [{ client: 'a', ts: 4500 }], 5000)).toHaveLength(0);
    expect(livePresence([rec({ seq: undefined, ts: 6000 })], [{ client: 'a', ts: 4500 }], 6100)).toHaveLength(1);
  });

  it('a goodbye only hides that copy, not the same person on another device', () => {
    const out = livePresence([rec({ client: 'a', seq: 3 }), rec({ client: 'b', seq: 1 })], [{ client: 'a', seq: 3, ts: 1000 }], 1100);
    expect(out.map((p) => p.client)).toEqual(['b']);
  });
});

describe('who is here: what the app sends', () => {
  let server: FakeSyncServer;
  let bodies: any[];
  let beacons: any[];
  const providers: SyncProvider[] = [];
  beforeEach(() => {
    stubBrowser();
    beacons = [];
    vi.stubGlobal('navigator', { sendBeacon: (_u: string, b: Blob) => { void b.text().then((t) => beacons.push(JSON.parse(t))); return true; } });
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'bts-token' ? 'tok123' : null) });
    server = new FakeSyncServer();
    bodies = [];
    vi.stubGlobal('fetch', (u: string, i: any) => { if (i?.method === 'POST') bodies.push(JSON.parse(i.body)); return server.fetch(u, i); });
  });
  afterEach(() => { providers.splice(0).forEach((p) => p.stop()); vi.unstubAllGlobals(); });

  it('closing a song says goodbye first and sends no heartbeat after it', async () => {
    const store = new SongStore();
    const p = new SyncProvider('song1', store, memoryLocal());
    providers.push(p);
    await p.start();
    await wait(200);
    store.setMeta('title', 'edited just before leaving');
    p.stop();
    await wait(500);
    const leave = beacons.find((b) => b.leave);
    expect(leave).toBeTruthy();
    expect(leave.token).toBe('tok123'); // works without the sign-in header
    const lastSeq = Math.max(0, ...bodies.filter((b) => b.presence).map((b) => b.presence.seq));
    expect(leave.seq).toBe(lastSeq);
    // the final save still goes out, but without presence
    const after = bodies.filter((b) => b.update);
    expect(after.length).toBeGreaterThan(0);
    expect(after.every((b) => !b.presence)).toBe(true);
  });

  it('clears the list of bandmates when the server can no longer be reached', async () => {
    const store = new SongStore();
    const p = new SyncProvider('song1', store, memoryLocal());
    providers.push(p);
    const seen: number[] = [];
    p.onPeers = (x) => seen.push(x.length);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      await p.start();
      (p as any).peers = [{ client: 'z', name: 'Sam' }];
      server.fail = true;
      vi.setSystemTime(Date.now() + 13_000);
      await (p as any).loop();
      expect(p.peers).toEqual([]);
      expect(seen.at(-1)).toBe(0);
    } finally { vi.useRealTimers(); }
  });
});
