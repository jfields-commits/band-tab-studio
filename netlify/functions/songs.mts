import type { Config } from '@netlify/functions';
import { getStore } from '@netlify/blobs';
import { json, requireSession } from '../lib/auth';

const store = () => getStore({ name: 'band-tabs', consistency: 'strong' });
const idOk = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9]{6,20}$/.test(id);

export default async (req: Request) => {
  const auth = await requireSession(req);
  if (auth.error) return auth.error;
  const s = store();
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const { blobs } = await s.list({ prefix: 'meta/' });
    const metas = (await Promise.all(blobs.map((b) => s.get(b.key, { type: 'json' })))).filter(Boolean);
    metas.sort((a: any, b: any) => (b.updated ?? 0) - (a.updated ?? 0));
    return json({ songs: metas });
  }
  const body = await req.json().catch(() => ({} as any));
  if (req.method === 'POST') {
    const id = Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4);
    const meta = { id, title: String(body.title || 'New song').slice(0, 80), created: Date.now(), updated: Date.now(), by: auth.s!.name };
    await s.setJSON(`meta/${id}`, meta);
    return json(meta);
  }
  if (req.method === 'PATCH') {
    if (!idOk(body.id)) return json({ error: 'bad id' }, 400);
    const cur: any = await s.get(`meta/${body.id}`, { type: 'json' });
    if (!cur) return json({ error: 'not found' }, 404);
    if (typeof body.title === 'string') cur.title = body.title.slice(0, 80);
    cur.updated = Date.now();
    cur.by = auth.s!.name;
    await s.setJSON(`meta/${body.id}`, cur);
    return json(cur);
  }
  if (req.method === 'DELETE') {
    const id = url.searchParams.get('id');
    if (!idOk(id)) return json({ error: 'bad id' }, 400);
    await s.delete(`meta/${id}`);
    for (const prefix of [`doc/${id}/`, `pres/${id}/`, `ver/${id}/`]) {
      const { blobs } = await s.list({ prefix });
      await Promise.all(blobs.map((b) => s.delete(b.key)));
    }
    return json({ ok: true });
  }
  return json({ error: 'method' }, 405);
};

export const config: Config = { path: '/api/songs' };
