


export type Season = 'spring' | 'summer' | 'fall' | 'spooky' | 'winter';
export function pickHash(e?: any, t = 0) {
  let o = Math.imul(e ^ 1540483477, 2654435761) ^ Math.imul(t + 1013904242, 2246822507);
  o = Math.imul(o ^ (o >>> 15), 3266489909);
  o = Math.imul(o ^ (o >>> 13), 668265263);
  return (o ^ (o >>> 16)) >>> 0;
}

export const SEASON_NAMES: Record<string, string> = { spring: 'spring', summer: 'summer', fall: 'fall', spooky: 'October', winter: 'winter' };

export const force: { since: number; season?: Season; weather?: string; visitor?: string } = { since: 0 };

export function seasonAt(e?: any): Season {
  if (force.season) return force.season;
  let t = new Date(e).getMonth();
  return t === 9 ? 'spooky' : t === 11 || t < 2 ? 'winter' : t < 5 ? 'spring' : t < 8 ? 'summer' : 'fall';
}

export const WEATHER_MS = 3 * 3_600_000;

export const WET_CHANCE: Record<string, number> = { spring: 35, summer: 15, fall: 28, spooky: 20, winter: 45 };

export function weatherAt(e?: any) {
  if (force.weather && e >= force.since) return force.weather;
  let t = seasonAt(e);
  return pickHash(Math.floor(e / WEATHER_MS), 77) % 100 < WET_CHANCE[t] ? (t === 'winter' ? 'snow' : 'rain') : 'clear';
}

export function rainBetween(e?: any, t?: any) {
  for (let o = e; o <= t; o = (Math.floor(o / WEATHER_MS) + 1) * WEATHER_MS) if (weatherAt(o) === 'rain') return o;
  return force.weather === 'rain' && force.since > e && force.since <= t ? force.since : null;
}

export const MOODS = [
  { id: 'napper', name: 'Napper', habit: 'Asleep by the fire whenever it can', spots: ['barrel'] },
  { id: 'showoff', name: 'Show-off', habit: 'Always near a stage', spots: ['stage', 'hall'] },
  { id: 'skater', name: 'Skater', habit: 'One more run on the half-pipe', spots: ['ramp'] },
  { id: 'dreamer', name: 'Daydreamer', habit: 'Stares at the koi for hours', spots: ['pond'] },
  { id: 'hugger', name: 'Clingy one', habit: 'Follows its best friend everywhere', spots: [] },
  { id: 'gearhead', name: 'Gearhead', habit: 'Can’t walk past an amp', spots: ['board', 'amp', 'wall'] },
  { id: 'gymrat', name: 'Gym rat', habit: 'Never skips leg day', spots: ['gym'] },
  { id: 'homebody', name: 'Homebody', habit: 'Would rather sit on the porch', spots: ['house', 'pc'] },
  { id: 'loud', name: 'Loud one', habit: 'Hits every drum it sees', spots: ['drums', 'garage'] },
];

export const moodOf = (e?: any) => (e.g === 'doom' ? MOODS[0] : MOODS[pickHash(e.look, 5) % MOODS.length]);

export function bestFriend(e?: any, t?: any) {
  let o = (a?: any) => pickHash(Math.min(a.i, t.i), Math.max(a.i, t.i));
  return e.filter((a: any) => a.i !== t.i).sort((a: any, n: any) => o(a) - o(n))[0];
}

export const SLOTS = [
  { id: 'hat', name: 'Hats' },
  { id: 'shirt', name: 'Shirts' },
  { id: 'face', name: 'Faces' },
  { id: 'axe', name: 'Guitars' },
];

