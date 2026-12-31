import { describe, it, expect } from 'vitest';
import {
  Farm, Water, MAX_CREW, PLOT_COST, WATER, GOALS, applyWaters, claimGoals, cleanFarm, cropOf, decoOf, expand, fits, harvest, itemAt,
  levelOf, mortFarm, move, newFarm, place, plant, plotCount, plotLimit, remove, sizeOf, xpFor,
} from '../src/farm/rules';

const T = 1_800_000_005_000;
const DAY = 24 * 60 * 60_000;
const fresh = () => newFarm(() => 0.5);
const xpAt = (level: number) => Array.from({ length: level - 1 }, (_, i) => xpFor(i + 1)).reduce((a, b) => a + b, 0);
const plots = (f: Farm) => f.items.filter((i) => i.k === 'plot');

describe('planting and harvesting', () => {
  it('costs coins and respects unlock levels', () => {
    const f = fresh(), [p, q] = plots(f);
    expect(plant(f, p, 'stick', T)).toMatch(/level 2/);
    expect(f.coins).toBe(150);
    expect(plant(f, p, 'pick', T)).toBe('');
    expect(f.coins).toBe(150 - cropOf('pick')!.cost);
    expect(plant(f, p, 'pick', T)).not.toBe('');
    f.xp = xpAt(2);
    expect(levelOf(f.xp).level).toBe(2);
    expect(plant(f, q, 'stick', T)).toBe('');
  });

  it('pays when ready and never expires', () => {
    const f = fresh(), p = plots(f)[0];
    plant(f, p, 'pick', T);
    expect(harvest(f, p, T + 1000)).toBeNull();
    const before = f.coins;
    const got = harvest(f, p, T + 365 * DAY)!;
    expect(got.coins).toBeGreaterThanOrEqual(cropOf('pick')!.sell);
    expect(f.coins).toBe(before + got.coins);
    expect(p.c).toBeUndefined();
  });

  it('string vines give three harvests', () => {
    const f = fresh(), p = plots(f)[0];
    f.xp = xpAt(3);
    plant(f, p, 'string', T);
    for (let i = 1; i <= 3; i++) expect(harvest(f, p, T + i * DAY)).not.toBeNull();
    expect(p.c).toBeUndefined();
    expect(harvest(f, p, T + 4 * DAY)).toBeNull();
  });

  it('a vest patch grows a zombie, up to the crew cap', () => {
    const f = fresh(), [p, q] = plots(f);
    f.xp = xpAt(3); f.coins = 5000;
    plant(f, p, 'vest', T);
    const got = harvest(f, p, T + 2 * DAY)!;
    expect(got.zombie).toBeTruthy();
    expect(f.zombies).toHaveLength(2);
    while (f.zombies.length < MAX_CREW - 1) f.zombies.push({ i: f.seq++, name: `z${f.seq}`, look: 1, part: 'bass', xp: 0 });
    expect(plant(f, p, 'vest', T)).toBe('');
    expect(plant(f, q, 'vest', T)).toMatch(/crew is full/);
  });
});

