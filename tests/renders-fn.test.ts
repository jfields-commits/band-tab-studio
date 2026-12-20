// The HQ renders function, against a real local Netlify Blobs server (the same one scripts/dev-server.mts uses).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { BlobsServer } from '@netlify/blobs/server';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

let dir: string, server: BlobsServer, handler: (r: Request) => Promise<Response>, purge: (s: string) => Promise<void>, token: string;
const PORT = 18971 + Math.floor(Math.random() * 500);

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'bts-renders-'));
  server = new BlobsServer({ directory: dir, port: PORT, token: 'tok' });
  await server.start();
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ siteID: 'site1', token: 'tok', edgeURL: `http://localhost:${PORT}`, uncachedEdgeURL: `http://localhost:${PORT}` })).toString('base64');
  process.env.BAND_PASSCODE = 'test-pass';
  process.env.SESSION_SECRET = 'test-secret-0123456789abcdefghijklmnop';
  const auth = await import('../netlify/lib/auth');
  token = await auth.makeToken('Joe');
  // @ts-ignore .mts import path is fine for vite, tsc needs the extension flag
  handler = (await import('../netlify/functions/renders.mts')).default;
  purge = (await import('../netlify/lib/renders')).purgeRenders;
});
afterAll(async () => { await server.stop(); rmSync(dir, { recursive: true, force: true }); });