export const WEAR: { id: string; slot: string; name: string; cost?: number; picks?: number }[] = [
  { id: 'party', slot: 'hat', name: 'Party hat', cost: 300 },
  { id: 'chef', slot: 'hat', name: 'Chef hat', cost: 400 },
  { id: 'beret', slot: 'hat', name: 'Beret', cost: 500 },
  { id: 'cowboy', slot: 'hat', name: 'Cowboy hat', cost: 900 },
  { id: 'viking', slot: 'hat', name: 'Viking helmet', picks: 3 },
  { id: 'halo', slot: 'hat', name: 'Halo', picks: 5 },
  { id: 'jester', slot: 'hat', name: 'Jester hat' },
  { id: 'crown', slot: 'hat', name: 'Crown' },
  { id: 'tiedye', slot: 'shirt', name: 'Tie-dye shirt', cost: 300 },
  { id: 'hawaii', slot: 'shirt', name: 'Beach shirt', cost: 500 },
  { id: 'tux', slot: 'shirt', name: 'Tuxedo', cost: 1200 },
  { id: 'bones', slot: 'shirt', name: 'Bone hoodie', picks: 2 },
  { id: 'varsity', slot: 'shirt', name: 'Varsity jacket' },
  { id: 'golden', slot: 'shirt', name: 'Gold jacket' },
  { id: 'corpse', slot: 'face', name: 'Corpse paint', cost: 250 },
  { id: 'star', slot: 'face', name: 'Star paint', cost: 250 },
  { id: 'stache', slot: 'face', name: 'Mustache', cost: 350 },
  { id: 'shades', slot: 'face', name: 'Shades', cost: 400 },
  { id: 'tiger', slot: 'face', name: 'Tiger paint', cost: 600 },
  { id: 'mask', slot: 'face', name: 'Goalie mask' },
  { id: 'pink', slot: 'axe', name: 'Pink sparkle', cost: 600 },
  { id: 'vee', slot: 'axe', name: 'Flying V', cost: 800 },
  { id: 'keytar', slot: 'axe', name: 'Keytar', cost: 1500 },
  { id: 'flame', slot: 'axe', name: 'Flame top', picks: 2 },
  { id: 'battleaxe', slot: 'axe', name: 'Actual axe', picks: 4 },
  { id: 'bone', slot: 'axe', name: 'Bone guitar' },
];

export const wearOf = (id?: any) => WEAR.find((c) => c.id === id);

export const PETS = [
  { id: 'possum', name: 'Possum', cost: 2_000, first: 'Trashy', note: 'Plays dead, very metal' },
  { id: 'dog', name: 'Three-legged dog', cost: 3_000, first: 'Tripod', note: 'The goodest boy' },
  { id: 'bat', name: 'Bat', cost: 4_000, first: 'Echo', note: 'Hangs around. Literally' },
];

export const petOf = (id?: any) => PETS.find((d) => d.id === id);

export const DIG = { ms: 4 * 3_600_000, chance: 40, most: 6 };

export const xpForSkill = (e?: any) => 5 * e * (e - 1);

export const rivalZombie = (e?: any, t?: any, o?: any, a?: any, n?: any, r?: any) => ({
  name: e,
  look: t,
  part: o,
  xp: xpForSkill(a),
  ...(n ? { g: n } : {}),
  ...(r ? { wear: r } : {}),
});

