// Shared bits of the HQ render store (netlify/functions/renders.mts and the "Delete forever" branch of songs.mts).
import { getStore } from '@netlify/blobs';
import { PRESET_IDS } from '../../src/hq/presets';

export const PART_MAX = 2 * 1024 * 1024; // every upload and download part is at most 2 MiB
export const MAX_BYTES = 40 * 1024 * 1024;
export const MAX_PARTS = 20;
export const MAX_SECONDS = 1200;
export const KEEP = 3; // renders kept per song
export const PENDING_MS = 60 * 60 * 1000; // an unfinished upload is thrown away after an hour

export const songOk = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{6,20}$/.test(v);
export const renderIdOk = (v: unknown): v is string => typeof v === 'string' && /^\d{13}-[a-z0-9]{4}$/.test(v);
export const presetOk = (v: unknown): v is string => typeof v === 'string' && PRESET_IDS.includes(v);
export const hashOk = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v);

export const renderStore = () => getStore({ name: 'band-renders', consistency: 'strong' });

export interface RenderMeta {
  id: string; song: string; preset: string; scoreHash: string; engine: string; at: number; by: string;
  seconds: number; bytes: number; parts: number; mime: string; songUpdated: number; title: string;
}

/** Erase every render of a song (used when the song is deleted forever) */
export async function purgeRenders(song: string) {
  const s = renderStore();
  const { blobs } = await s.list({ prefix: `r/${song}/` });
  await Promise.all(blobs.map((b) => s.delete(b.key)));
  await s.delete(`latest/${song}`);
}
