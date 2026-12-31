// The late game's big things: the tour bus, your own venue, the record label, the Underworld and the farewell tour.
// No DOM in here; the server uses it too. Nothing at the top level may use something from rules.ts (they import each other).
import { DECOS, MAX_BAND, STOPS, countOf, genreOf, isAway, levelOf, levelOfBuilding, lineupOf, newFarm, planGig, skillOf, stopOf, buildingOf, venueOf, type Farm, type GenreId, type How, type Item } from './rules';
import { cleanPlayer, type Player } from './late';
import { bandTitle, more } from './early';
import { pickHash } from './world';

const HOUR = 3_600_000, DAY = 24 * HOUR, T_MAX = 100_000_000_000_000;
const int = (v: any, lo: number, hi: number, d = lo) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d);
const str = (v: any, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max) : '');
const levelOfItem = (f: Farm, k: string) => { const i = buildingOf(f, k); return i ? levelOfBuilding(i) : 0; };

// ---------- the tour bus ----------
export interface Bus { paint: number; stripe: number }
export const BUS = { paints: 8, stripes: 4, faster: 0.7, pay: 1.1 };
export const cleanBus = (b: any): Bus => ({ paint: int(b?.paint, 0, BUS.paints - 1), stripe: int(b?.stripe, 0, BUS.stripes - 1) });
/** How many cities one trip can hold: two, and one more with every upgrade */
export const busStops = (f: Farm) => { const l = levelOfItem(f, 'bus'); return l ? l + 1 : 0; };
export function planTrip(f: Farm, cities: string[], ids: number[]) {
  const legs = cities.map((c) => stopOf(c)!).filter(Boolean).map((v) => ({ v, p: planGig(f, v, ids) }));
  const sum = (fn: (l: (typeof legs)[number]) => number) => legs.reduce((s, l) => s + fn(l), 0), n = Math.max(1, legs.length);
  return { pay: Math.round(sum((l) => l.p.pay) * BUS.pay), fans: sum((l) => l.p.fans), ms: Math.round(sum((l) => l.p.ms) * BUS.faster), xp: sum((l) => l.v.xp), rough: sum((l) => l.p.rough) / n, great: sum((l) => l.p.great) / n, min: Math.max(2, ...legs.map((l) => l.v.min)) };
}
export function startTrip(f: Farm, cities: string[], ids: number[], now: number, rand: () => number = Math.random): string {
  const list = [...new Set(cities)], crew = [...new Set(ids)];
  if (!busStops(f)) return 'You need the tour bus first';
  if (f.gig) return 'The band is already out';
  if (list.length < 2) return 'Pick at least two cities';
  if (list.length > busStops(f)) return `This bus makes it to ${busStops(f)} cities. Upgrade it to go further`;
  if (list.some((c) => !f.tour.includes(c))) return 'Play a city by itself before it goes on a tour';
  const p = planTrip(f, list, crew);
  if (crew.length < p.min) return `This tour needs at least ${p.min} zombies`;
  if (crew.length > MAX_BAND) return `${MAX_BAND} bunks, ${MAX_BAND} zombies`;
  if (crew.some((id) => { const z = f.zombies.find((q) => q.i === id); return !z || z.job || isAway(f, id); })) return 'Only zombies without a farm job can go';
  const r = rand(), how: How = r < p.rough ? 'rough' : r > 1 - p.great ? 'great' : 'good', k = how === 'rough' ? 0.7 : how === 'great' ? 1.4 : 1;
  f.gig = { v: list[0], stops: list, crew, t: now, d: p.ms, how, pay: Math.round(p.pay * k), fans: Math.round(p.fans * k) };
  return '';
}

