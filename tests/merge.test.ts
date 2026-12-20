import { describe, it, expect } from 'vitest';
import { baseOf, mergePlan } from '../src/branches';
import { blankSong } from '../src/seed';
import { clone } from '../src/model';

const note = (f: number) => [{ d: 1, notes: [{ s: 6, f }] }];
function song() { const s = blankSong('Song'); while (s.master.length < 8) { s.master.push({ num: 4, den: 4 }); s.tracks.forEach((t) => t.bars.push([{ d: 1, rest: true, notes: [] }])); } return s; }

describe('merging a branch only takes what the branch changed', () => {
  it('a bandmate\'s later edit to the main song is not part of the merge', () => {
    const main = song();
    const base = baseOf(main);
    const branch = clone(main);
    branch.tracks[0].bars[5] = note(7); // the branch changes bar 6
    main.tracks[0].bars[1] = note(3); // meanwhile someone edits bar 2 in the main song
    const plan = mergePlan(base, branch, main);
    expect(plan.aligned).toBe(true);
    expect(plan.branchChanged).toEqual([5]);
    expect(plan.conflicts).toEqual([]);
    expect(plan.tempo).toBe(false);
  });

  it('a bar changed on both sides is flagged as a conflict', () => {
    const main = song();
    const base = baseOf(main);
    const branch = clone(main);
    branch.tracks[0].bars[2] = note(5);
    main.tracks[0].bars[2] = note(9);
    expect(mergePlan(base, branch, main).conflicts).toEqual([2]);
  });

  it('the same change on both sides is not a conflict', () => {
    const main = song();
    const base = baseOf(main);
    const branch = clone(main);
    branch.tracks[0].bars[2] = note(5);
    main.tracks[0].bars[2] = note(5);
    expect(mergePlan(base, branch, main).conflicts).toEqual([]);
  });

  it('tempo and tone only count when the branch changed them', () => {
    const main = song();
    const base = baseOf(main);
    const branch = clone(main);
    main.tempo = 90; // changed in main only
    branch.tracks[0].tone = { ...branch.tracks[0].tone, gain: 6 };
    const plan = mergePlan(base, branch, main);
    expect(plan.tempo).toBe(false);
    expect(plan.tones).toEqual([branch.tracks[0].id]);
  });

  it('does not line up when bars were added on either side, or with no fingerprints', () => {
    const main = song();
    const base = baseOf(main);
    const branch = clone(main);
    main.master.push({ num: 4, den: 4 }); main.tracks.forEach((t) => t.bars.push([]));
    expect(mergePlan(base, branch, main).aligned).toBe(false);
    expect(mergePlan(undefined, branch, branch).aligned).toBe(false);
  });
});
