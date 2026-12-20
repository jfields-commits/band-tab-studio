export interface TabProbs { tab: Float32Array; onset: Float32Array; frames: number }
export interface ModelNote { onset: number; offset: number; string: number; fret: number; pitch: number; score: number }
export interface DecodeParams { onset?: number; frame?: number; min_frames?: number; legato?: number; orphan?: boolean; fret_frames?: number; dedup?: number; reattack?: number }
export const DEFAULT_PARAMS: Required<DecodeParams>;
export function predict(
  feat: Float32Array, frames: number, nBins: number,
  runWindow: (x: Float32Array) => Promise<{ tab: Float32Array; onset: Float32Array }>,
  progress?: (f: number) => void, win?: number, hop?: number,
): Promise<TabProbs>;
export function extractNotes(probs: TabProbs, params?: DecodeParams): ModelNote[];
export function applyCapo(notes: ModelNote[], capo: number, maxFret?: number): ModelNote[];