// ---------- your own venue ----------
export interface Show { name: string; band: Player[]; price: number; t: number; d: number; crowd: number; pay: number; by?: string }
export interface Club { n: number; best: number; show?: Show }
export const CLUB = { names: ['Club', 'Theater', 'Arena'], cap: [150, 400, 1000], prices: [{ name: 'Cheap', coins: 6, pull: 1.3 }, { name: 'Fair', coins: 10, pull: 1 }, { name: 'Steep', coins: 16, pull: 0.66 }], ms: 4 * HOUR };
const ACT_NAMES = ['Gravel Mouth Choir', 'Wet Cement Boys', 'Moss Boss', 'Nine Flat Tires', 'Cryptid Forecast', 'Basement Goblins', 'Ugly Sweater Party', 'Static Nana', 'Porch Possums', 'Lukewarm Pizza', 'Tax Season', 'Haunted Carpet', 'Broken Capo Club', 'Mildly Cursed', 'Feral Accordion', 'Two Left Amps', 'Ghost of a Goldfish', 'Sweatpants Funeral'];
const GENRE_IDS: GenreId[] = ['thrash', 'black', 'doom', 'hair', 'nu', 'prog', 'beat', 'hard', 'emo', 'scene'];
export interface Bill { key: string; name: string; band: Player[]; draw: number; fee: number }
/** Three bands ask for a show every day */
export function billsToday(f: Farm, now: number): Bill[] {
  const day = Math.floor(now / DAY), lv = Math.max(1, levelOfItem(f, 'venue'));
  return [0, 1, 2].map((k) => {
    const h = pickHash(day, k + 5), draw = 0.7 + ((h >>> 3) % 9) / 10, g = GENRE_IDS[(h >>> 5) % 10];
    return { key: `npc${k}`, name: ACT_NAMES[(day * 3 + k) % ACT_NAMES.length], draw, fee: Math.round(150 * lv * draw * draw),
      band: (['vocals', 'guitar', 'bass', 'drums'] as const).map((part, n) => ({ name: part, look: pickHash(h, n) % 9999, part, xp: 100, ...(n === 0 || n === 1 ? { g } : {}) })) };
  });
}
export const skillIn = (band: Player[]) => (band.length ? band.reduce((s, z) => s + skillOf(z.xp), 0) / band.length : 0);
export const ownBill = (f: Farm): Bill => ({ key: 'own', name: bandTitle(f, 'Your farm').replace('Your farm’s band', 'Your band'), band: lineupOf(f).map((z) => cleanPlayer(z)!), draw: 0.4 + skillIn(lineupOf(f) as Player[]) * 0.04, fee: 0 });
export const friendBill = (name: string, band: Player[], key: string): Bill => ({ key, name, band, draw: 0.8 + skillIn(band) * 0.08, fee: friendFee(band) });
/** What a friend's band gets for a night: the same sum the host pays */
export const friendFee = (band: Player[]) => 300 + Math.round(skillIn(band) * 100);
export function crowdFor(f: Farm, b: Bill, price: number) {
  const lv = Math.max(1, levelOfItem(f, 'venue')), cap = CLUB.cap[lv - 1], p = CLUB.prices[price] ?? CLUB.prices[1];
  return { cap, want: Math.round((50 + Math.min(5_000, f.fans) * 0.06) * b.draw * p.pull * [1, 1.35, 2][lv - 1]), coins: p.coins };
}
export function openDoors(f: Farm, b: Bill, price: number, now: number, rand: () => number = Math.random): string {
  const m = more(f);
  if (!levelOfItem(f, 'venue')) return 'You need a venue first';
  if (m.club?.show) return 'There is a show on already';
  if (!b.band.length) return 'They have no band yet';
  if (f.coins < b.fee) return 'Not enough coins';
  const c = crowdFor(f, b, price), crowd = Math.min(c.cap, Math.round(c.want * (0.85 + rand() * 0.3)));
  f.coins -= b.fee;
  m.club ??= { n: 0, best: 0 };
  m.club.show = { name: b.name, band: b.band.slice(0, MAX_BAND), price: int(price, 0, 2), t: now, d: CLUB.ms, crowd, pay: crowd * c.coins };
  return '';
}
export const showDone = (f: Farm, now: number) => { const s = f.more?.club?.show; return !!s && now >= s.t + s.d; };
export function closeShow(f: Farm, now: number): (Show & { record: boolean; full: boolean }) | null {
  const c = f.more?.club, s = c?.show;
  if (!c || !s || !showDone(f, now)) return null;
  const record = s.crowd > c.best, full = s.crowd >= CLUB.cap[Math.max(1, levelOfItem(f, 'venue')) - 1];
  f.coins += s.pay; f.stats.earned += s.pay; f.fans += Math.round(s.crowd / 10); f.xp += 30;
  c.n++; c.best = Math.max(c.best, s.crowd);
  delete c.show;
  return { ...s, record, full };
}

