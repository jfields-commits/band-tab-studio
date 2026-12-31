// Farms saved by earlier versions have to come through every update whole. When the save format grows, add a new fixture from that
// version here (and raise DATA_V in src/farm/rules.ts). Never edit an old fixture to make a test pass.
import { describe, expect, it } from 'vitest';
import v4 from './fixtures/farm-v4.json';
import v3 from './fixtures/farm-v3.json';
import v1 from './fixtures/farm-v1.json';
import { cleanFarm } from '../src/farm/rules';

describe('saved farms', () => {
  it('a farm with everything version 4 brought comes back exactly as it was', () => {
    const f = cleanFarm(structuredClone(v4));
    expect(f).toEqual(v4);
    expect(cleanFarm(structuredClone(f))).toEqual(v4);
  });
  it('a farm with one of everything comes back exactly as it was', () => {
    const f = cleanFarm(structuredClone(v3));
    expect(f).toEqual(v3);
    expect(cleanFarm(structuredClone(f))).toEqual(v3);
  });
  it('a farm from the very first version keeps everything it had', () => {
    const f = cleanFarm(structuredClone(v1))!;
    for (const k of ['coins', 'xp', 'size', 'goal', 'fans', 'items', 'stash', 'gig'] as const) expect(f[k]).toEqual((v1 as any)[k]);
    expect(f.zombies).toEqual(v1.zombies);
    expect(f.stats).toMatchObject(v1.stats);
    expect(f.fame).toEqual([]);
  });
});
