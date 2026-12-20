// Tuning choices for Audio → tab (both engines). Pure helpers; the picker widget is in panel.ts.

import { TUNINGS, midiToName, nameToMidi } from '../model';

export interface TuningChoice { id: string; label: string; strings: number[] }

const byName = (n: string) => TUNINGS.guitar6.find((t) => t.name === n)!.strings;
export const TUNING_CHOICES: TuningChoice[] = [
  { id: 'std', label: 'Standard', strings: byName('E standard') },
  { id: 'dropd', label: 'Drop D', strings: byName('Drop D') },
  { id: 'eb', label: 'Eb standard', strings: byName('Eb standard') },
  { id: 'dstd', label: 'D standard', strings: byName('D standard') },
  { id: 'dropc', label: 'Drop C', strings: byName('Drop C') },
  { id: 'cstd', label: 'C standard', strings: byName('C standard') },
  { id: 'dropb', label: 'Drop B', strings: byName('Drop B') },
  { id: 'bstd', label: 'B standard', strings: byName('B standard') },
];
export const DEFAULT_CHOICE = 'dropd';

/** The preset that equals this tuning, else 'custom' */
export function choiceFor(tuning: number[]): string {
  return TUNING_CHOICES.find((c) => c.strings.join() === tuning.join())?.id ?? 'custom';
}

/** "D2 A2 D3 G3 B3 E4" (low -> high) -> MIDI numbers high -> low; null when anything is wrong */
export function parseCustom(text: string): number[] | null {
  const parts = text.split(/[\s,]+/).filter(Boolean);
  if (parts.length < 4 || parts.length > 8) return null;
  const midi = parts.map((p) => nameToMidi(p));
  if (midi.some((m) => m === null)) return null;
  const low2high = midi as number[];
  for (let i = 1; i < low2high.length; i++) if (low2high[i] < low2high[i - 1]) return null;
  return low2high.slice().reverse();
}
export const formatCustom = (tuning: number[]) => tuning.slice().reverse().map(midiToName).join(' ');

const E_STD = TUNING_CHOICES[0].strings.join();
export function hasNotes(bars: { rest?: boolean; notes: unknown[] }[][]): boolean {
  return bars.some((bar) => bar.some((b) => !b.rest && b.notes.length > 0));
}

/** Picker default: the track's own tuning when it already has notes or is not E standard, otherwise Drop D */
export function defaultTuning(track: { tuning: number[]; bars: { rest?: boolean; notes: unknown[] }[][] }): number[] {
  if (hasNotes(track.bars) || track.tuning.join() !== E_STD) return track.tuning;
  return TUNING_CHOICES.find((c) => c.id === DEFAULT_CHOICE)!.strings;
}
