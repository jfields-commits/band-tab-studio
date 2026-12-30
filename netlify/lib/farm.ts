import { createHash, createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { env, isTestSite } from './auth';

// Who owns a farm. A farm has a permanent id; the name on it is only a label. The owner proves it once per device with a
// 4-digit PIN and then keeps a key for that farm on the device, so signing in to Tabulous under another name changes nothing.
export interface Owner { name: string; salt: string; hash: string; epoch: number; made: number }

export const newId = () => randomBytes(9).toString('base64url');
export const idOk = (k: unknown): k is string => typeof k === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(k);
export const pinOk = (p: unknown): p is string => typeof p === 'string' && /^\d{4}$/.test(p);
export const randomPin = () => String(randomInt(0, 10_000)).padStart(4, '0');
export const farmName = (v: unknown) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().replace(/\s+/g, ' ').slice(0, 24) : '');

const hashPin = (pin: string, salt: string) => scryptSync(pin, salt, 32).toString('base64url');
const same = (a: string, b: string) => { const x = createHash('sha256').update(a).digest(), y = createHash('sha256').update(b).digest(); return timingSafeEqual(x, y); };
/** Changing the PIN raises the epoch, which ends every key given out before */
export function setPin(o: Pick<Owner, 'name' | 'made'> & Partial<Owner>, pin: string): Owner {
  const salt = randomBytes(12).toString('base64url');
  return { name: o.name, made: o.made, salt, hash: hashPin(pin, salt), epoch: (o.epoch ?? 0) + 1 };
}
export const checkPin = (o: Owner, pin: string) => same(hashPin(pin, o.salt), o.hash);

const secret = () => env('SESSION_SECRET') || (isTestSite() ? 'open-test-site' : '');
export const farmToken = (id: string, o: Owner) => createHmac('sha256', secret()).update(`farm|${id}|${o.epoch}|${o.salt}`).digest('base64url');
export const checkToken = (id: string, o: Owner, key: string) => !!secret() && same(farmToken(id, o), key);
