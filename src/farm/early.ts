// Early and mid game: the band's name and logo, busking, mail orders, the junk pile, specialties. No DOM in here; the server uses it too.
// rules.ts and this file import each other, so nothing at the top level here may use something from rules.ts.
import { CROPS, addFound, countOf, cropOf, isAway, itemAt, levelOf, skillOf, vibeOf, type Crop, type CropId, type DecoId, type Farm, type GenreId, type Item, type Part, type Zombie } from './rules';
import { pickHash, seasonAt } from './world';
import type { Bus, Club, Label, Under } from './big';

const MIN = 60_000, HOUR = 60 * MIN;
const int = (v: any, lo: number, hi: number, d = lo) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d);
const str = (v: any, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max) : '');
const T_MAX = 100_000_000_000_000;

/** Everything that came after version 3 of the save. A farm that never used any of it has none of it. */
export interface More {
  band?: Band;
  got?: Partial<Record<CropId, number>>; // harvested so far, for the orders
  orders?: Order[];
  sent?: number;
  busk?: Busk;
  junk?: number; // when the next pile turns up
  pep?: number; // pedal pepper colours picked since the last full set, one bit each
  myth?: string[];
  bus?: Bus;
  trips?: number;
  club?: Club;
  label?: Label;
  under?: Under;
  fare?: number; // farewell tours played
}
export const more = (f: Farm): More => (f.more ??= {});

// ---------- the band's name and logo ----------
export interface Logo { shape: number; mark: number; bg: number; ink: number }
export interface Band { name: string; logo: Logo; sign?: true } // sign: it stands by the road, only when someone wants it there
export const LOGO = { shapes: 5, marks: 10, bgs: 8, inks: 5 };
export const cleanLogo = (l: any): Logo => ({ shape: int(l?.shape, 0, LOGO.shapes - 1), mark: int(l?.mark, 0, LOGO.marks - 1), bg: int(l?.bg, 0, LOGO.bgs - 1), ink: int(l?.ink, 0, LOGO.inks - 1) });
export const cleanBand = (b: any): Band | null => { const name = str(b?.name, 24); return name ? { name, logo: cleanLogo(b.logo), ...(b.sign === true ? { sign: true as const } : {}) } : null; };
export function nameBand(f: Farm, name: string, logo: Logo, sign = false): string {
  const b = cleanBand({ name, logo, sign });
  if (!b) return 'Name the band first';
  more(f).band = b;
  return '';
}
/** What to call someone's band: its name, or whose it is */
export const bandTitle = (f: { more?: More } | undefined, who: string) => f?.more?.band?.name ?? `${who}’s band`;
/** Your own band in a sentence: its name, or the words that fit until it has one */
export const ourBand = (f: { more?: More }, until = 'the band') => f.more?.band?.name ?? until;
/** Things the crew says about the band now and then. A line that would get too long for a speech bubble is left out. */
export function bandLines(name: string): string[] {
  return [`${name} forever!`, `One more ${name} song?`, `I had a dream about ${name}`, `${name} needs a theme song`, `Is it ${name} o’clock yet?`, `${name}! ${name}!`, `My mom likes ${name} now`,
    `I wrote “${name}” on the barn`, `${name} should tune lower`, `Somebody hum the ${name} riff`, `${name} until I rot`, `Do we have ${name} socks yet?`].filter((l) => l.length <= 46);
}

// ---------- busking ----------
export interface Busk { z: number; t: number; c?: number }
export const BUSK = { hours: 6, slot: 5 * MIN, crowd: 100_000 };
export const buskRate = (f: Farm) => { const z = f.zombies.find((q) => q.i === f.more?.busk?.z); return z ? 40 + skillOf(z.xp) * 8 + Math.min(60, Math.round(vibeOf(f) / 10)) : 0; };
export function startBusk(f: Farm, id: number, now: number): string {
  const z = f.zombies.find((q) => q.i === id);
  if (!z) return 'That zombie is gone';
  if (more(f).busk) return 'Someone is playing by the road already';
  if (isAway(f, id)) return `${z.name} is busy with the band`;
  delete z.job; delete z.b;
  f.more!.busk = { z: id, t: now };
  return '';
}
export const buskNow = (f: Farm, now: number) => { const b = f.more?.busk; return b ? Math.floor(buskRate(f) * Math.min(BUSK.hours, Math.max(0, now - b.t) / HOUR)) : 0; };
export function takeTips(f: Farm, now: number): number {
  const n = buskNow(f, now);
  if (n > 0) { f.coins += n; f.stats.earned += n; f.more!.busk!.t = now; }
  return n;
}
export function stopBusk(f: Farm, now: number): number {
  const n = takeTips(f, now);
  if (f.more) delete f.more.busk;
  return n;
}
/** A crowd gathers for a minute and a half now and then. Its number, or null */
export function crowdNow(f: Farm, now: number): number | null {
  const b = f.more?.busk, n = Math.floor(now / BUSK.slot);
  return b && now % BUSK.slot < BUSK.crowd && pickHash(n, 77) % 5 < 2 && b.c !== n ? n : null;
}
export function workCrowd(f: Farm, now: number): number {
  const n = crowdNow(f, now), z = f.zombies.find((q) => q.i === f.more?.busk?.z);
  if (n === null || !z) return 0;
  const pay = 15 + skillOf(z.xp) * 6;
  f.more!.busk!.c = n;
  f.coins += pay; f.stats.earned += pay; f.fans += 1; f.xp += 2; z.xp += 1;
  return pay;
}