export const RIVALS = [
  {
    id: 'moldy',
    name: 'The Soggy Waffles',
    note: 'Their first show ever',
    coins: 300,
    fans: 10,
    prize: 'varsity',
    band: [rivalZombie('Pip', 7, 'guitar', 1), rivalZombie('Squish', 44, 'drums', 1)],
  },
  {
    id: 'dads',
    name: 'Garage Dads',
    note: 'They have jobs in the morning',
    coins: 700,
    fans: 25,
    prize: 'mask',
    band: [
      rivalZombie('Big Ron', 12, 'guitar', 2, undefined, { shirt: 'hawaii' }),
      rivalZombie('Steve', 63, 'bass', 2, undefined, { face: 'stache' }),
      rivalZombie('Other Steve', 130, 'drums', 3),
    ],
  },
  {
    id: 'crypt',
    name: 'Crypt Kickers',
    note: 'Fast, and faster',
    coins: 1500,
    fans: 60,
    prize: 'jester',
    band: [rivalZombie('Slasher', 20, 'guitar', 4, 'thrash'), rivalZombie('Grim', 71, 'vocals', 3, 'black'), rivalZombie('Boom', 95, 'drums', 4)],
  },
  {
    id: 'glitter',
    name: 'Glitter Coffin',
    note: 'More hairspray than sense',
    coins: 3_000,
    fans: 120,
    prize: 'bone',
    band: [
      rivalZombie('Roxxy', 33, 'vocals', 6, 'hair', { face: 'star' }),
      rivalZombie('Diamond', 81, 'guitar', 5, 'hair', { axe: 'pink' }),
      rivalZombie('Lace', 108, 'bass', 5, 'scene'),
      rivalZombie('Sticks', 151, 'drums', 6),
    ],
  },
  {
    id: 'pit',
    name: 'Pit Lords',
    note: 'Mind your teeth',
    coins: 6_000,
    fans: 250,
    prize: 'golden',
    band: [
      rivalZombie('Slab', 40, 'vocals', 7, 'beat'),
      rivalZombie('Kickdrum', 14, 'drums', 8, 'hard'),
      rivalZombie('Low End', 77, 'bass', 7, 'nu'),
      rivalZombie('Tremor', 119, 'guitar', 7, 'doom'),
    ],
  },
  {
    id: 'overlords',
    name: 'The Overlords',
    note: 'Nobody has beaten them. Yet',
    coins: 15_000,
    fans: 600,
    prize: 'crown',
    band: [
      rivalZombie('Vex', 25, 'guitar', 9, 'prog', { axe: 'battleaxe' }),
      rivalZombie('Hex', 61, 'vocals', 9, 'black', { hat: 'viking' }),
      rivalZombie('Rex', 90, 'drums', 10, 'thrash'),
      rivalZombie('Jinx', 138, 'bass', 9, 'scene'),
      rivalZombie('Moss', 5, 'guitar', 9, 'doom'),
    ],
  },
];

export const ROUNDS = [
  { name: 'Riff-off', parts: ['guitar', 'bass'], genres: ['thrash', 'prog', 'black'], say: 'Guitar and bass count most' },
  { name: 'The breakdown', parts: ['drums', 'bass'], genres: ['beat', 'hard', 'doom', 'nu'], say: 'Drums and bass count most' },
  { name: 'Crowd work', parts: ['vocals', 'guitar'], genres: ['scene', 'hair', 'emo'], say: 'Vocals and guitar count most' },
];

export const VISITORS: { id: string; name: string; look: number; wear: any; g?: string; hello: string; fan?: string }[] = [
  { id: 'merch', name: 'Shady merch guy', look: 91, wear: { hat: 'beret', face: 'shades' }, hello: 'Psst. Fell off a tour bus. No refunds.', fan: 'Psst. {band} shirts. Real ones. Don’t ask how I got them.' },
  { id: 'roadie', name: 'Lost roadie', look: 5, wear: { face: 'stache' }, hello: 'The bus left without me. Again. Got any work, and maybe a snack?', fan: 'Are you with {band}? I’ll carry anything. Even the drums.' },
  { id: 'scout', name: 'Talent scout', look: 38, wear: { shirt: 'tux', face: 'shades', hat: 'cowboy' }, hello: 'I hear there’s a band around here. Show me what you’ve got.', fan: 'So this is where {band} comes from. Show me what you’ve got.' },
  { id: 'seer', name: 'Fortune teller', look: 66, g: 'doom', wear: { face: 'star' }, hello: 'I see… amps in your future. Many amps.', fan: 'I see… {band} on a very big stage. Or a very small one, up close.' },
];

export const VISIT = { every: 6 * 3_600_000, ms: 5 * 3_600_000, chance: 65 };

export function visitorAt(e?: any) {
  let t = Math.floor(e / VISIT.every),
    o = t * VISIT.every;
  return force.visitor
    ? { id: force.visitor, n: force.since, until: e + VISIT.ms }
    : e - o > VISIT.ms || pickHash(t, 31) % 100 >= VISIT.chance
      ? null
      : { id: VISITORS[pickHash(t, 9) % VISITORS.length].id, n: t, until: o + VISIT.ms };
}
