// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { loadPins, loadSort, matchSong, savePins, saveSort, sortSongs, tuneLabel } from '../src/library';

const songs = [
  { id: 'a', title: 'Riff 10', updated: 1, index: { tempo: 180 } },
  { id: 'b', title: 'riff 2', updated: 3 },
  { id: 'c', title: 'Alpha', updated: 2, index: { tempo: 90, tuning: 'Drop D' } },
];
const ids = (x: { id: string }[]) => x.map((s) => s.id).join('');
afterEach(() => localStorage.clear());

describe('song list', () => {
  it('sorts by edit time, name or tempo', () => {
    expect(ids(sortSongs(songs, 'edited', new Set()))).toBe('bca');
    expect(ids(sortSongs(songs, 'name', new Set()))).toBe('cba');
    expect(ids(sortSongs(songs, 'tempo', new Set()))).toBe('cab');
  });
  it('puts pinned songs first and ignores pins for songs that are gone', () => {
    expect(ids(sortSongs(songs, 'edited', new Set(['a', 'gone'])))).toBe('abc');
    expect(ids(sortSongs(songs, 'name', new Set(['a', 'b'])))).toBe('bac');
  });
  it('labels tuning and tempo, omitting what is missing', () => {
    expect(tuneLabel(songs[2])).toBe('Drop D · 90 BPM');
    expect(tuneLabel(songs[0])).toBe('180 BPM');
    expect(tuneLabel(songs[1])).toBe('');
  });
  it('matches the tuning in a search', () => {
    expect(matchSong(songs[2], 'drop d')).toBe('tuning');
    expect(matchSong(songs[0], 'drop d')).toBe('');
  });
  it('remembers the sort and pins, and survives bad data', () => {
    saveSort('tempo'); savePins(new Set(['a']));
    expect(loadSort()).toBe('tempo');
    expect([...loadPins()]).toEqual(['a']);
    localStorage.setItem('bts-sort', 'x'); localStorage.setItem('bts-pins', '{');
    expect(loadSort()).toBe('edited');
    expect(loadPins().size).toBe(0);
  });
});