// ---------- mail orders ----------
/** A slot on the board. Without a crop it is empty until `at`. */
export interface Order { at: number; k?: CropId; n?: number; from?: number; pay?: number; xp?: number; rp?: 1; who?: number }
export const CLIENTS = ['A school band', 'Grandma’s book club', 'The bowling alley', 'A nervous drummer', 'The church bake sale', 'A guy named Todd', 'The local wizard', 'Mall Santa', 'A lost tour manager', 'The county fair', 'Old Mort’s cousin', 'A vampire (day shift)'];
export const ORDER = { fresh: 10 * MIN, skip: 20 * MIN };
const orderSlots = (f: Farm) => Math.min(3, levelOf(f.xp).level);
export function stockOrders(f: Farm, now: number, rand: () => number = Math.random): boolean {
  const m = more(f), list = (m.orders ??= []), level = levelOf(f.xp).level;
  let news = false;
  while (list.length < orderSlots(f)) list.push({ at: 0 });
  for (const o of list) {
    if (o.k || now < o.at) continue;
    const pool = CROPS.filter((c) => c.level <= level && !c.realm && c.id !== 'vest' && c.id !== 'amptree' && (!c.season || c.season === seasonAt(now)) && !list.some((q) => q.k === c.id));
    if (!pool.length) { o.at = now + 5 * MIN; continue; }
    const c = pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
    const [lo, hi] = c.id === 'melon' ? [1, 2] : c.ms < 5 * MIN ? [10, 16] : c.ms <= HOUR ? [6, 10] : c.ms <= 3 * HOUR ? [5, 8] : [3, 5];
    const n = lo + Math.floor(rand() * (hi - lo + 1));
    Object.assign(o, { at: now, k: c.id, n, from: m.got?.[c.id] ?? 0, pay: Math.round(n * c.sell * 0.6) + 20, xp: Math.round(n * c.xp * 0.5) + 5, who: Math.floor(rand() * CLIENTS.length) });
    if (rand() < 0.2) o.rp = 1;
    news = true;
  }
  return news;
}
export const orderHas = (f: Farm, o: Order) => (o.k ? Math.min(o.n!, (f.more?.got?.[o.k] ?? 0) - (o.from ?? 0)) : 0);
export const ordersReady = (f: Farm) => (f.more?.orders ?? []).filter((o) => o.k && orderHas(f, o) >= o.n!).length;
export function sendOrder(f: Farm, i: number, now: number): Order | null {
  const o = f.more?.orders?.[i];
  if (!o?.k || orderHas(f, o) < o.n!) return null;
  f.coins += o.pay!; f.stats.earned += o.pay!; f.xp += o.xp!;
  if (o.rp) f.rp++;
  f.more!.sent = (f.more!.sent ?? 0) + 1;
  f.more!.orders![i] = { at: now + ORDER.fresh };
  return o;
}
export function skipOrder(f: Farm, i: number, now: number) { if (f.more?.orders?.[i]?.k) f.more.orders[i] = { at: now + ORDER.skip }; }

