// Riff Ranch: the farm's rules. No DOM in here: the game (src/farm/farm.ts), the server (netlify/functions/farm.mts) and the
// tests all use this file, so prices and limits live in one place.

export type CropId = 'pick' | 'stick' | 'string' | 'cymbal' | 'vest';
export interface Crop { id: CropId; name: string; cost: number; sell: number; xp: number; ms: number; level: number; harvests: number; note: string }
const MIN = 60_000, HOUR = 60 * MIN;
export const CROPS: Crop[] = [
  { id: 'pick', name: 'Pick sprouts', cost: 5, sell: 10, xp: 1, ms: 2 * MIN, level: 1, harvests: 1, note: 'Quick starter cash' },
  { id: 'stick', name: 'Drumstick stalks', cost: 15, sell: 45, xp: 3, ms: 30 * MIN, level: 2, harvests: 1, note: 'Cheap and steady' },
  { id: 'string', name: 'String vines', cost: 40, sell: 40, xp: 5, ms: 2 * HOUR, level: 3, harvests: 3, note: 'Pays out 3 times' },
  { id: 'cymbal', name: 'Cymbal sunflowers', cost: 60, sell: 190, xp: 12, ms: 8 * HOUR, level: 4, harvests: 1, note: 'Plant before bed' },
  { id: 'vest', name: 'Battle vest patch', cost: 500, sell: 0, xp: 40, ms: 24 * HOUR, level: 3, harvests: 1, note: 'Grows a metalhead zombie' },
];
export const cropOf = (id: string) => CROPS.find((c) => c.id === id);

export type DecoId = 'fence' | 'vinyl' | 'lights' | 'amp' | 'barrel' | 'drums' | 'pond' | 'van' | 'ramp' | 'wall' | 'stage';
export interface Deco { id: DecoId; name: string; cost: number; vibe: number; w: number; d: number; note: string }
export const DECOS: Deco[] = [
  { id: 'fence', name: 'Cable fence', cost: 25, vibe: 1, w: 1, d: 1, note: 'Quarter-inch jacks, no hum' },
  { id: 'vinyl', name: 'Vinyl stepping stone', cost: 40, vibe: 1, w: 1, d: 1, note: 'Zombies can walk on it' },
  { id: 'lights', name: 'String lights', cost: 120, vibe: 4, w: 1, d: 1, note: 'Glow after dark' },
  { id: 'amp', name: 'Combo amp', cost: 300, vibe: 8, w: 1, d: 1, note: 'Always a bit too loud' },
  { id: 'barrel', name: 'Fire barrel', cost: 600, vibe: 12, w: 1, d: 1, note: 'Warm hands, warm riffs' },
  { id: 'drums', name: 'Drum kit', cost: 1200, vibe: 18, w: 1, d: 1, note: 'Neighbors hate it' },
  { id: 'pond', name: 'Guitar koi pond', cost: 4000, vibe: 40, w: 2, d: 2, note: 'The koi prefer drop tunings' },
  { id: 'van', name: 'Tour van', cost: 9000, vibe: 60, w: 2, d: 1, note: 'Runs. Mostly.' },
  { id: 'ramp', name: 'Half-pipe', cost: 18_000, vibe: 80, w: 3, d: 2, note: 'Skate between harvests' },
  { id: 'wall', name: 'Wall of amps', cost: 40_000, vibe: 120, w: 2, d: 1, note: 'Goes past eleven' },
  { id: 'stage', name: 'Festival main stage', cost: 150_000, vibe: 250, w: 4, d: 3, note: 'The dream. Save up for it' },
];
export const decoOf = (id: string) => DECOS.find((d) => d.id === id);
/** Placed by tapping or dragging over the ground; everything else is positioned first, then confirmed */
export const PAINTED = ['plot', 'fence', 'vinyl'];

export const PLOT_COST = 20;
export const MAX_PLOTS = 36;
export const MAX_CREW = 12;
export const LAND: { size: number; cost: number }[] = [{ size: 8, cost: 0 }, { size: 10, cost: 1500 }, { size: 12, cost: 6000 }, { size: 14, cost: 20_000 }, { size: 16, cost: 60_000 }];
/** Watering a friend's crop */
export const WATER = { coins: 15, perFriend: 5, windowMs: 20 * HOUR, faster: 0.15, worth: 0.15 };

