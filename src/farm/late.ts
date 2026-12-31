// Late game: records, festival day and the Hall of Fame. No DOM in here; the server uses it too.
// rules.ts and this file import each other, so nothing at the top level here may use something from rules.ts.
import { bandTitle, pathOf, pathsIn, type PathId } from './early';
import { MAX_BAND, countOf, decoOf, fits, genreOf, isAway, levelOfBuilding, lineupOf, skillOf, type Farm, type GenreId, type Part, type Wear, type Zombie } from './rules';

const HOUR = 60 * 60_000, DAY = 24 * HOUR, PARTS_: Part[] = ['guitar', 'bass', 'drums', 'vocals'];
const int = (v: any, lo: number, hi: number, d = lo) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d);
const str = (v: any, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max) : '');
const T_MAX = 100_000_000_000_000;

/** Someone in a band, without their farm life */
export interface Player { name: string; look: number; part: Part; xp: number; g?: GenreId; wear?: Wear; p?: PathId }
export function cleanPlayer(raw: any): Player | null {
  if (!raw || typeof raw !== 'object') return null;
  const g = genreOf(raw.g)?.id, wear: Record<string, string> = {};
  if (raw.wear && typeof raw.wear === 'object') for (const s of ['hat', 'shirt', 'face', 'axe']) { const w = str(raw.wear[s], 20); if (/^[a-z]+$/.test(w)) wear[s] = w; }
  return { name: str(raw.name, 16) || 'Zombie', look: int(raw.look, 0, 9999), part: PARTS_.includes(raw.part) ? raw.part : 'guitar', xp: int(raw.xp, 0, 1_000_000), ...(g ? { g } : {}), ...(Object.keys(wear).length ? { wear } : {}), ...(pathOf(raw.p) ? { p: raw.p } : {}) };
}

// ---------- records ----------
export interface Cover { bg: number; art: number; pat: number }
export interface Session { kind: string; name: string; cover: Cover; crew: number[]; t: number; d: number; q: number; fans: number }
export interface Album { i: number; name: string; kind: string; cover: Cover; t: number; q: number; total: number; paid: number; fans: number; by: string[]; star?: Player }
export const RECORDS = [
  { id: 'demo', name: 'Demo tape', note: 'Recorded in one take', cost: 1_500, ms: 3 * HOUR, min: 2, fans: 15 },
  { id: 'ep', name: 'EP', note: 'Five songs, no skips', cost: 6_000, ms: 8 * HOUR, min: 3, fans: 60 },
  { id: 'album', name: 'Full album', note: 'The one they’ll remember', cost: 20_000, ms: 20 * HOUR, min: 4, fans: 200 },
];
export const recordOf = (id: any) => RECORDS.find((r) => r.id === id);
export const ROYALTY_MS = 7 * DAY;
export const MAX_ALBUMS = 60;
export const COVER = { bgs: 8, arts: 10, pats: 4 };
export const cleanCover = (c: any): Cover => ({ bg: int(c?.bg, 0, COVER.bgs - 1), art: int(c?.art, 0, COVER.arts - 1), pat: int(c?.pat, 0, COVER.pats - 1) });
const studioLevel = (f: Farm) => { const s = f.items.find((i) => i.k === 'studio'); return s ? levelOfBuilding(s) : 0; };

export function planRecord(f: Farm, kind: string, ids: number[]) {
  const r = recordOf(kind)!, lv = Math.max(1, studioLevel(f)), band = f.zombies.filter((z) => ids.includes(z.i));
  const parts = new Set(band.map((z) => z.part)).size, skill = band.length ? band.reduce((s, z) => s + skillOf(z.xp), 0) / band.length : 0;
  const same = band.length > 1 && !!band[0].g && band.every((z) => z.g === band[0].g);
  const score = 0.5 + (skill / 10) * 2.4 + (Math.max(0, parts - 1) / 3) * 0.9 + (lv - 1) * 0.35 + (same ? 0.35 : 0);
  const stars = (s: number) => Math.max(1, Math.min(5, Math.round(s)));
  return { parts, skill, same, score, lo: stars(score), hi: stars(score + 0.9), ms: Math.round(r.ms * (1 - (lv - 1) * 0.15)) };
}
/** What a record pays over its first week, before anyone hears it: always more than it cost */
export const royaltiesFor = (cost: number, q: number) => Math.round(cost * (0.8 + 0.45 * q));