// ---------- the record label ----------
export interface Signed { key: number; name: string; g: GenreId; look: number; tal: number; hype: number; t: number; last: number; inv: number; hits: number }
export interface Label { t: number; hits: number; acts: Signed[]; seen: number[] }
export const LABEL = { cost: 80_000, albums: 3, roster: 4, contract: 14 * DAY, rest: 8 * HOUR, hours: 24, hit: 12_000 };
export const PUSHES = [
  { id: 'radio', name: 'Radio push', cost: 1_000, lo: 5, hi: 11 },
  { id: 'video', name: 'Music video', cost: 4_000, lo: 11, hi: 24 },
  { id: 'tour', name: 'Tour support', cost: 10_000, lo: 22, hi: 44 },
];
const BAND_A = ['Rusty', 'Velvet', 'Midnight', 'Soggy', 'Electric', 'Tiny', 'Forbidden', 'Second-hand', 'Screaming', 'Polite'], BAND_B = ['Coffins', 'Raccoons', 'Lawnmowers', 'Prophets', 'Toasters', 'Widows', 'Pigeons', 'Swamp', 'Uncles', 'Thunder'];
export interface Prospect { key: number; name: string; g: GenreId; look: number; tal: number; buzz: number; fee: number }
/** Three new bands a day. Buzz is what people say about them; how good they really are shows later. */
export function prospects(now: number): Prospect[] {
  const day = Math.floor(now / DAY);
  return [0, 1, 2].map((k) => {
    const h = pickHash(day * 7 + 3, k + 31), tal = 1 + (h % 5), buzz = Math.max(1, Math.min(5, tal + ((h >>> 4) % 3) - 1));
    return { key: day * 10 + k, name: `${BAND_A[(h >>> 3) % 10]} ${BAND_B[(h >>> 7) % 10]}`, g: GENRE_IDS[(h >>> 5) % 10], look: h % 9999, tal, buzz, fee: 1_500 + buzz * 1_500 };
  });
}
export function foundLabel(f: Farm, now: number): string {
  if (more(f).label) return 'You have a label already';
  if (f.albums.length < LABEL.albums) return `Release ${LABEL.albums} records first`;
  if (f.coins < LABEL.cost) return 'Not enough coins';
  f.coins -= LABEL.cost; f.xp += 400;
  f.more!.label = { t: now, hits: 0, acts: [], seen: [] };
  return '';
}
export function signBand(f: Farm, p: Prospect, now: number): string {
  const l = f.more?.label;
  if (!l) return 'Start the label first';
  if (l.acts.length >= LABEL.roster) return `${LABEL.roster} bands is all one label can handle`;
  if (l.seen.includes(p.key)) return 'They signed already';
  if (f.coins < p.fee) return 'Not enough coins';
  f.coins -= p.fee;
  l.seen = [...l.seen, p.key].slice(-12);
  l.acts.push({ key: p.key, name: p.name, g: p.g, look: p.look, tal: p.tal, hype: 10 + p.buzz * 4, t: now, last: now, inv: 0, hits: 0 });
  return '';
}
export const cutPerHour = (a: Signed) => Math.round(10 + a.hype * a.tal * 0.8);
export const cutNow = (a: Signed, now: number) => Math.floor(cutPerHour(a) * Math.min(LABEL.hours, Math.max(0, Math.min(now, a.t + LABEL.contract) - a.last) / HOUR));
export const cutsDue = (f: Farm, now: number) => (f.more?.label?.acts ?? []).reduce((s, a) => s + cutNow(a, now), 0);
/** Takes the label's cut. Hype cools down a little meanwhile, and bands whose contract is over move on. */
export function takeCuts(f: Farm, now: number): { coins: number; left: string[] } {
  const l = f.more?.label, out = { coins: 0, left: [] as string[] };
  if (!l) return out;
  for (const a of l.acts) {
    const n = cutNow(a, now), h = Math.floor((now - a.last) / (8 * HOUR));
    if (n > 0) { out.coins += n; a.hype = Math.max(5, a.hype - h); a.last = now; }
  }
  out.left = l.acts.filter((a) => now >= a.t + LABEL.contract).map((a) => a.name);
  l.acts = l.acts.filter((a) => now < a.t + LABEL.contract);
  f.coins += out.coins; f.stats.earned += out.coins;
  return out;
}
export function pushBand(f: Farm, key: number, id: string, now: number, rand: () => number = Math.random): { why: string; up?: number; hit?: number } {
  const a = f.more?.label?.acts.find((q) => q.key === key), p = PUSHES.find((q) => q.id === id);
  if (!a || !p) return { why: 'They moved on' };
  if (now - a.inv < LABEL.rest) return { why: `${a.name} are resting. Try again later` };
  if (f.coins < p.cost) return { why: 'Not enough coins' };
  f.coins -= p.cost; a.inv = now;
  const n = cutNow(a, now); f.coins += n; f.stats.earned += n; a.last = now;
  const up = Math.round((p.lo + rand() * (p.hi - p.lo)) * (0.55 + a.tal * 0.15));
  a.hype += up;
  if (a.hype < 100) return { why: '', up };
  const hit = LABEL.hit + a.tal * LABEL.hit;
  a.hype = 55; a.hits++; f.more!.label!.hits++;
  f.coins += hit; f.stats.earned += hit; f.fans += 150; f.xp += 150;
  return { why: '', up, hit };
}

