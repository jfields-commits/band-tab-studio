// Sends the band sign-in token with every request to our own /api.
import { DEMO } from './base';

const KEY = 'bts-token';
export const setToken = (t: string | null) => { try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch { /* ignore */ } };
const getToken = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const orig = window.fetch.bind(window);
window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  // the demo has no server: its answers come from this browser (src/demo/server.ts)
  if (DEMO && url.startsWith('/api/')) return import('./demo/server').then((m) => m.handle(url, { method: init?.method, body: init?.body }));
  const t = getToken();
  if (t && (url.startsWith('/api/') || url.startsWith(location.origin + '/api/'))) {
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set('authorization', 'Bearer ' + t);
    return orig(input, { ...init, headers, credentials: 'same-origin' });
  }
  return orig(input, init);
};