const HASH = 'a'.repeat(32);
const call = (qs: string, init: RequestInit & { auth?: boolean } = {}) => {
  const { auth = true, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (auth) headers.set('authorization', `Bearer ${token}`);
  return handler(new Request(`http://localhost/api/renders?${qs}`, { ...rest, headers }));
};
const post = (qs: string, body: unknown) => call(qs, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
const declare = (over: Record<string, unknown> = {}) => ({ preset: 'full', scoreHash: HASH, engine: 'hq1', seconds: 12.5, bytes: 3000, parts: 1, mime: 'audio/mpeg', songUpdated: 1234, title: 'Riff', ...over });
const bytes = (n: number, fill = 7) => new Uint8Array(n).fill(fill);

/** upload a whole render: returns its id */
async function upload(song: string, over: Record<string, unknown> = {}, data = bytes(3000)) {
  const parts = Math.max(1, Math.ceil(data.length / 2097152));
  const b = await post(`song=${song}&op=begin`, declare({ bytes: data.length, parts, ...over }));
  expect(b.status).toBe(200);
  const { id } = await b.json();
  for (let n = 0; n < parts; n++) {
    const r = await call(`song=${song}&id=${id}&part=${n}`, { method: 'PUT', body: data.slice(n * 2097152, (n + 1) * 2097152), headers: { 'content-type': 'audio/mpeg' } });
    expect(r.status).toBe(200);
  }
  const c = await post(`song=${song}&op=commit`, { id });
  expect(c.status).toBe(200);
  return { id, meta: await c.json() };
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('renders function: who may call it', () => {
  it('needs a signed-in session on every route', async () => {
    for (const [qs, init] of [['song=abc123xyz', {}], ['latest=1', {}], ['song=abc123xyz&op=begin', { method: 'POST', body: '{}' }], ['song=abc123xyz&id=1700000000000-abcd&part=0', { method: 'PUT', body: 'x' }], ['song=abc123xyz&id=1700000000000-abcd', { method: 'DELETE' }]] as const) {
      const r = await call(qs, { ...init, auth: false });
      expect(r.status).toBe(401);
    }
  });
  it('rejects a forged token', async () => {
    const r = await handler(new Request('http://localhost/api/renders?latest=1', { headers: { authorization: 'Bearer abc.def' } }));
    expect(r.status).toBe(401);
  });
  it('rejects odd methods and bad song ids', async () => {
    expect((await call('song=abc123xyz', { method: 'PATCH' })).status).toBe(405);
    expect((await call('song=../etc')).status).toBe(400);
    expect((await call('song=AB')).status).toBe(400);
  });
});

describe('renders function: limits', () => {
  const song = 'limits1abc';
  it('refuses bad declarations', async () => {
    const bad = async (over: Record<string, unknown>) => (await post(`song=${song}&op=begin`, declare(over))).status;
    expect(await bad({ bytes: 40 * 1024 * 1024 + 1, parts: 20 })).toBe(400);
    expect(await bad({ parts: 21 })).toBe(400);
    expect(await bad({ bytes: 3 * 2097152, parts: 2 })).toBe(400); // too few parts for the size
    expect(await bad({ seconds: 1201 })).toBe(400);
    expect(await bad({ seconds: 0 })).toBe(400);
    expect(await bad({ preset: 'loud' })).toBe(400);
    expect(await bad({ scoreHash: 'nothex' })).toBe(400);
    expect(await bad({ mime: 'audio/wav' })).toBe(400);
    expect(await bad({ engine: 'HQ 1!' })).toBe(400);
    expect(await bad({ bytes: 0 })).toBe(400);
    expect((await post(`song=${song}&op=begin`, declare({ bytes: 40 * 1024 * 1024, parts: 20, seconds: 1200 }))).status).toBe(200);
  });
  it('a part may be 2 MiB but not a byte more', async () => {
    const { id } = await (await post(`song=${song}&op=begin`, declare({ bytes: 2097152 + 10, parts: 2 }))).json();
    const big = await call(`song=${song}&id=${id}&part=0`, { method: 'PUT', body: bytes(2097152 + 1) });
    expect(big.status).toBe(413);
    const ok = await call(`song=${song}&id=${id}&part=0`, { method: 'PUT', body: bytes(2097152) });
    expect(ok.status).toBe(200);
  });
  it('413 also when the content-length says it is too big', async () => {
    const { id } = await (await post(`song=${song}&op=begin`, declare({ bytes: 5000, parts: 1 }))).json();
    const r = await call(`song=${song}&id=${id}&part=0`, { method: 'PUT', body: bytes(10), headers: { 'content-length': String(3 * 1024 * 1024) } });
    expect(r.status).toBe(413);
  });
  it('only a pending render takes parts, and only the declared part numbers', async () => {
    expect((await call(`song=${song}&id=1700000000000-zzzz&part=0`, { method: 'PUT', body: bytes(5) })).status).toBe(409);
    const { id } = await (await post(`song=${song}&op=begin`, declare({ bytes: 5, parts: 1 }))).json();
    expect((await call(`song=${song}&id=${id}&part=1`, { method: 'PUT', body: bytes(5) })).status).toBe(400);
    expect((await call(`song=${song}&id=${id}&part=-1`, { method: 'PUT', body: bytes(5) })).status).toBe(400);
    expect((await call(`song=${song}&id=bad&part=0`, { method: 'PUT', body: bytes(5) })).status).toBe(400);
  });
});

describe('renders function: upload, commit and download', () => {
  const song = 'upload1abc';
  it('refuses to commit with a missing part or the wrong total', async () => {
    const { id } = await (await post(`song=${song}&op=begin`, declare({ bytes: 3000, parts: 2 }))).json();
    await call(`song=${song}&id=${id}&part=0`, { method: 'PUT', body: bytes(1500) });
    const missing = await post(`song=${song}&op=commit`, { id });
    expect(missing.status).toBe(400);
    expect((await missing.json()).error).toMatch(/part 1/);
    await call(`song=${song}&id=${id}&part=1`, { method: 'PUT', body: bytes(1000) });
    const wrong = await post(`song=${song}&op=commit`, { id });
    expect(wrong.status).toBe(400);
    expect((await wrong.json()).error).toMatch(/size/);
    await call(`song=${song}&id=${id}&part=1`, { method: 'PUT', body: bytes(1500) }); // fixed
    expect((await post(`song=${song}&op=commit`, { id })).status).toBe(200);
  });
  it('commit of an unknown or already published render is a conflict', async () => {
    expect((await post(`song=${song}&op=commit`, { id: '1700000000000-nope' })).status).toBe(409);
    const { id } = await upload(song);
    expect((await post(`song=${song}&op=commit`, { id })).status).toBe(409);
  });
  it('lists the render with its details, and serves the exact bytes part by part', async () => {
    const song2 = 'bytes1abcd';
    const data = Uint8Array.from({ length: 2097152 + 500 }, (_, i) => i % 251);
    const { id, meta } = await upload(song2, { preset: 'guitars', title: 'Chorus riff', songUpdated: 99 }, data);
    expect(meta).toMatchObject({ id, song: song2, preset: 'guitars', scoreHash: HASH, engine: 'hq1', by: 'Joe', bytes: data.length, parts: 2, mime: 'audio/mpeg', songUpdated: 99, title: 'Chorus riff', seconds: 12.5 });
    expect(typeof meta.at).toBe('number');
    const list = await (await call(`song=${song2}`)).json();
    expect(list.renders.map((r: any) => r.id)).toEqual([id]);
    const p0 = await call(`song=${song2}&id=${id}&part=0`);
    expect(p0.headers.get('content-type')).toBe('audio/mpeg');
    expect(p0.headers.get('cache-control')).toContain('immutable');
    const b0 = new Uint8Array(await p0.arrayBuffer()), b1 = new Uint8Array(await (await call(`song=${song2}&id=${id}&part=1`)).arrayBuffer());
    expect(b0.length).toBe(2097152);
    expect(b1.length).toBe(500);
    expect(Buffer.concat([b0, b1]).equals(Buffer.from(data))).toBe(true);
    expect((await call(`song=${song2}&id=${id}&part=2`)).status).toBe(400);
    expect((await call(`song=${song2}&id=1700000000000-none&part=0`)).status).toBe(404);
  });
  it('a render that is not committed cannot be listed or downloaded', async () => {
    const s3 = 'pending1abc';
    const { id } = await (await post(`song=${s3}&op=begin`, declare({ bytes: 5, parts: 1 }))).json();
    await call(`song=${s3}&id=${id}&part=0`, { method: 'PUT', body: bytes(5) });
    expect((await (await call(`song=${s3}`)).json()).renders).toEqual([]);
    expect((await call(`song=${s3}&id=${id}&part=0`)).status).toBe(404);
  });
});

describe('renders function: keep the last 3, latest per song, delete', () => {
  const song = 'prune1abcd';
  it('keeps the newest 3 renders and removes the parts of older ones', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) { ids.push((await upload(song, { title: `take ${i}` }, bytes(1000 + i))).id); await wait(5); }
    const list = (await (await call(`song=${song}`)).json()).renders as any[];
    expect(list.map((r) => r.id)).toEqual([ids[4], ids[3], ids[2]]);
    expect((await call(`song=${song}&id=${ids[0]}&part=0`)).status).toBe(404);
    expect((await call(`song=${song}&id=${ids[1]}&part=0`)).status).toBe(404);
    expect((await call(`song=${song}&id=${ids[2]}&part=0`)).status).toBe(200);
    // the old parts are really gone from the store, not only hidden
    const { renderStore } = await import('../netlify/lib/renders');
    const { blobs } = await renderStore().list({ prefix: `r/${song}/` });
    expect(blobs.some((b) => b.key.includes(ids[0]) || b.key.includes(ids[1]))).toBe(false);
    expect(blobs.filter((b) => b.key.endsWith('/meta')).length).toBe(3);
  });
  it('?latest=1 gives the newest render of each song', async () => {
    const a = await upload('latesta1bc', { title: 'A' });
    await wait(5);
    const b = await upload('latesta1bc', { title: 'A2' });
    const c = await upload('latestb1bc', { title: 'B' });
    const { bySong } = await (await call('latest=1')).json();
    expect(bySong['latesta1bc'].id).toBe(b.id);
    expect(bySong['latesta1bc'].id).not.toBe(a.id);
    expect(bySong['latestb1bc'].id).toBe(c.id);
  });
  it('deleting a render updates latest, and the last delete clears it', async () => {
    const s = 'delete1abc';
    const a = await upload(s); await wait(5);
    const b = await upload(s);
    expect((await call(`song=${s}&id=${b.id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await (await call('latest=1')).json()).bySong[s].id).toBe(a.id);
    expect((await call(`song=${s}&id=${a.id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await (await call('latest=1')).json()).bySong[s]).toBeUndefined();
    expect((await (await call(`song=${s}`)).json()).renders).toEqual([]);
  });
  it('renders of different songs do not touch each other', async () => {
    const x = await upload('iso1abcdef'), y = await upload('iso2abcdef');
    expect((await call(`song=iso1abcdef&id=${y.id}&part=0`)).status).toBe(404);
    expect((await call(`song=iso2abcdef&id=${y.id}&part=0`)).status).toBe(200);
    expect(x.id).not.toBe(y.id);
  });
  it('purgeRenders (Delete forever) erases a song\'s renders and its latest entry', async () => {
    const s = 'purge1abcd';
    await upload(s); await upload(s);
    await purge(s);
    expect((await (await call(`song=${s}`)).json()).renders).toEqual([]);
    expect((await (await call('latest=1')).json()).bySong[s]).toBeUndefined();
  });
});
