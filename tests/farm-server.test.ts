import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';

const blobs = vi.hoisted(() => new Map<string, string>());
vi.mock('@netlify/blobs', () => ({
  getStore: () => ({
    get: async (k: string) => (blobs.has(k) ? JSON.parse(blobs.get(k)!) : null),
    setJSON: async (k: string, v: unknown) => { blobs.set(k, JSON.stringify(v)); },
    delete: async (k: string) => { blobs.delete(k); },
    list: async ({ prefix = '' } = {}) => ({ blobs: [...blobs.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }),
  }),
}));

// @ts-ignore .mts import path is fine for vite, tsc needs the extension flag
import farmFn from '../netlify/functions/farm.mts';
// @ts-ignore
import auth from '../netlify/functions/auth.mts';
import { makeToken } from '../netlify/lib/auth';
import { farmKey } from '../netlify/lib/farm';
import { WATER, newFarm, plant } from '../src/farm/rules';

const KEYS = ['SITE_ID', 'BAND_PASSCODE', 'SESSION_SECRET'];
const old = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
beforeEach(() => { blobs.clear(); delete process.env.SITE_ID; process.env.BAND_PASSCODE = 'p'; process.env.SESSION_SECRET = 's'.repeat(32); });
afterAll(() => { for (const k of KEYS) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; } });

async function call(who: string | null, method = 'GET', body?: unknown, query = '') {
  const headers: Record<string, string> = who ? { authorization: `Bearer ${await makeToken(who)}` } : {};
  const r: Response = await farmFn(new Request(`https://x.test/api/farm${query}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) }));
  return { status: r.status, body: (await r.json()) as any };
}
/** A farm with all six plots growing something slow enough to water */
function growing() {
  const f = newFarm(() => 0.5);
  f.coins = 1000;
  for (const it of f.items) if (it.k === 'plot') plant(f, it, 'pick', Date.now());
  return f;
}
const save = (who: string, farm = growing(), rev = 0, dev = 'phone') => call(who, 'PUT', { farm, rev, dev });
const water = (who: string, of: string, it: any) => call(who, 'POST', { of: farmKey(of), x: it.x, y: it.y, t: it.c.t });

describe('farm server', () => {
  it('needs a sign-in', async () => {
    expect((await call(null)).status).toBe(401);
    expect((await call(null, 'PUT', { farm: newFarm(), rev: 0, dev: 'a' })).status).toBe(401);
  });

  it('saves and loads', async () => {
    expect((await call('Joe')).body.me).toBeNull();
    const farm = growing();
    expect((await save('Joe', farm)).body).toMatchObject({ rev: 1, waters: [] });
    const r = (await call('  JOE ')).body;
    expect(r.key).toBe(farmKey('joe'));
    expect(r.me).toEqual({ farm, rev: 1, waters: [] });
    expect((await call('Joe', 'PUT', { farm: { nope: 1 }, rev: 1, dev: 'phone' })).status).toBe(400);
    expect((await call('Joe', 'PUT', { farm, rev: 1, dev: 'x'.repeat(61_000) })).status).toBe(400);
  });

  it('refuses another device with an old copy, but not the same device after a lost reply', async () => {
    await save('Joe');
    const clash = await save('Joe', growing(), 0, 'laptop');
    expect(clash.status).toBe(409);
    expect(clash.body).toMatchObject({ error: 'conflict', rev: 1, waters: [] });
    expect(clash.body.farm.v).toBe(1);
    expect((await save('Joe', growing(), 0, 'phone')).body.rev).toBe(2);
    expect((await save('Joe', growing(), 2, 'laptop')).body.rev).toBe(3);
  });

  it('lists friends, newest first', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      for (const n of ['Joe', 'Sam', 'Ann']) { vi.setSystemTime(Date.now() + 1000); await save(n); }
    } finally { vi.useRealTimers(); }
    const r = (await call('Joe')).body;
    expect(r.friends.map((f: any) => f.name)).toEqual(['Ann', 'Sam']);
    expect(r.friends[0]).toMatchObject({ key: farmKey('Ann'), level: 1, zombies: 1 });
    expect(r.left).toEqual({ [farmKey('Ann')]: WATER.perFriend, [farmKey('Sam')]: WATER.perFriend });
  });

  it('waters a friend: once per crop, up to the limit', async () => {
    const farm = growing();
    await save('Sam', farm);
    const plots = farm.items.filter((i) => i.k === 'plot');
    const first = await water('Joe', 'Sam', plots[0]);
    expect(first.body).toMatchObject({ ok: true, left: WATER.perFriend - 1 });
    expect(first.body.waters).toMatchObject([{ by: 'Joe', x: plots[0].x, y: plots[0].y }]);
    for (const who of ['Joe', 'Ann']) expect((await water(who, 'Sam', plots[0])).body.error).toBe('Already watered');
    for (const p of plots.slice(1, WATER.perFriend)) expect((await water('Joe', 'Sam', p)).status).toBe(200);
    expect((await water('Joe', 'Sam', plots[WATER.perFriend])).status).toBe(429);
    expect((await water('Ann', 'Sam', plots[WATER.perFriend])).status).toBe(200);
    // the owner saving leaves friends' waterings alone
    expect((await save('Sam', farm, 1)).body.waters).toHaveLength(WATER.perFriend + 1);
    const visit = (await call('Joe', 'GET', undefined, `?of=${farmKey('Sam')}`)).body;
    expect(visit).toMatchObject({ name: 'Sam', left: 0 });
    expect(visit.waters).toHaveLength(WATER.perFriend + 1);
  });

  it('rejects your own farm, missing crops, bad keys and unknown farms', async () => {
    const farm = growing();
    await save('Joe', farm);
    const it0 = farm.items[0];
    expect((await water('Joe', 'Joe', it0)).status).toBe(400);
    expect((await water('Ann', 'Nobody', it0)).status).toBe(404);
    expect((await call('Ann', 'POST', { of: farmKey('Joe'), x: it0.x, y: it0.y, t: 1 })).body.error).toBe('That crop is gone or ready');
    expect((await call('Ann', 'POST', { of: '../x', x: 0, y: 0, t: 1 })).status).toBe(400);
    expect((await call('Ann', 'GET', undefined, '?of=a%2Fb')).status).toBe(400);
    expect((await call('Ann', 'GET', undefined, '?of=')).status).toBe(400);
    expect((await call('Ann', 'GET', undefined, `?of=${farmKey('Nobody')}`)).status).toBe(404);
  });

  it('takes the farm along on a rename, without replacing one that is there', async () => {
    const rename = async (from: string, name: string) =>
      auth(new Request('https://x.test/api/auth/rename', { method: 'POST', headers: { authorization: `Bearer ${await makeToken(from)}` }, body: JSON.stringify({ name }) }));
    const farm = growing();
    await save('Joe', farm);
    await water('Sam', 'Joe', farm.items[0]);
    expect((await rename('Joe', 'Joseph')).status).toBe(200);
    const moved = (await call('Joseph')).body.me;
    expect(moved.farm).toEqual(farm);
    expect(moved.waters).toHaveLength(1);
    expect([...blobs.keys()].some((k) => k.includes(`/${farmKey('Joe')}`))).toBe(false);
    await save('Ann');
    await rename('Joseph', 'Ann');
    expect(blobs.has(`farm/${farmKey('Joseph')}`)).toBe(true);
    expect(JSON.parse(blobs.get(`farm/${farmKey('Ann')}`)!).name).toBe('Ann');
  });
});
