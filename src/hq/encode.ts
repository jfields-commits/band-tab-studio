// MP3 encoding for HQ renders: LAME (via wasm-media-encoders), constant bit rate 192 kbps, stereo.
// CBR on purpose: the encoder writes no Xing/VBR header, and plain CBR gives Safari a correct duration and seeking.
// The encoder's wasm stays a separate, unmodified file (LGPL, see public/vendor/lame/README.txt).
import { createEncoder } from 'wasm-media-encoders';
import mp3Wasm from '../../node_modules/wasm-media-encoders/wasm/mp3.wasm?url';

export const MP3_BITRATE = 192;
export const MP3_MIME = 'audio/mpeg';

/**
 * Encode stereo PCM to an MP3 Blob. Works in slices and yields to the page between them, so the UI keeps moving.
 * `wasm` can be a URL or the bytes (tests pass the bytes); by default the bundled file is fetched.
 */
export async function encodeMp3(
  L: Float32Array, R: Float32Array, sr: number,
  onProgress: (frac: number) => void = () => {},
  wasm: string | Uint8Array = mp3Wasm,
  signal?: AbortSignal,
): Promise<Blob> {
  const enc = await createEncoder(MP3_MIME, wasm);
  enc.configure({ sampleRate: sr, channels: 2, bitrate: MP3_BITRATE });
  const parts: Uint8Array[] = [];
  const slice = sr * 2; // 2 s of audio per call
  let n = 0;
  for (let i = 0; i < L.length; i += slice) {
    if (signal?.aborted) throw new DOMException('Render cancelled', 'AbortError');
    const out = enc.encode([L.subarray(i, i + slice), R.subarray(i, i + slice)]);
    if (out.length) parts.push(out.slice()); // the encoder owns its output buffer: copy
    onProgress(Math.min(0.99, (i + slice) / L.length));
    if (++n % 8 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  parts.push(enc.finalize().slice());
  onProgress(1);
  return new Blob(parts as BlobPart[], { type: MP3_MIME });
}
