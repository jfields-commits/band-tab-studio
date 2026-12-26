import 'fake-indexeddb/auto';
import * as Y from 'yjs';
import { describe, expect, it } from 'vitest';
import { barTiming } from '../src/model';
import { demoSongs } from '../src/demo/songs';
import { handle, resetDemo } from '../src/demo/server';
import { SongStore, fromB64, toB64 } from '../src/store';

const call = async (path: string, method = 'GET', body?: unknown) => (await handle(path, { method, body: body && JSON.stringify(body) })).json();
const read = async (id: string) => { const s = new SongStore(); Y.applyUpdate(s.doc, fromB64((await call(`/api/sync?song=${id}&since=0&snap=`)).snap.data)); return s; };

describe('demo songs', () => {
  it('every bar of every track adds up', () => {
    for (const s of demoSongs()) for (const t of s.tracks) {
      expect(t.bars.length, `${s.title} ${t.name}`).toBe(s.master.length);
      t.bars.forEach((bar, i) => expect(barTiming(bar, s.master[i].num, s.master[i].den).status, `${s.title} ${t.name} bar ${i + 1}`).toBe('full'));
    }
  });
});

describe('demo storage (stands in for the server)', () => {
  it('starts signed in with the two demo songs', async () => {
    expect(await call('/api/auth/me')).toEqual({ setup: true, user: 'You' });
    expect((await call('/api/songs')).songs.map((s: any) => s.title)).toEqual(['Static in the Rafters', 'Porch Light Waltz']);
    expect((await read('demosong1')).snap().tracks).toHaveLength(4);
  });
  it('keeps every edit, also two at once', async () => {
    const { id } = await call('/api/songs', 'POST', { title: 'Mine' });
    const a = new SongStore(), b = new SongStore();
    a.doc.getMap('x').set('a', 1); b.doc.getMap('x').set('b', 2);
    await Promise.all([a, b].map((s) => call('/api/sync', 'POST', { song: id, update: toB64(Y.encodeStateAsUpdate(s.doc)) })));
    expect((await read(id)).doc.getMap('x').toJSON()).toEqual({ a: 1, b: 2 });
  });
  it('deletes to the trash first, restores, and erases with its versions', async () => {
    const { id } = await call('/api/songs', 'POST', { title: 'Gone' });
    await call('/api/versions', 'POST', { song: id, label: 'v', state: { a: 1 } });
    const [v] = (await call(`/api/versions?song=${id}`)).versions;
    expect(v.state).toBeUndefined();
    expect((await call(`/api/versions?song=${id}&id=${v.id}`)).state).toEqual({ a: 1 });
    await call(`/api/songs?id=${id}`, 'DELETE');
    expect((await call('/api/songs')).trash.map((s: any) => s.id)).toEqual([id]);
    await call('/api/songs', 'PATCH', { id, restore: true });
    expect((await call(`/api/songs?forever=1&id=${id}`, 'DELETE')).error).toBeTruthy();
    await call(`/api/songs?id=${id}`, 'DELETE');
    await call(`/api/songs?forever=1&id=${id}`, 'DELETE');
    expect((await call(`/api/versions?song=${id}`)).versions).toEqual([]);
  });
  it('start over puts the two songs back', async () => {
    await resetDemo();
    expect((await call('/api/songs')).songs).toHaveLength(2);
  });
});
