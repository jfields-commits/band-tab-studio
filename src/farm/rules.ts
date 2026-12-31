import type { Season } from './world';


import { cleanFame, cleanLate, fameBonus, type Album, type Legend, type Session } from './late';
import { MYTH_COST, PATH, addMyth, cleanEarly, dumpJunk, effectOf, hasG, more, mythFrom, mythOf, pathOf, pathsIn, pickEffect, type More, type MythId, type PathId } from './early';
import { cleanBig, fareBonus, UNDER_LAND, UNDER_LEVEL, UNDER_PLOTS, type Realm } from './big';
import { DIG, RIVALS, ROUNDS, SEASON_NAMES, WEAR, bestFriend, petOf, pickHash, rainBetween, seasonAt, visitorAt, wearOf } from './world';


// Riff Ranch: the farm's rules. No DOM in here: the game (src/farm/farm.ts), the server (netlify/functions/farm.mts) and the
// tests all use this file, so prices and limits live in one place.
/** Which version of the save format this code writes. Raise it when a farm can hold something older code would drop: the server
    then refuses saves from older code instead of losing it (tests/farm-saves.test.ts has the farm that must survive every update). */
export const DATA_V = 4;
/** Only ever goes up as you play. A save with less of it than the one before is not the same farm carried on. */
export const progressOf = (f: Farm) => f.stats.planted + f.stats.harvested + f.stats.watered + f.stats.gigs + f.stats.combined + f.stats.wins + f.stats.fests + (f.more?.sent ?? 0);

export type CropId = 'pick' | 'stick' | 'string' | 'cymbal' | 'vest' | 'bell' | 'pumpkin' | 'keys' | 'tube' | 'pepper' | 'melon' | 'amptree' | 'ember' | 'bone' | 'soul' | 'hell';
export interface Crop {
  id: CropId;
  name: string;
  cost: number;
  sell: number;
  xp: number;
  ms: number;
  level: number;
  harvests: number;
  note: string; season?: Season;
  again?: number; // how long it takes from the second harvest on
  realm?: Realm; // only grows down there
}
export type DecoId = 'fence' | 'vinyl' | 'lights' | 'amp' | 'barrel' | 'drums' | 'pond' | 'van' | 'ramp' | 'wall' | 'stage' | 'gold' | 'gnome' | 'neon'
  | 'gym' | 'board' | 'pc' | 'hall' | 'house' | 'barn' | 'garage' | 'merch' | 'boot' | 'calavera' | 'booth' | 'bear' | 'ice' | 'parrot' | 'cat' | 'surf' | 'studio' | 'statue'
  | 'junk' | 'bus' | 'venue' | 'portal' | 'lavalamp' | 'crystal' | 'skullfount' | 'throne' | 'organ';
export type GenreId = 'thrash' | 'black' | 'doom' | 'hair' | 'nu' | 'prog' | 'beat' | 'hard' | 'emo' | 'scene' | MythId;
export type Wear = Partial<Record<'hat' | 'shirt' | 'face' | 'axe', string>>;
/** gig: only found at gigs, never sold. Those wait in storage until they are placed. */
export interface Deco {
  gig?: true; city?: string; realm?: Realm;
  id: DecoId;
  name: string;
  cost: number;
  vibe: number;
  w: number;
  d: number;
  note: string;
}
export interface Growing {
  k: CropId;
  t: number;
  d: number;
  n: number;
  w?: string;
  z?: 1; r?: 1;
}
// planted at, takes, harvests left, watered by a friend, by a zombie
export interface Item {
  h?: number; // a statue's legend
  m?: number; // the plot a melon grows from, which also lies on this one
  i: number;
  k: 'plot' | DecoId;
  x: number;
  y: number;
  f?: 1; l?: number;
  c?: Growing;
}
export type Part = 'guitar' | 'bass' | 'drums' | 'vocals';
export type Job = 'harvest' | 'water' | 'roadie';
/** part: what it plays; xp: how good it is at it; b: a farmhand is busy until then */
export interface Zombie {
  i: number;
  name: string;
  look: number;
  part: Part;
  xp: number;
  job?: Job; p?: PathId; g?: GenreId; wear?: Wear; n?: number;
  b?: number;
}
export type How = 'rough' | 'good' | 'great';
/** A band on the road. How it goes is settled when they leave and told when they are back. */
export interface Gig {
  stops?: string[]; // a bus tour: every city on it
  v: string;
  crew: number[];
  t: number;
  d: number;
  how: How;
  pay: number;
  fans: number;
  loot?: DecoId;
}
export interface Stats {
  fests: number; combined: number; wins: number;
  gigs: number;
  planted: number;
  picks: number;
  harvested: number;
  watered: number;
  earned: number;
}
export interface Farm {
  more?: More; // early.ts and big.ts
  realm?: Realm; up?: Farm; // only on the Underworld's view of a farm, never saved
  albums: Album[];
  rec?: Session; // in the studio right now
  fame: Legend[];
  paid: Record<string, number>; // festivals already paid out
  found: string[]; luck: number; rp: number; closet: string[]; pets: Pet[]; tour: string[]; rivals: number; fought: number[]; book: Note[]; mail: Record<string, number>;
  bag: Partial<Record<CropId, number>>; till?: number; prac?: number; met?: number; quest?: { from: number; n: number; until: number };
  v: 1;
  coins: number;
  xp: number;
  size: number;
  seq: number;
  goal: number;
  items: Item[];
  zombies: Zombie[];
  stats: Stats;
  fans: number;
  gig?: Gig;
  stash: Partial<Record<DecoId, number>>;
  mort: number[]; // when the neighbour's crops were watered
}
/** A friend's watering, kept apart from the farm so it can never overwrite the owner's save */
export interface Pet { i: number; k: string; name: string; t: number }
export interface Note { by: string; at: number; note?: string; got?: string }
export interface Gift { from: string; by: string; at: number; kind: string; id?: string; note?: string }
export interface Water {
  x: number;
  y: number;
  t: number;
  by: string;
  at: number;
}
export interface Work {
  z: number;
  x: number;
  y: number;
  coins?: number; rare?: CropId; fresh?: boolean;
}
// ---------- gigs ----------
export interface Venue { city?: string; loves?: GenreId; deco?: DecoId; x?: number; y?: number;
  id: string;
  name: string;
  note: string;
  ms: number;
  min: number;
  needs: number;
  pay: number;
  fans: number;
  skill: number;
  xp: number;
  loot: number;
}
// ---------- the long road: one goal at a time ----------
export interface Goal {
  stage: string;
  text: string;
  reward: number;
  at: (f: Farm) => [number, number];
}
export type Summary = ReturnType<typeof summary>;
export const MIN = 60_000;

export const HOUR = 60 * MIN;

export const CROPS: Crop[] = [
  { id: 'pick', name: 'Pick sprouts', cost: 5, sell: 10, xp: 1, ms: 2 * MIN, level: 1, harvests: 1, note: 'Quick starter cash' },
  { id: 'stick', name: 'Drumstick stalks', cost: 15, sell: 45, xp: 3, ms: 30 * MIN, level: 2, harvests: 1, note: 'Cheap and steady' },
  { id: 'string', name: 'String vines', cost: 40, sell: 40, xp: 5, ms: 2 * HOUR, level: 3, harvests: 3, note: 'Pays out 3 times' },
  { id: 'cymbal', name: 'Cymbal sunflowers', cost: 60, sell: 190, xp: 12, ms: 8 * HOUR, level: 4, harvests: 1, note: 'Plant before bed' },
  { id: 'vest', name: 'Battle vest patch', cost: 500, sell: 0, xp: 40, ms: 24 * HOUR, level: 3, harvests: 1, note: 'Grows a metalhead zombie' },
  { id: 'tube', name: 'Tube bulbs', cost: 90, sell: 260, xp: 14, ms: 5 * HOUR, level: 6, harvests: 1, note: 'Sell for 40% more after dark' },
  { id: 'pepper', name: 'Pedal peppers', cost: 120, sell: 330, xp: 17, ms: 6 * HOUR, level: 8, harvests: 1, note: 'Pick all 6 effects for a bonus' },
  { id: 'melon', name: 'Kick drum melons', cost: 500, sell: 1_900, xp: 60, ms: 12 * HOUR, level: 10, harvests: 1, note: 'Needs 4 plots in a square' },
  { id: 'amptree', name: 'Amp tree', cost: 2_500, sell: 900, xp: 45, ms: 48 * HOUR, again: 24 * HOUR, level: 12, harvests: 30, note: 'Then a harvest every day' },
  { id: 'bell', name: 'Frozen cowbells', cost: 25, sell: 85, xp: 5, ms: 45 * MIN, level: 2, harvests: 1, note: 'Only in winter', season: 'winter' },
  { id: 'pumpkin', name: 'Jack-o’-amps', cost: 30, sell: 115, xp: 6, ms: HOUR, level: 2, harvests: 1, note: 'Only in October', season: 'spooky' },
  { id: 'keys', name: 'Skeleton keys', cost: 80, sell: 270, xp: 14, ms: 8 * HOUR, level: 3, harvests: 1, note: 'Only in October', season: 'spooky' },
  { id: 'ember', name: 'Ember picks', cost: 100, sell: 300, xp: 8, ms: HOUR, level: 1, harvests: 1, note: 'Too hot to hold', realm: 'under' },
  { id: 'bone', name: 'Bone flutes', cost: 250, sell: 800, xp: 20, ms: 3 * HOUR, level: 1, harvests: 1, note: 'They play themselves', realm: 'under' },
  { id: 'soul', name: 'Soul vines', cost: 600, sell: 620, xp: 25, ms: 6 * HOUR, level: 1, harvests: 3, note: 'Pays out 3 times', realm: 'under' },
  { id: 'hell', name: 'Hellfire horns', cost: 1_500, sell: 5_200, xp: 120, ms: 20 * HOUR, level: 1, harvests: 1, note: 'The loudest thing you can grow', realm: 'under' },
];

export const RARE_NAMES: Record<string, string> = {
  pick: 'Golden picks',
  stick: 'Glow sticks',
  string: '7-string tree',
  cymbal: 'Rainbow cymbals',
  vest: 'Cursed battle vest',
  bell: 'Golden cowbells',
  pumpkin: 'Ghost-o’-amps',
  keys: 'Keys of doom',
  tube: 'Golden tubes',
  pepper: 'Boutique peppers',
  melon: 'Double kick melon',
  amptree: 'Full stack tree',
  ember: 'Blue embers',
  bone: 'Golden flutes',
  soul: 'Screaming vines',
  hell: 'Horns of legend',
};