export function startRecord(f: Farm, kind: string, name: string, cover: Cover, ids: number[], now: number, rand: () => number = Math.random): string {
  const r = recordOf(kind), crew = [...new Set(ids)];
  if (!r) return 'No such record';
  if (!studioLevel(f)) return 'Build a studio first';
  if (f.rec) return 'The studio is taken';
  if (f.albums.length >= MAX_ALBUMS) return `${MAX_ALBUMS} records is all the shelf holds`;
  const title = str(name, 28);
  if (!title) return 'Name the record first';
  if (crew.length < r.min) return `${r.name}: at least ${r.min} zombies`;
  if (crew.length > MAX_BAND) return `${MAX_BAND} zombies is the most that fit in the studio`;
  for (const id of crew) {
    const z = f.zombies.find((q) => q.i === id);
    if (!z || z.job) return 'Only zombies without a farm job can record';
    if (isAway(f, id)) return `${z.name} is away`;
  }
  if (f.coins < r.cost) return 'Not enough coins';
  const p = planRecord(f, kind, crew);
  f.coins -= r.cost;
  const q = Math.max(1, Math.min(5, Math.round(p.score + rand() * 0.9)));
  f.rec = { kind, name: title, cover: cleanCover(cover), crew, t: now, d: p.ms, q, fans: Math.round(r.fans * (0.5 + q * 0.3)) };
  return '';
}
export const recordDone = (f: Farm, now: number) => !!f.rec && now >= f.rec.t + f.rec.d;

export function releaseRecord(f: Farm, now: number): Album | null {
  const s = f.rec, r = s && recordOf(s.kind);
  if (!s || !r || !recordDone(f, now)) return null;
  const band = f.zombies.filter((z) => s.crew.includes(z.i)).sort((a, b) => Number(b.part === 'vocals') - Number(a.part === 'vocals') || b.xp - a.xp);
  const star = cleanPlayer(band[0]);
  const a: Album = { i: f.seq++, name: s.name, kind: s.kind, cover: s.cover, t: now, q: s.q, total: Math.round(royaltiesFor(r.cost, s.q) * (pathsIn(band, 'front') ? 1.1 : 1)), paid: 0, fans: s.fans, by: band.map((z) => z.name), ...(star ? { star } : {}) };
  f.albums.push(a);
  f.fans += s.fans;
  f.xp += Math.round(r.cost / 50);
  for (const z of band) z.xp += Math.round(r.cost / 500);
  delete f.rec;
  return a;
}
const earnedBy = (a: Album, now: number) => Math.max(0, Math.floor(a.total * Math.min(1, Math.max(0, now - a.t) / ROYALTY_MS)) - a.paid);
export const royaltiesDue = (f: Farm, now: number) => f.albums.reduce((s, a) => s + earnedBy(a, now), 0);
export function collectRoyalties(f: Farm, now: number): number {
  let sum = 0;
  for (const a of f.albums) { const n = earnedBy(a, now); a.paid += n; sum += n; }
  f.coins += sum;
  f.stats.earned += sum;
  return sum;
}

// ---------- Hall of Fame ----------
export interface Legend extends Player { i: number; at: number }
export const HALL = { skill: 10, max: 20, each: 0.02, rare: 0.04, cap: 0.2 };
export const HALL_PERKS: Record<Part, string> = { guitar: 'gig pay', bass: 'crop prices', drums: 'growing speed', vocals: 'new fans' };
/** What the legends who played this instrument add, for good */
export const fameBonus = (f: Farm, part: Part) => Math.min(HALL.cap, (f.fame ?? []).filter((l) => l.part === part).reduce((s, l) => s + (l.g ? HALL.rare : HALL.each), 0));
export function canRetire(f: Farm, id: number): string {
  const z = f.zombies.find((q) => q.i === id);
  if (!z) return 'That zombie is gone';
  if (skillOf(z.xp) < HALL.skill) return `Only zombies with skill ${HALL.skill} get into the Hall of Fame`;
  if (isAway(f, id)) return `${z.name} is away`;
  if (f.zombies.length < 2) return 'Someone has to stay and play';
  if (f.fame.length >= HALL.max) return 'The Hall of Fame is full';
  return '';
}
export function retire(f: Farm, id: number, now: number): string {
  const why = canRetire(f, id);
  if (why) return why;
  const z = f.zombies.find((q) => q.i === id)!;
  f.zombies = f.zombies.filter((q) => q !== z);
  f.fame.push({ i: f.seq++, at: now, ...cleanPlayer(z)! });
  f.xp += 300;
  return '';
}
export const statueOf = (f: Farm, legend: number) => f.items.find((i) => i.k === 'statue' && i.h === legend);
export function placeStatue(f: Farm, legend: number, x: number, y: number, flip = false): string {
  if (!f.fame.some((l) => l.i === legend)) return 'No such legend';
  if (statueOf(f, legend)) return 'That statue is on the farm already';
  if (!fits(f, 'statue', x, y, flip)) return 'Something is in the way';
  f.items.push({ i: f.seq++, k: 'statue', x, y, h: legend, ...(flip ? { f: 1 as const } : {}) });
  return '';
}

