import { describe, it, expect } from 'vitest';
import {
  CropId, DecoId, Farm, Part, VENUES, MAX_BAND, cleanFarm, cropOf, finishGig, harvest, newFarm, place, plant, planGig, practice,
  remove, roadies, runJobs, setJob, skillOf, startGig, venueOf, xpFor,
} from '../src/farm/rules';

const T = 1_800_000_000_000;
const MIN = 60_000, HOUR = 60 * MIN;
const xpAt = (level: number) => Array.from({ length: level - 1 }, (_, i) => xpFor(i + 1)).reduce((a, b) => a + b, 0);
const seq = (...v: number[]) => () => v.shift() ?? 0.5;

/** No decorations (so no growth bonus), plenty of coins, level 5, one zombie per part given */
function farm(parts: Part[] = ['guitar']): Farm {
  const f = newFarm(() => 0.5);
  f.items = []; f.zombies = []; f.coins = 100_000; f.xp = xpAt(5);
  for (const part of parts) f.zombies.push({ i: f.seq++, name: `z${f.seq}`, look: 1, part, xp: 0 });
  return f;
}
function crop(f: Farm, k: CropId, x: number, at: number, y = 0) {
  expect(place(f, 'plot', x, y)).toBe('');
  const it = f.items[f.items.length - 1];
  expect(plant(f, it, k, at)).toBe('');
  return it;
}