export const RARE = { chance: 0.03, watered: 0.06, times: 8 };

export const cropOf = (id?: any) => CROPS.find((v) => v.id === id);

export const DECOS: Deco[] = [
  { id: 'fence', name: 'Cable fence', cost: 25, vibe: 1, w: 1, d: 1, note: 'Quarter-inch jacks, no hum' },
  { id: 'vinyl', name: 'Vinyl stepping stone', cost: 40, vibe: 1, w: 1, d: 1, note: 'Zombies can walk on it' },
  { id: 'lights', name: 'String lights', cost: 120, vibe: 4, w: 1, d: 1, note: 'Glow after dark' },
  { id: 'amp', name: 'Combo amp', cost: 300, vibe: 8, w: 1, d: 1, note: 'Always a bit too loud' },
  { id: 'barrel', name: 'Fire barrel', cost: 600, vibe: 12, w: 1, d: 1, note: 'Warm hands, warm riffs' },
  { id: 'drums', name: 'Drum kit', cost: 1200, vibe: 18, w: 1, d: 1, note: 'Neighbors hate it' },
  { id: 'gym', name: 'Weights and folding chair', cost: 1800, vibe: 24, w: 1, d: 1, note: 'The chair lost' },
  { id: 'pond', name: 'Guitar koi pond', cost: 4_000, vibe: 40, w: 2, d: 2, note: 'The koi prefer drop tunings' },
  { id: 'board', name: 'Giant pedalboard', cost: 5500, vibe: 48, w: 2, d: 1, note: 'Every knob at noon' },
  { id: 'pc', name: 'Old computer', cost: 6500, vibe: 52, w: 2, d: 1, note: 'You made its top 8' },
  { id: 'van', name: 'Tour van', cost: 9_000, vibe: 60, w: 2, d: 1, note: 'Runs. Mostly.' },
  { id: 'hall', name: 'Tiny hall stage', cost: 14_000, vibe: 72, w: 2, d: 2, note: 'Five bands, five bucks, no barrier' },
  { id: 'ramp', name: 'Half-pipe', cost: 18_000, vibe: 80, w: 3, d: 2, note: 'Skate between harvests' },
  { id: 'wall', name: 'Wall of amps', cost: 40_000, vibe: 120, w: 2, d: 1, note: 'Goes past eleven' },
  { id: 'house', name: 'Porch house', cost: 60_000, vibe: 150, w: 3, d: 2, note: 'Sad riffs sound better here' },
  { id: 'stage', name: 'Festival main stage', cost: 150_000, vibe: 250, w: 4, d: 3, note: 'The dream. Save up for it' },
  { id: 'gold', name: 'Gold record', cost: 0, vibe: 40, w: 1, d: 1, note: 'From a gig', gig: true },
  { id: 'gnome', name: 'Metal gnome', cost: 0, vibe: 30, w: 1, d: 1, note: 'From a gig', gig: true },
  { id: 'neon', name: 'Neon sign', cost: 0, vibe: 35, w: 1, d: 1, note: 'From a gig', gig: true },
  { id: 'barn', name: 'Barn', cost: 4_000, vibe: 40, w: 3, d: 2, note: 'Crops sell for 10% more per level' },
  { id: 'garage', name: 'Practice garage', cost: 6_000, vibe: 40, w: 2, d: 2, note: 'Free zombies get better at playing' },
  { id: 'merch', name: 'Merch stand', cost: 5_000, vibe: 40, w: 2, d: 1, note: 'Your fans buy shirts all day' },
  { id: 'bus', name: 'Tour bus', cost: 45_000, vibe: 90, w: 4, d: 2, note: 'Several cities in one trip' },
  { id: 'venue', name: 'Your own venue', cost: 120_000, vibe: 150, w: 4, d: 3, note: 'Book bands, sell tickets' },
  { id: 'portal', name: 'Gate to the Underworld', cost: 200_000, vibe: 120, w: 2, d: 2, note: 'A second farm, down below' },
  { id: 'junk', name: 'Junk pile', cost: 0, vibe: 0, w: 1, d: 1, note: 'Who knows what’s in there', gig: true },
  { id: 'lavalamp', name: 'Lava lamp', cost: 3_000, vibe: 25, w: 1, d: 1, note: 'Actual lava', realm: 'under' },
  { id: 'crystal', name: 'Feedback crystals', cost: 6_000, vibe: 40, w: 1, d: 1, note: 'They hum in drop D', realm: 'under' },
  { id: 'skullfount', name: 'Skull fountain', cost: 15_000, vibe: 90, w: 2, d: 2, note: 'Refreshing, probably', realm: 'under' },
  { id: 'throne', name: 'Throne of cables', cost: 25_000, vibe: 130, w: 1, d: 1, note: 'Nobody can untangle it', realm: 'under' },
  { id: 'organ', name: 'Bone organ', cost: 60_000, vibe: 260, w: 3, d: 2, note: 'Shakes the whole cave', realm: 'under' },
  { id: 'studio', name: 'Album studio', cost: 25_000, vibe: 70, w: 3, d: 2, note: 'Record albums that earn royalties' },
  { id: 'statue', name: 'Legend statue', cost: 0, vibe: 60, w: 1, d: 1, note: 'From the Hall of Fame', gig: true },
  ...[
    ['boot', 'Giant cowboy boot', 'nashville', 'Nashville'],
    ['calavera', 'Sugar skull', 'mexico', 'Mexico City'],
    ['booth', 'Phone booth', 'london', 'London'],
    ['bear', 'Rock bear', 'berlin', 'Berlin'],
    ['ice', 'Frozen guitar', 'bergen', 'Bergen'],
    ['parrot', 'Singing parrot', 'saopaulo', 'São Paulo'],
    ['cat', 'Lucky metal cat', 'tokyo', 'Tokyo'],
    ['surf', 'Surfboard guitar', 'sydney', 'Sydney'],
  ].map(([e, t, o, a], n) => ({ id: e as DecoId, name: t, cost: 0, vibe: 45 + n * 5, w: 1, d: 1, note: `From ${a}`, gig: true as const, city: o })),
];

export const BUILDINGS: Record<string, { up: number[] }> = { barn: { up: [12_000, 36_000] }, garage: { up: [18_000, 50_000] }, merch: { up: [15_000, 45_000] }, studio: { up: [60_000, 150_000] }, bus: { up: [40_000, 90_000] }, venue: { up: [200_000, 450_000] }, portal: { up: [] } };

export const decoOf = (e?: any) => DECOS.find((t) => t.id === e);

/** Placed by tapping or dragging over the ground; everything else is positioned first, then confirmed */
export const PAINTED = ['plot', 'fence', 'vinyl'];

export const PLOT_COST = 20;

export const MAX_PLOTS = 36;

export const MAX_CREW = 12;

export const LAND: { size: number; cost: number }[] = [
  { size: 8, cost: 0 },
  { size: 10, cost: 1500 },
  { size: 12, cost: 6000 },
  { size: 14, cost: 20_000 },
  { size: 16, cost: 60_000 },
];

export const WATER = { coins: 15, perFriend: 5, windowMs: 20 * HOUR, faster: 0.15, worth: 0.15 };

export const PARTS: Part[] = ['guitar', 'bass', 'drums', 'vocals'];

export const JOBS: { id: Job; name: string; note: string }[] = [
  { id: 'harvest', name: 'Harvester', note: 'Picks a ready crop every 2 minutes, even while you’re away' },
  { id: 'water', name: 'Waterer', note: 'Waters a crop every 5 minutes. It grows 10% faster' },
  { id: 'roadie', name: 'Roadie', note: 'Gigs pay 5% more and turn up more rare finds (3 roadies at most count)' },
];

export const GENRES: { id: GenreId; name: string; perk: string }[] = [
  { id: 'thrash', name: 'Thrash', perk: 'Does farm jobs twice as fast' },
  { id: 'black', name: 'Black metal', perk: 'Farms only at night, but 3 times as fast' },
  { id: 'doom', name: 'Doom', perk: 'Very slow, but its harvests pay double' },
  { id: 'hair', name: 'Hair metal', perk: 'Adds 10% to your farm’s vibe (3 at most count)' },
  { id: 'nu', name: 'Nu metal', perk: 'Gigs it plays win 25% more fans' },
  { id: 'prog', name: 'Prog metal', perk: 'Every 7th crop it picks pays 7 times as much' },
  { id: 'beat', name: 'Beatdown', perk: 'Half as fast, but one stomp picks the whole row' },
  { id: 'hard', name: 'Hardcore', perk: 'The rest of the crew farms 15% faster (3 at most count)' },
  { id: 'emo', name: 'Midwest emo', perk: 'What you plant grows 5% faster (3 at most count)' },
  { id: 'scene', name: 'MySpace metalcore', perk: 'Watering friends’ crops pays double, and its gigs win 10% more fans' },
];

const mythGenre = (id: any): { id: GenreId; name: string; perk: string } | undefined => {
  const m = mythOf(id);
  return m && { id: m.id, name: m.name, perk: `Mythic. ${m.of.map((g) => GENRES.find((t) => t.id === g)!.perk).join('. ')}` };
};
export const genreOf = (e?: any) => GENRES.find((t) => t.id === e) ?? mythGenre(e);

export const NAMES = [
  'Gorb',
  'Lenny',
  'Mildew',
  'Riffany',
  'Doug',
  'Crusty',
  'Moshley',
  'Bram',
  'Thrashley',
  'Gary',
  'Fern',
  'Sludge',
  'Morticia Jr',
  'Kevin',
  'Dirge',
  'Patches',
  'Ozwald',
  'Wanda',
];

