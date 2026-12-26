import type { Config } from '@netlify/functions';
import { getStore } from '@netlify/blobs';
import { json, requireSession, verifyToken } from '../lib/auth';
import { livePresence, LEFT_TTL } from '../lib/presence';
import { compact } from '../lib/compact';

// Live sync for one song: every client edit is saved as its own small blob
// (doc/<song>/u/<time>-<rand>), and clients poll for new ones. Old updates are
// periodically merged into one snapshot so loading stays fast.
const store = () => getStore({ name: 'band-tabs', consistency: 'strong' });
const idOk = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9]{6,20}$/.test(id);
const WINDOW = 20_000; // re-send keys this recent to cover clock skew between servers
const COMPACT_AT = 120;
const keyTs = (k: string) => parseInt(k.split('/').pop()!.split('-')[0], 10);

async function presence(s: ReturnType<typeof store>, song: string) {
  const [pres, left] = await Promise.all([s.list({ prefix: `pres/${song}/` }), s.list({ prefix: `left/${song}/` })]);
  const now = Date.now();
  const [recs, lefts] = await Promise.all([
    Promise.all(pres.blobs.map((b) => s.get(b.key, { type: 'json' }) as Promise<any>)),
    Promise.all(left.blobs.map((b) => s.get(b.key, { type: 'json' }) as Promise<any>)),
  ]);
  // tidy up old markers now and then
  left.blobs.forEach((b, i) => { const l = lefts[i]; if (!l || now - l.ts > LEFT_TTL) void s.delete(b.key).catch(() => {}); });
  return livePresence(recs, lefts, now).map(({ seq: _seq, every: _every, ...p }) => p);
}

async function leave(s: ReturnType<typeof store>, song: string, client: string, seq: unknown) {
  const c = client.slice(0, 20);
  await s.setJSON(`left/${song}/${c}`, { client: c, seq: typeof seq === 'number' && isFinite(seq) ? seq : undefined, ts: Date.now() });
  await s.delete(`pres/${song}/${c}`);
}

export default async (req: Request) => {
  const auth = await requireSession(req);
  if (auth.error) {
    // a leave beacon can't send the sign-in header, so it carries the token in its body; it may only leave
    if (req.method === 'POST') {
      const body = await req.json().catch(() => ({} as any));
      if (idOk(body.song) && typeof body.leave === 'string' && typeof body.token === 'string' && (await verifyToken(body.token))) {
        await leave(store(), body.song, body.leave, body.seq);
        return json({ ok: true });
      }
    }
    return auth.error;
  }
  const s = store();
  const url = new URL(req.url);

  if (req.method === 'POST') {
    const body = await req.json().catch(() => ({} as any));
    const song = body.song;
    if (!idOk(song)) return json({ error: 'bad song' }, 400);
    let key: string | null = null;
    if (typeof body.update === 'string' && body.update.length) {
      if (body.update.length > 4_000_000) return json({ error: 'too big' }, 413);
      key = `doc/${song}/u/${String(Date.now()).padStart(15, '0')}-${Math.random().toString(36).slice(2, 8)}`;
      await s.set(key, body.update);
      // bump song "updated" time now and then
      if (Math.random() < 0.2) {
        const meta: any = await s.get(`meta/${song}`, { type: 'json' });
        if (meta) { meta.updated = Date.now(); meta.by = auth.s!.name; await s.setJSON(`meta/${song}`, meta); }
      }
    }
    if (body.presence && typeof body.presence.client === 'string') {
      const p = body.presence;
      await s.setJSON(`pres/${song}/${p.client.slice(0, 20)}`, {
        client: p.client.slice(0, 20), name: auth.s!.name, color: String(p.color ?? '#888').slice(0, 9),
        track: Number(p.track) || 0, bar: Number(p.bar) || 0, beat: Number(p.beat) || 0, string: Number(p.string) || 1, idle: Math.max(0, Math.min(86_400, Number(p.idle) || 0)), ts: Date.now(),
        seq: Number.isFinite(Number(p.seq)) ? Number(p.seq) : undefined,
        every: Math.max(0, Math.min(60, Number(p.every) || 0)) || undefined,
      });
    }
    if (body.leave && typeof body.leave === 'string') await leave(s, song, body.leave, body.seq);
    return json({ ok: true, key });
  }

  // GET: pull updates
  const song = url.searchParams.get('song');
  if (!idOk(song)) return json({ error: 'bad song' }, 400);
  const since = Number(url.searchParams.get('since') || 0);
  const haveSnap = url.searchParams.get('snap') || '';
  const [{ blobs }, snap, pres] = await Promise.all([
    s.list({ prefix: `doc/${song}/u/` }),
    s.get(`doc/${song}/snap`, { type: 'json' }) as Promise<any>,
    presence(s, song),
  ]);
  const keys = blobs.map((b) => b.key).sort();
  const wanted = keys.filter((k) => keyTs(k) > since - WINDOW);
  const datas = await Promise.all(wanted.map((k) => s.get(k, { type: 'text' })));
  const updates = wanted.map((k, i) => ({ k: k.split('/').pop(), u: datas[i] })).filter((x) => x.u);
  const out: any = { updates, presence: pres, now: Date.now() };
  if (snap && snap.id !== haveSnap) out.snap = snap;
  if (keys.length > COMPACT_AT) await compact(s, song, keys, Date.now() - WINDOW * 2, keyTs).catch(() => false);
  return json(out);
};

export const config: Config = { path: '/api/sync' };
