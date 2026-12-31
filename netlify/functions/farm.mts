import type { Config, Context } from '@netlify/functions';
import { getStore } from '@netlify/blobs';
import { json, requireSession } from '../lib/auth';
import { Owner, checkPin, checkToken, farmName, farmToken, idOk, newId, pinOk, randomPin, setPin } from '../lib/farm';
import { DATA_V, Farm, Gift, WATER, Water, applyWaters, cleanFarm, giftCost, giftsLeft, isReady, itemAt, newFarm, progressOf, summary, watersLeft, GIFT } from '../../src/farm/rules';
import { CLUB, friendFee } from '../../src/farm/big';
import { FEST, Fest, actOf, bandTitle, hasStage } from '../../src/farm/late';

// Riff Ranch farms. Every person writes only their own keys, so nobody's save can overwrite somebody else's:
//   farm-owner/<id>           name, PIN hash          farm/<id>                   the farm and its revision
//   farm-water/<id>/<friend>  watering by a friend    farm-gift/<id>/<friend>     gifts and notes from a friend
//   farm-fest/<festival>      a festival day          farm-act/<festival>/<id>    a band that plays there
//   farm-backup/<id>/<day>    the farm as it was before that day's first save, for a week
//   farm-keeper               the first farm; whoever has it can give a bandmate a new PIN
const store = () => getStore({ name: 'band-tabs', consistency: 'strong' });
type Store = ReturnType<typeof store>;
interface Rec { name: string; farm: Farm; rev: number; dev: string; updated: number; dv: number; bk?: string }
const MAX_BODY = 120_000, MAX_FARMS = 40, DAY = 24 * 60 * 60_000, KEEP_WATER = 3 * DAY, KEEP_GIFT = 60 * DAY, BACKUPS = 7, EXTRA_BACKUPS = 3;
const TRIES = 5, TRY_WINDOW = 15 * 60_000;

const read = (s: Store, key: string): Promise<any> => s.get(key, { type: 'json' });
const keys = async (s: Store, prefix: string) => (await s.list({ prefix })).blobs.map((b) => b.key);
const last = (key: string) => key.slice(key.lastIndexOf('/') + 1);
const readAll = async (s: Store, prefix: string) => Promise.all((await keys(s, prefix)).map(async (key) => ({ key: last(key), v: await read(s, key) })));

const watersOf = async (s: Store, id: string): Promise<Water[]> => (await readAll(s, `farm-water/${id}/`)).flatMap((x) => x.v?.list ?? []).sort((a, b) => a.at - b.at);
const giftsOf = async (s: Store, id: string): Promise<Gift[]> => (await readAll(s, `farm-gift/${id}/`)).flatMap((x) => x.v?.list ?? []).sort((a, b) => a.at - b.at);
const waterLeft = async (s: Store, id: string, friend: string, now: number) => watersLeft(((await read(s, `farm-water/${id}/${friend}`))?.list ?? []).map((w: Water) => w.at), now);
const giftLeft = async (s: Store, id: string, friend: string, now: number) => giftsLeft(((await read(s, `farm-gift/${id}/${friend}`))?.list ?? []).filter((w: Gift) => w.kind !== 'show').map((w: Gift) => w.at), now);

async function festsOf(s: Store, now: number): Promise<Fest[]> {
  const out = await Promise.all((await readAll(s, 'farm-fest/')).map(async ({ key, v }) => {
    if (!v) return null;
    const acts = await keys(s, `farm-act/${key}/`);
    if (now > v.end + FEST.keep) { for (const k of [`farm-fest/${key}`, ...acts]) await s.delete(k); return null; }
    return { ...v, id: key, acts: (await Promise.all(acts.map((k) => read(s, k)))).filter(Boolean) } as Fest;
  }));
  return out.filter((q): q is Fest => !!q).sort((a, b) => a.start - b.start);
}