describe('building', () => {
  it('limits plots by level', () => {
    const f = fresh();
    f.coins = 10_000;
    f.items = f.items.filter((i) => i.k !== 'junk');
    for (let x = 0; plotCount(f) < plotLimit(f); x++) expect(place(f, 'plot', x, 6)).toBe('');
    const before = f.coins;
    expect(place(f, 'plot', 7, 7)).toMatch(/Level up/);
    expect(f.coins).toBe(before);
  });

  it('checks bounds and overlap for flipped multi-tile decorations', () => {
    const f = fresh();
    f.items = [];
    expect(sizeOf('ramp', true)).toEqual({ w: 2, d: 3 });
    expect(fits(f, 'ramp', 5, 6)).toBe(true);
    expect(fits(f, 'ramp', 5, 6, true)).toBe(false);
    expect(fits(f, 'ramp', 6, 5, true)).toBe(true);
    expect(fits(f, 'ramp', 6, 5)).toBe(false);
    expect(fits(f, 'amp', -1, 0)).toBe(false);
    f.coins = 100_000;
    expect(place(f, 'ramp', 2, 2, true)).toBe('');
    expect(itemAt(f, 3, 4)?.k).toBe('ramp');
    expect(itemAt(f, 4, 2)).toBeUndefined();
    expect(fits(f, 'amp', 3, 4)).toBe(false);
  });

  it('moves, and refunds half a decoration and nothing for a plot', () => {
    const f = fresh(), amp = f.items.find((i) => i.k === 'amp')!, p = plots(f)[0];
    expect(move(f, amp.i, p.x, p.y, false)).not.toBe('');
    expect(move(f, amp.i, 0, 0, false)).toBe('');
    expect(itemAt(f, 0, 0)).toBe(amp);
    const before = f.coins;
    expect(remove(f, amp.i)).toBe('');
    expect(f.coins).toBe(before + decoOf('amp')!.cost / 2);
    expect(remove(f, p.i)).toBe('');
    expect(f.coins).toBe(before + decoOf('amp')!.cost / 2);
    expect(PLOT_COST).toBeGreaterThan(0);
  });
});

describe('watering and goals', () => {
  it('shortens a crop once however often it is applied', () => {
    const f = fresh(), p = plots(f)[0];
    plant(f, p, 'pick', T);
    const d = p.c!.d;
    const w: Water = { x: p.x, y: p.y, t: T, by: 'Sam', at: T + 1 };
    expect(applyWaters(f, [w, { ...w, by: 'Ann' }])).toEqual(['Sam']);
    expect(applyWaters(f, [w])).toEqual([]);
    expect(p.c!.d).toBe(Math.round(d * (1 - WATER.faster)));
    expect(p.c!.w).toBe('Sam');
  });

  it('pays each goal once, in order', () => {
    const f = fresh();
    f.stats.picks = 12;
    expect(claimGoals(f)).toEqual([]); // the first goal isn't done yet
    f.stats.planted = 6;
    const before = f.coins;
    expect(claimGoals(f)).toEqual(GOALS.slice(0, 2));
    expect(f.coins).toBe(before + GOALS[0].reward + GOALS[1].reward);
    expect(claimGoals(f)).toEqual([]);
    expect(f.goal).toBe(2);
  });
});

describe('saved farms', () => {
  it('drops overlapping, unknown and out-of-bounds items', () => {
    const items = [
      { i: 1, k: 'amp', x: 0, y: 0 }, { i: 2, k: 'plot', x: 0, y: 0 }, { i: 3, k: 'spaceship', x: 2, y: 2 },
      { i: 4, k: 'stage', x: 6, y: 6 }, { i: 5, k: 'plot', x: 1.5, y: 1 }, { i: 1, k: 'plot', x: 3, y: 3 },
    ];
    const f = cleanFarm({ ...fresh(), items })!;
    expect(f.items.map((i) => i.k)).toEqual(['amp', 'plot']);
    expect(new Set(f.items.map((i) => i.i)).size).toBe(2);
    expect(cleanFarm(null)).toBeNull();
    expect(cleanFarm({ v: 2, items: [] })).toBeNull();
  });

  it('keeps a real farm through JSON', () => {
    const f = fresh();
    f.coins = 100_000; f.xp = xpAt(5);
    expect(expand(f)).toBe('');
    place(f, 'van', 0, 8, true);
    plant(f, plots(f)[0], 'string', T);
    applyWaters(f, [{ x: plots(f)[0].x, y: plots(f)[0].y, t: T, by: 'Sam', at: T + 1 }]);
    expect(cleanFarm(JSON.parse(JSON.stringify(f)))).toEqual(f);
  });

  it('Old Mort holds still and has nothing on top of anything else', () => {
    const a = mortFarm(T), b = mortFarm(T + 1000);
    expect(b.items.map((i) => i.c?.t)).toEqual(a.items.map((i) => i.c?.t));
    expect(a.items.some((i) => i.c)).toBe(true);
    for (const i of a.items) expect(fits(a, i.k, i.x, i.y, i.f, i.i)).toBe(true);
  });
});