// ---------- the junk pile ----------
export const JUNK = { every: 40 * HOUR, most: 3 };
export function dumpJunk(f: Farm, n: number, rand: () => number = Math.random, from = 0): number {
  let done = 0;
  for (let tries = 0; tries < 60 && done < n; tries++) {
    const x = Math.floor(rand() * f.size), y = Math.floor(rand() * f.size);
    if ((x < from && y < from) || itemAt(f, x, y)) continue;
    f.items.push({ i: f.seq++, k: 'junk', x, y });
    done++;
  }
  return done;
}
/** Someone dumps something on the lot every other day. Never more than a few at once. */
export function junkTime(f: Farm, now: number, rand: () => number = Math.random): boolean {
  const m = more(f);
  if (m.junk !== undefined && now < m.junk) return false;
  const first = m.junk === undefined, free = JUNK.most - countOf(f, 'junk');
  m.junk = now + JUNK.every;
  return free > 0 && dumpJunk(f, first ? Math.min(2, free) : 1, rand) > 0;
}
export interface Loot { coins?: number; rp?: number; seeds?: Crop; deco?: DecoId; n?: number }
export function clearJunk(f: Farm, id: number, rand: () => number = Math.random): Loot | null {
  const it = f.items.find((i) => i.i === id && i.k === 'junk');
  if (!it) return null;
  f.items = f.items.filter((i) => i !== it);
  f.xp += 3;
  const r = rand(), level = levelOf(f.xp).level;
  if (r < 0.5) { const coins = 15 + Math.floor(rand() * 30) + level * 5; f.coins += coins; f.stats.earned += coins; return { coins }; }
  if (r < 0.7) {
    const pool = CROPS.filter((c) => c.level <= level && !c.realm && !c.season && c.cost <= 150), c = pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
    f.bag[c.id] = (f.bag[c.id] ?? 0) + 3;
    return { seeds: c, n: 3 };
  }
  if (r < 0.9) {
    const [deco, n] = ([['vinyl', 4], ['fence', 5], ['lights', 1], ['lights', 1], ['amp', 1]] as [DecoId, number][])[Math.min(4, Math.floor(rand() * 5))];
    f.stash[deco] = (f.stash[deco] ?? 0) + n;
    return { deco, n };
  }
  f.rp++;
  return { rp: 1 };
}

// ---------- pedal peppers ----------
export const EFFECTS = [
  { name: 'Fuzz', color: '#ff7a1f' }, { name: 'Delay', color: '#3aa0ff' }, { name: 'Chorus', color: '#38d6c4' },
  { name: 'Wah', color: '#f04fd0' }, { name: 'Reverb', color: '#8f6bff' }, { name: 'Overdrive', color: '#5fd12f' },
];
export const PEPPERS = { coins: 1_500, rp: 1 };
export const effectOf = (it: Item) => pickHash(it.i, Math.floor((it.c?.t ?? 0) / 1000)) % EFFECTS.length;
/** Notes a colour down. True when that was the last one of the set, which pays out and starts over. */
export function pickEffect(f: Farm, e: number): boolean {
  const m = more(f);
  m.pep = (m.pep ?? 0) | (1 << e);
  if (m.pep !== (1 << EFFECTS.length) - 1) return false;
  m.pep = 0; f.coins += PEPPERS.coins; f.stats.earned += PEPPERS.coins; f.rp += PEPPERS.rp;
  return true;
}

// ---------- specialties ----------
export type PathId = 'shred' | 'riff' | 'groove' | 'low' | 'blast' | 'time' | 'scream' | 'front';
export const PATHS: { id: PathId; part: Part; name: string; note: string; color: string }[] = [
  { id: 'shred', part: 'guitar', name: 'Shredder', note: 'Scores more in every round of a battle', color: '#ff5d4a' },
  { id: 'riff', part: 'guitar', name: 'Riff machine', note: 'Gigs it plays pay 8% more', color: '#ffb52e' },
  { id: 'groove', part: 'bass', name: 'Groove', note: 'The band around it plays better, at gigs and in battles', color: '#a06bff' },
  { id: 'low', part: 'bass', name: 'Low end', note: 'Crops sell for 3% more (3 at most count)', color: '#5fd12f' },
  { id: 'blast', part: 'drums', name: 'Blast beats', note: 'Does farm jobs 30% faster', color: '#ff8a1f' },
  { id: 'time', part: 'drums', name: 'Timekeeper', note: 'Gigs it plays are over 12% sooner', color: '#3aa0ff' },
  { id: 'scream', part: 'vocals', name: 'Screamer', note: 'Gigs it plays win 20% more fans', color: '#f04fa0' },
  { id: 'front', part: 'vocals', name: 'Frontman', note: 'Records earn 10% more, festivals pay 15% more', color: '#ffe45c' },
];
export const PATH = { skill: 5, cost: 2_000 };
export const pathOf = (id: any) => PATHS.find((p) => p.id === id);
export const pathsIn = (band: { p?: PathId }[], id: PathId) => band.filter((z) => z.p === id).length;
export const canChoose = (z: Zombie) => !z.p && skillOf(z.xp) >= PATH.skill;
export function choosePath(f: Farm, id: number, path: PathId): string {
  const z = f.zombies.find((q) => q.i === id), p = pathOf(path);
  if (!z || !p || p.part !== z.part) return 'That’s not for this zombie';
  if (skillOf(z.xp) < PATH.skill) return `Zombies pick a specialty at skill ${PATH.skill}`;
  if (z.p === path) return '';
  if (z.p) { if (f.coins < PATH.cost) return 'Not enough coins'; f.coins -= PATH.cost; }
  z.p = path;
  return '';
}