async function backUp(s: Store, id: string, rec: Rec, extra = '') {
  await s.setJSON(`farm-backup/${id}/${new Date().toISOString().slice(0, extra ? 19 : 10).replace(/:/g, '.')}${extra}`, { farm: rec.farm, at: rec.updated, dv: rec.dv });
  // the farm before a farewell tour is kept for good
  const all = (await keys(s, `farm-backup/${id}/`)).filter((k) => !last(k).startsWith('farewell-')).sort().reverse(), daily = all.filter((k) => last(k).length === 10), other = all.filter((k) => last(k).length !== 10);
  for (const k of [...daily.slice(BACKUPS), ...other.slice(EXTRA_BACKUPS)]) await s.delete(k);
}

/** At most five wrong PINs per farm and connection in 15 minutes, and twenty per farm */
async function pinTry(s: Store, id: string, ip: string, now: number) {
  const at = [`rl/farm/${id}/${ip}`, `rl/farm/${id}/all`], max = [TRIES, TRIES * 4];
  const rl = await Promise.all(at.map(async (k) => { const r = await read(s, k); return r && now - r.t < TRY_WINDOW ? r : { n: 0, t: now }; }));
  return {
    blocked: rl.some((r, i) => r.n >= max[i]),
    wrong: async () => { for (const [i, k] of at.entries()) await s.setJSON(k, { ...rl[i], n: rl[i].n + 1 }); },
    right: () => (rl[0].n ? s.delete(at[0]) : undefined),
  };
}

