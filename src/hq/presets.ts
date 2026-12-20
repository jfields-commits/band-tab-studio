// Mix presets for "Render HQ audio". A render is shared with the band, so the local mixer (mute / solo / volume)
// is ignored: only the preset decides who is in the mix and how loud.
import type { TrackKind } from '../model';

export interface HqPreset {
  id: string;
  label: string;
  note: string;
  /** gain in dB per kind of track; null = the track is left out of the mix */
  gain: Record<TrackKind, number | null>;
}

export const HQ_PRESETS: HqPreset[] = [
  { id: 'full', label: 'Full band', note: 'Everything at the levels set in the tone settings', gain: { guitar: 0, bass: 0, drums: 0 } },
  { id: 'guitars', label: 'Guitars up', note: 'Guitars 3 dB louder, bass and drums 1 dB softer', gain: { guitar: 3, bass: -1, drums: -1 } },
  { id: 'noguitars', label: 'No guitars (practice)', note: 'Bass and drums only, to play along', gain: { guitar: null, bass: 0, drums: 0 } },
  { id: 'nodrums', label: 'No drums', note: 'Everything except the drums', gain: { guitar: 0, bass: 0, drums: null } },
];

export const presetById = (id: string): HqPreset | undefined => HQ_PRESETS.find((p) => p.id === id);
export const PRESET_IDS = HQ_PRESETS.map((p) => p.id);
export const presetLabel = (id: string) => presetById(id)?.label ?? id;
export const dbToGain = (db: number) => Math.pow(10, db / 20);
