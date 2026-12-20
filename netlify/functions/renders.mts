import type { Config } from '@netlify/functions';
import { json, requireSession } from '../lib/auth';
import {
  renderStore, songOk, renderIdOk, presetOk, hashOk, PART_MAX, MAX_BYTES, MAX_PARTS, MAX_SECONDS, KEEP, PENDING_MS, type RenderMeta,
} from '../lib/renders';

// HQ renders shared with the band. A render is an MP3 stored in parts of at most 2 MiB (so no request or response is big):
//   POST ?song=S&op=begin   -> { id }          declare the render (sizes, preset, score hash)
//   PUT  ?song=S&id=R&part=N                   upload part N (raw bytes)
//   POST ?song=S&op=commit  { id } -> Meta     check every part, publish, keep the newest 3
//   GET  ?song=S            -> { renders }     newest first
//   GET  ?latest=1          -> { bySong }      newest render of every song
//   GET  ?song=S&id=R&part=N                   download part N
//   DELETE ?song=S&id=R
// Keys: r/<song>/<id>/meta | p<N> | pending, and latest/<song>.

const mp3 = 'audio/mpeg';
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);

export default async (req: Request) => {
  const auth = await requireSession(req);
  if (auth.error) return auth.error;
  const s = renderStore();
  const url = new URL(req.url);
  const q = url.searchParams;
  const song = q.get('song');
  const rid = q.get('id');

  const metaOf = async (sg: string): Promise<RenderMeta[]> => {
    const { blobs } = await s.list({ prefix: `r/${sg}/` });
    const keys = blobs.map((b) => b.key).filter((k) => k.endsWith('/meta'));
    const metas = (await Promise.all(keys.map((k) => s.get(k, { type: 'json' })))).filter(Boolean) as RenderMeta[];
    return metas.sort((a, b) => (a.id < b.id ? 1 : -1));
  };
  const erase = async (sg: string, id: string) => {
    const { blobs } = await s.list({ prefix: `r/${sg}/${id}/` });
    await Promise.all(blobs.map((b) => s.delete(b.key)));
  };

  if (req.method === 'GET') {
    if (q.get('latest') === '1') {
      const { blobs } = await s.list({ prefix: 'latest/' });
      const bySong: Record<string, RenderMeta> = {};
      for (const b of blobs) {
        const m = (await s.get(b.key, { type: 'json' })) as RenderMeta | null;
        if (m) bySong[b.key.slice('latest/'.length)] = m;
      }
      return json({ bySong });
    }
    if (!songOk(song)) return json({ error: 'bad song' }, 400);
    if (!rid) return json({ renders: (await metaOf(song)).slice(0, KEEP) });
    if (!renderIdOk(rid)) return json({ error: 'bad id' }, 400);
    const part = Number(q.get('part'));
    const meta = (await s.get(`r/${song}/${rid}/meta`, { type: 'json' })) as RenderMeta | null;
    if (!meta) return json({ error: 'not found' }, 404);
    if (!Number.isInteger(part) || part < 0 || part >= meta.parts) return json({ error: 'bad part' }, 400);
    const bytes = await s.get(`r/${song}/${rid}/p${part}`, { type: 'arrayBuffer' });
    if (!bytes) return json({ error: 'not found' }, 404);
    return new Response(bytes, { status: 200, headers: { 'content-type': mp3, 'content-length': String(bytes.byteLength), 'cache-control': 'private, max-age=31536000, immutable' } });
  }

  if (req.method === 'DELETE') {
    if (!songOk(song) || !renderIdOk(rid)) return json({ error: 'bad request' }, 400);
    await erase(song, rid);
    const left = await metaOf(song);
    if (left.length) await s.setJSON(`latest/${song}`, left[0]); else await s.delete(`latest/${song}`);
    return json({ ok: true });
  }

  if (req.method === 'PUT') {
    if (!songOk(song) || !renderIdOk(rid)) return json({ error: 'bad request' }, 400);
    const declared = Number(req.headers.get('content-length') ?? 0);
    if (declared > PART_MAX) return json({ error: 'part too large' }, 413);
    const pending = (await s.get(`r/${song}/${rid}/pending`, { type: 'json' })) as { parts: number } | null;
    if (!pending) return json({ error: 'not pending' }, 409);
    const part = Number(q.get('part'));
    if (!Number.isInteger(part) || part < 0 || part >= pending.parts) return json({ error: 'bad part' }, 400);
    const body = await req.arrayBuffer();
    if (body.byteLength > PART_MAX) return json({ error: 'part too large' }, 413);
    if (!body.byteLength) return json({ error: 'empty part' }, 400);
    await s.set(`r/${song}/${rid}/p${part}`, body, { metadata: { size: body.byteLength } });
    return json({ ok: true });
  }

  if (req.method === 'POST') {
    if (!songOk(song)) return json({ error: 'bad song' }, 400);
    const body: any = await req.json().catch(() => ({}));
    const op = q.get('op');

    if (op === 'begin') {
      const seconds = num(body.seconds), bytes = num(body.bytes), parts = num(body.parts), songUpdated = num(body.songUpdated);
      if (!presetOk(body.preset)) return json({ error: 'bad preset' }, 400);
      if (!hashOk(body.scoreHash)) return json({ error: 'bad hash' }, 400);
      if (typeof body.engine !== 'string' || !/^[a-z0-9]{1,16}$/.test(body.engine)) return json({ error: 'bad engine' }, 400);
      if (body.mime !== mp3) return json({ error: 'bad type' }, 400);
      if (!(seconds > 0) || seconds > MAX_SECONDS) return json({ error: 'too long' }, 400);
      if (!Number.isInteger(bytes) || bytes < 1 || bytes > MAX_BYTES) return json({ error: 'too large' }, 400);
      if (!Number.isInteger(parts) || parts < Math.ceil(bytes / PART_MAX) || parts > MAX_PARTS) return json({ error: 'bad parts' }, 400);
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`;
      const info = {
        id, song, preset: body.preset, scoreHash: body.scoreHash, engine: body.engine, seconds, bytes, parts, mime: mp3,
        songUpdated: Number.isFinite(songUpdated) ? songUpdated : 0, title: String(body.title ?? '').slice(0, 120),
      };
      await s.setJSON(`r/${song}/${id}/pending`, { at: Date.now(), by: auth.s!.name, ...info });
      return json({ id });
    }

    if (op === 'commit') {
      const id = body.id;
      if (!renderIdOk(id)) return json({ error: 'bad id' }, 400);
      const pending = (await s.get(`r/${song}/${id}/pending`, { type: 'json' })) as (Omit<RenderMeta, 'at' | 'by'> & { at: number; by: string }) | null;
      if (!pending) return json({ error: 'not pending' }, 409);
      let total = 0;
      for (let n = 0; n < pending.parts; n++) {
        const m = await s.getMetadata(`r/${song}/${id}/p${n}`);
        const size = Number((m?.metadata as any)?.size);
        if (!m || !Number.isInteger(size)) return json({ error: `part ${n} is missing` }, 400);
        total += size;
      }
      if (total !== pending.bytes) return json({ error: 'the parts do not add up to the declared size' }, 400);
      const { at: _at, ...rest } = pending;
      const meta: RenderMeta = { ...rest, at: Date.now(), by: auth.s!.name };
      await s.setJSON(`r/${song}/${id}/meta`, meta, { metadata: meta as any });
      await s.delete(`r/${song}/${id}/pending`);
      // keep the newest few committed renders, drop old unfinished uploads
      const all = await metaOf(song);
      await s.setJSON(`latest/${song}`, all[0] ?? meta);
      for (const old of all.slice(KEEP)) await erase(song, old.id);
      const { blobs } = await s.list({ prefix: `r/${song}/` });
      for (const b of blobs.filter((x) => x.key.endsWith('/pending'))) {
        const p = (await s.get(b.key, { type: 'json' })) as { at?: number } | null;
        if (!p || Date.now() - (p.at ?? 0) > PENDING_MS) await erase(song, b.key.split('/')[2]);
      }
      return json(meta);
    }
    return json({ error: 'bad op' }, 400);
  }
  return json({ error: 'method' }, 405);
};

export const config: Config = { path: '/api/renders' };
