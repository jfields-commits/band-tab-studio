import type { SongSnap } from './store';

/**
 * Restore an old version only after a safety copy of the current song is saved.
 * If the copy can't be saved the song is left exactly as it is, and the person can retry or give up.
 * Returns true when the version was restored.
 */
export async function restoreWithBackup(opts: {
  backup: () => Promise<boolean>;
  restore: (snap: SongSnap) => void;
  snap: SongSnap;
  /** asked after a failed backup: true = try again, false = give up */
  askRetry: () => Promise<boolean>;
}): Promise<boolean> {
  for (;;) {
    if (await opts.backup()) { opts.restore(opts.snap); return true; }
    if (!(await opts.askRetry())) return false;
  }
}
