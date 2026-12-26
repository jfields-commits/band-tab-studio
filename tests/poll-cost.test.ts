import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ttlOf, PRESENCE_TTL } from '../netlify/lib/presence';
import { SongStore } from '../src/store';
import { SyncProvider, pollEvery } from '../src/sync';
import { FakeSyncServer, memoryLocal, stubBrowser } from './helpers';

const MIN = 60_000;
describe('how often a song asks the server', () => {
  it('is quick only while someone else is active', () => {
    expect(pollEvery(0, [2])).toBe(1000);
    expect(pollEvery(0, [])).toBe(10_000);
    expect(pollEvery(2 * MIN, [])).toBe(30_000);
    expect(pollEvery(2 * MIN, [300])).toBe(8000);
    expect(pollEvery(10 * MIN, [2])).toBe(3000);
    expect(pollEvery(31 * MIN, [2])).toBe(0);
  });
  it('a heartbeat lives longer than the gap it promises', () => {
    for (const every of [5, 8, 10, 30]) expect(ttlOf({ every })).toBeGreaterThan(every * 2000);
    expect(ttlOf({})).toBe(PRESENCE_TTL);
  });
});

describe('over time', () => {
  let bodies: { at: number; b: any }[], gets: number[];
  let p: SyncProvider;
  beforeEach(() => {
    stubBrowser();
    vi.useFakeTimers();
    bodies = []; gets = [];
    const server = new FakeSyncServer();
    vi.stubGlobal('fetch', (u: string, i: any) => { if (i?.method === 'POST') bodies.push({ at: Date.now(), b: JSON.parse(i.body) }); else gets.push(Date.now()); return server.fetch(u, i); });
  });
  afterEach(() => { p.stop(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('left alone: few requests, never a gap in presence, then none at all', async () => {
    const store = new SongStore();
    p = new SyncProvider('song1', store, memoryLocal());
    const s = p.start(); await vi.advanceTimersByTimeAsync(100); await s;
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(gets.length + bodies.length).toBeLessThan(60);
    const beats = bodies.filter((x) => x.b.presence);
    for (let i = 1; i < beats.length; i++) expect(beats[i].at - beats[i - 1].at).toBeLessThan(ttlOf(beats[i - 1].b.presence));
    await vi.advanceTimersByTimeAsync(25 * MIN);
    const n = gets.length + bodies.length;
    await vi.advanceTimersByTimeAsync(60 * MIN);
    expect(gets.length + bodies.length).toBe(n);
    // touching it again checks straight away
    p.markActive(); await vi.advanceTimersByTimeAsync(200);
    expect(gets.length + bodies.length).toBeGreaterThan(n);
  });

  it('an edit made alone is saved within two seconds, a burst as one request', async () => {
    const store = new SongStore();
    p = new SyncProvider('song1', store, memoryLocal());
    const s = p.start(); await vi.advanceTimersByTimeAsync(3000); await s;
    bodies.length = 0;
    for (const t of ['a', 'ab', 'abc']) { store.setMeta('title', t); await vi.advanceTimersByTimeAsync(300); }
    await vi.advanceTimersByTimeAsync(1500);
    expect(bodies.filter((x) => x.b.update)).toHaveLength(1);
    expect(p.unsent).toBe(0);
  });
});
