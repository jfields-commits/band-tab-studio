/** Contents of public/guitab/dsp.json (CQT filters, mel filterbank, chord bigram…). Opaque to us. */
export interface DspConsts { n_bins: number; chord_bigram: unknown; [k: string]: unknown }
export function cqtFeature(y: Float32Array, dsp: DspConsts, progress?: (f: number) => void): { data: Float32Array; frames: number };
export function melSpectrogram(y: Float32Array, dsp: DspConsts): { data: Float32Array; frames: number };
