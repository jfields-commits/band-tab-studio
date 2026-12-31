import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';

const blobs = vi.hoisted(() => new Map<string, string>());
vi.mock('@netlify/blobs', () => ({
  getStore: () => ({
    get: async (k: string) => (blobs.has(k) ? JSON.parse(blobs.get(k)!) : null),
    setJSON: async (k: string, v: unknown, o?: { onlyIfNew?: boolean }) => { if (!(o?.onlyIfNew && blobs.has(k))) blobs.set(k, JSON.stringify(v)); },
    delete: async (k: string) => { blobs.delete(k); },
    list: async ({ prefix = '' } = {}) => ({ blobs: [...blobs.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }),
  }),
}));

// @ts-ignore .mts import path is fine for vite, tsc needs the extension flag
import farmFn from '../netlify/functions/farm.mts';
import { makeToken } from '../netlify/lib/auth';
import { DATA_V, WATER, cleanFarm, newFarm, plant, takeGifts } from '../src/farm/rules';
import { FEST, takeFests } from '../src/farm/late';

const KEYS = ['SITE_ID', 'BAND_PASSCODE', 'SESSION_SECRET'];
const old = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
beforeEach(() => { blobs.clear(); vi.useRealTimers(); delete process.env.SITE_ID; process.env.BAND_PASSCODE = 'p'; process.env.SESSION_SECRET = 's'.repeat(32); });
afterAll(() => { vi.useRealTimers(); for (const k of KEYS) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; } });

