import type { Config } from '@netlify/functions';
import { getStore } from '@netlify/blobs';
import { json, requireSession } from '../lib/auth';
import { farmKey } from '../lib/farm';
import { WATER, Water, applyWaters, cleanFarm, isReady, itemAt, summary, watersLeft } from '../../src/farm/rules';

// Riff Ranch farms. farm/<key> belongs to its owner; farm-water/<owner>/<visitor> belongs to that visitor,
// so an owner's save and a friend's watering never overwrite each other.
const store = () => getStore({ name: 'band-tabs', consistency: 'strong' });
const keyOk = (k: unknown): k is string => typeof k === 'string' && /^[A-Za-z0-9_-]{1,240}$/.test(k);
const MAX_BODY = 60_000;
const KEEP_WATER = 3 * 24 * 60 * 60_000;

type Store = ReturnType<typeof store>;
const read = (s: Store, key: string): Promise<any> => s.get(key, { type: 'json' });
const listOf = async (s: Store, key: string): Promise<Water[]> => (await read(s, key))?.list ?? [];
async function watersOf(s: Store, owner: string): Promise<Water[]> {
  const { blobs } = await s.list({ prefix: `farm-water/${owner}/` });
  const lists = await Promise.all(blobs.map((b) => listOf(s, b.key)));
  return lists.flat().sort((a, b) => a.at - b.at);
}
const leftFor = async (s: Store, owner: string, visitor: string, now: number) =>
  watersLeft((await listOf(s, `farm-water/${owner}/${visitor}`)).map((w) => w.at), now);

export default async (req: Request) => {
  const auth = await requireSession(req);
  if (auth.error) return auth.error;
  const name = auth.s!.name;
  const mine = farmKey(name);
  const s = store();
  const now = Date.now();

  if (req.method === 'GET') {
    const of = new URL(req.url).searchParams.get('of');
    if (of !== null) {
      if (!keyOk(of)) return json({ error: 'bad key' }, 400);
      const rec = await read(s, `farm/${of}`);
      if (!rec) return json({ error: 'not found' }, 404);
      return json({ name: rec.name, farm: rec.farm, waters: await watersOf(s, of), left: await leftFor(s, of, mine, now), now });
    }
    const { blobs } = await s.list({ prefix: 'farm/' });
    const all = await Promise.all(blobs.map(async (b) => ({ key: b.key.slice('farm/'.length), rec: await read(s, b.key) })));
    const own = all.find((x) => x.key === mine)?.rec;
    const friends = all.filter((x) => x.key !== mine && x.rec).sort((a, b) => b.rec.updated - a.rec.updated).slice(0, 20);
    const left = Object.fromEntries(await Promise.all(friends.map(async (x) => [x.key, await leftFor(s, x.key, mine, now)])));
    return json({
      me: own ? { farm: own.farm, rev: own.rev, waters: await watersOf(s, mine) } : null,
      key: mine,
      friends: friends.map((x) => ({ key: x.key, name: x.rec.name, updated: x.rec.updated, ...summary(x.rec.farm) })),
      left,
      now,
    });
  }

  if (req.method === 'PUT') {
    const raw = await req.text();
    if (raw.length > MAX_BODY) return json({ error: 'too big' }, 400);
    let body: any = null;
    try { body = JSON.parse(raw); } catch { /* handled below */ }
    const farm = cleanFarm(body?.farm);
    if (!farm) return json({ error: 'bad farm' }, 400);
    const dev = typeof body.dev === 'string' ? body.dev.slice(0, 64) : '';
    const cur = await read(s, `farm/${mine}`);
    // the same device with an old rev just lost our last reply; another device has to take the newer farm
    if (cur && cur.rev !== body.rev && (!dev || cur.dev !== dev)) {
      return json({ error: 'conflict', farm: cur.farm, rev: cur.rev, waters: await watersOf(s, mine) }, 409);
    }
    const rev = (cur?.rev ?? 0) + 1;
    await s.setJSON(`farm/${mine}`, { name, farm, rev, dev, updated: now });
    return json({ rev, waters: await watersOf(s, mine), now });
  }

  if (req.method === 'POST') {
    const body: any = await req.json().catch(() => null);
    const { of, x, y, t } = body ?? {};
    if (!keyOk(of) || !Number.isInteger(x) || !Number.isInteger(y) || !Number.isFinite(t)) return json({ error: 'bad request' }, 400);
    if (of === mine) return json({ error: 'Friends water your crops, not you' }, 400);
    const farm = cleanFarm((await read(s, `farm/${of}`))?.farm);
    if (!farm) return json({ error: 'not found' }, 404);
    const waters = await watersOf(s, of);
    applyWaters(farm, waters);
    const c = itemAt(farm, x, y)?.c;
    if (!c || c.t !== t || isReady(c, now)) return json({ error: 'That crop is gone or ready' }, 409);
    if (c.w) return json({ error: 'Already watered' }, 409);
    const key = `farm-water/${of}/${mine}`;
    const list = (await listOf(s, key)).filter((w) => now - w.at < KEEP_WATER);
    if (!watersLeft(list.map((w) => w.at), now)) return json({ error: `You can water ${WATER.perFriend} of their crops for now. Come back later.` }, 429);
    const water: Water = { x, y, t, by: name, at: now };
    list.push(water);
    await s.setJSON(key, { list });
    return json({ ok: true, left: watersLeft(list.map((w) => w.at), now), waters: await watersOf(s, of) });
  }

  return json({ error: 'method' }, 405);
};

export const config: Config = { path: '/api/farm' };