describe('farm jobs', () => {
  it('a harvester picks in order of readiness, one every 2 minutes', () => {
    const f = farm();
    crop(f, 'stick', 0, T); // ready T+30m
    crop(f, 'pick', 1, T);  // ready T+2m
    crop(f, 'pick', 2, T + MIN); // ready T+3m
    setJob(f, f.zombies[0].i, 'harvest', T);
    expect(runJobs(f, T + 2 * MIN - 1)).toEqual([]);
    expect(runJobs(f, T + 2 * MIN).map((w) => w.x)).toEqual([1]);
    expect(runJobs(f, T + 4 * MIN - 1)).toEqual([]);
    expect(runJobs(f, T + 4 * MIN).map((w) => w.x)).toEqual([2]);
    expect(runJobs(f, T + 10 * HOUR).map((w) => w.x)).toEqual([0]);
    expect(f.items.some((i) => i.c)).toBe(false);
  });

  // BUG in rules.ts: once several crops are waiting on a busy harvester they all get the same `at`, and the lowest item id wins
  it('takes the crop that was ready first when several are waiting', () => {
    const f = farm();
    crop(f, 'pick', 0, T + MIN / 2); // lower id, ready later
    crop(f, 'pick', 1, T - MIN);     // ready first
    setJob(f, f.zombies[0].i, 'harvest', T + MIN);
    expect(runJobs(f, T + HOUR).map((w) => w.x)).toEqual([1, 0]);
  });

  it('leaves battle vests, and takes all 3 string harvests over a long absence', () => {
    const f = farm();
    const vest = crop(f, 'vest', 0, T), vine = crop(f, 'string', 1, T);
    setJob(f, f.zombies[0].i, 'harvest', T);
    const done = runJobs(f, T + 100 * HOUR);
    expect(done.map((w) => w.x)).toEqual([1, 1, 1]);
    expect(done.every((w) => w.coins! > 0)).toBe(true);
    expect(vine.c).toBeUndefined();
    expect(vest.c?.k).toBe('vest');
    expect(f.zombies).toHaveLength(1);
  });

  it('one long call gives exactly the same farm as a call every minute', () => {
    const a = farm(['guitar', 'bass', 'drums']);
    (['pick', 'string', 'stick', 'cymbal', 'vest', 'string', 'pick'] as CropId[]).forEach((k, x) => crop(a, k, x, T - x * 17 * MIN));
    setJob(a, a.zombies[0].i, 'harvest', T);
    setJob(a, a.zombies[1].i, 'water', T);
    setJob(a, a.zombies[2].i, 'harvest', T + MIN);
    const b: Farm = JSON.parse(JSON.stringify(a));
    const once = runJobs(a, T + 10 * HOUR), many = [];
    for (let t = T; t <= T + 10 * HOUR; t += MIN) many.push(...runJobs(b, t));
    expect(once.length).toBeGreaterThan(8);
    expect(many).toEqual(once);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('a waterer shortens each growth once by 10%', () => {
    const f = farm();
    const it0 = crop(f, 'string', 0, T), d = cropOf('string')!.ms;
    setJob(f, f.zombies[0].i, 'water', T);
    expect(runJobs(f, T + HOUR)).toHaveLength(1);
    expect(it0.c).toMatchObject({ d: d * 0.9, z: 1 });
    expect(runJobs(f, T + HOUR + 30 * MIN)).toEqual([]);
    expect(it0.c!.d).toBe(d * 0.9);
    harvest(f, it0, T + 3 * HOUR); // the regrowth is a new growth
    expect(runJobs(f, T + 3 * HOUR + 10 * MIN)).toHaveLength(1);
    expect(it0.c!.d).toBe(d * 0.9);
  });

  it('two harvesters share the work', () => {
    const f = farm(['guitar', 'bass']);
    for (let x = 0; x < 4; x++) crop(f, 'pick', x, T);
    for (const z of f.zombies) setJob(f, z.i, 'harvest', T);
    const first = runJobs(f, T + 2 * MIN);
    expect(new Set(first.map((w) => w.z)).size).toBe(2);
    expect(runJobs(f, T + 4 * MIN)).toHaveLength(2);
  });

  it('roadies do no farm work, and an idle farm returns at once', () => {
    const f = farm(['guitar', 'bass', 'drums']);
    const it0 = crop(f, 'pick', 0, T);
    setJob(f, f.zombies[0].i, 'roadie', T);
    expect(runJobs(f, T + 10 * HOUR)).toEqual([]);
    expect(it0.c).toBeDefined();
    delete it0.c; crop(f, 'vest', 1, T);
    setJob(f, f.zombies[1].i, 'harvest', T);
    expect(runJobs(f, T + 1000 * HOUR)).toEqual([]);
  });

  it('clearing a job removes b, and a zombie at a gig cannot be given one', () => {
    const f = farm(['guitar', 'bass']), [a, b] = f.zombies;
    setJob(f, a.i, 'harvest', T);
    expect(a.b).toBeGreaterThan(T);
    expect(setJob(f, a.i, undefined, T)).toBe('');
    expect('job' in a || 'b' in a).toBe(false);
    expect(startGig(f, 'mic', [b.i], T, () => 0.5)).toBe('');
    expect(setJob(f, b.i, 'water', T)).toMatch(/busy/);
    expect(b.job).toBeUndefined();
  });
});

describe('gigs', () => {
  it('checks the venue, fans, lineup size, jobs and a band already out', () => {
    const f = farm(['guitar', 'bass', 'drums', 'vocals', 'guitar', 'bass']), ids = f.zombies.map((z) => z.i);
    expect(startGig(f, 'moon', ids.slice(0, 1), T)).toMatch(/closed/);
    expect(startGig(f, 'house', ids.slice(0, 2), T)).toMatch(/5 fans/);
    f.fans = 1000;
    expect(startGig(f, 'house', [ids[0], ids[0]], T)).toMatch(/at least 2/);
    expect(startGig(f, 'house', ids.slice(0, MAX_BAND + 1), T)).toMatch(/most/);
    setJob(f, ids[0], 'roadie', T);
    expect(startGig(f, 'house', ids.slice(0, 2), T)).toMatch(/without a farm job/);
    expect(f.gig).toBeUndefined();
    expect(startGig(f, 'house', ids.slice(1, 3), T, () => 0.5)).toBe('');
    expect(startGig(f, 'mic', [ids[3]], T)).toMatch(/already out/);
  });

  it('pays once, after the time, and loot goes to storage', () => {
    const f = farm(), z = f.zombies[0], mic = venueOf('mic')!;
    z.xp = 8; // one gig from skill 2
    expect(startGig(f, 'mic', [z.i], T, seq(0.5, 0, 0))).toBe('');
    const { pay, fans, loot } = f.gig!, coins = f.coins, xp = f.xp;
    expect(loot).toBe('gold');
    expect(finishGig(f, T + mic.ms - 1)).toBeNull();
    expect(f.coins).toBe(coins);
    const got = finishGig(f, T + mic.ms)!;
    expect(got.better).toEqual([z.name]);
    expect([f.coins, f.fans, f.xp, z.xp]).toEqual([coins + pay, fans, xp + mic.xp, 8 + mic.xp]);
    expect(f.stats).toMatchObject({ gigs: 1, earned: pay });
    expect(f.stash).toEqual({ gold: 1 });
    expect(finishGig(f, T + 99 * HOUR)).toBeNull();
    expect(f.coins).toBe(coins + pay);
  });

  it('rough, good and great scale pay and fans', () => {
    for (const [roll, how, k] of [[0, 'rough', 0.6], [0.5, 'good', 1], [0.999, 'great', 1.5]] as const) {
      const f = farm(), v = venueOf('mic')!, p = planGig(f, v, [f.zombies[0].i]);
      startGig(f, 'mic', [f.zombies[0].i], T, seq(roll, 0.99));
      expect(f.gig).toMatchObject({ how, pay: Math.round(p.pay * k), fans: Math.round(v.fans * k) });
      expect(f.gig!.loot).toBeUndefined();
    }
  });

  it('parts, a van, up to 3 roadies and rehearsal gear raise pay', () => {
    const f = farm(['guitar', 'guitar', 'bass', 'drums', 'vocals', 'guitar', 'guitar', 'guitar']), v = venueOf('dive')!, z = f.zombies.map((q) => q.i);
    const pay = () => planGig(f, v, [z[0], z[2]]).pay;
    expect(pay()).toBeGreaterThan(planGig(f, v, [z[0], z[1]]).pay);
    let was = pay();
    f.items.push({ i: f.seq++, k: 'van', x: 0, y: 0 });
    expect(pay()).toBeGreaterThan(was);
    for (let n = 4; n < 8; n++) {
      was = pay(); setJob(f, z[n], 'roadie', T);
      if (n < 7) expect(pay()).toBeGreaterThan(was); else expect(pay()).toBe(was);
    }
    expect(roadies(f)).toBe(3);
    was = pay();
    f.items.push({ i: f.seq++, k: 'amp', x: 0, y: 2 }, { i: f.seq++, k: 'amp', x: 1, y: 2 });
    expect(practice(f)).toBeCloseTo(0.05);
    expect(pay()).toBeGreaterThan(was);
  });

  it('keeps rough and great chances in bounds', () => {
    const f = farm(['guitar', 'bass', 'drums', 'vocals']), ids = f.zombies.map((z) => z.i);
    for (const xp of [0, 1e6]) for (const v of VENUES) for (const n of [0, 1, 4]) {
      for (const z of f.zombies) z.xp = xp;
      const p = planGig(f, v, ids.slice(0, n));
      expect(p.rough).toBeGreaterThanOrEqual(0.05); expect(p.rough).toBeLessThanOrEqual(0.7);
      expect(p.great).toBeGreaterThanOrEqual(0.05); expect(p.great).toBeLessThanOrEqual(0.5);
    }
    expect(skillOf(1e6)).toBe(10);
  });
});

describe('gig-only decorations', () => {
  it('come out of storage and go back, for no money', () => {
    const f = farm(), coins = f.coins, xp = f.xp;
    for (const k of ['gold', 'gnome', 'neon'] as DecoId[]) expect(place(f, k, 0, 0)).toMatch(/storage/);
    f.stash.gold = 1;
    expect(place(f, 'gold', 0, 0)).toBe('');
    expect(f.stash.gold ?? 0).toBe(0);
    expect(place(f, 'gold', 1, 1)).toMatch(/storage/);
    expect(remove(f, f.items[0].i)).toBe('');
    expect(f.stash.gold).toBe(1);
    expect([f.coins, f.xp, f.items.length]).toEqual([coins, xp, 0]);
  });
});

describe('saved gigs and old saves', () => {
  const trip = (f: any) => cleanFarm(JSON.parse(JSON.stringify(f)))!;
  const out = () => {
    const f = farm(['guitar', 'bass']);
    f.fans = 10; f.stash = { neon: 2 };
    expect(startGig(f, 'house', f.zombies.map((z) => z.i), T, seq(0.5, 0, 0))).toBe('');
    return f;
  };

  it('gives an old save defaults', () => {
    const old: any = JSON.parse(JSON.stringify(newFarm(() => 0.5)));
    delete old.fans; delete old.stash; delete old.stats.gigs;
    old.zombies = [1, 2, 3, 4, 5].map((n) => ({ i: 100 + n, name: `z${n}`, look: n }));
    const f = trip(old);
    expect(f).toMatchObject({ fans: 0, stash: {}, stats: { gigs: 0 } });
    expect(f.gig).toBeUndefined();
    expect(f.zombies.map((z) => z.part)).toEqual(['guitar', 'bass', 'drums', 'vocals', 'guitar']);
    expect(f.zombies.every((z) => z.xp === 0 && !z.job)).toBe(true);
  });

  it('keeps a gig and storage through JSON', () => {
    const f = out();
    expect(trip(f)).toEqual(f);
  });

  it('drops unknown crew, caps pay and clears a crew member’s job', () => {
    const f = out(), [a, b] = f.zombies;
    a.job = 'harvest'; a.b = T;
    f.gig!.crew = [a.i, 999, b.i]; f.gig!.pay = 1e12; f.gig!.fans = 1e12;
    const c = trip(f), v = venueOf('house')!;
    expect(c.gig).toMatchObject({ crew: [a.i, b.i], pay: v.pay * 5, fans: v.fans * 4 });
    expect('job' in c.zombies[0] || 'b' in c.zombies[0]).toBe(false);
    f.gig!.crew = [999];
    expect(trip(f).gig).toBeUndefined();
  });
});
