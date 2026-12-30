// Which farm this device plays, and its key. Not tied to the name someone signs in to Tabulous with.
import { DEMO } from '../base';

const KEY = 'bts-farm-key';
export interface FarmKey { id: string; key: string; name: string }
let memory: FarmKey | null = null; // when the browser won't store anything

export function farmKey(): FarmKey | null {
  if (DEMO) return { id: 'you', key: 'demo', name: 'You' };
  try { const k = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (k?.id && k.key) return k; } catch { /* fall through */ }
  return memory;
}
export function setFarmKey(k: FarmKey | null) {
  memory = k;
  try { if (k) localStorage.setItem(KEY, JSON.stringify(k)); else localStorage.removeItem(KEY); } catch { /* kept in memory */ }
}
export async function farmCall(path = '', init?: RequestInit): Promise<{ status: number; body: any }> {
  const k = farmKey();
  // a request that never answers must not hold up the next save
  const r = await fetch('/api/farm' + path, { signal: AbortSignal.timeout?.(20_000), ...init, headers: { 'content-type': 'application/json', ...(k ? { 'x-farm': `${k.id}.${k.key}` } : {}) } });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
export const farmPost = (body: unknown) => farmCall('', { method: 'POST', body: JSON.stringify(body) });

/** Crops ready on this device's own farm, from the copy kept here: for the dot on the Games button, without asking the server */
export function readyCrops(now = Date.now()): number {
  try {
    const k = farmKey(), d = k && JSON.parse(localStorage.getItem('bts-farm-' + k.id) ?? 'null');
    return (d?.farm?.items ?? []).filter((i: any) => i.c && now + (Number(d.skew) || 0) >= i.c.t + i.c.d).length;
  } catch { return 0; }
}
