import type { Config } from '@netlify/functions';
import { getStore } from '@netlify/blobs';
import { json, requireSession } from '../lib/auth';

// Bug reports and feature ideas from the band. Also sent to Netlify Forms (by the app), where Claude reads them.
const store = () => getStore({ name: 'band-tabs', consistency: 'strong' });

export default async (req: Request) => {
  const auth = await requireSession(req);
  if (auth.error) return auth.error;
  const s = store();
  if (req.method === 'GET') {
    const { blobs } = await s.list({ prefix: 'feedback/' });
    const keys = blobs.map((b) => b.key).sort().reverse().slice(0, 30);
    const items = (await Promise.all(keys.map((k) => s.get(k, { type: 'json' })))).filter(Boolean);
    return json({ items });
  }
  if (req.method === 'POST') {
    const b = await req.json().catch(() => ({} as any));
    const title = String(b.title ?? '').trim().slice(0, 120);
    if (!title) return json({ error: 'title' }, 400);
    const item = {
      id: `${String(Date.now()).padStart(15, '0')}-${Math.random().toString(36).slice(2, 6)}`,
      kind: b.kind === 'feature' ? 'feature' : 'bug',
      title,
      details: String(b.details ?? '').slice(0, 4000),
      song: String(b.song ?? '').slice(0, 80),
      from: auth.s!.name,
      at: Date.now(),
    };
    await s.setJSON(`feedback/${item.id}`, item);
    return json(item);
  }
  return json({ error: 'method' }, 405);
};

export const config: Config = { path: '/api/feedback' };