export function newFarm(rand: () => number = Math.random): Farm {
  let f: Farm = {
    v: 1,
    coins: 150,
    xp: 0,
    size: 8,
    seq: 1,
    goal: 0,
    items: [],
    zombies: [],
    fans: 0,
    stash: {},
    found: [],
    luck: 0,
    stats: { combined: 0, gigs: 0, planted: 0, picks: 0, harvested: 0, watered: 0, earned: 0, wins: 0, fests: 0 },
    albums: [],
    fame: [],
    paid: {},
    mort: [],
    rp: 0,
    closet: [],
    pets: [],
    tour: [],
    rivals: 0,
    fought: [],
    book: [],
    mail: {},
    bag: {},
  };
  for (let y = 3; y < 5; y++) for (let x = 2; x < 5; x++) f.items.push({ i: f.seq++, k: 'plot', x, y });
  f.items.push({ i: f.seq++, k: 'amp', x: 6, y: 2 });
  for (const [x, y] of [[7, 6], [0, 6], [6, 7], [1, 0]]) f.items.push({ i: f.seq++, k: 'junk', x, y });
  addZombie(f, rand);
  return f;
}

export function addZombie(f: Farm, rand: () => number): Zombie {
  const free = NAMES.filter((n) => !f.zombies.some((z) => z.name === n));
  // the part the band is shortest of, so a crew grows into a full lineup
  const n = (p: Part) => f.zombies.filter((q) => q.part === p).length,
    least = Math.min(...PARTS.map(n)),
    open = PARTS.filter((p) => n(p) === least);
  const z: Zombie = {
    i: f.seq++,
    name: free[Math.floor(rand() * free.length)] ?? 'Zombie',
    look: Math.floor(rand() * 10_000),
    part: open[Math.floor(rand() * open.length)] ?? 'guitar',
    xp: 0,
  };
  f.zombies.push(z);
  return z;
}

// ---------- levels, vibe, bonuses ----------
export const xpFor = (level: number) => Math.round(25 * level ** 1.6);

// from this level to the next
export function levelOf(xp: number): { level: number; into: number; need: number } {
  let level = 1,
    left = xp;
  while (left >= xpFor(level) && level < 99) {
    left -= xpFor(level);
    level++;
  }
  return { level, into: left, need: xpFor(level) };
}

export const plotLimit = (f: Farm) => f.realm ? UNDER_PLOTS : Math.min(MAX_PLOTS, 9 + 3 * (levelOf(f.xp).level - 1));

export const plotCount = (f: Farm) => f.items.filter((i) => i.k === 'plot').length;

export const countOf = (f: Farm, k: string) => f.items.filter((i) => i.k === k).length;

export function vibeOf(f?: any) {
  let t = perkCount(f, 'hair');
  return Math.round(DECOS.reduce((sum, d) => sum + d.vibe * Math.min(10, countOf(f, d.id)), 0) * (1 + t * 0.1));
}

export const perkCount = (e?: any, t?: any, o?: any) => Math.min(3, e.zombies.filter((a: any) => hasG(a, t) && a !== o).length);

export const growthBonus = (f?: any) => Math.min(0.25, vibeOf(f) / 2_000) + perkCount(f, 'emo') * 0.05 + fameBonus(f, 'drums');

/** Every zombie on the farm makes sales pay 2% more */
export const crewBonus = (f: Farm) => Math.min(MAX_CREW, f.zombies.length) * 0.02;

export const barnBonus = (e?: any) => {
  let t = (e.realm ? e.up : e).items.find((o: any) => o.k === 'barn');
  return t ? (t.l ?? 1) * 0.1 : 0;
};

// ---------- the grid ----------
export function sizeOf(k: string, flip?: 1 | boolean): { w: number; d: number } {
  const o = decoOf(k);
  if (!o) return { w: 1, d: 1 };
  return flip ? { w: o.d, d: o.w } : { w: o.w, d: o.d };
}

