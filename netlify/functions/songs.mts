import type { Config } from '@netlify/functions';
import { getStore } from '@netlify/blobs';
import { json, requireSession } from '../lib/auth';
import { purgeRenders } from '../lib/renders';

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
    // deleted songs wait in the Trash until someone restores them or deletes them forever
    const songs = metas.filter((m: any) => !m.deleted);
    const trash = metas.filter((m: any) => m.deleted).sort((a: any, b: any) => (b.deleted.at ?? 0) - (a.deleted.at ?? 0));
    return json({ songs, trash });
  }
  const body = await req.json().catch(() => ({} as any));
  if (req.method === 'POST') {
    const id = Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4);
    const meta: any = { id, title: String(body.title || 'New song').slice(0, 80), created: Date.now(), updated: Date.now(), by: auth.s!.name };
    // a branch: a linked copy of a song for trying an idea ("Verse Idea A"), merged back later
    if (idOk(body.branchOf)) {
      const parent: any = await s.get(`meta/${body.branchOf}`, { type: 'json' });
      if (!parent) return json({ error: 'parent not found' }, 404);
      meta.branchOf = parent.branchOf ?? parent.id;
      meta.branchName = String(body.branchName || 'Idea').slice(0, 60);
      // fingerprints of the song as it was when the branch was made, so a merge only takes what the branch changed
      const b = body.base;
      const strs = (v: unknown, n: number) => (Array.isArray(v) ? v.slice(0, n).map((x) => String(x).slice(0, 12)) : []);
      if (b && typeof b === 'object') meta.base = { bars: strs(b.bars, 2000), tracks: strs(b.tracks, 32), tempo: String(b.tempo ?? '').slice(0, 12), notes: String(b.notes ?? '').slice(0, 12), tones: strs(b.tones, 32) };
    }
    await s.setJSON(`meta/${id}`, meta);
    return json(meta);
  }
  if (req.method === 'PATCH') {
    if (!idOk(body.id)) return json({ error: 'bad id' }, 400);
    const cur: any = await s.get(`meta/${body.id}`, { type: 'json' });
    if (!cur) return json({ error: 'not found' }, 404);
    if (body.restore === true) { delete cur.deleted; await s.setJSON(`meta/${body.id}`, cur); return json(cur); }
    // searchable words from inside the song (sections, notes above bars, song notes), sent by the editor
    if (body.index && typeof body.index === 'object') {
      const list = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').map((x: string) => x.slice(0, 80)).slice(0, 60) : []);
      cur.index = { sections: list(body.index.sections), texts: list(body.index.texts), notes: String(body.index.notes ?? '').slice(0, 400), bars: Number(body.index.bars) || 0, tempo: Number(body.index.tempo) || 0 };
      await s.setJSON(`meta/${body.id}`, cur);
      return json(cur);
    }
    if (typeof body.title === 'string') cur.title = body.title.slice(0, 80);
    cur.updated = Date.now();
    cur.by = auth.s!.name;
    await s.setJSON(`meta/${body.id}`, cur);
    return json(cur);
  }
  if (req.method === 'DELETE') {
    const id = url.searchParams.get('id');
    if (!idOk(id)) return json({ error: 'bad id' }, 400);
    const cur: any = await s.get(`meta/${id}`, { type: 'json' });
    if (!cur) return json({ error: 'not found' }, 404);
    // first delete: into the Trash (nothing is erased). Only "Delete forever" on a trashed song erases it.
    if (url.searchParams.get('forever') !== '1') {
      cur.deleted = { at: Date.now(), by: auth.s!.name };
      await s.setJSON(`meta/${id}`, cur);
      return json({ ok: true, trashed: true });
    }
    if (!cur.deleted) return json({ error: 'Move it to the Trash first' }, 400);
    await s.delete(`meta/${id}`);
    for (const prefix of [`doc/${id}/`, `pres/${id}/`, `ver/${id}/`]) {
      const { blobs } = await s.list({ prefix });
      await Promise.all(blobs.map((b) => s.delete(b.key)));
    }
    await purgeRenders(id).catch(() => {}); // HQ renders of this song go too
    return json({ ok: true });
  }
  return json({ error: 'method' }, 405);
};

export const config: Config = { path: '/api/songs' };
