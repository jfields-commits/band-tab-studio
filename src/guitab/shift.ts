// Tuning shift. Guitab's model only knows standard-tuned guitar (lowest string E2). For a lower tuning the audio is
// resampled so it plays `factor` times faster and `shift` semitones higher (the lowest string lands on E2); the notes
// the model finds are then moved back down in pitch and stretched back out in time. Pure maths + one browser decoder.

export const GUITAB_LOW = 40; // E2, the lowest open string the model knows
export const GUITAB_MAX_PITCH = 64 + 19; // E4 + fret 19
export const GUITAB_SR = 22050;

export interface ShiftPlan {
  shift: number;
  factor: number;
  lowest: number;
  maxPitch: number;
  warn: 'none' | 'lossy';
}

export function planShift(tuning: number[], capo = 0): ShiftPlan {
  const lowest = Math.min(...tuning) + capo;
  const shift = Math.max(0, GUITAB_LOW - lowest);
  return {
    shift,
    factor: 2 ** (shift / 12),
    lowest,
    maxPitch: GUITAB_MAX_PITCH - shift,
    warn: shift >= 4 ? 'lossy' : 'none',
  };
}

/** Seconds in the shifted audio -> seconds in the real recording */
export function toRealTime(tModel: number, factor: number): number {
  return tModel * factor;
}

/** Notes found in the shifted audio -> real time and real pitch (new objects; other fields are kept) */
export function unshiftNotes<N extends { onset: number; offset: number; pitch: number }>(notes: N[], plan: Pick<ShiftPlan, 'shift' | 'factor'>): N[] {
  return notes.map((n) => ({
    ...n,
    onset: toRealTime(n.onset, plan.factor),
    offset: toRealTime(n.offset, plan.factor),
    pitch: n.pitch - plan.shift,
  }));
}

/** Can Guitab handle this track? Reason when not (bass, drums and 7/8-string guitars use Legacy). */
export function guitabSupport(kind: string, tuning: number[]): { ok: boolean; reason?: string } {
  if (kind === 'drums') return { ok: false, reason: 'Guitab is for guitar. Pick a guitar track, or use Legacy for other instruments.' };
  if (kind === 'bass') return { ok: false, reason: 'Guitab is trained on guitar. Use Legacy (Basic Pitch) for bass.' };
  if (tuning.length > 7) return { ok: false, reason: 'Guitab does not support 8-string guitars. Use Legacy (Basic Pitch).' };
  return { ok: true };
}

/**
 * Decode once, then mono-mix and resample twice:
 * - shifted: rendered at 22050/factor Hz and read back as 22050 Hz, so it plays `factor` times faster (and `shift` semitones higher)
 * - plain: 22050 Hz, same speed as the recording (used for the beat tracker; the same array when shift = 0)
 */
export async function decodeForGuitab(file: Blob, plan: ShiftPlan): Promise<{ shifted: Float32Array; plain: Float32Array; duration: number }> {
  const ctx = new AudioContext();
  let buf: AudioBuffer;
  try { buf = await ctx.decodeAudioData(await file.arrayBuffer()); } finally { void ctx.close(); }
  const render = async (rate: number) => {
    const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(buf.duration * rate)), rate);
    const src = off.createBufferSource();
    src.buffer = buf;
    src.connect(off.destination);
    src.start();
    return (await off.startRendering()).getChannelData(0);
  };
  const plain = await render(GUITAB_SR);
  const shifted = plan.shift === 0 ? plain : await render(GUITAB_SR / plan.factor);
  return { shifted, plain, duration: buf.duration };
}

/**
 * Onset probabilities (frames x 6, at the model's frame rate) of the shifted audio -> the frame grid of the real
 * recording, so the beat tracker can use them next to unshifted audio. Nearest frame; frame i of the real timeline
 * is frame i / factor of the model's.
 */
export function warpOnsets(onset: Float32Array, modelFrames: number, realFrames: number, factor: number): Float32Array {
  const out = new Float32Array(realFrames * 6);
  for (let i = 0; i < realFrames; i++) {
    const j = Math.min(modelFrames - 1, Math.round(i / factor));
    for (let c = 0; c < 6; c++) out[i * 6 + c] = onset[j * 6 + c];
  }
  return out;
}
