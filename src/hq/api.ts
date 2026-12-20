// Client for /api/renders: upload an HQ render in 2 MiB parts, list renders, download them part by part.
// (src/auth-fetch.ts adds the sign-in token to every /api request.)

export interface RenderMeta {
  id: string; song: string; preset: string; scoreHash: string; engine: string; at: number; by: string;
  seconds: number; bytes: number; parts: number; mime: string; songUpdated: number; title: string;
}
export interface RenderInfo { preset: string; scoreHash: string; engine: string; seconds: number; songUpdated: number; title: string }

export const PART_BYTES = 2 * 1024 * 1024;
const CACHE = 'bts-hq-v1';

async function ok(r: Response): Promise<Response> {
  if (r.ok) return r;
  let msg = '';
  try { msg = (await r.clone().json()).error ?? ''; } catch { /* not JSON */ }
  throw new Error(r.status === 401 ? 'auth' : msg || `HTTP ${r.status}`);
}
/** try a request up to 3 times (network errors and 5xx), with a short pause */
async function retry<T>(fn: () => Promise<T>, signal?: AbortSignal, tries = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    try { return await fn(); } catch (e) {
      last = e;
      if ((e as Error).name === 'AbortError' || /^(auth|bad|too|part too|not pending)/.test((e as Error).message)) throw e;
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw last;
}

export async function listRenders(song: string): Promise<RenderMeta[]> {
  const r = await ok(await fetch(`/api/renders?song=${song}`));
  return (await r.json()).renders as RenderMeta[];
}
/** the newest render of every song, keyed by song id */
export async function latestAll(): Promise<Record<string, RenderMeta>> {
  const r = await ok(await fetch('/api/renders?latest=1'));
  return (await r.json()).bySong as Record<string, RenderMeta>;
}
export async function deleteRender(song: string, id: string) {
  await ok(await fetch(`/api/renders?song=${song}&id=${id}`, { method: 'DELETE' }));
  await dropCached(id);
}

/** Upload an MP3 as parts of at most 2 MiB, then publish it. Each part is retried on its own. */
export async function uploadRender(song: string, blob: Blob, info: RenderInfo, onProgress: (frac: number) => void = () => {}, signal?: AbortSignal): Promise<RenderMeta> {
  const parts = Math.max(1, Math.ceil(blob.size / PART_BYTES));
  const begin = await retry(async () => ok(await fetch(`/api/renders?song=${song}&op=begin`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal,
    body: JSON.stringify({ ...info, bytes: blob.size, parts, mime: 'audio/mpeg' }),
  })), signal);
  const { id } = await begin.json();
  for (let n = 0; n < parts; n++) {
    const chunk = blob.slice(n * PART_BYTES, (n + 1) * PART_BYTES);
    await retry(async () => ok(await fetch(`/api/renders?song=${song}&id=${id}&part=${n}`, { method: 'PUT', headers: { 'content-type': 'audio/mpeg' }, body: chunk, signal })), signal);
    onProgress((n + 1) / (parts + 1));
  }
  const done = await retry(async () => ok(await fetch(`/api/renders?song=${song}&op=commit`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal, body: JSON.stringify({ id }),
  })), signal);
  onProgress(1);
  const meta = (await done.json()) as RenderMeta;
  void putCached(meta.id, blob);
  return meta;
}

// ---- downloads: parts -> Blob, kept in Cache Storage by render id (renders never change) ----
const cacheUrl = (id: string) => `/hq-render-cache/${id}`;
async function getCached(id: string): Promise<Blob | null> {
  try { const c = await caches.open(CACHE); const r = await c.match(cacheUrl(id)); return r ? await r.blob() : null; } catch { return null; }
}
async function putCached(id: string, blob: Blob) {
  try { const c = await caches.open(CACHE); await c.put(cacheUrl(id), new Response(blob, { headers: { 'content-type': 'audio/mpeg' } })); } catch { /* storage may be unavailable */ }
}
async function dropCached(id: string) { try { const c = await caches.open(CACHE); await c.delete(cacheUrl(id)); } catch { /* ignore */ } }
/** forget cached renders that are not in `keep` any more (the server keeps three per song) */
export async function pruneCached(keep: string[]) {
  try {
    const c = await caches.open(CACHE);
    for (const req of await c.keys()) { const id = req.url.split('/').pop()!; if (!keep.includes(id)) await c.delete(req); }
  } catch { /* ignore */ }
}

/** Download a render (from the cache when this device already has it) */
export async function fetchRender(song: string, meta: Pick<RenderMeta, 'id' | 'parts'>, onProgress: (frac: number) => void = () => {}, signal?: AbortSignal): Promise<Blob> {
  const hit = await getCached(meta.id);
  if (hit) { onProgress(1); return hit; }
  const out: Blob[] = [];
  for (let n = 0; n < meta.parts; n++) {
    const r = await retry(async () => ok(await fetch(`/api/renders?song=${song}&id=${meta.id}&part=${n}`, { signal })), signal);
    out.push(await r.blob());
    onProgress((n + 1) / meta.parts);
  }
  const blob = new Blob(out, { type: 'audio/mpeg' });
  void putCached(meta.id, blob);
  return blob;
}
