// The HQ render feature is gone, but renders saved before stay in Blobs until their song is deleted forever.
import { getStore } from '@netlify/blobs';

/** Erase every render of a song (used when the song is deleted forever) */
export async function purgeRenders(song: string) {
  const s = getStore({ name: 'band-renders', consistency: 'strong' });
  const { blobs } = await s.list({ prefix: `r/${song}/` });
  await Promise.all(blobs.map((b) => s.delete(b.key)));
  await s.delete(`latest/${song}`);
}
