import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { stubBrowser, FakeSyncServer, memoryLocal } from './helpers';
import { SongStore } from '../src/store';
import { SyncProvider } from '../src/sync';
import { blankSong } from '../src/seed';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(fn: () => boolean, ms = 4000) {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await wait(10); }
}

let server: FakeSyncServer;
const providers: SyncProvider[] = [];
function client(local = memoryLocal()) {
  const store = new SongStore();
  const p = new SyncProvider('song1', store, local);
  const statuses: string[] = [];
  p.onStatus = (s) => statuses.push(s);
  providers.push(p);
  return { store, p, statuses, local };
}

beforeEach(() => {
  stubBrowser();
  server = new FakeSyncServer();
  vi.stubGlobal('fetch', (u: string, i: any) => server.fetch(u, i));
});
afterEach(() => { providers.splice(0).forEach((p) => p.stop()); vi.unstubAllGlobals(); });

describe('save status (#4)', () => {
  it('stays on Saving while a slow write is out, even when a poll finishes first', async () => {
    const { store, p, statuses } = client();
    await p.start();
    store.replaceAll(blankSong('T'));
    server.delayMs = 1500;
    await until(() => p.unsent > 0 && statuses.includes('saving'));
    statuses.length = 0;
    await wait(1200); // polls happen during the slow write
    expect(statuses).not.toContain('online');
    server.delayMs = 0;
    await until(() => p.unsent === 0 && statuses.at(-1) === 'online');
  });

  it('edits made during a save keep it on Saving until they are sent too', async () => {
    const { store, p, statuses } = client();
    await p.start();
    store.replaceAll(blankSong('T'));
    server.delayMs = 600;
    await until(() => server.postsStarted > 0); // a write is on its way
    await wait(50);
    store.setBeat(0, 0, 0, { d: 4, notes: [{ s: 1, f: 3 }] });
    statuses.length = 0;
    await until(() => p.unsent === 0, 5000);
    const firstOnline = statuses.indexOf('online');
    expect(server.posts).toBeGreaterThanOrEqual(2);
    // "online" only ever reported once nothing was left
    expect(statuses.slice(firstOnline).every((s) => s === 'online')).toBe(true);
  });

  it('reports offline when writes fail and keeps the edits', async () => {
    const { store, p, statuses } = client();
    await p.start();
    server.fail = true;
    store.replaceAll(blankSong('T'));
    await until(() => statuses.includes('offline'));
    expect(p.unsent).toBeGreaterThan(0);
    server.fail = false;
    await until(() => p.unsent === 0 && statuses.at(-1) === 'online', 6000);
  });
});

describe('unsent edits survive a reload (#5)', () => {
  it('offline edits are kept on the device and sent after a reload', async () => {
    const local = memoryLocal();
    const a = client(local);
    await a.p.start();
    server.fail = true;
    a.store.replaceAll(blankSong('Offline riff'));
    a.store.setBeat(0, 0, 0, { d: 4, notes: [{ s: 2, f: 7 }] });
    await a.p.saveLocal();
    expect(local.m.size).toBe(1);
    a.p.stop(); // the page reloads

    server.fail = false;
    const b = client(local); // same device, fresh page
    await b.p.start();
    await until(() => b.p.unsent === 0 && local.m.size === 0, 6000);
    expect(b.store.snap().tracks[0].bars[0][0].notes[0].f).toBe(7);

    // another device sees every edit exactly once
    const other = client();
    await other.p.start();
    const s = other.store.snap();
    expect(s.title).toBe('Offline riff');
    expect(s.tracks).toHaveLength(1);
    expect(s.tracks[0].bars[0]).toHaveLength(4);
    expect(s.tracks[0].bars[0][0].notes[0].f).toBe(7);
  });

  it('an expired sign-in keeps unsent edits for after signing back in', async () => {
    const local = memoryLocal();
    const a = client(local);
    let lost = 0;
    a.p.onAuthLost = () => { lost++; };
    await a.p.start();
    server.status = 401;
    a.store.replaceAll(blankSong('Before expiry'));
    await until(() => lost > 0);
    await a.p.saveLocal();
    expect(a.p.unsent).toBeGreaterThan(0);
    expect(local.m.size).toBe(1);
    a.p.stop();
    server.status = 200;
    const b = client(local);
    await b.p.start();
    await until(() => b.p.unsent === 0 && local.m.size === 0, 6000);
    const other = client();
    await other.p.start();
    expect(other.store.snap().title).toBe('Before expiry');
  });

  it('clears the device copy once the server has everything', async () => {
    const local = memoryLocal();
    const a = client(local);
    await a.p.start();
    a.store.replaceAll(blankSong('T'));
    await until(() => a.p.unsent === 0);
    await a.p.saveLocal();
    expect(local.m.size).toBe(0);
  });
});
