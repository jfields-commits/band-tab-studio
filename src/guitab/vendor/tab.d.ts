export class BeatGrid {
  constructor(beats: number[], downbeats?: number[] | null, tempo?: number | null);
  beats: number[];
  period: number;
  tempo: number;
  numBeats: number;
  origin: number;
  beatIndex(t: number): number;
  ticks(t: number, grid: number): number;
}
export function beatsPerMeasure(beats: number[], downbeats: number[]): number;