interface Me { id: string; key: string }
async function call(as: string | null, me: Me | null, method = 'GET', body?: unknown, query = '') {
  const headers: Record<string, string> = { ...(as ? { authorization: `Bearer ${await makeToken(as)}` } : {}), ...(me ? { 'x-farm': `${me.id}.${me.key}` } : {}) };
  const r: Response = await farmFn(new Request(`https://x.test/api/farm${query}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) }));
  return { status: r.status, body: (await r.json()) as any };
}
const create = async (name: string, pin = '1234', as = name): Promise<Me> => (await call(as, null, 'POST', { create: { name, pin } })).body;
function growing() {
  const f = newFarm(() => 0.5);
  f.coins = 1000;
  for (const it of f.items) if (it.k === 'plot') plant(f, it, 'pick', Date.now());
  return f;
}
const save = (me: Me, farm = growing(), rev = 1, dev = 'phone', more = {}) => call('x', me, 'PUT', { farm, rev, dev, dv: DATA_V, ...more });
const water = (me: Me, of: Me, it: any) => call('x', me, 'POST', { of: of.id, x: it.x, y: it.y, t: it.c.t });

describe('whose farm it is', () => {
  it('needs the band sign-in, then a farm key', async () => {
    expect((await call(null, null)).status).toBe(401);
    expect((await call('Joe', null)).status).toBe(403);
    expect((await call('Joe', { id: 'abcdefghij', key: 'x' })).status).toBe(403);
  });
  it('keeps the farm whatever name someone signs in with', async () => {
    const joe = await create('Joe');
    await save(joe);
    const r = await call('Joseph F', joe);
    expect(r.body.me.farm.stats.planted).toBe(6);
    expect(r.body.name).toBe('Joe');
  });
  it('does not open for somebody who just signs in as Joe', async () => {
    const joe = await create('Joe', '4821');
    expect((await call('Joe', null, 'POST', { open: { id: joe.id, pin: '0000' } })).status).toBe(403);
    expect((await call('Joe', null, 'POST', { create: { name: 'joe', pin: '1111' } })).status).toBe(409);
    expect((await call('Other', null, 'POST', { open: { id: joe.id, pin: '4821' } })).body.key).toBe(joe.key);
  });
  it('stops guessing after five wrong PINs, even the right one then waits', async () => {
    const joe = await create('Joe', '4821');
    for (let i = 0; i < 5; i++) expect((await call('Sam', null, 'POST', { open: { id: joe.id, pin: '000' + i } })).status).toBe(403);
    expect((await call('Sam', null, 'POST', { open: { id: joe.id, pin: '4821' } })).status).toBe(429);
  });
  it('a new PIN ends the old keys', async () => {
    const joe = await create('Joe');
    const next = (await call('Joe', joe, 'POST', { pin: '9999' })).body;
    expect((await call('Joe', joe)).status).toBe(403);
    expect((await call('Joe', next)).status).toBe(200);
  });
  it('only the first farm can give someone a new PIN', async () => {
    const joe = await create('Joe'), sam = await create('Sam');
    expect((await call('Sam', sam, 'POST', { reset: joe.id })).status).toBe(403);
    const { pin } = (await call('Joe', joe, 'POST', { reset: sam.id })).body;
    expect(pin).toMatch(/^\d{4}$/);
    expect((await call('Sam', sam)).status).toBe(403);
    expect((await call('Sam', null, 'POST', { open: { id: sam.id, pin } })).status).toBe(200);
  });
  it('never sends out PINs or keys of other farms', async () => {
    const joe = await create('Joe'), sam = await create('Sam');
    const all = JSON.stringify([await call('Joe', joe), await call('Joe', joe, 'GET', undefined, '?of=' + sam.id), await call('Joe', null, 'GET', undefined, '?list=1')]);
    expect(all).not.toMatch(/salt|hash|epoch/);
    expect(all).not.toContain(sam.key);
  });
});

describe('friends', () => {
  it('everyone who starts a farm is on everyone’s list right away', async () => {
    const joe = await create('Joe'), sam = await create('Sam'), kim = await create('Kim');
    for (const [me, others] of [[joe, ['Kim', 'Sam']], [sam, ['Joe', 'Kim']], [kim, ['Joe', 'Sam']]] as [Me, string[]][]) {
      expect((await call('x', me)).body.friends.map((f: any) => f.name).sort()).toEqual(others);
    }
  });
  it('water a crop once, five a day, never your own', async () => {
    const joe = await create('Joe'), sam = await create('Sam'), kim = await create('Kim'), f = growing(), plots = f.items.filter((i) => i.c);
    await save(joe, f);
    expect((await water(joe, joe, plots[0])).status).toBe(400);
    expect((await water(sam, joe, plots[0])).body.left).toBe(WATER.perFriend - 1);
    expect((await water(kim, joe, plots[0])).status).toBe(409);
    for (let i = 1; i < 5; i++) expect((await water(sam, joe, plots[i])).status).toBe(200);
    expect((await water(sam, joe, plots[5])).status).toBe(429);
    const w = (await call('Joe', joe)).body.me.waters;
    expect(w).toHaveLength(5);
    expect(w[0].by).toBe('Sam');
  });
  it('gifts and notes reach the owner, five a day, without markup games', async () => {
    const joe = await create('Joe'), sam = await create('Sam');
    const gift = (g: any) => call('Sam', sam, 'POST', { of: joe.id, gift: g });
    expect((await gift({ kind: 'deco', id: 'stage' })).status).toBe(400);
    expect((await gift({ kind: 'note' })).status).toBe(400);
    expect((await gift({ kind: 'note', note: 'nice amps '.repeat(40) })).body.gifts).toBe(4);
    expect((await gift({ kind: 'crop', id: 'stick' })).status).toBe(200);
    const got = (await call('Joe', joe)).body.me.gifts;
    expect(got.map((g: any) => g.by)).toEqual(['Sam', 'Sam']);
    expect(got[0].note.length).toBeLessThanOrEqual(120);
    expect(got[1].at).toBeGreaterThan(got[0].at);
    for (let i = 0; i < 3; i++) await gift({ kind: 'crop', id: 'pick' });
    expect((await gift({ kind: 'crop', id: 'pick' })).status).toBe(429);
  });
});

describe('nothing gets lost', () => {
  it('a second device can’t overwrite a newer farm without looking at it', async () => {
    const joe = await create('Joe');
    await save(joe, growing(), 1, 'phone');
    const r = await save(joe, growing(), 1, 'laptop');
    expect(r.status).toBe(409);
    expect(r.body.farm.stats.planted).toBe(6);
  });
  it('the same device carries on after a lost reply', async () => {
    const joe = await create('Joe');
    expect((await save(joe)).body.rev).toBe(2);
    expect((await save(joe)).body.rev).toBe(3);
  });
  it('a blank farm never replaces a played one, even from the same device', async () => {
    const joe = await create('Joe');
    await save(joe);
    for (const rev of [0, 1, 2]) expect((await save(joe, newFarm(), rev)).status).toBe(409);
    expect((await call('Joe', joe)).body.me.farm.stats.planted).toBe(6);
  });
  it('an older copy of the game may not save over a newer farm', async () => {
    const joe = await create('Joe');
    expect((await save(joe, growing(), 1, 'phone', { dv: DATA_V - 1 })).status).toBe(426);
    expect((await save(joe, growing(), 1, 'phone', { dv: undefined })).status).toBe(426);
    expect((await save(joe, growing(), 1, 'phone', { dv: DATA_V + 1 })).status).toBe(503);
  });
  it('keeps a copy of each of the last seven days, and can go back to one', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T12:00:00Z') });
    const joe = await create('Joe'), f = growing();
    let rev = (await save(joe, f)).body.rev;
    for (let d = 1; d <= 10; d++) {
      vi.setSystemTime(new Date('2027-01-01T12:00:00Z').getTime() + d * 86_400_000);
      f.coins = 1000 + d; f.stats.harvested++;
      rev = (await save(joe, f, rev)).body.rev;
    }
    const { backups } = (await call('Joe', joe, 'GET', undefined, '?backups=1')).body;
    expect(backups).toHaveLength(7);
    expect(backups[0].coins).toBe(1009); // yesterday's
    const r = await call('Joe', joe, 'POST', { restore: backups[6].id });
    expect(r.body.farm.coins).toBe(1003);
    expect((await call('Joe', joe)).body.me.farm.coins).toBe(1003);
    // and the farm from just before is still there
    expect((await call('Joe', joe, 'GET', undefined, '?backups=1')).body.backups.map((b: any) => b.coins)).toContain(1010);
  });
  it('someone else can’t see or restore your copies', async () => {
    const joe = await create('Joe'), sam = await create('Sam');
    await save(joe);
    expect((await call('Sam', sam, 'GET', undefined, '?backups=1')).body.backups).toEqual([]);
    expect((await call('Sam', sam, 'POST', { restore: `../${joe.id}/x` })).status).toBe(404);
  });
});

describe('festival day', () => {
  const withStage = () => { const f = growing(); f.size = 12; f.items.push({ i: 900, k: 'stage', x: 7, y: 7 }); return f; };
  it('one host, friends send bands, everyone gets paid once', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T12:00:00Z') });
    const joe = await create('Joe'), sam = await create('Sam');
    expect((await call('Joe', joe, 'POST', { fest: { wait: FEST.waits[0] } })).status).toBe(400); // no stage yet
    await save(joe, withStage()); await save(sam);
    expect((await call('Joe', joe, 'POST', { fest: { wait: 5 } })).status).toBe(400);
    const { fests } = (await call('Joe', joe, 'POST', { fest: { wait: FEST.waits[0] } })).body;
    expect(fests).toHaveLength(1);
    expect((await call('Joe', joe, 'POST', { fest: { wait: FEST.waits[0] } })).status).toBe(409);
    expect((await call('Joe', joe, 'POST', { play: fests[0].id })).status).toBe(400);
    expect((await call('Sam', sam, 'POST', { play: fests[0].id })).body.fests[0].acts[0]).toMatchObject({ key: sam.id, name: 'Sam' });
    vi.setSystemTime(fests[0].start + 1000);
    expect((await call('Sam', sam, 'POST', { play: fests[0].id })).status).toBe(409);
    vi.setSystemTime(fests[0].end + 1000);
    for (const me of [joe, sam]) {
      const r = (await call('x', me)).body, f = cleanFarm(r.me.farm)!, before = f.coins;
      const got = takeFests(f, r.fests, me.id, Date.now());
      expect(got).toHaveLength(1);
      expect(f.coins).toBe(before + got[0].coins);
      expect(takeFests(cleanFarm(JSON.parse(JSON.stringify(f)))!, r.fests, me.id, Date.now())).toHaveLength(0);
    }
  });
});

describe('venues, band names and farewells', () => {
  const band = (f: any, n = 0) => { f.zombies.forEach((z: any) => { z.xp = 200 + n; }); return f; };
  it('a friend booked at a venue gets paid once a day, without using up a gift', async () => {
    const joe = await create('Joe'), sam = await create('Sam'), a = band(growing()), b = band(growing());
    b.more = { band: { name: 'Mulch', logo: { shape: 1, mark: 2, bg: 3, ink: 4 } } };
    await save(sam, b);
    await save(joe, a);
    expect((await call('x', joe, 'POST', { book: sam.id })).status).toBe(400); // no venue yet
    a.items = [{ i: 900, k: 'venue', x: 0, y: 0 }]; a.stats.planted++;
    await save(joe, a, 2);
    const r = await call('x', joe, 'POST', { book: sam.id });
    expect(r.body).toMatchObject({ ok: true, name: 'Mulch' });
    expect(r.body.band.length).toBeGreaterThan(0);
    expect((await call('x', joe, 'POST', { book: sam.id })).status).toBe(429);
    expect((await call('x', joe, 'POST', { book: joe.id })).status).toBe(400);
    expect((await call('x', joe, 'GET', undefined, `?of=${sam.id}`)).body.gifts).toBe(5);
    const me = (await call('x', sam)).body.me, f = cleanFarm(me.farm)!, had = f.coins;
    takeGifts(f, me.gifts); takeGifts(f, me.gifts);
    expect(f.coins).toBe(had + r.body.fee);
  });
  it('friends see the name of a band', async () => {
    const joe = await create('Joe'), sam = await create('Sam'), f = growing();
    f.more = { band: { name: 'Mulch', logo: { shape: 1, mark: 2, bg: 3, ink: 4 } } };
    await save(joe, f);
    expect((await call('x', sam)).body.friends[0].band.name).toBe('Mulch');
  });
  it('the farm before a farewell tour is kept, whatever happens later, and can come back', async () => {
    const joe = await create('Joe'), f = growing();
    await save(joe, f);
    expect((await call('x', joe, 'POST', { keep: 'farewell', rev: 1 })).status).toBe(409); // not the farm on the server
    expect((await call('x', joe, 'POST', { keep: 'farewell', rev: 2 })).body.ok).toBe(true);
    const next = { ...newFarm(() => 0.5), stats: { ...f.stats, planted: 50 }, more: { fare: 1 } };
    let rev = 2;
    for (let d = 0; d < 12; d++) {
      vi.useFakeTimers({ now: Date.now() + 86_400_000, toFake: ['Date'] });
      rev = (await save(joe, next as any, rev)).body.rev;
    }
    const list = (await call('x', joe, 'GET', undefined, '?backups=1')).body.backups.map((b: any) => b.id);
    expect(list).toContain('farewell-1');
    expect(list.length).toBeLessThanOrEqual(8);
    const back = await call('x', joe, 'POST', { restore: 'farewell-1' });
    expect(back.body.farm.stats.planted).toBe(6);
  });
});
