// Stands in for the band's server in the demo build. Same answers as netlify/functions/*.mts for the calls the app makes,
// but everything is kept in the visitor's own browser. Nothing here goes over the network.
import * as Y from 'yjs';
import { DATA_V, cleanFarm, newFarm } from '../farm/rules';
import { SongStore, fromB64, toB64 } from '../store';
import { KV, openKV } from './kv';
import { demoSongs } from './songs';

const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } });
const newId = () => (Math.random().toString(36).slice(2, 12) + '000000').slice(0, 10) + Date.now().toString(36).slice(-4);

let kvP: Promise<KV> | null = null;
const kv = () => (kvP ??= openKV().then(async (s) => { if (!(await s.get('seeded'))) await seed(s); return s; }));

async function seed(s: KV) {
  const now = Date.now();
  for (const [i, song] of demoSongs().entries()) {
    const id = `demosong${i + 1}`;
    const st = new SongStore();
    st.replaceAll(song);
    await s.set(`doc/${id}`, { id: `${now}-seed`, data: toB64(Y.encodeStateAsUpdate(st.doc)) });
    await s.set(`meta/${id}`, { id, title: song.title, created: now - i, updated: now - i, by: '', index: { tempo: song.tempo, tuning: song.tuningName } });
  }
  await s.set('seeded', 1);
}
/** Menu → Start over: the two demo songs as they were, everything else gone */
export async function resetDemo() {
  const s = await kv();
  for (const k of await s.list('')) await s.del(k);
  await seed(s);
}

// one change at a time, so two quick saves can't overwrite each other
let queue: Promise<unknown> = Promise.resolve();
export function handle(path: string, init: { method?: string; body?: unknown } = {}): Promise<Response> {
  const run = queue.then(() => answer(path, (init.method ?? 'GET').toUpperCase(), init.body));
  queue = run.catch(() => {});
  return run;
}

async function answer(path: string, method: string, raw: unknown): Promise<Response> {
  const url = new URL(path, 'https://demo.invalid');
  const q = url.searchParams;
  const route = url.pathname.replace(/^\/api\//, '');
  let body: any = {};
  try { if (typeof raw === 'string') body = JSON.parse(raw); } catch { /* empty */ }
  const s = await kv();
  const me = (await s.get('name')) ?? 'You';
  const all = async (p: string) => (await Promise.all((await s.list(p)).map((k) => s.get(k)))).filter(Boolean);

  if (route === 'auth/me') return json({ setup: true, user: me });
  if (route === 'auth/rename') { const user = String(body.name ?? '').trim().slice(0, 40) || me; await s.set('name', user); return json({ user, token: '' }); }
  if (route === 'farm') {
    // only your own farm here: there are no friends to visit in the demo
    const cur = await s.get('farm');
    if (method === 'GET' && !q.has('of')) {
      // the farm starts here, as it does on the band's server when someone picks a PIN
      if (!cur) await s.set('farm', { farm: newFarm(), rev: 1 });
      const own = cur ?? (await s.get('farm'));
      return json({ me: { ...own, updated: Date.now(), waters: [], gifts: [] }, key: 'you', name: 'You', dv: DATA_V, friends: [], left: {}, fests: [], now: Date.now() });
    }
    if (method === 'PUT') {
      const farm = cleanFarm(body.farm);
      if (!farm) return json({ error: 'bad farm' }, 400);
      const rev = (cur?.rev ?? 0) + 1;
      await s.set('farm', { farm, rev });
      return json({ rev, waters: [], now: Date.now() });
    }
    return json({ error: 'not found' }, 404);
  }
  if (route === 'songs') {
    if (method === 'GET') {
      const m = (await all('meta/')).sort((a, b) => b.updated - a.updated);
      return json({ songs: m.filter((x) => !x.deleted), trash: m.filter((x) => x.deleted).sort((a, b) => b.deleted.at - a.deleted.at) });
    }
    if (method === 'POST') {
      const id = newId(), now = Date.now();
      const meta = { id, title: String(body.title || 'New song').slice(0, 80), created: now, updated: now, by: me };
      await s.set(`meta/${id}`, meta);
      return json(meta);
    }
    const id = method === 'DELETE' ? q.get('id') : body.id;
    const cur = await s.get(`meta/${id}`);
    if (!cur) return json({ error: 'not found' }, 404);
    if (method === 'PATCH') {
      if (body.restore) delete cur.deleted;
      else if (body.index) cur.index = body.index;
      else { if (typeof body.title === 'string') cur.title = body.title.slice(0, 80); cur.updated = Date.now(); cur.by = me; }
      await s.set(`meta/${id}`, cur);
      return json(cur);
    }
    if (method === 'DELETE') {
      if (q.get('forever') !== '1') { cur.deleted = { at: Date.now(), by: me }; await s.set(`meta/${id}`, cur); return json({ ok: true, trashed: true }); }
      if (!cur.deleted) return json({ error: 'Move it to the Trash first' }, 400);
      for (const k of [`meta/${id}`, `doc/${id}`, ...(await s.list(`ver/${id}/`))]) await s.del(k);
      return json({ ok: true });
    }
  }
  if (route === 'sync') {
    const song = method === 'GET' ? q.get('song') : body.song;
    const meta = await s.get(`meta/${song}`);
    const cur = await s.get(`doc/${song}`);
    if (method === 'GET') return json({ updates: [], presence: [], now: Date.now(), ...(cur && cur.id !== q.get('snap') ? { snap: cur } : {}) });
    if (!body.update) return json({ ok: true });
    if (!meta) return json({ error: 'not found' }, 404);
    const parts = cur ? [fromB64(cur.data), fromB64(body.update)] : [fromB64(body.update)];
    await s.set(`doc/${song}`, { id: newId(), data: toB64(Y.mergeUpdates(parts)) });
    await s.set(`meta/${song}`, { ...meta, updated: Date.now(), by: me });
    return json({ ok: true, key: newId() });
  }
  if (route === 'versions') {
    if (method === 'GET') {
      const song = q.get('song'), vid = q.get('id');
      if (vid) { const v = await s.get(`ver/${song}/${vid}`); return v ? json(v) : json({ error: 'not found' }, 404); }
      return json({ versions: (await all(`ver/${song}/`)).map(({ state: _s, ...v }) => v).sort((a, b) => b.ts - a.ts) });
    }
    const v = { id: `${Date.now()}-${newId().slice(0, 4)}`, ts: Date.now(), label: String(body.label ?? '').slice(0, 60), auto: !!body.auto, by: me };
    await s.set(`ver/${body.song}/${v.id}`, { ...v, state: body.state });
    const autos = (await all(`ver/${body.song}/`)).filter((x) => x.auto).sort((a, b) => b.ts - a.ts);
    for (const x of autos.slice(40)) await s.del(`ver/${body.song}/${x.id}`);
    return json(v);
  }
  if (route === 'riffs') {
    if (method === 'GET') return json({ riffs: (await all('riff/')).sort((a, b) => b.at - a.at) });
    if (method === 'DELETE') { await s.del(`riff/${q.get('id')}`); return json({ ok: true }); }
    if (method === 'POST') { const r = { ...body, id: newId(), by: me, at: Date.now() }; await s.set(`riff/${r.id}`, r); return json(r); }
    const cur = await s.get(`riff/${body.id}`);
    if (!cur) return json({ error: 'not found' }, 404);
    const next = { ...cur, name: body.name || cur.name, note: body.note ?? cur.note };
    await s.set(`riff/${body.id}`, next);
    return json(next);
  }
  return json({ error: 'not in the demo', message: 'This part is only in the band’s app.' }, 404);
}
