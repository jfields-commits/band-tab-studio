import { describe, it, expect } from 'vitest';
import { restoreWithBackup } from '../src/restore';
import { SongStore } from '../src/store';
import { blankSong } from '../src/seed';

const store = () => { const s = new SongStore(); s.replaceAll(blankSong('Riff B')); return s; };
const old = blankSong('Riff A');

describe('restoring a version (#3)', () => {
  it('leaves the song unchanged when the safety copy fails and the person gives up', async () => {
    const s = store();
    const before = JSON.stringify(s.snap());
    let asked = 0;
    const ok = await restoreWithBackup({ snap: old, backup: async () => false, restore: (v) => s.replaceAll(v), askRetry: async () => { asked++; return false; } });
    expect(ok).toBe(false);
    expect(asked).toBe(1);
    expect(JSON.stringify(s.snap())).toBe(before);
  });

  it('restores after a retry once the safety copy is saved', async () => {
    const s = store();
    const backups: string[] = [];
    let tries = 0;
    const ok = await restoreWithBackup({
      snap: old,
      backup: async () => { tries++; if (tries < 2) return false; backups.push(s.snap().title); return true; },
      restore: (v) => s.replaceAll(v), askRetry: async () => true,
    });
    expect(ok).toBe(true);
    expect(backups).toEqual(['Riff B']);
    expect(s.snap().title).toBe('Riff A');
  });

  it('a successful first backup restores straight away', async () => {
    const s = store();
    let backups = 0;
    expect(await restoreWithBackup({ snap: old, backup: async () => { backups++; return true; }, restore: (v) => s.replaceAll(v), askRetry: async () => { throw new Error('not asked'); } })).toBe(true);
    expect(backups).toBe(1);
    expect(s.snap().title).toBe('Riff A');
  });
});