export interface Growing { k: CropId; t: number; d: number; n: number; w?: string } // planted at, takes, harvests left, watered by
export interface Item { i: number; k: 'plot' | DecoId; x: number; y: number; f?: 1; c?: Growing }
export interface Zombie { i: number; name: string; look: number }
export interface Stats { planted: number; picks: number; harvested: number; watered: number; earned: number }
export interface Farm {
  v: 1; coins: number; xp: number; size: number; seq: number; goal: number;
  items: Item[]; zombies: Zombie[]; stats: Stats;
  mort: number[]; // when the neighbour's crops were watered
}
/** A friend's watering, kept apart from the farm so it can never overwrite the owner's save */
export interface Water { x: number; y: number; t: number; by: string; at: number }

const NAMES = ['Gorb', 'Lenny', 'Mildew', 'Riffany', 'Doug', 'Crusty', 'Moshley', 'Bram', 'Thrashley', 'Gary', 'Fern', 'Sludge', 'Morticia Jr', 'Kevin', 'Dirge', 'Patches', 'Ozwald', 'Wanda'];

export function newFarm(rand: () => number = Math.random): Farm {
  const f: Farm = { v: 1, coins: 150, xp: 0, size: 8, seq: 1, goal: 0, items: [], zombies: [], stats: { planted: 0, picks: 0, harvested: 0, watered: 0, earned: 0 }, mort: [] };
  for (let y = 3; y < 5; y++) for (let x = 2; x < 5; x++) f.items.push({ i: f.seq++, k: 'plot', x, y });
  f.items.push({ i: f.seq++, k: 'amp', x: 6, y: 2 });
  addZombie(f, rand);
  return f;
}
function addZombie(f: Farm, rand: () => number): Zombie {
  const free = NAMES.filter((n) => !f.zombies.some((z) => z.name === n));
  const z = { i: f.seq++, name: free[Math.floor(rand() * free.length)] ?? 'Zombie', look: Math.floor(rand() * 10_000) };
  f.zombies.push(z);
  return z;
}

// ---------- levels, vibe, bonuses ----------
export const xpFor = (level: number) => Math.round(25 * level ** 1.6); // from this level to the next
export function levelOf(xp: number): { level: number; into: number; need: number } {
  let level = 1, left = xp;
  while (left >= xpFor(level) && level < 99) { left -= xpFor(level); level++; }
  return { level, into: left, need: xpFor(level) };
}
export const plotLimit = (f: Farm) => Math.min(MAX_PLOTS, 9 + 3 * (levelOf(f.xp).level - 1));
export const plotCount = (f: Farm) => f.items.filter((i) => i.k === 'plot').length;
export const countOf = (f: Farm, k: string) => f.items.filter((i) => i.k === k).length;
/** Decorations add vibe. Only the first ten of a kind count, so a field of fences isn't the best farm. */
export function vibeOf(f: Farm): number {
  return DECOS.reduce((sum, d) => sum + d.vibe * Math.min(10, countOf(f, d.id)), 0);
}
/** Vibe makes new crops grow faster, up to 25% */
export const growthBonus = (f: Farm) => Math.min(0.25, vibeOf(f) / 2000);
/** Every zombie on the farm makes sales pay 2% more */
export const crewBonus = (f: Farm) => Math.min(MAX_CREW, f.zombies.length) * 0.02;

// ---------- the grid ----------
export function sizeOf(k: string, flip?: 1 | boolean): { w: number; d: number } {
  const o = decoOf(k);
  if (!o) return { w: 1, d: 1 };
  return flip ? { w: o.d, d: o.w } : { w: o.w, d: o.d };
}
export function itemAt(f: Farm, x: number, y: number): Item | undefined {
  return f.items.find((i) => { const s = sizeOf(i.k, i.f); return x >= i.x && y >= i.y && x < i.x + s.w && y < i.y + s.d; });
}
export function fits(f: Farm, k: string, x: number, y: number, flip?: 1 | boolean, ignore?: number): boolean {
  const s = sizeOf(k, flip);
  if (x < 0 || y < 0 || x + s.w > f.size || y + s.d > f.size) return false;
  return !f.items.some((i) => {
    if (i.i === ignore) return false;
    const o = sizeOf(i.k, i.f);
    return x < i.x + o.w && i.x < x + s.w && y < i.y + o.d && i.y < y + s.d;
  });
}
export const priceOf = (k: string) => (k === 'plot' ? PLOT_COST : decoOf(k)?.cost ?? Infinity);

