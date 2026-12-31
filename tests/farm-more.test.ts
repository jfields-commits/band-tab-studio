import { describe, expect, it } from 'vitest';
import { CROPS, GENRES, STOPS, addZombie, battle, cleanFarm, combine, expand, finishGig, genreOf, growthBonus, harvest, isAway, isRare, itemAt, jobMs, levelOf, mixCost, newFarm, place, planGig, plant, plotCount, plotLimit, progressOf, readyAt, remove, runJobs, skillOf, startGig, takeGifts, venueOf, type Farm } from '../src/farm/rules';
import { EFFECTS, JUNK, MYTHS, PATHS, PEPPERS, bandTitle, buskNow, choosePath, clearJunk, crowdNow, junkTime, bandLines, cleanBand, nameBand, orderHas, sendOrder, skipOrder, startBusk, stockOrders, stopBusk, takeTips, workCrowd } from '../src/farm/early';
import { CLUB, LABEL, billsToday, busStops, closeShow, crowdFor, cutsDue, farewell, farewellNeeds, foundLabel, openDoors, ownBill, planTrip, prospects, pushBand, signBand, startTrip, takeCuts, underOf } from '../src/farm/big';
import { festPay } from '../src/farm/late';

const T = new Date(2027, 2, 3, 12).getTime(), HOUR = 3_600_000, logo = { shape: 1, mark: 2, bg: 3, ink: 4 };
const again = (f: Farm) => cleanFarm(JSON.parse(JSON.stringify(f)))!;
function big() {
  const f = newFarm(() => 0.3);
  f.coins = 5_000_000; f.xp = 60_000; f.size = 16; f.fans = 9_000; f.items = [];
  while (f.zombies.length < 6) addZombie(f, () => 0.4);
  return f;
}
const square = (f: Farm) => { for (const [x, y] of [[2, 2], [3, 2], [2, 3], [3, 3]]) expect(place(f, 'plot', x, y)).toBe(''); };

