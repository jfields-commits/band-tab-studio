import { describe, expect, it } from 'vitest';
import { MAX_CREW, addZombie, cleanFarm, growthBonus, harvest, isAway, newFarm, plant, planGig, remove, setJob, startGig, venueOf } from '../src/farm/rules';
import { ROYALTY_MS, canRetire, collectRoyalties, fameBonus, placeStatue, planRecord, recordOf, releaseRecord, retire, royaltiesDue, royaltiesFor, startRecord } from '../src/farm/late';

const T = 1_800_000_000_000, cover = { bg: 1, art: 2, pat: 3 };
function rich() {
  const f = newFarm(() => 0.3);
  f.coins = 1_000_000; f.size = 16;
  for (let i = 0; i < 5; i++) addZombie(f, () => 0.4);
  f.items.push({ i: 800, k: 'studio', x: 10, y: 10 });
  return f;
}
describe('records', () => {
  it('needs a studio, a name, money and enough free zombies', () => {
    const f = rich(), ids = f.zombies.map((z) => z.i);
    expect(startRecord(f, 'album', ' ', cover, ids.slice(0, 4), T)).toMatch(/Name/);
    expect(startRecord(f, 'album', 'X', cover, ids.slice(0, 3), T)).toMatch(/at least 4/);
    setJob(f, ids[0], 'harvest', T);
    expect(startRecord(f, 'album', 'X', cover, ids.slice(0, 4), T)).toMatch(/farm job/);
    setJob(f, ids[0], undefined, T);
    f.items = f.items.filter((i) => i.k !== 'studio');
    expect(startRecord(f, 'album', 'X', cover, ids.slice(0, 4), T)).toMatch(/studio/);
  });
  it('keeps the band busy, then pays royalties over a week and never more', () => {
    const f = rich(), ids = f.zombies.slice(0, 4).map((z) => z.i), before = f.coins;
    expect(startRecord(f, 'album', 'Drop D Forever', cover, ids, T, () => 0.5)).toBe('');
    expect(f.coins).toBe(before - 20_000);
    expect(isAway(f, ids[0])).toBe(true);
    expect(startGig(f, 'mic', [ids[0]], T)).not.toBe('');
    expect(releaseRecord(f, T + 1000)).toBeNull();
    const out = T + f.rec!.d, a = releaseRecord(f, out)!;
    expect(a.total).toBe(royaltiesFor(20_000, a.q));
    expect(isAway(f, ids[0])).toBe(false);
    expect(royaltiesDue(f, out)).toBe(0);
    const half = collectRoyalties(f, out + ROYALTY_MS / 2);
    expect(half).toBeCloseTo(a.total / 2, -1);
    expect(half + collectRoyalties(f, out + ROYALTY_MS * 9)).toBe(a.total);
    expect(collectRoyalties(f, out + ROYALTY_MS * 20)).toBe(0);
  });
  it('even the worst record earns its cost back, a better band makes a better one', () => {
    for (const k of ['demo', 'ep', 'album']) expect(royaltiesFor(recordOf(k)!.cost, 1)).toBeGreaterThan(recordOf(k)!.cost);
    const f = rich(), ids = f.zombies.slice(0, 4).map((z) => z.i), low = planRecord(f, 'album', ids);
    f.zombies.forEach((z) => { z.xp = 500; });
    f.items.find((i) => i.k === 'studio')!.l = 3;
    const high = planRecord(f, 'album', ids);
    expect(high.lo).toBeGreaterThan(low.hi - 1);
    expect(high.ms).toBeLessThan(low.ms);
  });
});
describe('Hall of Fame', () => {
  it('takes only skill 10, never the last zombie, never one who is away', () => {
    const f = rich(), z = f.zombies[0];
    expect(canRetire(f, z.i)).toMatch(/skill 10/);
    z.xp = 450;
    startGig(f, 'mic', [z.i], T);
    expect(canRetire(f, z.i)).toMatch(/away/);
    delete f.gig;
    f.zombies = [z];
    expect(canRetire(f, z.i)).toMatch(/stay/);
  });
  it('frees a place in the crew and adds a bonus for good', () => {
    const f = rich(), n = f.zombies.length;
    while (f.zombies.length < MAX_CREW) addZombie(f, () => 0.2);
    const by = (p: string) => f.zombies.find((z) => z.part === p)!;
    const gig = planGig(f, venueOf('mic'), [f.zombies[5].i]), grow = growthBonus(f);
    for (const p of ['guitar', 'drums', 'vocals', 'bass']) { by(p).xp = 450; expect(retire(f, by(p).i, T)).toBe(''); }
    expect(f.zombies).toHaveLength(MAX_CREW - 4);
    expect(growthBonus(f)).toBeCloseTo(grow + 0.02);
    expect(planGig(f, venueOf('mic'), [f.zombies[0].i]).pay).toBeGreaterThanOrEqual(gig.pay);
    expect(fameBonus(f, 'bass')).toBeCloseTo(0.02);
    expect(n).toBeGreaterThan(1);
  });
  it('bass legends raise crop prices', () => {
    const one = (legend: boolean) => {
      const f = newFarm(() => 0.3); f.coins = 1000; f.xp = 1e6;
      if (legend) for (let i = 0; i < 5; i++) f.fame.push({ i: 700 + i, at: T, name: 'L', look: 1, part: 'bass', xp: 450, g: 'doom' });
      const it = f.items.find((q) => q.k === 'plot')!; plant(f, it, 'cymbal', T); it.c!.d = 1;
      return harvest(f, it, T + 10)!.coins;
    };
    expect(one(true) / one(false)).toBeGreaterThan(1.1);
  });
  it('a statue stands once, and putting it away keeps the legend', () => {
    const f = rich(); f.zombies[0].xp = 450; retire(f, f.zombies[0].i, T);
    const l = f.fame[0];
    expect(placeStatue(f, l.i, 0, 0)).toBe('');
    expect(placeStatue(f, l.i, 1, 1)).toMatch(/already/);
    const again = cleanFarm(JSON.parse(JSON.stringify(f)))!;
    expect(again.items.find((i) => i.k === 'statue')!.h).toBe(l.i);
    remove(f, f.items.find((i) => i.k === 'statue')!.i);
    expect(f.fame).toHaveLength(1);
    expect(placeStatue(f, l.i, 1, 1)).toBe('');
  });
});