// ---------- mythic zombies ----------
export type MythId = 'gloom' | 'frost' | 'cyber' | 'crush' | 'turbo' | 'wizard' | 'vamp' | 'dragon';
/** Two different rare genres, one secret hybrid. It has the talents of both. */
export const MYTHS: { id: MythId; of: [GenreId, GenreId]; name: string; hint: string; color: string }[] = [
  { id: 'gloom', of: ['doom', 'emo'], name: 'Gloomcore', hint: 'Something very slow that also writes poetry', color: '#7f8cff' },
  { id: 'frost', of: ['black', 'hair'], name: 'Glam frost', hint: 'Corpse paint, but make it hairspray', color: '#9fe8ff' },
  { id: 'cyber', of: ['nu', 'prog'], name: 'Cyber djent', hint: 'Baggy pants doing algebra', color: '#2ff0c0' },
  { id: 'crush', of: ['beat', 'hard'], name: 'Breakdown king', hint: 'Two pits collide', color: '#ff5d3a' },
  { id: 'turbo', of: ['thrash', 'scene'], name: 'Turbo party', hint: 'Fast riffs, brighter hair', color: '#ff4fd8' },
  { id: 'wizard', of: ['doom', 'prog'], name: 'Riff wizard', hint: 'A hood, and way too many strings', color: '#b36bff' },
  { id: 'vamp', of: ['black', 'emo'], name: 'Vampire ballad', hint: 'Only out at night, and sad about it', color: '#e0244f' },
  { id: 'dragon', of: ['hair', 'thrash'], name: 'Power dragon', hint: 'Big hair at 220 beats a minute', color: '#ffb01f' },
];
export const MYTH_COST = 5_000;
export const mythOf = (id: any) => MYTHS.find((m) => m.id === id);
export const mythFrom = (a: any, b: any) => MYTHS.find((m) => (m.of[0] === a && m.of[1] === b) || (m.of[0] === b && m.of[1] === a));
/** Has this genre's talent: its own, or as half of a mythic one */
export const hasG = (z: { g?: any }, g: GenreId) => z.g === g || !!mythOf(z.g)?.of.includes(g);
export function addMyth(f: Farm, id: string): boolean { const l = (more(f).myth ??= []); return l.includes(id) ? false : (l.push(id), true); }

// ---------- saves ----------
export function cleanEarly(f: Farm, raw: any): void {
  const r = raw.more, m: More = {};
  if (!r || typeof r !== 'object') return;
  f.more = m;
  const band = cleanBand(r.band);
  if (band) m.band = band;
  if (r.got && typeof r.got === 'object') { m.got = {}; for (const c of CROPS) if (r.got[c.id]) m.got[c.id] = int(r.got[c.id], 0, 1e9); }
  if (Array.isArray(r.orders)) m.orders = r.orders.slice(0, 3).map((o: any): Order => {
    const c = cropOf(o?.k), at = int(o?.at, 0, T_MAX);
    if (!c) return { at };
    return { at, k: c.id, n: int(o.n, 1, 50), from: int(o.from, 0, 1e9), pay: int(o.pay, 0, 100_000), xp: int(o.xp, 0, 10_000), who: int(o.who, 0, CLIENTS.length - 1), ...(o.rp ? { rp: 1 as const } : {}) };
  });
  for (const k of ['sent', 'trips'] as const) if (r[k]) m[k] = int(r[k], 0, 1e9);
  if (typeof r.junk === 'number') m.junk = int(r.junk, 0, T_MAX);
  if (r.pep) m.pep = int(r.pep, 0, 63);
  if (r.fare) m.fare = int(r.fare, 0, 99);
  if (Array.isArray(r.myth)) m.myth = MYTHS.map((q) => q.id as string).filter((id) => r.myth.includes(id));
  const b = r.busk;
  if (b && f.zombies.some((z) => z.i === b.z) && !f.gig?.crew.includes(b.z) && !f.rec?.crew.includes(b.z)) {
    m.busk = { z: b.z, t: int(b.t, 0, T_MAX), ...(typeof b.c === 'number' ? { c: int(b.c, 0, T_MAX) } : {}) };
    const z = f.zombies.find((q) => q.i === b.z)!;
    delete z.job; delete z.b;
  }
}
export { addFound };