describe('the band', () => {
  it('has a name once you give it one', () => {
    const f = big();
    expect(bandTitle(f, 'Joe')).toBe('Joe’s band');
    expect(nameBand(f, '   ', logo)).toMatch(/Name/);
    expect(nameBand(f, 'x'.repeat(60), { ...logo, mark: 999 })).toBe('');
    expect(f.more!.band!.name).toHaveLength(24);
    expect(again(f).more).toEqual(f.more);
  });
});
describe('busking', () => {
  it('fills the case for six hours, keeps the zombie busy, pays once', () => {
    const f = big(), z = f.zombies[0], c = f.coins;
    z.job = 'water'; z.b = T;
    expect(startBusk(f, z.i, T)).toBe('');
    expect(z.job).toBeUndefined();
    expect(isAway(f, z.i)).toBe(true);
    expect(startGig(f, 'mic', [z.i], T)).not.toBe('');
    expect(startBusk(f, f.zombies[1].i, T)).toMatch(/already/);
    expect(buskNow(f, T + 60 * HOUR)).toBe(buskNow(f, T + 6 * HOUR));
    const n = takeTips(f, T + 2 * HOUR);
    expect(n).toBeGreaterThan(50);
    expect(f.coins).toBe(c + n);
    expect(takeTips(f, T + 2 * HOUR)).toBe(0);
    stopBusk(f, T + 3 * HOUR);
    expect(isAway(f, z.i)).toBe(false);
  });
  it('a crowd pays once', () => {
    const f = big(); startBusk(f, f.zombies[0].i, T);
    let t = T; while (crowdNow(f, t) === null) t += 60_000;
    expect(workCrowd(f, t)).toBeGreaterThan(0);
    expect(workCrowd(f, t)).toBe(0);
    expect(crowdNow(again(f), t)).toBeNull();
  });
});
describe('mail orders', () => {
  it('one order for a new farm, three later, never two for the same crop', () => {
    const f = newFarm(() => 0.3); stockOrders(f, T, () => 0.5);
    expect(f.more!.orders).toHaveLength(1);
    expect(f.more!.orders![0].k).toBe('pick');
    const g = big(); let r = 0; stockOrders(g, T, () => (r = (r + 0.37) % 1));
    expect(new Set(g.more!.orders!.map((o) => o.k)).size).toBe(3);
  });
  it('counts what is picked from then on, pays once, and brings a new one', () => {
    const f = newFarm(() => 0.3); f.coins = 1_000;
    const grow = () => { const it = f.items.find((i) => i.k === 'plot' && !i.c)!; plant(f, it, 'pick', T); harvest(f, it, T + HOUR); };
    grow(); stockOrders(f, T, () => 0);
    const o = f.more!.orders![0];
    expect(orderHas(f, o)).toBe(0);
    expect(sendOrder(f, 0, T)).toBeNull();
    for (let i = 0; i < o.n!; i++) grow();
    const c = f.coins, p = progressOf(f);
    expect(sendOrder(f, 0, T)!.pay).toBe(f.coins - c);
    expect(progressOf(f)).toBe(p + 1);
    expect(sendOrder(f, 0, T)).toBeNull();
    stockOrders(f, T + 60_000); expect(f.more!.orders![0].k).toBeUndefined();
    stockOrders(f, T + HOUR); expect(f.more!.orders![0].k).toBe('pick');
    skipOrder(f, 0, T + HOUR); expect(f.more!.orders![0].k).toBeUndefined();
  });
});
describe('junk', () => {
  it('is on a new lot, turns up now and then, and never piles up', () => {
    const f = newFarm(() => 0.3);
    expect(f.items.filter((i) => i.k === 'junk')).toHaveLength(4);
    const g = big(); let t = T;
    for (let i = 0; i < 30; i++) { junkTime(g, t); t += JUNK.every; }
    expect(g.items.filter((i) => i.k === 'junk')).toHaveLength(JUNK.most);
    expect(junkTime(g, t - JUNK.every + 1)).toBe(false);
  });
  it('always has something in it', () => {
    for (let i = 0; i < 100; i++) {
      const f = newFarm(() => 0.3), before = JSON.stringify([f.coins, f.rp, f.bag, f.stash]);
      const it = f.items.find((q) => q.k === 'junk')!;
      expect(clearJunk(f, it.i)).toBeTruthy();
      expect(JSON.stringify([f.coins, f.rp, f.bag, f.stash])).not.toBe(before);
      expect(clearJunk(f, it.i)).toBeNull();
    }
  });
  it('new land comes with some, none of it on old land', () => {
    const f = newFarm(() => 0.3); f.coins = 5_000; f.items = [];
    expand(f);
    const j = f.items.filter((i) => i.k === 'junk');
    expect(j).toHaveLength(3);
    expect(j.every((i) => i.x >= 8 || i.y >= 8)).toBe(true);
  });
});
describe('new crops', () => {
  it('unlock one after the other', () => { expect(['tube', 'pepper', 'melon', 'amptree'].map((k) => CROPS.find((c) => c.id === k)!.level)).toEqual([6, 8, 10, 12]); });
  it('a melon lies on four plots until it is picked', () => {
    const f = big();
    place(f, 'plot', 2, 2);
    expect(plant(f, f.items[0], 'melon', T)).toMatch(/4 empty plots/);
    f.items = []; square(f);
    expect(plant(f, itemAt(f, 3, 3), 'melon', T)).toBe('');
    const root = itemAt(f, 2, 2)!;
    expect(root.c!.k).toBe('melon');
    expect(f.items.filter((i) => i.m === root.i)).toHaveLength(3);
    expect(plant(f, itemAt(f, 3, 2), 'pick', T)).toMatch(/empty plot/);
    expect(remove(f, itemAt(f, 3, 2)!.i)).toMatch(/Harvest/);
    expect(again(f).items).toEqual(f.items);
    expect(harvest(f, root, T + 13 * HOUR)!.coins).toBeGreaterThan(1_800);
    expect(f.items.some((i) => i.m)).toBe(false);
    expect(plant(f, itemAt(f, 3, 2), 'pick', T)).toBe('');
  });
  it('a melon that is gone frees its plots on loading', () => {
    const f = big(); square(f); plant(f, f.items[0], 'melon', T); delete f.items[0].c;
    expect(again(f).items.some((i) => i.m)).toBe(false);
  });
  it('an amp tree takes two days once, then one', () => {
    const f = big(); place(f, 'plot', 2, 2); const it = f.items[0];
    plant(f, it, 'amptree', T);
    expect(it.c!.d).toBeGreaterThan(30 * HOUR);
    const at = readyAt(it.c!); harvest(f, it, at);
    expect(it.c!.d).toBeLessThanOrEqual(24 * HOUR);
    expect(it.c!.n).toBe(29);
  });
  it('tube bulbs pay more after dark', () => {
    const at = (h: number) => { const f = big(); place(f, 'plot', 2, 2); const it = f.items[0]; it.i = 5; const t = new Date(2027, 2, 3, h).getTime(); it.c = { k: 'tube', t: t - 9 * HOUR, d: 1000, n: 1 }; const rare = isRare(it); return harvest(f, it, t)!.coins / (rare ? 8 : 1); };
    expect(at(22) / at(12)).toBeCloseTo(1.4, 1);
  });
  it('a full set of pepper effects pays a bonus and starts over', () => {
    const f = big(); place(f, 'plot', 2, 2); const it = f.items[0], rp = f.rp; let sets = 0;
    for (let k = 0; k < 400 && !sets; k++) { it.c = { k: 'pepper', t: T + k * 1000, d: 1, n: 1 }; if (harvest(f, it, T + HOUR)!.set) sets++; }
    expect(sets).toBe(1);
    expect(f.rp).toBe(rp + PEPPERS.rp);
    expect(f.more!.pep).toBe(0);
    expect(EFFECTS).toHaveLength(6);
  });
});
describe('specialties', () => {
  it('open at skill 5, first one free, a switch costs', () => {
    const f = big(), z = f.zombies[0]; z.part = 'guitar'; z.xp = 0;
    expect(choosePath(f, z.i, 'shred')).toMatch(/skill 5/);
    z.xp = 150; const c = f.coins;
    expect(choosePath(f, z.i, 'blast')).toMatch(/not for/);
    expect(choosePath(f, z.i, 'shred')).toBe(''); expect(f.coins).toBe(c);
    expect(choosePath(f, z.i, 'riff')).toBe(''); expect(f.coins).toBe(c - 2_000);
    expect(again(f).zombies[0].p).toBe('riff');
  });
  it('every one of the eight does something', () => {
    const f = big(), set = (part: any, p?: any) => { f.zombies.forEach((z, i) => { z.xp = 200; z.part = (['guitar', 'bass', 'drums', 'vocals'] as const)[i % 4]; delete z.p; delete z.g; if (p && z.part === part) z.p = p; }); return f.zombies.slice(0, 4).map((z) => z.i); };
    const plan = (part?: any, p?: any) => { const ids = set(part, p); return planGig(f, venueOf('fest'), ids); }, base = plan();
    expect(plan('guitar', 'riff').pay).toBeGreaterThan(base.pay);
    expect(plan('bass', 'groove').great).toBeGreaterThan(base.great);
    expect(plan('drums', 'time').ms).toBeLessThan(base.ms);
    expect(plan('vocals', 'scream').fans).toBeGreaterThan(base.fans);
    const z = f.zombies[2]; expect(jobMs(f, { ...z, p: 'blast' }, 'harvest')).toBeLessThan(jobMs(f, { ...z, p: undefined }, 'harvest'));
    const foe = { name: 'x', band: ownBill(f).band };
    const score = (p?: any) => { const ids = set('guitar', p); f.fought = []; return battle(f, ids, foe, T, () => 0.5).battle!.rounds.reduce((s: number, r: any) => s + r.a, 0); };
    expect(score('shred')).toBeGreaterThan(score());
    const act = (p?: any) => ({ key: 'me', name: 'm', band: [{ name: 'a', look: 1, part: 'vocals' as const, xp: 200, ...(p ? { p } : {}) }] });
    const fest = (p?: any) => festPay({ id: 'a', host: 'h', name: 'h', start: 0, end: 1, acts: [act(p)] }, 'me')!.coins;
    expect(fest('front')).toBeGreaterThan(fest());
    expect(PATHS).toHaveLength(8);
  });
});
describe('mythic zombies', () => {
  it('every recipe works both ways round, costs more, and counts as both genres', () => {
    for (const m of MYTHS) for (const [a, b] of [m.of, [...m.of].reverse()]) {
      const f = big(); const [x, y] = f.zombies; x.g = a as any; y.g = b as any;
      expect(mixCost(x, y)).toBe(5_000);
      const c = f.coins, r = combine(f, x.i, y.i) as any;
      expect(f.coins).toBe(c - 5_000);
      expect(r.zombie.g).toBe(m.id); expect(r.fresh).toBe(true);
      expect(f.more!.myth).toEqual([m.id]);
      const g = again(f); expect(g.zombies.find((z) => z.i === x.i)!.g).toBe(m.id); expect(g.found).not.toContain(m.id);
    }
  });
  it('other pairs stay what they were, and a mythic one is never lost', () => {
    const f = big(), [x, y] = f.zombies; x.g = 'thrash'; y.g = 'doom'; combine(f, x.i, y.i); expect(x.g).toBe('thrash');
    const g = big(), [p, q] = g.zombies; p.g = 'thrash'; q.g = 'wizard'; combine(g, p.i, q.i); expect(p.g).toBe('wizard');
    expect(new Set(MYTHS.flatMap((m) => m.of)).size).toBe(GENRES.length);
  });
  it('vampires pick at night only', () => {
    const f = big(); place(f, 'plot', 2, 2); f.zombies = [{ ...f.zombies[0], g: 'vamp', job: 'harvest', b: T }]; f.items[0].c = { k: 'stick', t: T - HOUR, d: 1000, n: 1 };
    expect(runJobs(f, T + HOUR)).toHaveLength(0);
    expect(runJobs(f, new Date(2027, 2, 3, 21).getTime())).toHaveLength(1);
  });
});
describe('the tour bus', () => {
  it('needs a van first, then strings cities together', () => {
    const f = big();
    expect(place(f, 'bus', 0, 0)).toMatch(/van/);
    place(f, 'van', 10, 10); expect(place(f, 'bus', 0, 0)).toBe('');
    expect(busStops(f)).toBe(2);
    const ids = f.zombies.slice(0, 5).map((z) => z.i), cities = STOPS.slice(0, 2).map((s) => s.id);
    expect(startTrip(f, cities, ids, T)).toMatch(/by itself/);
    f.tour = STOPS.map((s) => s.id);
    expect(startTrip(f, STOPS.slice(0, 3).map((s) => s.id), ids, T)).toMatch(/Upgrade/);
    const one = cities.map((c) => planGig(f, venueOf(c), ids)), p = planTrip(f, cities, ids);
    expect(p.pay).toBeGreaterThan(one[0].pay + one[1].pay);
    expect(p.ms).toBeLessThan(one[0].ms + one[1].ms);
    expect(startTrip(f, cities, ids, T, () => 0.5)).toBe('');
    const g = again(f); expect(g.gig).toEqual(f.gig);
    const rp = g.rp, c = g.coins; const r = finishGig(g, T + p.ms)!;
    expect(g.coins - c).toBe(r.gig.pay); expect(g.rp).toBe(rp + 1); expect(g.more!.trips).toBe(1);
  });
});
describe('your own venue', () => {
  it('a show costs a fee, sells tickets, pays once', () => {
    const f = big(); expect(openDoors(f, billsToday(f, T)[0], 1, T)).toMatch(/venue/);
    place(f, 'venue', 0, 0);
    const b = billsToday(f, T)[0], c = f.coins;
    expect(openDoors(f, b, 1, T, () => 0.5)).toBe(''); expect(f.coins).toBe(c - b.fee);
    expect(remove(f, f.items[0].i)).toMatch(/show/);
    expect(closeShow(f, T + 1000)).toBeNull();
    const g = again(f); expect(g.more!.club).toEqual(f.more!.club);
    const s = closeShow(g, T + CLUB.ms)!; expect(s.crowd).toBeLessThanOrEqual(150); expect(g.coins).toBe(c - b.fee + s.pay); expect(closeShow(g, T + CLUB.ms)).toBeNull();
    for (const price of [0, 1, 2]) for (const bill of billsToday(f, T)) { const q = crowdFor(f, bill, price); expect(Math.min(q.cap, q.want) * q.coins).toBeGreaterThan(bill.fee); }
  });
  it('a friend’s booking pays the friend', () => {
    const f = big(), c = f.coins, gift: any = { from: 'abcdef', by: 'Sam', at: T, kind: 'show', id: '700' };
    expect(takeGifts(f, [gift])).toHaveLength(1); expect(f.coins).toBe(c + 700); expect(takeGifts(f, [gift])).toHaveLength(0);
    takeGifts(f, [{ ...gift, at: T + 1, id: '99999999' }]); expect(f.coins).toBeLessThanOrEqual(c + 2_700);
  });
});
describe('the record label', () => {
  const albums = (f: Farm) => { for (let i = 0; i < 3; i++) f.albums.push({ i: 900 + i, name: 'A', kind: 'demo', cover: { bg: 0, art: 0, pat: 0 }, t: T, q: 3, total: 10, paid: 10, fans: 1, by: [] }); };
  it('needs three records, signs bands, takes a cut, and hits pay', () => {
    const f = big(); expect(foundLabel(f, T)).toMatch(/3 records/); albums(f); expect(foundLabel(f, T)).toBe('');
    const [p] = prospects(T); expect(signBand(f, p, T)).toBe(''); expect(signBand(f, p, T)).toMatch(/already/);
    expect(cutsDue(f, T + 100 * HOUR)).toBe(cutsDue(f, T + LABEL.hours * HOUR));
    const c = f.coins, due = cutsDue(f, T + 5 * HOUR); expect(takeCuts(f, T + 5 * HOUR).coins).toBe(due); expect(f.coins).toBe(c + due);
    let t = T + 5 * HOUR, hit = 0; for (let i = 0; i < 20 && !hit; i++) { t += LABEL.rest; hit = pushBand(f, p.key, 'tour', t, () => 0.9).hit ?? 0; }
    expect(hit).toBeGreaterThan(20_000); expect(f.more!.label!.hits).toBe(1);
    expect(pushBand(f, p.key, 'tour', t).why).toMatch(/resting/);
    expect(again(f).more!.label).toEqual(f.more!.label);
    expect(takeCuts(f, T + LABEL.contract).left).toEqual([p.name]); expect(f.more!.label!.acts).toHaveLength(0);
  });
});
describe('the Underworld', () => {
  it('shares the purse but not the land', () => {
    const f = big(), u = underOf(f), n = f.items.length;
    expect(plotCount(u)).toBe(6); expect(f.items).toHaveLength(n);
    const it = u.items[0], c = f.coins;
    expect(plant(u, it, 'pick', T)).toMatch(/up there/); expect(plant(u, it, 'ember', T)).toBe(''); expect(f.coins).toBe(c - 100);
    place(f, 'plot', 2, 2); expect(plant(f, f.items[0], 'ember', T)).toMatch(/Underworld/);
    expect(place(f, 'lavalamp', 5, 5)).toMatch(/melt/); expect(place(u, 'lavalamp', 0, 0)).toBe(''); expect(place(u, 'barn', 4, 5)).toMatch(/Buildings/);
    expect(harvest(u, it, T + 2 * HOUR)!.coins).toBeGreaterThan(250); expect(f.more!.got!.ember).toBe(1);
    expect(plotLimit(u)).toBe(24); expect(expand(u)).toBe(''); expect(f.size).toBe(16); expect(f.more!.under!.size).toBe(10);
    const g = again(f); expect(g.more!.under).toEqual(f.more!.under); expect(g.items).toEqual(f.items);
    expect(new Set([...f.items, ...f.more!.under!.items].map((i) => i.i)).size).toBe(f.items.length + f.more!.under!.items.length);
    expect(growthBonus(u)).toBeGreaterThanOrEqual(0);
  });
  it('the gate needs level 15 and can’t be sold with a farm behind it', () => {
    const f = big(); f.xp = 0; expect(place(f, 'portal', 0, 0)).toMatch(/level 15/); f.xp = 60_000; expect(levelOf(f.xp).level).toBeGreaterThan(15);
    expect(place(f, 'portal', 0, 0)).toBe(''); place(underOf(f), 'lavalamp', 0, 0); expect(remove(f, f.items[0].i)).toMatch(/down there/);
  });
});
describe('the farewell tour', () => {
  const ready = () => { const f = big(); f.seq = 800; f.tour = STOPS.map((s) => s.id); f.items.push({ i: 700, k: 'stage', x: 0, y: 0 }, { i: 701, k: 'boot', x: 8, y: 8 }, { i: 702, k: 'amp', x: 9, y: 9 }); f.fame.push({ i: 703, at: T, name: 'L', look: 1, part: 'bass', xp: 460 }); f.closet.push('viking'); f.goal = 14; f.stats.planted = 500; f.stash.amp = 2; nameBand(f, 'Rot', logo); return f; };
  it('asks for a lot first', () => { expect(farewell(big(), big().zombies[0].i)).toMatch(/First/); expect(farewellNeeds(ready()).every((n) => n.ok)).toBe(true); });
  it('starts over but keeps the legend, and pays more for good', () => {
    const f = ready(), z = f.zombies[1], p = progressOf(f);
    expect(farewell(f, z.i)).toBe('');
    expect(f.zombies).toEqual([z]); expect(f.size).toBe(8); expect(levelOf(f.xp).level).toBe(1); expect(f.coins).toBe(5_000);
    expect(f.fame).toHaveLength(1); expect(f.closet).toContain('viking'); expect(f.goal).toBe(14); expect(f.tour).toHaveLength(STOPS.length); expect(f.more!.band!.name).toBe('Rot');
    expect(f.stash).toEqual({ boot: 1 });
    expect(progressOf(f)).toBeGreaterThanOrEqual(p); // or the server would refuse to save it
    expect(again(f)).toEqual(JSON.parse(JSON.stringify(f)));
    const pay = (g: Farm) => planGig(g, venueOf('club'), [z.i]).pay, one = pay(f); delete f.more!.fare; expect(one / pay(f)).toBeCloseTo(1.1, 1);
  });
});
void skillOf;

