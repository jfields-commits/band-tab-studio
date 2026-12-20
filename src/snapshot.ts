// Read another song's current content without opening it in the editor (Duplicate, branches, merging).
import { SongStore, SongSnap } from './store';
import { SyncProvider } from './sync';

export async function loadSnapshot(songId: string): Promise<SongSnap> {
  const s = new SongStore();
  const p = new SyncProvider(songId, s, undefined, true); // read-only: never sends edits or presence
  await (p as any).pull();
  return s.snap();
}
