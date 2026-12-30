import type { Config, Context } from '@netlify/functions';
import { getStore } from '@netlify/blobs';
import { configOk, env, json, makeCookie, makeToken, clearCookie, safeEqual, session } from '../lib/auth';

const LIMIT = 8; // wrong tries allowed per 15 minutes per connection
const WINDOW = 15 * 60_000;

export default async (req: Request, context?: Context) => {
  const url = new URL(req.url);
  const action = url.pathname.split('/').pop();
  if (action === 'me') {
    if (!configOk()) return json({ setup: false });
    const s = await session(req);
    return json({ setup: true, user: s?.name ?? null });
  }
  if (action === 'logout') return json({ ok: true }, 200, { 'set-cookie': clearCookie() });
  if (action === 'rename' && req.method === 'POST') {
    const s = await session(req);
    if (!s) return json({ error: 'auth' }, 401);
    const { name } = await req.json().catch(() => ({}));
    const who = (typeof name === 'string' && name.trim().slice(0, 40)) || s.name;
    const token = await makeToken(who);
    return json({ ok: true, user: who, token }, 200, { 'set-cookie': await makeCookie(who, token) });
  }
  if (action === 'login' && req.method === 'POST') {
    if (!configOk()) return json({ error: 'setup' }, 503);
    const { passcode, name } = await req.json().catch(() => ({}));
    const ip = (context?.ip || req.headers.get('x-nf-client-connection-ip') || 'unknown').replace(/[^0-9a-fA-F:.]/g, '');
    const store = getStore({ name: 'band-tabs', consistency: 'strong' });
    const key = `rl/${ip}`;
    const rl: any = (await store.get(key, { type: 'json' })) ?? { n: 0, t: Date.now() };
    if (Date.now() - rl.t > WINDOW) { rl.n = 0; rl.t = Date.now(); }
    if (rl.n >= LIMIT) return json({ error: 'Too many wrong tries. Wait 15 minutes and try again.' }, 429);
    // small delay to slow down guessing
    await new Promise((r) => setTimeout(r, 500));
    if (typeof passcode !== 'string' || !safeEqual(passcode.trim(), (env('BAND_PASSCODE') ?? '').trim())) {
      rl.n++;
      await store.setJSON(key, rl);
      return json({ error: 'Wrong passcode' }, 401);
    }
    if (rl.n) await store.delete(key);
    const who = (typeof name === 'string' && name.trim().slice(0, 40)) || 'Bandmate';
    const token = await makeToken(who);
    return json({ ok: true, user: who, token }, 200, { 'set-cookie': await makeCookie(who, token) });
  }
  return json({ error: 'not found' }, 404);
};

export const config: Config = { path: ['/api/auth/me', '/api/auth/login', '/api/auth/logout', '/api/auth/rename'] };