// ---------- what you can do. Each returns '' when it worked, or the reason it didn't ----------
export function place(f: Farm, k: Item['k'], x: number, y: number, flip = false): string {
  if (!fits(f, k, x, y, flip)) return 'Something is in the way';
  if (k === 'plot' && plotCount(f) >= plotLimit(f)) return plotCount(f) >= MAX_PLOTS ? `${MAX_PLOTS} plots is the most a farm can have` : `Level up for more plots (${plotLimit(f)} for now)`;
  const cost = priceOf(k);
  if (f.coins < cost) return 'Not enough coins';
  f.coins -= cost;
  if (k !== 'plot') f.xp += Math.max(1, Math.round(Math.min(cost, 20_000) / 25));
  f.items.push({ i: f.seq++, k, x, y, ...(flip ? { f: 1 as const } : {}) });
  return '';
}
export function move(f: Farm, id: number, x: number, y: number, flip: boolean): string {
  const it = f.items.find((i) => i.i === id);
  if (!it) return 'That is gone';
  if (!fits(f, it.k, x, y, flip, id)) return 'Something is in the way';
  it.x = x; it.y = y;
  if (flip) it.f = 1; else delete it.f;
  return '';
}
export const refundOf = (k: string) => (k === 'plot' ? 0 : Math.floor(priceOf(k) / 2));
export function remove(f: Farm, id: number): string {
  const it = f.items.find((i) => i.i === id);
  if (!it) return 'That is gone';
  if (it.c) return 'Harvest it first';
  f.items = f.items.filter((i) => i !== it);
  f.coins += refundOf(it.k);
  return '';
}
export function plant(f: Farm, it: Item, crop: CropId, now: number): string {
  const c = cropOf(crop);
  if (it.k !== 'plot' || it.c || !c) return 'Plant it in an empty plot';
  if (levelOf(f.xp).level < c.level) return `${c.name} unlock at level ${c.level}`;
  if (crop === 'vest' && f.zombies.length + f.items.filter((i) => i.c?.k === 'vest').length >= MAX_CREW) return `Your crew is full (${MAX_CREW})`;
  if (f.coins < c.cost) return 'Not enough coins';
  f.coins -= c.cost;
  it.c = { k: crop, t: now, d: Math.round(c.ms * (1 - growthBonus(f))), n: c.harvests };
  f.stats.planted++;
  return '';
}
export const readyAt = (c: Growing) => c.t + c.d;
export const isReady = (c: Growing | undefined, now: number) => !!c && now >= readyAt(c);
export const growth = (c: Growing, now: number) => Math.max(0, Math.min(1, (now - c.t) / c.d));

/** Harvest one plot. null when there is nothing ready. Crops never die, they wait. */
export function harvest(f: Farm, it: Item, now: number, rand: () => number = Math.random): { coins: number; xp: number; zombie?: Zombie } | null {
  const g = it.c;
  if (!g || !isReady(g, now)) return null;
  const c = cropOf(g.k)!;
  const coins = Math.round(c.sell * (1 + (g.w ? WATER.worth : 0)) * (1 + crewBonus(f)));
  f.coins += coins; f.xp += c.xp;
  f.stats.harvested++; f.stats.earned += coins;
  if (g.k === 'pick') f.stats.picks++;
  if (g.n > 1) it.c = { k: g.k, t: now, d: Math.round(c.ms * (1 - growthBonus(f))), n: g.n - 1 };
  else delete it.c;
  return { coins, xp: c.xp, ...(g.k === 'vest' ? { zombie: addZombie(f, rand) } : {}) };
}
export const nextLand = (f: Farm) => LAND.find((l) => l.size > f.size);
export function expand(f: Farm): string {
  const l = nextLand(f);
  if (!l) return 'This is all the land there is';
  if (f.coins < l.cost) return 'Not enough coins';
  f.coins -= l.cost; f.size = l.size;
  return '';
}

