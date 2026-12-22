import { afterEach, beforeEach, describe, expect, it } from 'vitest';
// @ts-ignore .mts import path is fine for vite, tsc needs the extension flag
import auth from '../netlify/functions/auth.mts';
import { requireSession } from '../netlify/lib/auth';

const TEST = '65f1fd6d-691c-4e7a-ad4a-0d6dacb91935';
const LIVE = 'cacfaf0b-fb61-43f2-9a2d-4c30954f554b';
const KEYS = ['SITE_ID', 'BAND_PASSCODE', 'SESSION_SECRET'];
const old: Record<string, string | undefined> = {};
beforeEach(() => { for (const k of KEYS) { old[k] = process.env[k]; delete process.env[k]; } });
afterEach(() => { for (const k of KEYS) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; } });
const req = (headers = {}) => new Request('https://x.test/api/auth/me', { headers });

describe('passcode-free test site', () => {
  it('signs everyone in on the test site, with no passcode set', async () => {
    process.env.SITE_ID = TEST;
    expect(await (await auth(req())).json()).toEqual({ setup: true, user: 'Tester' });
    expect((await requireSession(req())).error).toBeUndefined();
  });
  it('keeps a chosen name on the test site', async () => {
    process.env.SITE_ID = TEST;
    const r = await auth(new Request('https://x.test/api/auth/rename', { method: 'POST', body: JSON.stringify({ name: 'Joe' }) }));
    const { token } = await r.json();
    expect((await (await auth(req({ authorization: `Bearer ${token}` }))).json()).user).toBe('Joe');
  });
  it.each([LIVE, undefined])('still needs the passcode when SITE_ID is %s', async (id) => {
    if (id) process.env.SITE_ID = id;
    expect((await requireSession(req())).error?.status).toBe(503);
    process.env.BAND_PASSCODE = 'p'; process.env.SESSION_SECRET = 's'.repeat(32);
    expect((await requireSession(req())).error?.status).toBe(401);
    expect(await (await auth(req())).json()).toEqual({ setup: true, user: null });
  });
});
