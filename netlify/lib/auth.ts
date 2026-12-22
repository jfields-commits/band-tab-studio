// Shared helpers for the band passcode session cookie.
const enc = new TextEncoder();
const COOKIE = 'bts_session';
const MAX_AGE = 60 * 60 * 24 * 60; // 60 days

export function env(name: string): string | undefined {
  // Netlify.env is available inside Netlify Functions; fall back to process.env locally
  const g = globalThis as any;
  return g.Netlify?.env?.get?.(name) ?? process.env[name];
}

// The private test site (tabulous-joe-preview) has no passcode: everyone who can open it is signed in as TEST_USER.
// Tied to that one Netlify project's id, so this code is harmless on the live site even after a merge to main.
const TEST_SITE_ID = '65f1fd6d-691c-4e7a-ad4a-0d6dacb91935';
const TEST_USER = 'Tester';
export const isTestSite = () => env('SITE_ID') === TEST_SITE_ID;
const secret = () => env('SESSION_SECRET') || (isTestSite() ? 'open-test-site' : '');

export function configOk() {
  return isTestSite() || Boolean(env('BAND_PASSCODE') && env('SESSION_SECRET'));
}

async function hmac(data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return Buffer.from(sig).toString('base64url');
}

export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function makeToken(name: string) {
  const payload = Buffer.from(JSON.stringify({ n: name.slice(0, 40), e: Date.now() + MAX_AGE * 1000 })).toString('base64url');
  return `${payload}.${await hmac(payload)}`;
}
export async function makeCookie(name: string, token?: string) {
  return `${COOKIE}=${token ?? (await makeToken(name))}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE}`;
}
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export async function session(req: Request): Promise<{ name: string } | null> {
  if (!configOk()) return null;
  // the app sends the sign-in token in a header; the cookie is a fallback
  const bearer = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  const raw = (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
  const tok = bearer || (raw ? raw.slice(COOKIE.length + 1) : '');
  const s = tok ? await verifyToken(tok) : null;
  if (s) return s;
  if (isTestSite()) return { name: TEST_USER };
  if (!tok) console.log('auth: no token');
  return null;
}

/** Check a sign-in token directly (used where a request can't carry headers, like a leave beacon) */
export async function verifyToken(tok: string): Promise<{ name: string } | null> {
  if (!configOk() || !tok) return null;
  const [payload, sig] = tok.split('.');
  if (!payload || !sig) { console.log('auth: malformed token'); return null; }
  if (!safeEqual(await hmac(payload), sig)) { console.log('auth: bad signature'); return null; }
  try {
    const d = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (d.e < Date.now()) return null;
    return { name: d.n };
  } catch { return null; }
}

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });

export async function requireSession(req: Request) {
  if (!configOk()) return { error: json({ error: 'setup', message: 'Set BAND_PASSCODE and SESSION_SECRET in Netlify, then redeploy.' }, 503) };
  const s = await session(req);
  if (!s) return { error: json({ error: 'auth' }, 401) };
  return { s };
}
