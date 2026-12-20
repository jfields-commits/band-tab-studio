export function beatLogits(
  spect: Float32Array, frames: number,
  runChunk: (x: Float32Array) => Promise<{ beat: Float32Array; downbeat: Float32Array }>,
  chunk?: number, border?: number, nMels?: number,
): Promise<{ beat: Float64Array | number[]; downbeat: Float64Array | number[] }>;
export function detectBeats(logits: { beat: ArrayLike<number>; downbeat: ArrayLike<number> }, onset: Float32Array | null, n: number): { beats: number[]; downbeats: number[] };
