import { describe, it, expect } from 'vitest';
import { Band } from './helpers';
import { blankSong } from '../src/seed';
import { SongStore } from '../src/store';

const twoTracks = (s: SongStore) => {
  const song = blankSong('Test');
  song.tracks.push({ ...song.tracks[0], id: 'bass', name: 'Bass', kind: 'bass' });
  s.replaceAll(song);
};
const fret = (f: number) => ({ d: 4, notes: [{ s: 1, f }] });

async function band() { const b = new Band(2, twoTracks); await b.sync(); return b; }

describe('two people editing at once (#6)', () => {
  it('both changing the same beat leaves one beat, and both screens agree', async () => {
    for (const order of [[0, 1], [1, 0]]) {
      const b = await band();
      const [x, y] = order.map((i) => b.stores[i]);
      x.setBeat(0, 1, 2, fret(5));
      y.setBeat(0, 1, 2, fret(7));
      await b.sync();
      const [s0, s1] = b.stores.map((s) => s.snap());
      expect(s0.tracks[0].bars[1]).toHaveLength(4);
      expect(s0).toEqual(s1);
      expect([5, 7]).toContain(s0.tracks[0].bars[1][2].notes[0].f);
    }
  });

  it('two edits of the same beat in a row by one person, racing another person, still give one beat', async () => {
    const b = await band();
    const [x, y] = b.stores;
    x.setBeat(0, 0, 0, fret(1)); x.setBeat(0, 0, 0, fret(2));
    y.setBeat(0, 0, 0, fret(3));
    await b.sync();
    expect(x.snap().tracks[0].bars[0]).toHaveLength(4);
    expect(x.snap()).toEqual(y.snap());
  });

  it('both changing the same bar property (time signature, section) keeps bars aligned', async () => {
    const b = await band();
    const [x, y] = b.stores;
    x.setMaster(2, { section: 'Chorus' });
    y.setMaster(2, { num: 3, den: 4 });
    await b.sync();
    const s = x.snap();
    expect(s.master).toHaveLength(4);
    expect(s).toEqual(y.snap());
    expect(s.tracks.every((t) => t.bars.length === 4)).toBe(true);
  });

  it('both replacing a whole bar does not double it', async () => {
    const b = await band();
    const [x, y] = b.stores;
    x.setBar(0, 3, [fret(1), fret(2), fret(3), fret(4)]);
    y.setBar(0, 3, [fret(9), fret(9), fret(9), fret(9)]);
    await b.sync();
    expect(x.snap().tracks[0].bars[3]).toHaveLength(4);
    expect(x.snap()).toEqual(y.snap());
  });

  it('different beats edited at once both survive', async () => {
    const b = await band();
    const [x, y] = b.stores;
    x.setBeat(0, 0, 0, fret(3));
    y.setBeat(1, 0, 1, fret(5));
    await b.sync();
    const s = x.snap();
    expect(s.tracks[0].bars[0][0].notes[0].f).toBe(3);
    expect(s.tracks[1].bars[0][1].notes[0].f).toBe(5);
  });

  it('both moving the same track does not duplicate it', async () => {
    const b = await band();
    const [x, y] = b.stores;
    x.moveTrack(1, -1);
    y.moveTrack(1, -1);
    await b.sync();
    expect(x.snap().tracks.map((t) => t.id)).toEqual(['bass', 'gtr']);
    expect(y.snap().tracks.map((t) => t.id)).toEqual(['bass', 'gtr']);
  });

  it('inserting bars and beats on purpose is never treated as a duplicate', async () => {
    const b = await band();
    const [x, y] = b.stores;
    const copy = x.snap().tracks[0].bars[0][0];
    x.insertBeat(0, 0, 1, copy);
    x.insertBars(1, [x.snap().master[0]]);
    await b.sync();
    expect(y.snap().tracks[0].bars[0]).toHaveLength(5);
    expect(y.snap().master).toHaveLength(5);
  });

  it('personal undo only undoes your own edit', async () => {
    const b = await band();
    const [x, y] = b.stores;
    x.undo.clear(); // the editor clears undo after loading a song
    x.setBeat(0, 0, 0, fret(3));
    y.setBeat(0, 2, 0, fret(8));
    await b.sync();
    x.undo.undo();
    await b.sync();
    const s = y.snap();
    expect(s.tracks[0].bars[0][0].rest).toBe(true);
    expect(s.tracks[0].bars[2][0].notes[0].f).toBe(8);
  });

  // Known limitation, documented in docs/collaboration.md: moving a track rebuilds it, so a note typed
  // into that track by someone else in the same second is lost. Fixing it needs a song-format change.
  it.fails('a note typed while someone moves that track survives', async () => {
    const b = await band();
    const [x, y] = b.stores;
    x.moveTrack(1, -1);
    y.setBeat(1, 0, 0, fret(5));
    await b.sync();
    expect(x.snap().tracks[0].bars[0][0].notes[0]?.f).toBe(5);
  });
});

describe('song store', () => {
  it('never exposes hidden slot keys', async () => {
    const b = await band();
    const s = b.stores[0];
    s.setBeat(0, 0, 0, fret(1)); s.setMaster(0, { section: 'Intro' });
    expect(JSON.stringify(s.snap())).not.toContain('"k"');
  });

  it('a bar note stays when the first beat is deleted', async () => {
    const b = await band();
    const s = b.stores[0];
    s.setBeat(0, 1, 0, { ...fret(1), txt: 'play this softly' });
    s.deleteBeat(0, 1, 0);
    expect(s.snap().tracks[0].bars[1][0].txt).toBe('play this softly');
    expect(s.snap().tracks[0].bars[1]).toHaveLength(3);
  });
});

describe('comment data saved in older songs', () => {
  it('stays in the doc and does not count as a change to the music', () => {
    const s = new SongStore();
    s.replaceAll(blankSong('Test'));
    let changes = 0;
    s.onChange(() => changes++);
    s.doc.getMap('comments').set('c1', { id: 'c1', text: 'hi' });
    expect(changes).toBe(0);
    s.setMeta('tempo', 150);
    expect(changes).toBe(1);
    expect(s.doc.getMap('comments').has('c1')).toBe(true);
  });
});