// ---------- watering ----------
/** Put friends' waterings on the farm. Safe to run again with the same list. Returns who helped with what's new. */
export function applyWaters(f: Farm, waters: Water[]): string[] {
  const who: string[] = [];
  for (const w of waters) {
    const c = itemAt(f, w.x, w.y)?.c;
    if (!c || c.w || c.t !== w.t || w.at >= readyAt(c)) continue;
    c.w = w.by;
    c.d = Math.round(c.d * (1 - WATER.faster));
    who.push(w.by);
  }
  return who;
}
/** How many more of this friend's crops someone may water, from when they last did */
export const watersLeft = (times: number[], now: number) => Math.max(0, WATER.perFriend - times.filter((t) => now - t < WATER.windowMs).length);
export function rewardWater(f: Farm) { f.coins += WATER.coins; f.xp += 2; f.stats.watered++; }

// ---------- the long road: one goal at a time ----------
export interface Goal { stage: string; text: string; reward: number; at: (f: Farm) => [number, number] }
export const GOALS: Goal[] = [
  { stage: 'Empty lot', text: 'Plant 6 crops', reward: 40, at: (f) => [f.stats.planted, 6] },
  { stage: 'Empty lot', text: 'Harvest 12 pick sprouts', reward: 80, at: (f) => [f.stats.picks, 12] },
  { stage: 'Empty lot', text: 'Hang 2 string lights', reward: 150, at: (f) => [countOf(f, 'lights'), 2] },
  { stage: 'Backyard show', text: 'Grow a second metalhead zombie', reward: 400, at: (f) => [f.zombies.length, 2] },
  { stage: 'Backyard show', text: 'Water 5 of a neighbor’s crops', reward: 200, at: (f) => [f.stats.watered, 5] },
  { stage: 'Backyard show', text: 'Set up a drum kit and 2 amps', reward: 600, at: (f) => [Math.min(1, countOf(f, 'drums')) + Math.min(2, countOf(f, 'amp')), 3] },
  { stage: 'Local fest', text: 'Reach 150 vibe', reward: 1500, at: (f) => [vibeOf(f), 150] },
  { stage: 'Local fest', text: 'Park a tour van', reward: 2000, at: (f) => [countOf(f, 'van'), 1] },
  { stage: 'Local fest', text: 'Raise a crew of 6', reward: 3000, at: (f) => [f.zombies.length, 6] },
  { stage: 'Headliner', text: 'Earn 100,000 coins from crops', reward: 10_000, at: (f) => [f.stats.earned, 100_000] },
  { stage: 'Headliner', text: 'Build the festival main stage', reward: 25_000, at: (f) => [countOf(f, 'stage'), 1] },
];
/** Pay out every goal that is done, in order */
export function claimGoals(f: Farm): Goal[] {
  const done: Goal[] = [];
  for (let g = GOALS[f.goal]; g; g = GOALS[f.goal]) {
    const [n, of] = g.at(f);
    if (n < of) break;
    f.coins += g.reward; f.goal++; done.push(g);
  }
  return done;
}

// ---------- saved data ----------
const num = (v: unknown, lo: number, hi: number, d = lo) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max) : '');
export const zombieName = (v: unknown) => text(v, 16) || 'Zombie';

