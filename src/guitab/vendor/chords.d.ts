export const QUALITIES: string[];
export function suggestChords(
  notes: { onset: number; offset: number; pitch: number; fret: number }[],
  beats: number[], downbeats: number[], capo: number,
  run: (f: { pcf: Float32Array; glob: Float32Array; n: number }) => Promise<ArrayLike<number>>,
  bigram: unknown,
): Promise<[number, number, string][]>;