// ---------- festival day ----------
// The server keeps festivals and who plays them. Pay is worked out from that, the same on every device, and taken once.
export interface Act { key: string; name: string; band: Player[]; title?: string }
export interface Fest { id: string; host: string; name: string; start: number; end: number; acts: Act[] }
export const FEST = { show: 3 * HOUR, every: 3 * DAY, keep: 30 * DAY, waits: [6 * HOUR, DAY, 3 * DAY], acts: 12 };
export const MORT_ACT: Act = { key: 'mort', name: 'Old Mort', band: [
  { name: 'Agnes', look: 1234, part: 'guitar', xp: 200 }, { name: 'Boris', look: 2951, part: 'bass', xp: 200 },
  { name: 'Clementine', look: 4668, part: 'drums', xp: 200 }, { name: 'Old Yeller', look: 6385, part: 'vocals', xp: 200, g: 'doom' }] };
export const festLive = (q: Fest, now: number) => now >= q.start && now < q.end;
const actSkill = (a: Act) => (a.band.length ? a.band.reduce((s, z) => s + skillOf(z.xp), 0) / a.band.length : 0);
export function festPay(q: Fest, me: string): { coins: number; fans: number } | null {
  const guests = q.acts.filter((a) => a.key !== q.host);
  const front = (a?: Act) => (a && pathsIn(a.band, 'front') ? 1.15 : 1);
  if (q.host === me) return { coins: 4_000 + guests.reduce((s, a) => s + 3_000 + Math.round(actSkill(a) * 100), 0), fans: 40 + guests.length * 60 };
  const mine = guests.find((a) => a.key === me);
  return mine ? { coins: Math.round((2_500 + actSkill(mine) * 250) * front(mine)), fans: 50 + guests.length * 10 } : null;
}
/** Pays for every festival that is over and not paid yet */
export function takeFests(f: Farm, fests: Fest[], me: string, now: number): { fest: Fest; coins: number; fans: number }[] {
  const out: { fest: Fest; coins: number; fans: number }[] = [];
  for (const q of fests) {
    if (now < q.end || f.paid[q.id]) continue;
    const pay = festPay(q, me);
    if (!pay) continue;
    f.paid[q.id] = q.end;
    f.coins += pay.coins; f.fans += pay.fans; f.xp += 60; f.stats.earned += pay.coins;
    if (q.host === me) f.stats.fests++;
    out.push({ fest: q, ...pay });
  }
  return out;
}
export const actOf = (f: Farm): Player[] => lineupOf(f).map((z) => cleanPlayer(z)!);
/** What the posters say: the band's own name, or whose it is */
export const actTitle = (a: Act) => a.title ?? `${a.name}’s band`;
export { bandTitle };
export const hasStage = (f: Farm) => countOf(f, 'stage') > 0;

// ---------- saves ----------
/** The late-game part of cleanFarm in rules.ts. Runs before items (statues need their legend) and after zombies. */
export function cleanFame(f: Farm, raw: any, id: (v: any) => number) {
  for (const l of (Array.isArray(raw.fame) ? raw.fame : []).slice(0, HALL.max)) { const p = cleanPlayer(l); if (p) f.fame.push({ i: id(l.i), at: int(l.at, 0, T_MAX), ...p }); }
}
export function cleanLate(f: Farm, raw: any, id: (v: any) => number) {
  for (const a of (Array.isArray(raw.albums) ? raw.albums : []).slice(0, MAX_ALBUMS)) {
    const r = recordOf(a?.kind);
    if (!r) continue;
    const q = int(a.q, 1, 5), total = int(a.total, 0, Math.round(royaltiesFor(r.cost, 5) * 1.1)), star = cleanPlayer(a.star);
    f.albums.push({ i: id(a.i), name: str(a.name, 28) || 'Untitled', kind: r.id, cover: cleanCover(a.cover), t: int(a.t, 0, T_MAX), q, total, paid: int(a.paid, 0, total), fans: int(a.fans, 0, 10_000),
      by: (Array.isArray(a.by) ? a.by : []).slice(0, MAX_BAND).map((n: any) => str(n, 16)).filter(Boolean), ...(star ? { star } : {}) });
  }
  const s = raw.rec, r = recordOf(s?.kind);
  if (r) {
    const crew = (Array.isArray(s.crew) ? s.crew : []).filter((n: any) => f.zombies.some((z) => z.i === n) && !f.gig?.crew.includes(n)).slice(0, MAX_BAND);
    if (crew.length) {
      f.rec = { kind: r.id, name: str(s.name, 28) || 'Untitled', cover: cleanCover(s.cover), crew, t: int(s.t, 0, T_MAX), d: int(s.d, 0, r.ms, r.ms), q: int(s.q, 1, 5), fans: int(s.fans, 0, 1_000) };
      for (const z of f.zombies as Zombie[]) if (crew.includes(z.i)) { delete z.job; delete z.b; }
    }
  }
  if (raw.paid && typeof raw.paid === 'object') for (const [k, v] of Object.entries(raw.paid).slice(-80)) if (/^[A-Za-z0-9_-]{1,80}$/.test(k) && k !== '__proto__') f.paid[k] = int(v, 0, T_MAX);
}
export const isDeco = (k: string) => !!decoOf(k);
