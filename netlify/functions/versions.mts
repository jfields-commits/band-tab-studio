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
    const song = url.searchParams.get('song');
    if (!idOk(song)) return json({ error: 'bad song' }, 400);
    const vid = url.searchParams.get('id');
    if (vid) {
      const v = await s.get(`ver/${song}/${vid.replace(/[^0-9a-z-]/g, '')}`, { type: 'json' });
      return v ? json(v) : json({ error: 'not found' }, 404);
    }
    const { blobs } = await s.list({ prefix: `ver/${song}/` });
    const list = await Promise.all(blobs.map(async (b) => {
      const r = await s.getMetadata(b.key);
      return { id: b.key.split('/').pop(), ...(r?.metadata ?? {}) };
    }));
    list.sort((a: any, b: any) => (b.ts ?? 0) - (a.ts ?? 0));
    return json({ versions: list });
  }
  if (req.method === 'POST') {
    const body = await req.json().catch(() => ({} as any));
    if (!idOk(body.song) || typeof body.state !== 'object') return json({ error: 'bad request' }, 400);
    const ts = Date.now();
    const id = `${ts}-${Math.random().toString(36).slice(2, 6)}`;
    const meta = { ts, label: String(body.label ?? '').slice(0, 60), auto: Boolean(body.auto), by: auth.s!.name };
    await s.setJSON(`ver/${body.song}/${id}`, { ...meta, state: body.state }, { metadata: meta });
    // keep the newest 40 automatic versions
    if (body.auto) {
      const { blobs } = await s.list({ prefix: `ver/${body.song}/` });
      const autos: { key: string; ts: number }[] = [];
      for (const b of blobs) { const m: any = (await s.getMetadata(b.key))?.metadata; if (m?.auto) autos.push({ key: b.key, ts: m.ts }); }
      autos.sort((a, b) => b.ts - a.ts);
      await Promise.all(autos.slice(40).map((a) => s.delete(a.key)));
    }
    return json({ id, ...meta });
  }
  return json({ error: 'method' }, 405);
};

export const config: Config = { path: '/api/versions' };