describe('the bands of the day', () => {
  it('are complete on every day of two years', () => {
    const f = newFarm();
    for (let d = 20_000; d < 20_730; d++) {
      for (const p of prospects(d * 86_400_000)) { expect(genreOf(p.g)).toBeTruthy(); expect(p.name).not.toMatch(/undefined/); expect(p.tal).toBeGreaterThan(0); expect(p.fee).toBeGreaterThan(0); }
      for (const b of billsToday(f, d * 86_400_000)) { expect(b.name).toBeTruthy(); expect(b.fee).toBeGreaterThan(0); expect(b.draw).toBeGreaterThan(0.6); expect(b.band.every((z) => !z.g || genreOf(z.g))).toBe(true); }
    }
  });
});

describe('the name of the band', () => {
  it('puts up a sign only when asked, and remembers it', () => {
    const logo = { shape: 0, mark: 0, bg: 0, ink: 0 }, f = newFarm();
    nameBand(f, 'Mulch', logo); expect(cleanFarm(structuredClone(f))!.more!.band).toEqual({ name: 'Mulch', logo });
    nameBand(f, 'Mulch', logo, true); expect(cleanFarm(structuredClone(f))!.more!.band!.sign).toBe(true);
    expect(cleanBand({ name: 'Mulch', logo, sign: 'yes' })).toEqual({ name: 'Mulch', logo });
  });
  it('always leaves the crew something to say that fits a speech bubble', () => {
    for (const n of ['X', 'W'.repeat(24)]) { const l = bandLines(n); expect(l.length).toBeGreaterThan(4); expect(l.every((q) => q.includes(n) && q.length <= 46)).toBe(true); }
  });
});