/** A farm from storage or the network, with anything odd dropped. null when it isn't a farm at all. */
export function cleanFarm(raw: any): Farm | null {
  if (!raw || typeof raw !== 'object' || raw.v !== 1 || !Array.isArray(raw.items)) return null;
  const st = raw.stats ?? {};
  const f: Farm = {
    v: 1, coins: num(raw.coins, 0, 1e9), xp: num(raw.xp, 0, 1e8), size: LAND.some((l) => l.size === raw.size) ? raw.size : 8,
    seq: num(raw.seq, 1, 1e9, 1), goal: num(raw.goal, 0, GOALS.length), items: [], zombies: [],
    stats: { planted: num(st.planted, 0, 1e9), picks: num(st.picks, 0, 1e9), harvested: num(st.harvested, 0, 1e9), watered: num(st.watered, 0, 1e9), earned: num(st.earned, 0, 1e12) },
    mort: (Array.isArray(raw.mort) ? raw.mort : []).filter((t: unknown) => typeof t === 'number' && Number.isFinite(t)).slice(-WATER.perFriend),
  };
  const ids = new Set<number>();
  const id = (v: unknown) => { let n = num(v, 1, 1e9, 0); if (!n || ids.has(n)) { n = f.seq; while (ids.has(n)) n++; } ids.add(n); f.seq = Math.max(f.seq, n + 1); return n; };
  let plots = 0;
  for (const r of raw.items.slice(0, 400)) {
    if (!r || (r.k !== 'plot' && !decoOf(r.k)) || !Number.isInteger(r.x) || !Number.isInteger(r.y) || !fits(f, r.k, r.x, r.y, !!r.f)) continue;
    if (r.k === 'plot' && ++plots > MAX_PLOTS) continue;
    const it: Item = { i: id(r.i), k: r.k, x: r.x, y: r.y };
    if (r.f && r.k !== 'plot') it.f = 1;
    const c = r.c && r.k === 'plot' ? cropOf(r.c.k) : undefined;
    if (c) {
      it.c = { k: c.id, t: num(r.c.t, 0, 1e14), d: num(r.c.d, 1000, c.ms, c.ms), n: num(r.c.n, 1, c.harvests) };
      const by = text(r.c.w, 40);
      if (by) it.c.w = by;
    }
    f.items.push(it);
  }
  for (const z of (Array.isArray(raw.zombies) ? raw.zombies : []).slice(0, MAX_CREW)) if (z) f.zombies.push({ i: id(z.i), name: zombieName(z.name), look: num(z.look, 0, 9999) });
  return f;
}
export const summary = (f: Farm) => ({ level: levelOf(f.xp).level, zombies: f.zombies.length, vibe: vibeOf(f), stage: (GOALS[f.goal] ?? GOALS[GOALS.length - 1]).stage });
export type Summary = ReturnType<typeof summary>;

// ---------- Old Mort, the neighbour who is always there ----------
/** The same farm for everyone, with crops partway through growing. */
export function mortFarm(now: number): Farm {
  const f = newFarm(() => 0.35);
  f.items = []; f.zombies = []; f.size = 12; f.xp = 4000; f.goal = 7;
  const put = (k: Item['k'], x: number, y: number, flip?: boolean) => { if (fits(f, k, x, y, flip)) f.items.push({ i: f.seq++, k, x, y, ...(flip ? { f: 1 as const } : {}) }); };
  put('van', 1, 1); put('pond', 8, 8); put('drums', 5, 1); put('amp', 4, 1); put('amp', 6, 1); put('barrel', 9, 5); put('ramp', 8, 1);
  for (const [x, y] of [[0, 4], [11, 4], [0, 9], [6, 10], [11, 11], [7, 4]]) put('lights', x, y);
  for (let x = 1; x < 7; x++) put('fence', x, 4);
  for (let y = 4; y < 11; y++) put('vinyl', 7, y);
  const kinds: CropId[] = ['cymbal', 'string', 'stick', 'cymbal', 'vest'];
  for (let y = 5; y < 9; y++) for (let x = 1; x < 6; x++) {
    put('plot', x, y);
    const c = cropOf(kinds[(x + y) % kinds.length])!;
    // each crop keeps its own planting time for as long as it grows, so a watered one stays watered
    const cycle = c.ms * 1.25, off = ((x * 7 + y * 13) % 20) / 20 * cycle;
    const it = itemAt(f, x, y);
    if (it) it.c = { k: c.id, t: Math.floor((now + off) / cycle) * cycle - off, d: c.ms, n: 1 };
  }
  for (const [i, name] of ['Agnes', 'Boris', 'Clementine', 'Old Yeller'].entries()) f.zombies.push({ i: f.seq++, name, look: 1234 + i * 1717 });
  return f;
}