// ---------- the Underworld ----------
export interface Under { size: number; items: Item[] }
export const UNDER_LAND = [{ size: 8, cost: 0 }, { size: 10, cost: 120_000 }, { size: 12, cost: 300_000 }];
export const UNDER_PLOTS = 24, UNDER_LEVEL = 15;
export type Realm = 'under';
/** The farm below, as a farm: its own land and what stands on it, the same purse, crew and everything else */
export function underOf(f: Farm): Farm {
  more(f).under ??= { size: 8, items: [6, 7].flatMap((y, r) => [2, 3, 4].map((x, k) => ({ i: f.seq + r * 3 + k, k: 'plot' as const, x, y: y - 3 }))) };
  for (const it of f.more!.under!.items) f.seq = Math.max(f.seq, it.i + 1);
  return new Proxy(f, {
    get: (t, k) => (k === 'items' || k === 'size' ? t.more!.under![k] : k === 'realm' ? 'under' : k === 'up' ? t : (t as any)[k]),
    set: (t, k, v) => { if (k === 'items' || k === 'size') (t.more!.under as any)[k] = v; else (t as any)[k] = v; return true; },
  });
}

// ---------- the farewell tour ----------
export const FAREWELL = { level: 20, each: 0.1, most: 5, coins: 5_000 };
/** What past farewells add to crop and gig money, for good */
export const fareBonus = (f: Farm) => Math.min(FAREWELL.most, f.more?.fare ?? 0) * FAREWELL.each;
export function farewellNeeds(f: Farm): { text: string; ok: boolean }[] {
  return [
    { text: `Reach level ${FAREWELL.level}`, ok: levelOf(f.xp).level >= FAREWELL.level },
    { text: 'Play every city on the world tour', ok: f.tour.length >= STOPS.length },
    { text: 'Own the festival main stage', ok: countOf(f, 'stage') > 0 },
    { text: 'Everyone home: no gig, recording or show under way', ok: !f.gig && !f.rec && !f.more?.club?.show },
  ];
}
/** One last show, then an empty lot again. What makes someone a legend stays: see the list in lateui.ts, and keep both the same. */
export function farewell(f: Farm, keep: number, rand: () => number = Math.random): string {
  const miss = farewellNeeds(f).find((n) => !n.ok);
  if (miss) return `First: ${miss.text.toLowerCase()}`;
  const star = f.zombies.find((z) => z.i === keep);
  if (!star) return 'Pick who stays with you';
  const fresh = newFarm(rand), m = more(f);
  for (const it of [...f.items, ...(m.under?.items ?? [])]) if (DECOS.find((d) => d.id === it.k)?.gig && it.k !== 'statue' && it.k !== 'junk') f.stash[it.k as 'gold'] = (f.stash[it.k as 'gold'] ?? 0) + 1;
  for (const d of DECOS) if (!d.gig) delete f.stash[d.id];
  m.fare = (m.fare ?? 0) + 1;
  delete star.job; delete star.b;
  f.items = fresh.items.map((i) => ({ ...i, i: f.seq++ }));
  f.size = fresh.size;
  f.zombies = [star];
  f.coins = FAREWELL.coins * m.fare;
  f.xp = 0; f.fans = Math.round(f.fans * 0.1); f.bag = {};
  delete m.under; delete m.club; delete m.busk; delete m.orders; delete f.till; delete f.prac;
  return '';
}

