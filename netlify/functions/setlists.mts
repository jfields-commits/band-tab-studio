import type { Config } from '@netlify/functions';
import { getStore } from '@netlify/blobs';
import { json, requireSession } from '../lib/auth';

// Setlists: a named, ordered list of songs for a gig or rehearsal. Stored as setlist/<id>.
const store = () => getStore({ name: 'band-tabs', consistency: 'strong' });
const idOk = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9]{6,24}$/.test(id);

function clean(body: any) {
  return {
    name: String(body.name ?? 'Setlist').slice(0, 80) || 'Setlist',
    date: typeof body.date === 'string' ? body.date.slice(0, 10) : '',
    note: String(body.note ?? '').slice(0, 300),
    songs: (Array.isArray(body.songs) ? body.songs : []).filter(idOk).slice(0, 60),
  };
}

export default async (req: Request) => {
  const auth = await requireSession(req);
  if (auth.error) return auth.error;
  const s = store();
  const url = new URL(req.url);
  if (req.method === 'GET') {
    const { blobs } = await s.list({ prefix: 'setlist/' });
    const all = (await Promise.all(blobs.map((b) => s.get(b.key, { type: 'json' })))).filter(Boolean) as any[];
    all.sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0));
    return json({ setlists: all });
  }
  const body = await req.json().catch(() => ({} as any));
  if (req.method === 'POST') {
    const id = Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4);
    const sl = { id, ...clean(body), updated: Date.now(), by: auth.s!.name };
    await s.setJSON(`setlist/${id}`, sl);
    return json(sl);
  }
  if (req.method === 'PUT') {
    if (!idOk(body.id)) return json({ error: 'bad id' }, 400);
    const cur: any = await s.get(`setlist/${body.id}`, { type: 'json' });
    if (!cur) return json({ error: 'not found' }, 404);
    const sl = { ...cur, ...clean({ ...cur, ...body }), updated: Date.now(), by: auth.s!.name };
    await s.setJSON(`setlist/${body.id}`, sl);
    return json(sl);
  }
  if (req.method === 'DELETE') {
    const id = url.searchParams.get('id');
    if (!idOk(id)) return json({ error: 'bad id' }, 400);
    await s.delete(`setlist/${id}`);
    return json({ ok: true });
  }
  return json({ error: 'method' }, 405);
};

export const config: Config = { path: '/api/setlists' };