export function itemAt(f: Farm, x: number, y: number): Item | undefined {
  return f.items.find((i) => {
    const s = sizeOf(i.k, i.f);
    return x >= i.x && y >= i.y && x < i.x + s.w && y < i.y + s.d;
  });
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

export const priceOf = (k: string) => (k === 'plot' ? PLOT_COST : (decoOf(k)?.cost ?? Infinity));

export function place(f?: any, k?: any, x?: any, y?: any, flip = false) {
  if (!fits(f, k, x, y, flip)) return 'Something is in the way';
  if (k === 'plot' && plotCount(f) >= plotLimit(f))
    return f.realm ? `${UNDER_PLOTS} plots is all the lava leaves room for` : plotCount(f) >= MAX_PLOTS ? `${MAX_PLOTS} plots is the most a farm can have` : `Level up for more plots (${plotLimit(f)} for now)`;
  if (k !== 'plot' && decoOf(k)?.realm !== f.realm && (decoOf(k)?.realm || BUILDINGS[k])) return decoOf(k)?.realm ? 'That would melt up here' : 'Buildings stay up on the farm';
  if (k === 'bus' && !f.stash.bus && !countOf(f, 'van')) return 'Park a tour van first. The bus is what comes after';
  if (k === 'portal' && levelOf(f.xp).level < UNDER_LEVEL) return `The gate only opens for level ${UNDER_LEVEL} and up`;
  if (BUILDINGS[k] && countOf(f, k)) return 'One of those is enough for any farm';
  let cost = k !== 'plot' && !!f.stash[k],
    cost2 = cost ? 0 : priceOf(k);
  return k !== 'plot' && decoOf(k)?.gig && !cost
    ? 'There are none in storage'
    : f.coins < cost2
      ? 'Not enough coins'
      : ((f.coins -= cost2),
        cost ? ((f.stash[k] = f.stash[k] - 1), f.stash[k] || delete f.stash[k]) : k !== 'plot' && (f.xp += Math.max(1, Math.round(Math.min(cost2, 20_000) / 25))),
        f.items.push({ i: f.seq++, k, x, y, ...(flip ? { f: 1 } : {}) }),
        '');
}

export function move(f: Farm, id: number, x: number, y: number, flip: boolean): string {
  const it = f.items.find((i) => i.i === id);
  if (!it) return 'That is gone';
  if (!fits(f, it.k, x, y, flip, id)) return 'Something is in the way';
  it.x = x;
  it.y = y;
  if (flip) it.f = 1;
  else delete it.f;
  return '';
}

export const refundOf = (e?: any, t = 1) => (e === 'plot' ? 0 : Math.floor((priceOf(e) + (BUILDINGS[e]?.up.slice(0, t - 1) ?? []).reduce((o, a) => o + a, 0)) / 2));

export function remove(f?: any, id?: any) {
  let it = f.items.find((i: any) => i.i === id);
  if (it?.k === 'portal' && f.more?.under?.items.some((i: any) => i.k !== 'plot' || i.c)) return 'There’s still a farm down there. Clear it out first';
  if (it?.k === 'venue' && f.more?.club?.show) return 'There’s a show on. Wait until it’s over';
  return it
    ? it.c || it.m
      ? 'Harvest it first'
      : ((f.items = f.items.filter((i: any) => i !== it)), it.k !== 'plot' && it.k !== 'statue' && it.k !== 'junk' && decoOf(it.k)?.gig && (f.stash[it.k] = (f.stash[it.k] ?? 0) + 1), (f.coins += refundOf(it.k, it.l)), '')
    : 'That is gone';
}

/** The four empty plots a melon planted here would lie on, the one it grows from first */
export function melonPatch(f: Farm, x: number, y: number): Item[] | null {
  for (const [ox, oy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
    const at = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => f.items.find((i) => i.k === 'plot' && !i.c && !i.m && i.x === x + ox + dx && i.y === y + oy + dy));
    if (at.every(Boolean)) return at as Item[];
  }
  return null;
}
/** The plot a crop is saved on: a melon covers three more */
export const rootOf = (f: Farm, it: Item | undefined) => (it?.m ? f.items.find((i) => i.i === it.m) : it);
export const isDark = (t: number) => nextNight(t) === t;

export function plant(f?: any, it?: any, crop?: any, now?: any) {
  let c = cropOf(crop);
  if (it.k !== 'plot' || it.c || it.m || !c) return 'Plant it in an empty plot';
  if (c.realm !== f.realm) return c.realm ? `${c.name} only grow in the Underworld` : 'Nothing from up there grows down here';
  const patch = crop === 'melon' ? melonPatch(f, it.x, it.y) : null;
  if (crop === 'melon' && !patch) return 'A melon needs 4 empty plots in a square';
  if (levelOf(f.xp).level < c.level) return `${c.name} unlock at level ${c.level}`;
  if (c.season && seasonAt(now) !== c.season) return `${c.name} only grow in ${SEASON_NAMES[c.season]}`;
  if (crop === 'vest' && f.zombies.length + f.items.filter((i: any) => i.c?.k === 'vest').length >= MAX_CREW) return `Your crew is full (${MAX_CREW})`;
  let r = !!f.bag[crop];
  return !r && f.coins < c.cost
    ? 'Not enough coins'
    : (r ? ((f.bag[crop] = f.bag[crop] - 1), f.bag[crop] || delete f.bag[crop]) : (f.coins -= c.cost),
      patch && (patch.slice(1).forEach((q: any) => (q.m = patch[0].i)), (it = patch[0])),
      (it.c = { k: crop, t: now, d: Math.round(c.ms * (1 - growthBonus(f)) * (r ? 0.5 : 1)), n: c.harvests }),
      f.stats.planted++,
      '');
}

export const readyAt = (c: Growing) => c.t + c.d;

export const isReady = (c: Growing | undefined, now: number) => !!c && now >= readyAt(c);

export const growth = (c: Growing, now: number) => Math.max(0, Math.min(1, (now - c.t) / c.d));

export function isRare(e?: any) {
  let t = e.c;
  if (!t) return false;
  let o = Math.imul(e.i, 2654435761) ^ (t.t % 4294967296) ^ Math.floor(t.t / 4294967296);
  o = Math.imul(o ^ (o >>> 16), 2246822507);
  o = Math.imul(o ^ (o >>> 13), 3266489909);
  return ((o ^ (o >>> 16)) >>> 0) / 4294967296 < (t.w ? RARE.watered : RARE.chance);
}

export function addFound(e?: any, t?: any) {
  return e.found.includes(t) ? false : (e.found.push(t), true);
}

export function rollGenre(e?: any, t?: any) {
  let o = GENRES.flatMap((a) => Array(e.found.includes(a.id) ? 1 : 3).fill(a.id));
  return o[Math.min(o.length - 1, Math.floor(t() * o.length))];
}

export function harvest(f?: any, it?: any, now?: any, rand = Math.random, n = 1): { coins: number; xp: number; zombie?: Zombie; rare?: any; fresh?: boolean; effect?: number; set?: boolean } | null {
  let g2 = it.c;
  if (!g2 || !isReady(g2, now)) return null;
  let c = cropOf(g2.k),
    coins = isRare(it),
    coins2 = Math.round(c!.sell * n * (coins ? RARE.times : 1) * (1 + (g2.w ? WATER.worth : 0)) * (1 + crewBonus(f)) * (1 + barnBonus(f)) * (1 + fameBonus(f, 'bass')) * (1 + 0.03 * Math.min(3, pathsIn(f.zombies, 'low'))) * (1 + fareBonus(f)) * (g2.k === 'tube' && isDark(now) ? 1.4 : 1));
  f.coins += coins2;
  f.xp += c!.xp;
  f.stats.harvested++;
  f.stats.earned += coins2;
  if (g2.k === 'pick') {
    f.stats.picks++;
  }
  const got = (more(f).got ??= {});
  got[g2.k as CropId] = (got[g2.k as CropId] ?? 0) + 1;
  const effect = g2.k === 'pepper' ? effectOf(it) : undefined, set = effect !== undefined && pickEffect(f, effect);
  if (g2.k === 'melon') for (const q of f.items) if (q.m === it.i) delete q.m;
  if (g2.n > 1) {
    it.c = { k: g2.k, t: now, d: Math.round((c!.again ?? c!.ms) * (1 - growthBonus(f))), n: g2.n - 1 };
  } else {
    delete it.c;
  }
  if (g2.k !== 'vest') return { coins: coins2, xp: c!.xp, ...(coins ? { rare: coins, fresh: addFound(f, g2.k) } : {}), ...(effect !== undefined ? { effect, set } : {}) };
  let l = addZombie(f, rand);
  if (coins) {
    l.g = rollGenre(f, rand);
  }
  return { coins: coins2, xp: c!.xp, zombie: l, ...(l.g ? { rare: true, fresh: addFound(f, l.g) } : {}) };
}

export const MIX = { cost: 1_000, chance: 0.35, perMiss: 0.2, xp: 30 };

export const mixChance = (e?: any) => Math.min(1, MIX.chance + MIX.perMiss * e.luck);

/** Two different rare genres cost more: nobody knows what comes out */
export const mixCost = (a?: Zombie, b?: Zombie) => (a?.g && b?.g && a.g !== b.g && !mythOf(a.g) && !mythOf(b.g) ? MYTH_COST : MIX.cost);

export function combine(e?: any, t?: any, o?: any, a = Math.random) {
  let n = e.zombies.find((l: any) => l.i === t),
    r = e.zombies.find((l: any) => l.i === o);
  if (!n || !r || n === r) return { why: 'Pick two zombies' };
  let i = [n, r].find((l) => isAway(e, l.i));
  if (i) return { why: `${i.name} is busy with the band` };
  const cost = mixCost(n, r), myth = cost > MIX.cost ? mythFrom(n.g, r.g) : undefined;
  if (e.coins < cost) return { why: 'Not enough coins' };
  e.coins -= myth ? cost : MIX.cost; // nothing new, no extra charge
  e.stats.combined++;
  e.xp += 20;
  let s = myth?.id ?? (mythOf(n.g) ? n.g : mythOf(r.g) ? r.g : (n.g ?? r.g)),
    f = !!myth;
  if (s) {
    n.g = s;
  } else {
    if (a() < mixChance(e)) {
      n.g = rollGenre(e, a);
      e.luck = 0;
      f = true;
    } else {
      e.luck++;
    }
  }
  n.xp += r.xp + MIX.xp;
  delete n.job;
  delete n.b;
  e.zombies = e.zombies.filter((l: any) => l !== r);
  return { why: '', zombie: n, rare: f, myth: !!myth, fresh: f && (myth ? addMyth(e, myth.id) : addFound(e, n.g)) };
}

export const HARVEST_MS = 2 * MIN;

export const WATER_MS = 5 * MIN;

export const ZOMBIE_FASTER = 0.1;

export const RAIN_FASTER = 0.1;

export const RAIN_FASTER_EMO = 0.2;

export const jobMs = (e?: any, t?: any, o?: any) =>
  Math.round(
    (o === 'harvest' ? HARVEST_MS : WATER_MS) *
      (hasG(t, 'thrash') ? 1 / 2 : 1) * (hasG(t, 'black') ? 1 / 3 : 1) * (hasG(t, 'doom') ? 3 : 1) * (hasG(t, 'beat') ? 2 : 1) * (t.p === 'blast' ? 0.7 : 1) *
      (1 - perkCount(e, 'hard', t) * 0.15),
  );

export const NIGHT = { from: 20, to: 6 };

export function nextNight(e?: any) {
  let t = new Date(e),
    o = t.getHours();
  return o >= NIGHT.from || o < NIGHT.to ? e : t.setHours(NIGHT.from, 0, 0, 0);
}

export const isUp = (e?: any, t?: any) => !hasG(e, 'black') || nextNight(t) === t;

/** Out playing a gig right now */
export const isAway = (f: Farm, id: number) => !!f.gig?.crew.includes(id) || !!f.rec?.crew.includes(id) || f.more?.busk?.z === id;

export function setJob(f?: any, id?: any, job?: any, now?: any) {
  let z = f.zombies.find((q: any) => q.i === id);
  return z ? (isAway(f, id) ? `${z.name} is busy with the band` : (job ? ((z.job = job), (z.b = now + jobMs(f, z, job))) : (delete z.job, delete z.b), '')) : 'That zombie is gone';
}

export function runJobs(f?: any, now?: any): Work[] {
  let done: Work[] = [];
  for (let guard = 0; guard < 4_000; guard++) {
    let n = null;
    for (let l of f.items)
      if (l.c && !l.c.r) {
        let d = rainBetween(l.c.t, Math.min(now, readyAt(l.c) - 1));
        if (d !== null && (!n || d < n.at)) {
          n = { at: d, it: l };
        }
      }
    let best = null;
    for (let z2 of f.zombies)
      if (!(!z2.job || z2.job === 'roadie'))
        for (let it2 of f.items) {
          let c = it2.c;
          if (!c) continue;
          let free = z2.b ?? now,
            at2;
          if (z2.job === 'harvest') {
            if (c.k === 'vest') continue;
            at2 = Math.max(free, readyAt(c));
          } else {
            if (c.z) continue;
            at2 = Math.max(free, c.t);
          }
          if (hasG(z2, 'black')) {
            at2 = nextNight(at2);
          }
          if (z2.job === 'water' && at2 >= readyAt(c)) continue;
          let since = z2.job === 'harvest' ? readyAt(c) : c.t;
          if (at2 <= now && (!best || at2 < best.at || (at2 === best.at && (since < best.since || (since === best.since && it2.i < best.it.i))))) {
            best = { at: at2, since, z: z2, it: it2 };
          }
        }
    if (n && (!best || n.at <= best.at)) {
      let l = n.it.c;
      l.r = 1;
      l.d = Math.max(n.at - l.t, Math.round(l.d * (1 - (perkCount(f, 'emo') ? RAIN_FASTER_EMO : RAIN_FASTER))));
      continue;
    }
    if (!best) break;
    let { at, z, it } = best;
    if (z.job === 'harvest') {
      z.b = at + jobMs(f, z, 'harvest');
      for (let it2 of hasG(z, 'beat') ? [it, ...f.items.filter((d: any) => d !== it && d.y === it.y && d.c && d.c.k !== 'vest' && isReady(d.c, at))] : [it]) {
        if (hasG(z, 'prog')) {
          z.n = ((z.n ?? 0) + 1) % 7;
        }
        let d = it2.c.k,
          h = harvest(f, it2, at, Math.random, (hasG(z, 'doom') ? 2 : 1) * (hasG(z, 'prog') && !z.n ? 7 : 1));
        done.push({ z: z.i, x: it2.x, y: it2.y, coins: h?.coins ?? 0, ...(h?.rare ? { rare: d, fresh: h.fresh } : {}) });
      }
    } else {
      z.b = at + jobMs(f, z, 'water');
      it.c.z = 1;
      it.c.d = Math.round(it.c.d * (1 - ZOMBIE_FASTER));
      done.push({ z: z.i, x: it.x, y: it.y });
    }
  }
  return done;
}

export const VENUES: Venue[] = [
  { id: 'mic', name: 'Open mic', note: 'One zombie is enough', ms: 30 * MIN, min: 1, needs: 0, pay: 60, fans: 3, skill: 1, xp: 4, loot: 0.02 },
  { id: 'house', name: 'House show', note: 'Mind the furniture', ms: HOUR, min: 2, needs: 5, pay: 180, fans: 8, skill: 1.5, xp: 8, loot: 0.05 },
  { id: 'dive', name: 'Dive bar', note: 'The floor is sticky', ms: 3 * HOUR, min: 3, needs: 30, pay: 600, fans: 25, skill: 2.5, xp: 20, loot: 0.1 },
  { id: 'club', name: 'Club night', note: 'An actual sound guy', ms: 6 * HOUR, min: 3, needs: 150, pay: 1500, fans: 60, skill: 4, xp: 40, loot: 0.15 },
  { id: 'fest', name: 'Summer festival', note: 'Your name on the poster', ms: 12 * HOUR, min: 4, needs: 600, pay: 4_000, fans: 160, skill: 6, xp: 80, loot: 0.25 },
];

export const STOPS: (Venue & { city: string; loves: GenreId; deco: DecoId; x: number; y: number })[] = [
  {
    id: 'nashville',
    city: 'Nashville',
    name: 'The Rusty Spur',
    note: 'Boots on every table',
    ms: 2 * HOUR,
    min: 2,
    needs: 40,
    pay: 500,
    fans: 25,
    skill: 2,
    xp: 15,
    loot: 0,
    loves: 'hair',
    deco: 'boot',
    x: 20,
    y: 33,
  },
  {
    id: 'mexico',
    city: 'Mexico City',
    name: 'La Cripta',
    note: 'They sing louder than you',
    ms: 3 * HOUR,
    min: 3,
    needs: 100,
    pay: 900,
    fans: 40,
    skill: 2.5,
    xp: 22,
    loot: 0,
    loves: 'thrash',
    deco: 'calavera',
    x: 16,
    y: 51,
  },
  {
    id: 'london',
    city: 'London',
    name: 'The Damp Cellar',
    note: 'Rain inside, too',
    ms: 4 * HOUR,
    min: 3,
    needs: 200,
    pay: 1500,
    fans: 60,
    skill: 3,
    xp: 30,
    loot: 0,
    loves: 'doom',
    deco: 'booth',
    x: 45.3,
    y: 29,
  },
  {
    id: 'berlin',
    city: 'Berlin',
    name: 'Bunker 666',
    note: 'Opens at 4 in the morning',
    ms: 5 * HOUR,
    min: 3,
    needs: 350,
    pay: 2200,
    fans: 80,
    skill: 4,
    xp: 40,
    loot: 0,
    loves: 'hard',
    deco: 'bear',
    x: 56,
    y: 36,
  },
  {
    id: 'bergen',
    city: 'Bergen',
    name: 'The Frost Hall',
    note: 'Bring a coat and corpse paint',
    ms: 6 * HOUR,
    min: 3,
    needs: 550,
    pay: 3_000,
    fans: 110,
    skill: 5,
    xp: 50,
    loot: 0,
    loves: 'black',
    deco: 'ice',
    x: 52,
    y: 19,
  },
  {
    id: 'saopaulo',
    city: 'São Paulo',
    name: 'Praça do Barulho',
    note: 'The pit has its own weather',
    ms: 7 * HOUR,
    min: 4,
    needs: 850,
    pay: 4200,
    fans: 150,
    skill: 6,
    xp: 65,
    loot: 0,
    loves: 'beat',
    deco: 'parrot',
    x: 31,
    y: 75,
  },
  {
    id: 'tokyo',
    city: 'Tokyo',
    name: 'Neon Dome',
    note: 'Everyone claps in odd time',
    ms: 9 * HOUR,
    min: 4,
    needs: 1300,
    pay: 6_000,
    fans: 200,
    skill: 7,
    xp: 85,
    loot: 0,
    loves: 'prog',
    deco: 'cat',
    x: 86,
    y: 41,
  },
  {
    id: 'sydney',
    city: 'Sydney',
    name: 'The Big Beach',
    note: 'The last stop. Play all night',
    ms: 12 * HOUR,
    min: 5,
    needs: 2_000,
    pay: 10_000,
    fans: 300,
    skill: 8,
    xp: 120,
    loot: 0,
    loves: 'scene',
    deco: 'surf',
    x: 90,
    y: 82,
  },
];

export const stopOf = (e?: any) => STOPS.find((t) => t.id === e);

export function stopLocked(e?: any, t?: any) {
  let o = STOPS[STOPS.indexOf(t) - 1];
  return o && !e.tour.includes(o.id)
    ? `Play ${o.city} first`
    : e.fans < t.needs
      ? `${t.city} wants a band with ${t.needs.toLocaleString('en-US')} fans. You have ${e.fans.toLocaleString('en-US')}`
      : '';
}

export const MAX_BAND = 5;

export const venueOf = (e?: any) => VENUES.find((t) => t.id === e) ?? stopOf(e);

/** 1 to 10. Each level takes 10 more than the one before. */
export function skillOf(xp: number): number {
  let s = 1,
    left = xp;
  while (s < 10 && left >= s * 10) {
    left -= s * 10;
    s++;
  }
  return s;
}

/** Gear to rehearse with: each kind on the farm makes gigs pay more */
export const practice = (f: Farm) => (['amp', 'drums', 'wall', 'stage'] as DecoId[]).filter((k) => countOf(f, k)).length * 0.05;

export const roadies = (f: Farm) => Math.min(3, f.zombies.filter((z) => z.job === 'roadie').length);

export function planGig(f?: any, v?: any, ids?: any) {
  let band = f.zombies.filter((z: any) => ids.includes(z.i)),
    parts = new Set(band.map((z: any) => z.part)).size,
    skill = band.length ? band.reduce((s: any, z: any) => s + skillOf(z.xp), 0) / band.length : 0,
    pay = Math.round(v.pay * (1 + Math.max(0, parts - 1) * 0.1 + skill * 0.03 + roadies(f) * 0.05 + practice(f) + (countOf(f, 'van') || countOf(f, 'bus') ? 0.2 : 0) + fameBonus(f, 'guitar') + pathsIn(band, 'riff') * 0.08) * (1 + fareBonus(f))),
    edge = (skill - v.skill) * 0.08 + (parts - 1) * 0.04 + pathsIn(band, 'groove') * 0.06,
    ms = Math.round(v.ms * (1 - 0.12 * Math.min(2, pathsIn(band, 'time')))),
    within = (x?: any, lo?: any, hi?: any) => Math.max(lo, Math.min(hi, x)),
    pay2 = Math.round(
      v.fans *
        (1 + band.filter((d: any) => hasG(d, 'nu')).length * 0.25 + band.filter((d: any) => hasG(d, 'scene')).length * 0.1 + pathsIn(band, 'scream') * 0.2) *
        (band.some((d: any) => !!stopOf(v.id) && hasG(d, stopOf(v.id)!.loves)) ? 1.3 : 1) *
        (1 + fameBonus(f, 'vocals')),
    );
  return { pay, fans: pay2, ms, parts, skill, rough: within(0.25 - edge, 0.05, 0.7), great: within(0.15 + edge, 0.05, 0.5) };
}

export function startGig(f?: any, venue?: any, ids?: any, now?: any, rand = Math.random) {
  let v = venueOf(venue),
    crew = [...new Set(ids)];
  if (!v) return 'That venue closed down';
  if (f.gig) return 'The band is already out';
  let rand2 = stopOf(venue),
    f2 = rand2 && stopLocked(f, rand2);
  if (f2) return f2;
  if (f.fans < v.needs) return `${v.name} wants a band with ${v.needs} fans`;
  if (crew.length < v.min) return `${v.name} needs at least ${v.min} zombie${v.min === 1 ? '' : 's'}`;
  if (crew.length > MAX_BAND) return `${MAX_BAND} zombies is the most that fit in the van`;
  if (
    crew.some((id) => {
      let z = f.zombies.find((q: any) => q.i === id);
      return !z || z.job || isAway(f, z.i);
    })
  )
    return 'Only zombies without a farm job can go';
  let p = planGig(f, v, crew),
    roll = rand(),
    how = roll < p.rough ? 'rough' : roll > 1 - p.great ? 'great' : 'good',
    k = how === 'rough' ? 0.6 : how === 'great' ? 1.5 : 1,
    chance = v.loot * (how === 'great' ? 2 : how === 'rough' ? 0.5 : 1) * (1 + roadies(f) * 0.15),
    finds = DECOS.filter((d) => d.gig && !d.city && d.id !== 'statue' && d.id !== 'junk');
  f.gig = { v: v.id, crew, t: now, d: p.ms, how, pay: Math.round(p.pay * k), fans: Math.round(p.fans * k) };
  if (rand2) {
    if (how !== 'rough' && !f.tour.includes(rand2.id)) {
      f.gig.loot = rand2.deco;
    }
  } else {
    if (rand() < chance) {
      f.gig.loot = finds[Math.min(finds.length - 1, Math.floor(rand() * finds.length))].id;
    }
  }
  return '';
}

export const gigDone = (f: Farm, now: number) => !!f.gig && now >= f.gig.t + f.gig.d;

export function finishGig(f?: any, now?: any) {
  let g2 = f.gig,
    v = g2 && venueOf(g2.v);
  if (!g2 || !v || !gigDone(f, now)) return null;
  f.coins += g2.pay;
  f.fans += g2.fans;
  const legs = (g2.stops ?? []).map((c: string) => stopOf(c)).filter(Boolean), xp = legs.length ? legs.reduce((s: number, l: any) => s + l.xp, 0) : v.xp;
  f.xp += xp;
  if (legs.length) { more(f).trips = (more(f).trips ?? 0) + 1; f.rp += legs.length - 1; }
  f.stats.gigs++;
  f.stats.earned += g2.pay;
  let better = [];
  for (let z of f.zombies)
    if (g2.crew.includes(z.i)) {
      let was = skillOf(z.xp);
      z.xp += xp;
      if (skillOf(z.xp) > was) {
        better.push(z.name);
      }
    }
  if (g2.loot) {
    f.stash[g2.loot] = (f.stash[g2.loot] ?? 0) + 1;
  }
  if (!legs.length && stopOf(v.id) && g2.how !== 'rough' && !f.tour.includes(v.id)) {
    f.tour.push(v.id);
  }
  delete f.gig;
  return { gig: g2, venue: v, better };
}

export const nextLand = (f: Farm) => (f.realm ? UNDER_LAND : LAND).find((l) => l.size > f.size);

export function expand(f: Farm): string {
  const l = nextLand(f);
  if (!l) return 'This is all the land there is';
  if (f.coins < l.cost) return 'Not enough coins';
  const was = f.size;
  f.coins -= l.cost;
  f.size = l.size;
  if (!f.realm) dumpJunk(f, 3, Math.random, was); // what the woods were hiding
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

export const waterPay = (e?: any) => WATER.coins * (perkCount(e, 'scene') ? 2 : 1);

export function rewardWater(f?: any) {
  f.coins += waterPay(f);
  f.xp += 2;
  f.stats.watered++;
}

export const GOALS: Goal[] = [
  { stage: 'Empty lot', text: 'Plant 6 crops', reward: 40, at: (f?: any) => [f.stats.planted, 6] },
  { stage: 'Empty lot', text: 'Harvest 12 pick sprouts', reward: 80, at: (f?: any) => [f.stats.picks, 12] },
  { stage: 'Empty lot', text: 'Hang 2 string lights', reward: 150, at: (f?: any) => [countOf(f, 'lights'), 2] },
  { stage: 'Empty lot', text: 'Send a zombie to an open mic', reward: 150, at: (f?: any) => [f.stats.gigs + (f.gig ? 1 : 0), 1] },
  { stage: 'Backyard show', text: 'Grow a second metalhead zombie', reward: 400, at: (f?: any) => [f.zombies.length, 2] },
  { stage: 'Backyard show', text: 'Water 5 of a neighbor’s crops', reward: 200, at: (f?: any) => [f.stats.watered, 5] },
  { stage: 'Backyard show', text: 'Set up a drum kit and 2 amps', reward: 600, at: (f?: any) => [Math.min(1, countOf(f, 'drums')) + Math.min(2, countOf(f, 'amp')), 3] },
  { stage: 'Backyard show', text: 'Give a zombie a farm job', reward: 300, at: (f?: any) => [f.zombies.filter((z: any) => z.job).length, 1] },
  { stage: 'Local fest', text: 'Get 100 fans', reward: 1_000, at: (f?: any) => [f.fans, 100] },
  { stage: 'Local fest', text: 'Reach 150 vibe', reward: 1500, at: (f?: any) => [vibeOf(f), 150] },
  { stage: 'Local fest', text: 'Park a tour van', reward: 2_000, at: (f?: any) => [countOf(f, 'van'), 1] },
  { stage: 'Local fest', text: 'Raise a crew of 6', reward: 3_000, at: (f?: any) => [f.zombies.length, 6] },
  { stage: 'Local fest', text: 'Combine two zombies into one', reward: 2_000, at: (e?: any) => [e.stats.combined, 1] },
  { stage: 'Headliner', text: 'Get 1,000 fans', reward: 8_000, at: (f?: any) => [f.fans, 1_000] },
  { stage: 'Headliner', text: 'Earn 100,000 coins', reward: 10_000, at: (f?: any) => [f.stats.earned, 100_000] },
  { stage: 'Headliner', text: 'Find 5 rare things', reward: 15_000, at: (e?: any) => [e.found.length, 5] },
  { stage: 'Headliner', text: 'Build the festival main stage', reward: 25_000, at: (f?: any) => [countOf(f, 'stage'), 1] },
  { stage: 'World famous', text: 'Win 5 battles of the bands', reward: 10_000, at: (e?: any) => [e.stats.wins, 5] },
  {
    stage: 'World famous',
    text: 'Upgrade a building to level 3',
    reward: 15_000,
    at: (e?: any) => [Math.max(0, ...e.items.filter((t: any) => BUILDINGS[t.k]).map((t: any) => t.l ?? 1)), 3],
  },
  { stage: 'World famous', text: 'Play every city on the world tour', reward: 40_000, at: (e?: any) => [e.tour.length, STOPS.length] },
  { stage: 'World famous', text: 'Beat The Overlords', reward: 50_000, at: (e?: any) => [e.rivals, 6] },
  { stage: 'Legend', text: 'Record a full album', reward: 20_000, at: (f?: any) => [f.albums.filter((a: any) => a.kind === 'album').length, 1] },
  { stage: 'Legend', text: 'Host a festival day', reward: 20_000, at: (f?: any) => [f.stats.fests, 1] },
  { stage: 'Legend', text: 'Put a zombie in the Hall of Fame', reward: 40_000, at: (f?: any) => [f.fame.length, 1] },
  { stage: 'Legend', text: 'Take the bus on a tour of several cities', reward: 25_000, at: (f?: any) => [f.more?.trips ?? 0, 1] },
  { stage: 'Legend', text: 'Put on 5 shows at your own venue', reward: 30_000, at: (f?: any) => [f.more?.club?.n ?? 0, 5] },
  { stage: 'Legend', text: 'Discover a mythic zombie', reward: 30_000, at: (f?: any) => [f.more?.myth?.length ?? 0, 1] },
  { stage: 'Legend', text: 'Score a hit with your record label', reward: 40_000, at: (f?: any) => [f.more?.label?.hits ?? 0, 1] },
  { stage: 'Legend', text: 'Harvest 20 crops in the Underworld', reward: 50_000, at: (f?: any) => [['ember', 'bone', 'soul', 'hell'].reduce((s, k) => s + (f.more?.got?.[k] ?? 0), 0), 20] },
  { stage: 'Legend', text: 'Play a farewell tour', reward: 50_000, at: (f?: any) => [f.more?.fare ?? 0, 1] },
];

export const FINDS = [...CROPS.filter((e) => e.id !== 'vest').map((e) => e.id), ...GENRES.map((e) => e.id)];

/** Pay out every goal that is done, in order */
export function claimGoals(f: Farm): Goal[] {
  const done: Goal[] = [];
  for (let g = GOALS[f.goal]; g; g = GOALS[f.goal]) {
    const [n, of] = g.at(f);
    if (n < of) break;
    f.coins += g.reward;
    f.goal++;
    done.push(g);
  }
  return done;
}

// ---------- saved data ----------
export const num = (v: unknown, lo: number, hi: number, d = lo) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d);

export const times = (e?: any, t?: any) => (Array.isArray(e) ? e : []).filter((o) => typeof o == 'number' && Number.isFinite(o)).slice(-t);

export const text = (v: unknown, max: number) =>
  typeof v === 'string'
    ? v
        .replace(/[\u0000-\u001f]/g, '')
        .trim()
        .slice(0, max)
    : '';

export const zombieName = (v: unknown) => text(v, 16) || 'Zombie';

export function cleanFarm(raw?: any): Farm | null {
  if (!raw || typeof raw != 'object' || raw.v !== 1 || !Array.isArray(raw.items)) return null;
  let st = raw.stats ?? {},
    f: Farm = {
      v: 1,
      coins: num(raw.coins, 0, 1_000_000_000),
      xp: num(raw.xp, 0, 100_000_000),
      size: LAND.some((l) => l.size === raw.size) ? raw.size : 8,
      seq: num(raw.seq, 1, 1_000_000_000, 1),
      goal: num(raw.goal, 0, GOALS.length),
      items: [],
      zombies: [],
      fans: num(raw.fans, 0, 1_000_000_000),
      albums: [],
      fame: [],
      paid: {},
      stash: {},
      found: FINDS.filter((d) => Array.isArray(raw.found) && raw.found.includes(d)),
      luck: num(raw.luck, 0, 9),
      stats: {
        combined: num(st.combined, 0, 1_000_000_000),
        gigs: num(st.gigs, 0, 1_000_000_000),
        planted: num(st.planted, 0, 1_000_000_000),
        picks: num(st.picks, 0, 1_000_000_000),
        harvested: num(st.harvested, 0, 1_000_000_000),
        watered: num(st.watered, 0, 1_000_000_000),
        earned: num(st.earned, 0, 1_000_000_000_000),
        wins: num(st.wins, 0, 1_000_000_000),
        fests: num(st.fests, 0, 1_000_000_000),
      },
      rp: num(raw.rp, 0, 1_000_000),
      closet: [],
      pets: [],
      tour: STOPS.map((d) => d.id).filter((t) => Array.isArray(raw.tour) && raw.tour.includes(t)),
      rivals: num(raw.rivals, 0, 6),
      fought: times(raw.fought, 6),
      book: [],
      mail: {},
      bag: {},
      mort: times(raw.mort, WATER.perFriend),
    },
    a = (d?: any) => (Array.isArray(d) ? d : []);
  for (let d of new Set(a(raw.closet))) {
    if (wearOf(d)) {
      f.closet.push(d);
    }
  }
  for (let d of a(raw.book).slice(-40))
    if (d && text(d.by, 40)) {
      let h = text(d.note, 120),
        u = text(d.got, 40);
      f.book.push({ by: text(d.by, 40), at: num(d.at, 0, 100_000_000_000_000), ...(h ? { note: h } : {}), ...(u ? { got: u } : {}) });
    }
  if (raw.mail && typeof raw.mail == 'object')
    for (let [d, h] of Object.entries(raw.mail).slice(-60)) {
      if (/^[A-Za-z0-9_-]{1,240}$/.test(d) && d !== '__proto__') {
        f.mail[d] = num(h, 0, 100_000_000_000_000);
      }
    }
  for (let d of CROPS) {
    if (raw.bag?.[d.id]) {
      f.bag[d.id] = num(raw.bag[d.id], 1, 999);
    }
  }
  for (let d of ['till', 'prac', 'met']) {
    if (typeof raw[d] == 'number' && Number.isFinite(raw[d])) {
      (f as any)[d] = num(raw[d], 0, 100_000_000_000_000);
    }
  }
  if (raw.quest && typeof raw.quest == 'object') {
    f.quest = { from: num(raw.quest.from, 0, 1_000_000_000), n: num(raw.quest.n, 1, 99, 8), until: num(raw.quest.until, 0, 100_000_000_000_000) };
  }
  let ids = new Set(),
    id = (v2?: any) => {
      let n = num(v2, 1, 1_000_000_000, 0);
      if (!n || ids.has(n)) for (n = f.seq; ids.has(n);) n++;
      ids.add(n);
      f.seq = Math.max(f.seq, n + 1);
      return n;
    };
  cleanFame(f, raw, id);
  const cleanItems = (f: Farm, items: any[]) => {
  let plots = 0;
  for (let r of items.slice(0, 400)) {
    if (
      !r ||
      (r.k !== 'plot' && !decoOf(r.k)) ||
      !Number.isInteger(r.x) ||
      !Number.isInteger(r.y) ||
      !fits(f, r.k, r.x, r.y, !!r.f) ||
      (r.k === 'plot' && ++plots > (f.realm ? UNDER_PLOTS : MAX_PLOTS)) ||
      (r.k !== 'plot' && decoOf(r.k)!.realm !== f.realm && (decoOf(r.k)!.realm || BUILDINGS[r.k])) ||
      (BUILDINGS[r.k] && countOf(f, r.k)) ||
      (r.k === 'statue' && (!f.fame.some((l) => l.i === r.h) || f.items.some((i) => i.h === r.h)))
    )
      continue;
    let it: Item = { i: id(r.i), k: r.k, x: r.x, y: r.y };
    if (r.f && r.k !== 'plot') {
      it.f = 1;
    }
    if (BUILDINGS[r.k] && r.l > 1) {
      it.l = num(r.l, 1, 3);
    }
    if (r.k === 'statue') it.h = r.h;
    let c = r.c && r.k === 'plot' ? cropOf(r.c.k) : undefined;
    if (c && c.realm === f.realm) {
      it.c = { k: c.id, t: num(r.c.t, 0, 100_000_000_000_000), d: num(r.c.d, 1_000, c.ms, c.ms), n: num(r.c.n, 1, c.harvests) };
      let by = text(r.c.w, 40);
      if (by) {
        it.c.w = by;
      }
      if (r.c.z) {
        it.c.z = 1;
      }
      if (r.c.r) {
        it.c.r = 1;
      }
    }
    f.items.push(it);
  }
  // a melon's other three plots, as long as the melon is really there
  for (const r of items.slice(0, 400)) {
    const it = r?.m && f.items.find((i) => i.k === 'plot' && i.x === r.x && i.y === r.y), root = it && f.items.find((i) => i.i === r.m && i.c?.k === 'melon');
    if (it && root && !it.c && it.x - root.x >= 0 && it.x - root.x < 2 && it.y - root.y >= 0 && it.y - root.y < 2) it.m = root.i;
  }
  };
  cleanItems(f, raw.items);
  for (let z of (Array.isArray(raw.zombies) ? raw.zombies : []).slice(0, MAX_CREW))
    if (z) {
      let i = id(z.i),
        q: Zombie = { i, name: zombieName(z.name), look: num(z.look, 0, 9999), part: PARTS.includes(z.part) ? z.part : PARTS[f.zombies.length % 4], xp: num(z.xp, 0, 1_000_000) };
      if (JOBS.some((j) => j.id === z.job)) {
        q.job = z.job;
        q.b = num(z.b, 0, 100_000_000_000_000);
      }
      let b = genreOf(z.g);
      if (b) {
        q.g = b.id;
        if (!mythOf(b.id)) addFound(f, b.id);
        if (hasG(q, 'prog') && z.n) {
          q.n = num(z.n, 0, 6);
        }
      }
      const path = pathOf(z.p);
      if (path && path.part === q.part && skillOf(q.xp) >= PATH.skill) q.p = path.id;
      let m: Record<string, string> = {};
      if (z.wear && typeof z.wear == 'object')
        for (let g of Object.values(z.wear)) {
          let x = wearOf(g);
          if (x && f.closet.includes(x.id)) {
            m[x.slot] = x.id;
          }
        }
      if (Object.keys(m).length) {
        q.wear = m;
      }
      f.zombies.push(q);
    }
  for (let d of a(raw.pets)) {
    let h = petOf(d?.k);
    if (h && !f.pets.some((u) => u.k === h.id)) {
      f.pets.push({ i: id(d.i), k: h.id, name: text(d.name, 16) || h.first, t: num(d.t, 0, 100_000_000_000_000) });
    }
  }
  for (let d of DECOS) {
    if (raw.stash?.[d.id]) {
      f.stash[d.id] = num(raw.stash[d.id], 0, 999);
    }
  }
  let g2 = raw.gig,
    v = g2 && venueOf(g2.v),
    crew = v && Array.isArray(g2.crew) ? g2.crew.filter((n: any) => f.zombies.some((z) => z.i === n)).slice(0, MAX_BAND) : [];
  const stops: string[] = v && Array.isArray(g2.stops) ? g2.stops.filter((c: any) => stopOf(c)).slice(0, 4) : [];
  if (v && crew.length) {
    f.gig = {
      v: v.id,
      crew,
      t: num(g2.t, 0, 100_000_000_000_000),
      d: num(g2.d, 0, v.ms * 4, v.ms),
      how: ['rough', 'good', 'great'].includes(g2.how) ? g2.how : 'good',
      pay: num(g2.pay, 0, v.pay * (stops.length ? 60 : 8)),
      fans: num(g2.fans, 0, v.fans * (stops.length ? 60 : 8)),
      ...(stops.length > 1 ? { stops } : {}),
    };
    if (decoOf(g2.loot)?.gig) {
      f.gig.loot = g2.loot;
    }
    for (let z of f.zombies) {
      if (crew.includes(z.i)) {
        delete z.job;
        delete z.b;
      }
    }
  }
  cleanLate(f, raw, id);
  cleanEarly(f, raw);
  cleanBig(f, raw, cleanItems);
  return f;
}

export const summary = (e?: any) => ({ level: levelOf(e.xp).level, zombies: e.zombies.length, vibe: vibeOf(e), band: e.more?.band as import('./early').Band | undefined, stage: (GOALS[e.goal] ?? GOALS[GOALS.length - 1]).stage });

export function mortFarm(now: number): Farm {
  let f = newFarm(() => 0.35);
  f.items = [];
  f.zombies = [];
  f.size = 12;
  f.xp = 4_000;
  f.goal = 7;
  let put = (k?: any, x?: any, y?: any, flip?: any) => {
    if (fits(f, k, x, y, flip)) {
      f.items.push({ i: f.seq++, k, x, y, ...(flip ? { f: 1 } : {}) });
    }
  };
  put('van', 1, 1);
  put('pond', 8, 8);
  put('drums', 5, 1);
  put('amp', 4, 1);
  put('amp', 6, 1);
  put('barrel', 9, 5);
  put('ramp', 8, 1);
  for (let [x, y] of [
    [0, 4],
    [11, 4],
    [0, 9],
    [6, 10],
    [11, 11],
    [7, 4],
  ] as any[])
    put('lights', x, y);
  for (let x = 1; x < 7; x++) put('fence', x, 4);
  for (let y = 4; y < 11; y++) put('vinyl', 7, y);
  let kinds = ['cymbal', 'string', 'stick', 'cymbal', 'vest'];
  for (let y = 5; y < 9; y++)
    for (let x = 1; x < 6; x++) {
      put('plot', x, y);
      let c = cropOf(kinds[(x + y) % kinds.length]),
        cycle = c!.ms * 1.25,
        off = (((x * 7 + y * 13) % 20) / 20) * cycle,
        it = itemAt(f, x, y);
      if (it) {
        it.c = { k: c!.id, t: Math.floor((now + off) / cycle) * cycle - off, d: c!.ms, n: 1 };
      }
    }
  for (let [i, name] of ['Agnes', 'Boris', 'Clementine', 'Old Yeller'].entries())
    f.zombies.push({ i: f.seq++, name, look: 1234 + i * 1717, part: PARTS[i], xp: 200, ...(i === 3 ? { g: 'doom' } : {}), ...(i === 1 ? { job: 'water', b: now } : {}) });
  put('gnome', 10, 6);
  return f;
}

export const buildingOf = (e?: any, t?: any) => e.items.find((o: any) => o.k === t);

export const levelOfBuilding = (e?: any) => e.l ?? 1;

export const upgradeCost = (e?: any) => BUILDINGS[e.k]?.up[levelOfBuilding(e) - 1] ?? null;

export function upgrade(e?: any, t?: any) {
  let o = e.items.find((n: any) => n.i === t),
    a = o ? upgradeCost(o) : null;
  return !o || a === null
    ? 'That is as big as it gets'
    : e.coins < a
      ? 'Not enough coins'
      : ((e.coins -= a), (o.l = levelOfBuilding(o) + 1), (e.xp += Math.round(Math.min(a, 20_000) / 25)), '');
}

export const TILL_HOURS = 8;

export const tillPerHour = (e?: any, t?: any) => Math.round((10 + Math.min(e.fans, 400 * t) * 0.1) * t);

export function tillNow(e?: any, t?: any) {
  let o = buildingOf(e, 'merch');
  return o && e.till ? Math.floor(tillPerHour(e, levelOfBuilding(o)) * Math.min(TILL_HOURS, Math.max(0, (t - e.till) / 3_600_000))) : 0;
}

export function emptyTill(e?: any, t?: any) {
  let o = tillNow(e, t);
  if (o > 0) {
    e.coins += o;
    e.stats.earned += o;
    e.till = t;
  }
  return Math.max(0, o);
}

export function passTime(e?: any, t?: any) {
  let o = [],
    a = [],
    n = buildingOf(e, 'garage');
  if (!n) delete e.prac;
  else if (!e.prac || e.prac > t) e.prac = t;
  else {
    let r = Math.floor((t - e.prac) / 3_600_000);
    if (r) {
      e.prac += r * 3_600_000;
      for (let i of e.zombies)
        if (!i.job && !isAway(e, i.i)) {
          let s = skillOf(i.xp);
          i.xp += Math.min(12, r) * levelOfBuilding(n);
          if (skillOf(i.xp) > s) {
            o.push(i.name);
          }
        }
    }
  }
  if (buildingOf(e, 'merch')) {
    if (!e.till || e.till > t) {
      e.till = t;
    }
  } else {
    delete e.till;
  }
  for (let r of e.pets) {
    if (r.t > t) {
      r.t = t;
    }
    let i = Math.floor((t - r.t) / DIG.ms);
    for (let s = Math.max(0, i - DIG.most); s < i; s++) {
      if (pickHash(r.i, Math.floor(r.t / DIG.ms) + s) % 100 < DIG.chance) {
        e.rp++;
        a.push({ pet: r.name, id: r.i });
      }
    }
    r.t += i * DIG.ms;
  }
  return { better: o, dug: a };
}

export function buyPet(e?: any, t?: any, o?: any) {
  let a = petOf(t);
  return a
    ? e.pets.some((n: any) => n.k === t)
      ? 'You already have one'
      : e.coins < a.cost
        ? 'Not enough coins'
        : ((e.coins -= a.cost), (e.xp += 40), e.pets.push({ i: e.seq++, k: t, name: a.first, t: o }), '')
    : 'No such pet';
}

export function buyWear(e?: any, t?: any) {
  let o = wearOf(t);
  if (!o) return 'No such thing';
  if (e.closet.includes(t)) return '';
  if (o.cost === undefined && o.picks === undefined) return 'You can only win this in a battle of the bands';
  if (o.cost !== undefined) {
    if (e.coins < o.cost) return 'Not enough coins';
    e.coins -= o.cost;
  } else {
    if (e.rp < o.picks!) return `You need ${o.picks} rare picks. Pets dig them up`;
    e.rp -= o.picks!;
  }
  e.closet.push(t);
  return '';
}

export function setWear(e?: any, t?: any, o?: any) {
  let a = e.zombies.find((i: any) => i.i === t),
    n = wearOf(o);
  if (!a || !n || !e.closet.includes(o)) return 'You don’t have that yet';
  let r = { ...a.wear };
  if (r[n.slot] === o) {
    delete r[n.slot];
  } else {
    r[n.slot] = o;
  }
  if (Object.keys(r).length) {
    a.wear = r;
  } else {
    delete a.wear;
  }
  return '';
}

export const wearIn = (e?: any) => WEAR.filter((t) => t.slot === e);

export const BATTLE = { perDay: 6, ms: 20 * 3_600_000, xp: 6, again: 0.3 };

export const battlesLeft = (e?: any, t?: any) => Math.max(0, BATTLE.perDay - e.fought.filter((o: any) => t - o < BATTLE.ms).length);

export function roundScore(e?: any, t?: any, o = 0) {
  let a = ROUNDS[t];
  return e.reduce((n: any, r: any) => n + (4 + skillOf(r.xp) * 2) * (a.parts.includes(r.part) ? 1.5 : 1) + (r.g && a.genres.some((g: any) => hasG(r, g)) ? 6 : 0) + (r.p === 'shred' ? 6 : 0), 0) * (1 + 0.06 * Math.min(3, pathsIn(e, 'groove'))) + o * 3;
}

export const palsIn = (e?: any, t?: any) =>
  t.filter((o: any) => {
    let a = e.zombies.find((r: any) => r.i === o),
      n = a && bestFriend(e.zombies, a);
    return !!n && t.includes(n.i);
  }).length;

export const lineupOf = (e?: any) =>
  [...e.zombies]
    .sort((t, o) => o.xp - t.xp)
    .slice(0, MAX_BAND)
    .map(({ name: t, look: o, part: a, xp: n, g: r, wear: i, p }) => ({ name: t, look: o, part: a, xp: n, ...(r ? { g: r } : {}), ...(i ? { wear: i } : {}), ...(p ? { p } : {}) }));

export const rivalOpen = (e?: any, t?: any) => RIVALS.indexOf(t) <= e.rivals;

export function battle(e?: any, t?: any, o?: any, a?: any, n = Math.random) {
  let r = [...new Set(t)].map((y) => e.zombies.find((T: any) => T.i === y)).filter((y) => !!y),
    i = 'id' in o ? o : null;
  if (!r.length) return { why: 'Pick at least one zombie' };
  if (r.length > MAX_BAND) return { why: `${MAX_BAND} zombies is the most that fit on stage` };
  let s = r.find((y) => isAway(e, y.i));
  if (s) return { why: `${s.name} is busy with the band` };
  if (i && !rivalOpen(e, i)) return { why: 'Beat the ones before them first' };
  if (!o.band.length) return { why: 'They have no band yet' };
  if (!battlesLeft(e, a)) return { why: 'The crew’s ears are ringing. Battle again tomorrow' };
  let f = palsIn(
      e,
      r.map((y) => y.i),
    ),
    l = () => 0.85 + n() * 0.3,
    d = ROUNDS.map((y, T) => {
      let P = Math.round(roundScore(r, T, f) * l()),
        E = Math.round(roundScore(o.band, T) * l());
      if (P === E) {
        E--;
      }
      return { name: y.name, a: P, b: E };
    }),
    h = d.filter((y) => y.a > y.b).length > 1,
    u = !!i && RIVALS.indexOf(i) === e.rivals,
    b = o.band.reduce((y: any, T: any) => y + skillOf(T.xp), 0) / o.band.length,
    m = u || !i ? 1 : BATTLE.again,
    g = h ? Math.round((i ? i.coins : 60 * b + 40) * m) : 0,
    x = h ? Math.round((i ? i.fans : 4 + 3 * b) * m) : 0;
  e.fought = [...e.fought.filter((y: any) => a - y < BATTLE.ms), a];
  e.coins += g;
  e.fans += x;
  e.stats.earned += g;
  e.xp += h ? 25 : 8;
  for (let y of r) y.xp += BATTLE.xp;
  let M;
  if (h) {
    e.stats.wins++;
    if (u) {
      e.rivals++;
      if (!e.closet.includes(i.prize)) {
        e.closet.push(i.prize);
        M = wearOf(i.prize);
      }
    }
  }
  return {
    why: '',
    battle: {
      a: r.map(({ name: y, look: T, part: P, xp: E, g: O, wear: N }) => ({ name: y, look: T, part: P, xp: E, g: O, wear: N })),
      b: o.band,
      foe: o.name,
      rounds: d,
      won: h,
      coins: g,
      fans: x,
      pals: f,
      ...(M ? { prize: M } : {}),
    },
  };
}

export const GIFT = { perFriend: 5, windowMs: 20 * 3_600_000, note: 120, book: 40 };

export const GIFT_CROPS = CROPS.filter((e) => e.id !== 'vest' && !e.season && !e.realm && e.cost <= 150);

export const GIFT_DECOS = DECOS.filter((e) => !e.gig && !e.realm && !BUILDINGS[e.id] && e.cost <= 9_000);

export const giftCost = (e?: any, t?: any) =>
  e === 'note' ? 0 : e === 'crop' ? (GIFT_CROPS.some((o) => o.id === t) ? cropOf(t)!.cost * 2 : null) : (GIFT_DECOS.find((o) => o.id === t)?.cost ?? null);

export const giftsLeft = (e?: any, t?: any) => Math.max(0, GIFT.perFriend - e.filter((o: any) => t - o < GIFT.windowMs).length);

export const giftName = (e?: any) => (e.kind === 'crop' ? cropOf(e.id)?.name.toLowerCase() : e.kind === 'deco' ? decoOf(e.id)?.name.toLowerCase() : 'a note') ?? 'something';

export function takeGifts(e?: any, t?: any) {
  let o = [];
  for (let a of [...t].sort((n, r) => n.at - r.at)) {
    if (a.kind === 'show' && a.at > (e.mail[a.from] ?? 0)) {
      // a friend booked the band at their venue
      const coins = Math.max(0, Math.min(2_000, Math.round(Number(a.id) || 0)));
      e.mail[a.from] = a.at; e.coins += coins; e.stats.earned += coins; e.fans += 20;
      e.book.push({ by: a.by, at: a.at, note: `${e.more?.band?.name ?? 'Your band'} played at our venue. What a night!`, got: `${coins} coins` });
      o.push({ ...a, coins });
      continue;
    }
    if (!(a.at <= (e.mail[a.from] ?? 0) || giftCost(a.kind, a.id) === null)) {
      e.mail[a.from] = a.at;
      if (a.kind === 'crop') {
        e.bag[a.id] = (e.bag[a.id] ?? 0) + 1;
      }
      if (a.kind === 'deco') {
        e.stash[a.id] = (e.stash[a.id] ?? 0) + 1;
      }
      e.book.push({ by: a.by, at: a.at, ...(a.note ? { note: a.note } : {}), ...(a.kind !== 'note' ? { got: giftName(a) } : {}) });
      o.push(a);
    }
  }
  e.book = e.book.slice(-GIFT.book);
  return o;
}

export const MORT_NOTES = [
  'Back in my day we tuned by ear. Nice amps, kid.',
  'Your zombies ate my newspaper. Keep it up.',
  'Heard you from my porch. Turn it up.',
  'Found this in the shed. It’s yours now.',
];

export function mortGift(e?: any) {
  let t = Math.floor(e / 1_000) % MORT_NOTES.length;
  return { from: 'mort', by: 'Old Mort', at: e, kind: 'crop', id: ['stick', 'string', 'cymbal', 'pick'][t], note: MORT_NOTES[t] };
}

export const QUEST = { crops: 8, ms: 24 * 3_600_000, coins: 300, picks: 2 };

export function visitorNow(e?: any, t?: any) {
  let o = visitorAt(t);
  return o && e.met !== o.n && levelOf(e.xp).level > 1 ? o : null;
}

export function meetVisitor(e?: any, t?: any, o?: any) {
  let a = (n?: any) => {
    n.met = o;
  };
  if (t === 'merch') {
    let n = WEAR.filter((l) => !e.closet.includes(l.id) && (l.cost !== undefined || l.picks !== undefined)),
      r = n[pickHash(o, 3) % Math.max(1, n.length)],
      i = DECOS.filter((l) => !l.gig && !BUILDINGS[l.id] && l.cost >= 300 && l.cost <= 20_000),
      s = i[pickHash(o, 4) % i.length],
      f = Math.round(s.cost * 0.6);
    return [
      ...(r
        ? [
            {
              text: `One ${r.name.toLowerCase()} for 2 rare picks`,
              yes: 'Trade',
              why: e.rp < 2 ? `You have ${e.rp} rare pick${e.rp === 1 ? '' : 's'}` : '',
              run: (l?: any) => ((l.rp -= 2), l.closet.push(r.id), a(l), `${r.name} is in your closet`),
            },
          ]
        : []),
      {
        text: `${s.name}, 40% off. Don’t ask why`,
        yes: `Buy for ${f.toLocaleString('en-US')}`,
        why: e.coins < f ? 'Not enough coins' : '',
        run: (l?: any) => ((l.coins -= f), (l.stash[s.id] = (l.stash[s.id] ?? 0) + 1), a(l), `${s.name} is in storage. Place it under Decorate`),
      },
    ];
  }
  if (t === 'roadie')
    return [
      {
        text: `Pick ${QUEST.crops} crops within a day, and there are ${QUEST.picks} rare picks and ${QUEST.coins} coins in it for you`,
        yes: 'Deal',
        why: e.quest ? 'You are already helping someone' : '',
        run: (n?: any, r?: any) => ((n.quest = { from: n.stats.harvested, n: QUEST.crops, until: r + QUEST.ms }), a(n), 'The roadie pitches in. Pick 8 crops before tomorrow'),
      },
    ];
  if (t === 'scout') {
    let n = new Set(e.zombies.map((s: any) => s.part)).size,
      r = e.zombies.reduce((s: any, f: any) => Math.max(s, skillOf(f.xp)), 0),
      i = 15 + r * 10;
    return [
      {
        text: `An audition. I need 3 different instruments and someone with skill 2 or better. You get ${i} fans out of it`,
        yes: 'Play for them',
        why: n < 3 ? `Your crew only plays ${n} of ${PARTS.length} instruments` : r < 2 ? 'Nobody has skill 2 yet. Play a gig first' : '',
        run: (s?: any) => ((s.fans += i), (s.xp += 20), a(s), `The scout loved it! +${i} fans`),
      },
    ];
  }
  return [
    {
      text: 'Cross my palm with 150 coins, and your next combined zombie is likelier to come out rare',
      yes: 'Pay 150',
      why: e.coins < 150 ? 'Not enough coins' : e.luck >= 9 ? 'The stars can’t do more for you' : '',
      run: (n?: any) => ((n.coins -= 150), n.luck++, a(n), 'The stars are on your side now'),
    },
  ];
}

export function questDone(e?: any, t?: any) {
  let o = e.quest;
  return o
    ? e.stats.harvested - o.from >= o.n
      ? (delete e.quest, (e.coins += QUEST.coins), (e.rp += QUEST.picks), (e.xp += 20), 'done')
      : t > o.until
        ? (delete e.quest, 'late')
        : null
    : null;
}
