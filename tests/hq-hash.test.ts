import { describe, it, expect } from 'vitest';
import { scoreHash, HQ_ENGINE } from '../src/hq/hash';
import { HQ_PRESETS, presetById, PRESET_IDS } from '../src/hq/presets';
import { exampleSong } from '../src/seed';
import type { SongSnap } from '../src/store';

const clone = (s: SongSnap): SongSnap => JSON.parse(JSON.stringify(s));

describe('scoreHash', () => {
  it('is 32 hex characters and stable', async () => {
    const song = exampleSong();
    const a = await scoreHash(song, 'full'), b = await scoreHash(clone(song), 'full');
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).toBe(b);
  });
  it('changes with the preset, the engine, notes, tone, tuning, capo, tempo and meter', async () => {
    const song = exampleSong();
    const base = await scoreHash(song, 'full');
    expect(await scoreHash(song, 'nodrums')).not.toBe(base);
    expect(await scoreHash(song, 'full', 'hq2')).not.toBe(base);
    const edits: ((s: SongSnap) => void)[] = [
      (s) => { s.tempo += 1; },
      (s) => { s.master[0].num = 3; },
      (s) => { s.tracks[0].capo += 1; },
      (s) => { s.tracks[0].tuning[5] -= 2; },
      (s) => { s.tracks[0].tone = { ...s.tracks[0].tone, gain: (s.tracks[0].tone.gain ?? 0) + 1 }; },
      (s) => { s.tracks[0].tone = { ...s.tracks[0].tone, fx: { ...s.tracks[0].tone.fx, delay: 0.3 } }; },
      (s) => { const n = s.tracks[0].bars[0].find((b) => b.notes.length)!.notes[0]; n.f += 1; },
      (s) => { const b = s.tracks[0].bars[0].find((x) => x.notes.length)!; b.notes[0].pm = !b.notes[0].pm; },
    ];
    for (const edit of edits) { const s = clone(song); edit(s); expect(await scoreHash(s, 'full')).not.toBe(base); }
  });
  it('does not change with the title, the song notes, or track names', async () => {
    const song = exampleSong();
    const base = await scoreHash(song, 'full');
    const s = clone(song);
    s.title = 'Something else'; s.notes = 'Remember to ask Dan about the bridge'; s.tracks[0].name = 'Lead guitar';
    expect(await scoreHash(s, 'full')).toBe(base);
  });
  it('the engine tag is set, so a change to the chain can be marked by bumping it', () => {
    expect(HQ_ENGINE).toMatch(/^hq\d+$/);
  });
});

describe('presets', () => {
  it('has the four presets', () => {
    expect(PRESET_IDS).toEqual(['full', 'guitars', 'noguitars', 'nodrums']);
    expect(HQ_PRESETS.map((p) => p.label)).toEqual(['Full band', 'Guitars up', 'No guitars (practice)', 'No drums']);
  });
  it('full band is flat, guitars up is +3 / -1, the others leave a family out', () => {
    expect(presetById('full')!.gain).toEqual({ guitar: 0, bass: 0, drums: 0 });
    expect(presetById('guitars')!.gain).toEqual({ guitar: 3, bass: -1, drums: -1 });
    expect(presetById('noguitars')!.gain.guitar).toBeNull();
    expect(presetById('noguitars')!.gain.drums).toBe(0);
    expect(presetById('nodrums')!.gain.drums).toBeNull();
    expect(presetById('nodrums')!.gain.guitar).toBe(0);
  });
});
