/**
 * iOS Safari audio unlock. Web Audio is muted by the phone's silent switch unless the page's audio session is
 * "playback" (Safari 17+), and older iOS only un-mutes when an HTML <audio> element is playing.
 * Everything here is synchronous so it can run directly inside a tap/click/key handler.
 */
export interface UnlockCtx { state: string; resume(): Promise<void>; }

let silentEl: HTMLAudioElement | null = null;

/** A tiny silent 8-bit mono WAV as a data URI (0.1 s) */
export function silentWavUri(): string {
  const n = 800, sr = 8000, b = new Uint8Array(44 + n);
  const dv = new DataView(b.buffer);
  const s = (o: number, t: string) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
  s(0, 'RIFF'); dv.setUint32(4, 36 + n, true); s(8, 'WAVE'); s(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true);
  s(36, 'data'); dv.setUint32(40, n, true); b.fill(128, 44);
  let bin = ''; for (const x of b) bin += String.fromCharCode(x);
  return 'data:audio/wav;base64,' + btoa(bin);
}

export interface UnlockEnv { nav?: any; doc?: Document; }

/** Call synchronously inside a user gesture, before any await. Returns the resume promise. */
export function unlockAudio(ctx: UnlockCtx, env: UnlockEnv = {}): Promise<void> {
  const nav = env.nav ?? (typeof navigator !== 'undefined' ? navigator : undefined);
  const doc = env.doc ?? (typeof document !== 'undefined' ? document : undefined);
  try { if (nav && 'audioSession' in nav && nav.audioSession) nav.audioSession.type = 'playback'; } catch { /* ignore */ }
  let p: Promise<void>;
  try { p = ctx.state === 'running' ? Promise.resolve() : ctx.resume(); } catch (e) { p = Promise.reject(e); }
  try {
    if (doc) {
      if (!silentEl) {
        silentEl = doc.createElement('audio');
        silentEl.src = silentWavUri();
        silentEl.loop = true;
        silentEl.setAttribute('playsinline', '');
        silentEl.setAttribute('aria-hidden', 'true');
      }
      void silentEl.play()?.catch(() => {});
    }
  } catch { /* ignore */ }
  return p;
}

/** Keep the context alive: iOS "interrupts" it after calls, lock screen or app switches. Returns a remover. */
export function watchAudioContext(ctx: UnlockCtx & { addEventListener?: any; removeEventListener?: any }, win: Window = window): () => void {
  const wake = () => { if (ctx.state !== 'running') void ctx.resume().catch(() => {}); };
  const vis = () => { if (win.document.visibilityState === 'visible') wake(); };
  win.document.addEventListener('visibilitychange', vis);
  win.addEventListener('pageshow', wake);
  ctx.addEventListener?.('statechange', wake);
  return () => { win.document.removeEventListener('visibilitychange', vis); win.removeEventListener('pageshow', wake); ctx.removeEventListener?.('statechange', wake); };
}
