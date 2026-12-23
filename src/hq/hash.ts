// "Is this render still the song?" A render carries a hash of everything that changes how it sounds:
// the engine version, the mix preset, the tempo/meter map and every track's tuning, tone and notes.
// Title, notes, comments and track names do not count.
import { hashKey } from '../audiocache';
import type { SongSnap } from '../store';

/**
 * Bump whenever the HQ chain, sources, presets or mastering change, so older renders show "Out of date".
 * (Live playback has its own cache key in studio.ts.)
 */
export const HQ_ENGINE = 'hq6';

/** The part of the song that decides how it sounds, as stable JSON */
export function scoreSignature(snap: Pick<SongSnap, 'master' | 'tempo' | 'tracks'>): string {
  return JSON.stringify([
    snap.master,
    snap.tempo,
    snap.tracks.map((t) => [t.id, t.kind, t.tuning, t.capo, t.tone, t.bars]),
  ]);
}

/** 32 hex characters */
export function scoreHash(snap: Pick<SongSnap, 'master' | 'tempo' | 'tracks'>, presetId: string, engine = HQ_ENGINE): Promise<string> {
  return hashKey(`${engine}|${presetId}|${scoreSignature(snap)}`);
}
