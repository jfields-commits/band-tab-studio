import type { Config } from '@netlify/functions';
import { getStore } from '@netlify/blobs';
import { json, requireSession } from '../lib/auth';

// The band's riff bank: riffs, grooves and chord progressions saved from any song (riff/<id>).
const store = () => getStore({ name: 'band-tabs', consistency: 'strong' });
const idOk = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9]{6,24}$/.test(id);
const KINDS = ['riff', 'groove', 'progression'];

export default async (req: Request) => {
  const auth = await requireSession(req);
  if (auth.error) return auth.error;
  const s = store();
  const url = new URL(req.url);
  if (req.method === 'GET') {
    const { blobs } = await s.list({ prefix: 'riff/' });
    const all = (await Promise.all(blobs.map((b) => s.get(b.key, { type: 'json' })))).filter(Boolean) as any[];
    all.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
    return json({ riffs: all });
  }
  const body = await req.json().catch(() => ({} as any));
  if (req.method === 'POST') {
    const bars = Array.isArray(body.bars) ? body.bars.slice(0, 64) : [];
    if (!bars.length) return json({ error: 'empty' }, 400);
    const raw = JSON.stringify(bars);
    if (raw.length > 200_000) return json({ error: 'too big' }, 413);
    const id = Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4);
    const riff = {
      id, by: auth.s!.name, at: Date.now(),
      name: String(body.name ?? 'Riff').slice(0, 80) || 'Riff',
      kind: KINDS.includes(body.kind) ? body.kind : 'riff',
      note: String(body.note ?? '').slice(0, 300),
      trackKind: ['guitar', 'bass', 'drums'].includes(body.trackKind) ? body.trackKind : 'guitar',
      tuning: Array.isArray(body.tuning) ? body.tuning.slice(0, 8).map(Number) : undefined,
      tempo: Number(body.tempo) || undefined,
      masters: (Array.isArray(body.masters) ? body.masters : []).slice(0, 64).map((m: any) => ({ num: Number(m?.num) || 4, den: Number(m?.den) || 4 })),
      bars,
      chords: Array.isArray(body.chords) ? body.chords.slice(0, 64).map((c: unknown) => String(c ?? '').slice(0, 16)) : undefined,
      from: typeof body.from === 'string' ? body.from.slice(0, 80) : undefined,
    };
    await s.setJSON(`riff/${id}`, riff);
    return json(riff);
  }
  if (req.method === 'PATCH') {
    if (!idOk(body.id)) return json({ error: 'bad id' }, 400);
    const cur: any = await s.get(`riff/${body.id}`, { type: 'json' });
    if (!cur) return json({ error: 'not found' }, 404);
    if (typeof body.name === 'string') cur.name = body.name.slice(0, 80) || cur.name;
    if (typeof body.note === 'string') cur.note = body.note.slice(0, 300);
    if (KINDS.includes(body.kind)) cur.kind = body.kind;
    await s.setJSON(`riff/${body.id}`, cur);
    return json(cur);
  }
  if (req.method === 'DELETE') {
    const id = url.searchParams.get('id');
    if (!idOk(id)) return json({ error: 'bad id' }, 400);
    await s.delete(`riff/${id}`);
    return json({ ok: true });
  }
  return json({ error: 'method' }, 405);
};

export const config: Config = { path: '/api/riffs' };
