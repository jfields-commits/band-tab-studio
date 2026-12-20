import type { Config } from '@netlify/functions';
import { getStore } from '@netlify/blobs';
import { json, requireSession } from '../lib/auth';

// Band chat: one blob per message (chat/m/<time>-<rand>) and one per reaction
// (chat/r/<message>|<emoji>|<name>), so two people posting or reacting at once never overwrite each other.
const store = () => getStore({ name: 'band-tabs', consistency: 'strong' });
const songOk = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9]{6,20}$/.test(id);
const msgOk = (id: unknown): id is string => typeof id === 'string' && /^\d{15}-[a-z0-9]{4,8}$/.test(id);
const EMOJI = ['👍', '🔥', '🤘', '❤️', '😂', '👀', '🤔'];
const KEEP = 300;

export default async (req: Request) => {
  const auth = await requireSession(req);
  if (auth.error) return auth.error;
  const me = auth.s!.name;
  const s = store();
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const [{ blobs: msgs }, { blobs: reacts }] = await Promise.all([s.list({ prefix: 'chat/m/' }), s.list({ prefix: 'chat/r/' })]);
    const keys = msgs.map((b) => b.key).sort().slice(-KEEP);
    const since = Number(url.searchParams.get('since') || 0);
    const wanted = since ? keys.filter((k) => Number(k.slice(7, 22)) > since - 30_000) : keys;
    const items = (await Promise.all(wanted.map((k) => s.get(k, { type: 'json' })))).filter(Boolean);
    const reactions: Record<string, Record<string, string[]>> = {};
    for (const b of reacts) {
      const [id, e, name] = b.key.slice(7).split('|');
      ((reactions[id] ??= {})[e] ??= []).push(decodeURIComponent(name));
    }
    return json({ messages: items, reactions, now: Date.now() });
  }
  const body = await req.json().catch(() => ({} as any));
  if (req.method === 'POST') {
    const text = String(body.text ?? '').trim().slice(0, 2000);
    if (!text) return json({ error: 'empty' }, 400);
    const id = `${String(Date.now()).padStart(15, '0')}-${Math.random().toString(36).slice(2, 8)}`;
    const msg = { id, by: me, at: Date.now(), text, song: songOk(body.song) ? body.song : undefined, songTitle: songOk(body.song) ? String(body.songTitle ?? '').slice(0, 80) : undefined };
    await s.setJSON(`chat/m/${id}`, msg);
    return json(msg);
  }
  if (req.method === 'PUT') {
    // toggle my reaction
    if (!msgOk(body.id) || !EMOJI.includes(body.emoji)) return json({ error: 'bad reaction' }, 400);
    const k = `chat/r/${body.id}|${body.emoji}|${encodeURIComponent(me)}`;
    const had = await s.get(k);
    if (had !== null) await s.delete(k); else await s.set(k, '1');
    return json({ ok: true, on: had === null });
  }
  if (req.method === 'DELETE') {
    const id = url.searchParams.get('id');
    if (!msgOk(id)) return json({ error: 'bad id' }, 400);
    const m: any = await s.get(`chat/m/${id}`, { type: 'json' });
    if (!m) return json({ ok: true });
    if (m.by !== me) return json({ error: 'You can only delete your own messages' }, 403);
    await s.delete(`chat/m/${id}`);
    return json({ ok: true });
  }
  return json({ error: 'method' }, 405);
};

export const config: Config = { path: '/api/chat' };