// ---------- saves ----------
export function cleanBig(f: Farm, raw: any, cleanItems: (into: Farm, items: any[]) => void): void {
  const r = raw.more, m = f.more;
  if (!r || !m) return;
  if (r.bus) m.bus = cleanBus(r.bus);
  if (r.club && typeof r.club === 'object') {
    m.club = { n: int(r.club.n, 0, 1e9), best: int(r.club.best, 0, 1e6) };
    const s = r.club.show, band = Array.isArray(s?.band) ? s.band.slice(0, MAX_BAND).map(cleanPlayer).filter((p: any): p is Player => !!p) : [];
    if (s && band.length) m.club.show = { name: str(s.name, 40) || 'A band', band, price: int(s.price, 0, 2), t: int(s.t, 0, T_MAX), d: int(s.d, 0, CLUB.ms, CLUB.ms), crowd: int(s.crowd, 0, 1_000), pay: int(s.pay, 0, 16_000) };
  }
  if (r.label && typeof r.label === 'object') m.label = {
    t: int(r.label.t, 0, T_MAX), hits: int(r.label.hits, 0, 1e6), seen: (Array.isArray(r.label.seen) ? r.label.seen : []).filter((n: any) => Number.isInteger(n)).slice(-12),
    acts: (Array.isArray(r.label.acts) ? r.label.acts : []).slice(0, LABEL.roster).filter((a: any) => a && genreOf(a.g)).map((a: any): Signed => ({
      key: int(a.key, 0, 1e9), name: str(a.name, 30) || 'A band', g: a.g, look: int(a.look, 0, 9999), tal: int(a.tal, 1, 5), hype: int(a.hype, 0, 100), t: int(a.t, 0, T_MAX), last: int(a.last, 0, T_MAX), inv: int(a.inv, 0, T_MAX), hits: int(a.hits, 0, 1e6) })) };
  if (r.under && Array.isArray(r.under.items)) {
    m.under = { size: UNDER_LAND.some((l) => l.size === r.under.size) ? r.under.size : 8, items: [] };
    cleanItems(underOf(f), r.under.items);
  }
}
export { venueOf };