export default async (req: Request, context?: Context) => {
  const auth = await requireSession(req);
  if (auth.error) return auth.error;
  const s = store(), now = Date.now(), url = new URL(req.url);
  let body: any = null;
  if (req.method !== 'GET') {
    const raw = await req.text();
    if (raw.length > MAX_BODY) return json({ error: 'too big' }, 400);
    try { body = JSON.parse(raw); } catch { return json({ error: 'bad request' }, 400); }
    if (!body || typeof body !== 'object') return json({ error: 'bad request' }, 400);
  }

  // ---------- without a farm of your own yet ----------
  if (req.method === 'GET' && url.searchParams.has('list')) {
    const farms = (await readAll(s, 'farm/')).filter((x) => x.v?.name).map((x) => ({ id: x.key, name: x.v.name, level: summary(x.v.farm).level }));
    return json({ farms: farms.sort((a, b) => a.name.localeCompare(b.name)), name: auth.s!.name });
  }
  if (body?.create) {
    const name = farmName(body.create.name), pin = body.create.pin;
    if (!name) return json({ error: 'Give your farm a name' }, 400);
    if (!pinOk(pin)) return json({ error: 'The PIN is 4 numbers' }, 400);
    const all = await readAll(s, 'farm-owner/');
    if (all.some((x) => x.v?.name.toLowerCase() === name.toLowerCase())) return json({ error: `There is already a farm called ${name}. Pick another name, or go back and open that one.` }, 409);
    if (all.length >= MAX_FARMS) return json({ error: 'No room for more farms' }, 400);
    const id = newId(), owner = setPin({ name, made: now }, pin);
    await s.setJSON(`farm/${id}`, { name, farm: newFarm(), rev: 1, dev: '', updated: now, dv: DATA_V } satisfies Rec);
    await s.setJSON(`farm-owner/${id}`, owner);
    if (!all.length) await s.setJSON('farm-keeper', { id }, { onlyIfNew: true });
    return json({ id, key: farmToken(id, owner), name });
  }
  if (body?.open) {
    const { id, pin } = body.open;
    const owner: Owner | null = idOk(id) ? await read(s, `farm-owner/${id}`) : null;
    if (!owner) return json({ error: 'That farm is gone' }, 404);
    const ip = (context?.ip || req.headers.get('x-nf-client-connection-ip') || '').replace(/[^0-9a-fA-F:.]/g, '') || 'x';
    const t = await pinTry(s, id, ip, now);
    if (t.blocked) return json({ error: 'Too many wrong PINs. Wait 15 minutes and try again.' }, 429);
    if (!pinOk(pin) || !checkPin(owner, pin)) { await t.wrong(); return json({ error: 'That’s not the PIN for this farm' }, 403); }
    await t.right();
    return json({ id, key: farmToken(id, owner), name: owner.name });
  }

  // ---------- everything else needs the farm's key ----------
  const [me, key] = (req.headers.get('x-farm') ?? '').split('.');
  const owner: Owner | null = idOk(me) && key ? await read(s, `farm-owner/${me}`) : null;
  if (!owner || !checkToken(me, owner, key)) return json({ error: 'farm key' }, 403);

  if (req.method === 'GET') {
    const of = url.searchParams.get('of');
    if (of !== null) {
      const rec: Rec | null = idOk(of) ? await read(s, `farm/${of}`) : null;
      if (!rec) return json({ error: 'not found' }, 404);
      const [waters, left, gifts, fests] = await Promise.all([watersOf(s, of), waterLeft(s, of, me, now), giftLeft(s, of, me, now), festsOf(s, now)]);
      return json({ name: rec.name, farm: rec.farm, waters, left, gifts, fests, now });
    }
    if (url.searchParams.has('backups')) {
      const all = await readAll(s, `farm-backup/${me}/`);
      return json({ backups: all.filter((x) => x.v).map((x) => ({ id: x.key, at: x.v.at, ...summary(x.v.farm), coins: x.v.farm.coins })).sort((a, b) => b.at - a.at) });
    }
    const all = await readAll(s, 'farm/'), own: Rec | undefined = all.find((x) => x.key === me)?.v;
    const friends = all.filter((x) => x.key !== me && x.v?.name).sort((a, b) => b.v.updated - a.v.updated);
    const [left, waters, gifts, fests, keeper] = await Promise.all([
      Promise.all(friends.map(async (x) => [x.key, await waterLeft(s, x.key, me, now)])), watersOf(s, me), giftsOf(s, me), festsOf(s, now), read(s, 'farm-keeper')]);
    return json({
      me: own ? { farm: own.farm, rev: own.rev, updated: own.updated, waters, gifts } : null,
      key: me, name: owner.name, keeper: keeper?.id === me, dv: DATA_V,
      friends: friends.map((x) => ({ key: x.key, name: x.v.name, updated: x.v.updated, ...summary(x.v.farm) })),
      left: Object.fromEntries(left), fests, now,
    });
  }

  if (req.method === 'PUT') {
    const farm = cleanFarm(body.farm);
    if (!farm) return json({ error: 'bad farm' }, 400);
    const dev = typeof body.dev === 'string' ? body.dev.slice(0, 64) : '';
    const cur: Rec | null = await read(s, `farm/${me}`);
    // an older copy of the game doesn't know everything a newer farm holds and would drop it
    if ((Number(body.dv) || 0) < Math.max(DATA_V, cur?.dv ?? 0)) return json({ error: 'update' }, 426);
    if ((Number(body.dv) || 0) > DATA_V) return json({ error: 'server is behind' }, 503);
    if (cur) {
      const less = progressOf(farm) < progressOf(cur.farm);
      // the same device with an old rev just lost our last reply; another device has to look at the newer farm first
      const again = !!dev && cur.dev === dev && body.rev > 0 && body.rev < cur.rev;
      if ((cur.rev !== body.rev && !again) || (less && !body.force)) {
        return json({ error: 'conflict', farm: cur.farm, rev: cur.rev, updated: cur.updated, waters: await watersOf(s, me), gifts: await giftsOf(s, me) }, 409);
      }
      const day = new Date(now).toISOString().slice(0, 10);
      if (cur.bk !== day) await backUp(s, me, cur);
      if (body.force) await backUp(s, me, cur, 'x');
    }
    const rev = (cur?.rev ?? 0) + 1;
    await s.setJSON(`farm/${me}`, { name: owner.name, farm, rev, dev, updated: now, dv: DATA_V, bk: new Date(now).toISOString().slice(0, 10) } satisfies Rec);
    return json({ rev, waters: await watersOf(s, me), gifts: await giftsOf(s, me), now });
  }

  if (req.method === 'POST') {
    // ---------- your own farm's settings ----------
    if (body.rename !== undefined) {
      const name = farmName(body.rename);
      if (!name) return json({ error: 'Give your farm a name' }, 400);
      if ((await readAll(s, 'farm-owner/')).some((x) => x.key !== me && x.v?.name.toLowerCase() === name.toLowerCase())) return json({ error: `There is already a farm called ${name}` }, 409);
      await s.setJSON(`farm-owner/${me}`, { ...owner, name });
      const rec: Rec | null = await read(s, `farm/${me}`);
      if (rec) await s.setJSON(`farm/${me}`, { ...rec, name });
      return json({ name });
    }
    if (body.pin !== undefined) {
      if (!pinOk(body.pin)) return json({ error: 'The PIN is 4 numbers' }, 400);
      const next = setPin(owner, body.pin);
      await s.setJSON(`farm-owner/${me}`, next);
      return json({ id: me, key: farmToken(me, next), name: owner.name });
    }
    if (body.reset !== undefined) {
      if ((await read(s, 'farm-keeper'))?.id !== me) return json({ error: 'Only the farm keeper can do that' }, 403);
      const theirs: Owner | null = idOk(body.reset) && body.reset !== me ? await read(s, `farm-owner/${body.reset}`) : null;
      if (!theirs) return json({ error: 'That farm is gone' }, 404);
      const pin = randomPin();
      await s.setJSON(`farm-owner/${body.reset}`, setPin(theirs, pin));
      await s.delete(`rl/farm/${body.reset}/all`);
      return json({ pin, name: theirs.name });
    }
    if (body.restore !== undefined) {
      const back = /^([\dT.x-]{10,24}|farewell-\d{1,2})$/.test(String(body.restore)) ? await read(s, `farm-backup/${me}/${body.restore}`) : null;
      const farm = cleanFarm(back?.farm), rec: Rec | null = await read(s, `farm/${me}`);
      if (!farm || !rec) return json({ error: 'That copy is gone' }, 404);
      await backUp(s, me, rec, 'x');
      const rev = rec.rev + 1;
      await s.setJSON(`farm/${me}`, { ...rec, farm, rev, dev: '', updated: now, dv: DATA_V });
      return json({ farm, rev, now });
    }
    if (body.keep === 'farewell') {
      const rec: Rec | null = await read(s, `farm/${me}`);
      if (!rec || rec.rev !== body.rev) return json({ error: 'conflict' }, 409);
      const n = Math.min(99, (rec.farm.more?.fare ?? 0) + 1);
      await s.setJSON(`farm-backup/${me}/farewell-${n}`, { farm: rec.farm, at: now, dv: rec.dv });
      return json({ ok: true });
    }
    // ---------- a friend's band at your venue ----------
    if (body.book !== undefined) {
      if (!idOk(body.book) || body.book === me) return json({ error: 'bad request' }, 400);
      const mine = cleanFarm((await read(s, `farm/${me}`))?.farm), theirs: Rec | null = await read(s, `farm/${body.book}`), farm = cleanFarm(theirs?.farm);
      if (!mine || !mine.items.some((i) => i.k === 'venue')) return json({ error: 'You need a venue first' }, 400);
      if (!farm || !theirs) return json({ error: 'not found' }, 404);
      const band = actOf(farm);
      if (!band.length) return json({ error: 'They have no band yet' }, 400);
      const at = `farm-gift/${body.book}/${me}`, list: Gift[] = ((await read(s, at))?.list ?? []).filter((g: Gift) => now - g.at < KEEP_GIFT);
      if (list.some((g) => g.kind === 'show' && now - g.at < GIFT.windowMs)) return json({ error: `${theirs.name}’s band already played for you today. Book them again tomorrow.` }, 429);
      const fee = friendFee(band);
      list.push({ from: me, by: owner.name, at: Math.max(now, (list.at(-1)?.at ?? 0) + 1), kind: 'show', id: String(fee) });
      await s.setJSON(at, { list });
      return json({ ok: true, name: bandTitle(farm, theirs.name), band, fee, ms: CLUB.ms });
    }
    // ---------- festival day ----------
    if (body.fest) {
      const farm = cleanFarm((await read(s, `farm/${me}`))?.farm), wait = body.fest.wait, fests = await festsOf(s, now);
      if (!farm || !hasStage(farm)) return json({ error: 'You need the festival main stage first' }, 400);
      if (!FEST.waits.includes(wait)) return json({ error: 'bad request' }, 400);
      if (fests.some((q) => q.host === me && now < q.start + FEST.every)) return json({ error: 'One festival every three days. The grass has to grow back' }, 409);
      await s.setJSON(`farm-fest/${me}-${now.toString(36)}`, { host: me, name: owner.name, start: now + wait, end: now + wait + FEST.show });
      return json({ fests: await festsOf(s, now), now });
    }
    if (body.play !== undefined) {
      const fests = await festsOf(s, now), q = fests.find((x) => x.id === body.play), farm = cleanFarm((await read(s, `farm/${me}`))?.farm);
      if (!q || !farm) return json({ error: 'That festival is over' }, 404);
      if (now >= q.start) return json({ error: 'The show has started already' }, 409);
      if (q.host === me) return json({ error: 'You are the host' }, 400);
      if (!q.acts.some((a) => a.key === me) && q.acts.length >= FEST.acts) return json({ error: 'The bill is full' }, 409);
      const band = actOf(farm);
      if (!band.length) return json({ error: 'You need a band first' }, 400);
      await s.setJSON(`farm-act/${q.id}/${me}`, { key: me, name: owner.name, band, ...(farm.more?.band ? { title: farm.more.band.name } : {}) });
      return json({ fests: await festsOf(s, now), now });
    }
    // ---------- on a friend's farm ----------
    const { of } = body;
    if (!idOk(of)) return json({ error: 'bad request' }, 400);
    if (of === me) return json({ error: 'That’s your own farm' }, 400);
    const farm = cleanFarm((await read(s, `farm/${of}`))?.farm);
    if (!farm) return json({ error: 'not found' }, 404);
    if (body.gift) {
      const { kind, id } = body.gift, note = typeof body.gift.note === 'string' ? body.gift.note.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, GIFT.note) : '';
      if (giftCost(kind, id) === null || (kind === 'note' && !note)) return json({ error: 'bad request' }, 400);
      const at = `farm-gift/${of}/${me}`, list: Gift[] = ((await read(s, at))?.list ?? []).filter((g: Gift) => now - g.at < KEEP_GIFT);
      if (!giftsLeft(list.filter((g) => g.kind !== 'show').map((g) => g.at), now)) return json({ error: `You can leave ${GIFT.perFriend} gifts here a day. Come back tomorrow.` }, 429);
      list.push({ from: me, by: owner.name, at: Math.max(now, (list.at(-1)?.at ?? 0) + 1), kind, ...(kind === 'note' ? {} : { id }), ...(note ? { note } : {}) });
      await s.setJSON(at, { list });
      return json({ ok: true, gifts: giftsLeft(list.filter((g) => g.kind !== 'show').map((g) => g.at), now) });
    }
    const { x, y, t } = body;
    if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isFinite(t)) return json({ error: 'bad request' }, 400);
    applyWaters(farm, await watersOf(s, of));
    const c = itemAt(farm, x, y)?.c;
    if (!c || c.t !== t || isReady(c, now)) return json({ error: 'That crop is gone or ready' }, 409);
    if (c.w) return json({ error: 'Already watered' }, 409);
    const at = `farm-water/${of}/${me}`, list: Water[] = ((await read(s, at))?.list ?? []).filter((w: Water) => now - w.at < KEEP_WATER);
    if (!watersLeft(list.map((w) => w.at), now)) return json({ error: `You can water ${WATER.perFriend} of their crops for now. Come back later.` }, 429);
    list.push({ x, y, t, by: owner.name, at: now });
    await s.setJSON(at, { list });
    return json({ ok: true, left: watersLeft(list.map((w) => w.at), now), waters: await watersOf(s, of) });
  }
  return json({ error: 'method' }, 405);
};

export const config: Config = { path: '/api/farm' };
