// Model definitions (from Guitab docs/models.json) and download URLs. The weights are downloaded lazily in the browser
// and cached in Cache Storage; they are CC BY-NC-SA 4.0 (see LICENSE-guitab.txt).

export interface ModelDef {
  id: string;
  label: string;
  url: string;
  mb: number;
  window?: number;
  chunk?: number;
  border?: number;
  decoding?: { onset?: number };
}

const HF = 'https://huggingface.co/danmor/guitab/resolve/main/';

export const GUITAB_MODELS: ModelDef[] = [
  { id: 'E25', label: 'E25 (default, 20 MB)', url: HF + 'guitab_e25.onnx', mb: 20.1, window: 432, decoding: { onset: 0.45 } },
  { id: 'E24', label: 'E24 (fast, 9 MB)', url: HF + 'guitab_e24.onnx', mb: 9.1, window: 432, decoding: { onset: 0.5 } },
  { id: 'E19', label: 'E19 (big, 84 MB)', url: HF + 'guitab_e19.onnx', mb: 83.8, window: 432, decoding: {} },
];
export const BEAT_MODEL: ModelDef = { id: 'small0', label: 'Beat This! small', url: HF + 'beat_this_small0_int8.onnx', mb: 3.6, chunk: 1500, border: 6 };
export const CHORD_MODEL: ModelDef = { id: 'chord', label: 'Chord model', url: HF + 'chord_model.onnx', mb: 0.53 };

export const MODEL_CACHE = 'bts-guitab-v1';

/** Where a model is fetched from. localStorage['bts-guitab-base'] (e.g. "/guitab-models/") serves files from public/guitab-models/. */
export function modelUrl(m: ModelDef, base?: string | null): string {
  let b = base;
  if (b === undefined) {
    try { b = typeof localStorage !== 'undefined' ? localStorage.getItem('bts-guitab-base') : null; } catch { b = null; }
  }
  if (!b) return m.url;
  return b.replace(/\/?$/, '/') + m.url.split('/').pop();
}
